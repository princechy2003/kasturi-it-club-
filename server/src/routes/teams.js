import { Router } from 'express';
import crypto from 'crypto';
import { pool, withTransaction } from '../db.js';
import { requireLogin, attachPermissions } from '../middleware/auth.js';
import { canManageTeam, canManageLeadership, setTeamRole, teamReport } from '../utils/teams.js';
import { logAudit } from '../utils/audit.js';

const router = Router();
router.use(requireLogin, attachPermissions);

// ---- List teams the member belongs to (or leads), plus any they can see via teams.view ----
router.get('/', async (req, res, next) => {
  try {
    const member = req.member;
    const seeAll = member.roles.includes('admin') || member.permissions.includes('teams.view');
    const [teams] = await pool.query(
      seeAll
        ? `SELECT t.*, (SELECT COUNT(*) FROM project_team_members m WHERE m.team_id = t.id) AS member_count,
                  tm.team_role AS my_role
           FROM project_teams t
           LEFT JOIN project_team_members tm ON tm.team_id = t.id AND tm.user_id = ?
           ORDER BY CASE t.status WHEN 'active' THEN 0 WHEN 'completed' THEN 1 WHEN 'archived' THEN 2 ELSE 3 END, t.start_date DESC`
        : `SELECT t.*, (SELECT COUNT(*) FROM project_team_members m WHERE m.team_id = t.id) AS member_count,
                  tm.team_role AS my_role
           FROM project_teams t
           JOIN project_team_members tm ON tm.team_id = t.id AND tm.user_id = ?
           ORDER BY CASE t.status WHEN 'active' THEN 0 WHEN 'completed' THEN 1 WHEN 'archived' THEN 2 ELSE 3 END, t.start_date DESC`,
      [member.id]
    );
    res.json({ teams, can_create: member.roles.includes('admin') || member.permissions.includes('teams.create') });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const member = req.member;
    if (!member.roles.includes('admin') && !member.permissions.includes('teams.create')) {
      return res.status(403).json({ error: 'You do not have permission to create a team.' });
    }
    const { name, description, start_date, end_date } = req.body || {};
    const cleanName = String(name || '').trim();
    if (!cleanName) return res.status(400).json({ error: 'Team name is required.' });

    const uuid = crypto.randomUUID();
    const teamId = await withTransaction(async (conn) => {
      const [result] = await conn.query(
        `INSERT INTO project_teams (uuid, name, description, start_date, end_date, created_by) VALUES (?, ?, ?, ?, ?, ?)`,
        [uuid, cleanName, description ? String(description).trim() || null : null, start_date || null, end_date || null, member.id]
      );
      // The creator automatically leads the team they just made.
      await conn.query('INSERT INTO project_team_members (team_id, user_id, team_role) VALUES (?, ?, ?)', [
        result.insertId,
        member.id,
        'leader',
      ]);
      return result.insertId;
    });

    logAudit({ req, action: 'team.create', entityType: 'project_team', entityId: teamId, details: { name: cleanName } });
    res.json({ ok: true, id: teamId });
  } catch (err) {
    next(err);
  }
});

// ---- Team detail: info + roster + report stats in one call ----
router.get('/:id', async (req, res, next) => {
  try {
    const teamId = Number(req.params.id);
    const report = await teamReport(pool, teamId);
    if (!report) return res.status(404).json({ error: 'Team not found.' });

    const member = req.member;
    const [membershipRows] = await pool.query('SELECT 1 FROM project_team_members WHERE team_id = ? AND user_id = ?', [
      teamId,
      member.id,
    ]);
    const isMember = membershipRows.length > 0;
    const canSeeAll = member.roles.includes('admin') || member.permissions.includes('teams.view');
    if (!isMember && !canSeeAll) return res.status(403).json({ error: 'You are not part of this team.' });

    const [roster] = await pool.query(
      `SELECT tm.user_id, tm.team_role, tm.joined_at, p.full_name, p.member_id, p.photo_path
       FROM project_team_members tm JOIN user_profiles p ON p.user_id = tm.user_id
       WHERE tm.team_id = ? ORDER BY CASE tm.team_role WHEN 'leader' THEN 0 WHEN 'assistant_leader' THEN 1 WHEN 'member' THEN 2 ELSE 3 END, p.full_name`,
      [teamId]
    );

    res.json({
      ...report,
      roster,
      my_role: roster.find((r) => r.user_id === member.id)?.team_role || null,
      can_manage: await canManageTeam(pool, teamId, member),
    });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const teamId = Number(req.params.id);
    if (!(await canManageTeam(pool, teamId, req.member))) return res.status(403).json({ error: 'You cannot edit this team.' });

    const { name, description, start_date, end_date, status } = req.body || {};
    await pool.query(
      `UPDATE project_teams SET name = COALESCE(NULLIF(?, ''), name), description = ?, start_date = ?, end_date = ?,
       status = ? WHERE id = ?`,
      [
        name?.trim(),
        description ? String(description).trim() || null : null,
        start_date || null,
        end_date || null,
        ['active', 'completed', 'archived'].includes(status) ? status : 'active',
        teamId,
      ]
    );
    logAudit({ req, action: 'team.edit', entityType: 'project_team', entityId: teamId });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Member picker for adding someone to the roster. Deliberately not the
// staff-only /api/officer/directory endpoint — a team leader can be a
// plain 'member' with no staff role at all, so access here is gated by
// "can you manage this specific team" instead.
router.get('/:id/directory', async (req, res, next) => {
  try {
    const teamId = Number(req.params.id);
    if (!(await canManageTeam(pool, teamId, req.member))) return res.status(403).json({ error: 'You cannot manage this roster.' });
    const [rows] = await pool.query(
      `SELECT u.id, p.member_id, p.full_name, p.photo_path
       FROM users u JOIN user_profiles p ON p.user_id = u.id
       WHERE u.status = 'active'
         AND u.id NOT IN (SELECT user_id FROM project_team_members WHERE team_id = ?)
       ORDER BY p.full_name ASC LIMIT 500`,
      [teamId]
    );
    res.json({ members: rows });
  } catch (err) {
    next(err);
  }
});

// ---- Roster management ----
router.post('/:id/members', async (req, res, next) => {
  try {
    const teamId = Number(req.params.id);
    if (!(await canManageTeam(pool, teamId, req.member))) return res.status(403).json({ error: 'You cannot manage this roster.' });
    const userId = Number(req.body?.user_id);
    if (!userId) return res.status(400).json({ error: 'user_id is required.' });

    await pool.query('INSERT OR IGNORE INTO project_team_members (team_id, user_id, team_role) VALUES (?, ?, ?)', [
      teamId,
      userId,
      'member',
    ]);
    logAudit({ req, action: 'team.member_add', entityType: 'project_team', entityId: teamId, details: { user_id: userId } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.put('/:id/members/:userId', async (req, res, next) => {
  try {
    const teamId = Number(req.params.id);
    const userId = Number(req.params.userId);
    const role = req.body?.team_role;
    // Promoting/demoting leadership is a stricter check than general
    // roster management — an assistant leader can add members but
    // can't hand themselves (or anyone else) the leader slot.
    const allowed =
      role === 'member' ? await canManageTeam(pool, teamId, req.member) : await canManageLeadership(pool, teamId, req.member);
    if (!allowed) return res.status(403).json({ error: "You cannot change this member's role." });

    await setTeamRole(pool, teamId, userId, role);
    logAudit({
      req,
      action: 'team.member_role_change',
      entityType: 'project_team',
      entityId: teamId,
      details: { user_id: userId, role },
    });
    res.json({ ok: true });
  } catch (err) {
    if (err.message === 'Invalid team role.') return res.status(400).json({ error: err.message });
    next(err);
  }
});

router.delete('/:id/members/:userId', async (req, res, next) => {
  try {
    const teamId = Number(req.params.id);
    const userId = Number(req.params.userId);
    if (!(await canManageTeam(pool, teamId, req.member))) return res.status(403).json({ error: 'You cannot manage this roster.' });
    await pool.query('DELETE FROM project_team_members WHERE team_id = ? AND user_id = ?', [teamId, userId]);
    logAudit({ req, action: 'team.member_remove', entityType: 'project_team', entityId: teamId, details: { user_id: userId } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Team-scoped tasks. Deliberately separate from the generic
// subgroup-based assignment flow in routes/tasks.js — this one is
// self-contained: any team leader/assistant leader can assign to any
// of their own team's members, regardless of that member's subgroup. ----
router.get('/:id/tasks', async (req, res, next) => {
  try {
    const teamId = Number(req.params.id);
    const [membershipRows] = await pool.query('SELECT 1 FROM project_team_members WHERE team_id = ? AND user_id = ?', [
      teamId,
      req.member.id,
    ]);
    if (!membershipRows.length && !req.member.roles.includes('admin') && !req.member.permissions.includes('teams.view')) {
      return res.status(403).json({ error: 'You are not part of this team.' });
    }
    const [tasks] = await pool.query(
      `SELECT t.*, p.full_name AS assignee_name, ab.full_name AS assigned_by_name
       FROM tasks t
       JOIN user_profiles p ON p.user_id = t.assigned_to
       LEFT JOIN user_profiles ab ON ab.user_id = t.assigned_by
       WHERE t.project_team_id = ?
       ORDER BY CASE t.status WHEN 'pending' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'completed' THEN 2 WHEN 'cancelled' THEN 3 ELSE 4 END, t.due_date IS NULL, t.due_date ASC`,
      [teamId]
    );
    res.json({ tasks });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/tasks', async (req, res, next) => {
  try {
    const teamId = Number(req.params.id);
    if (!(await canManageTeam(pool, teamId, req.member))) {
      return res.status(403).json({ error: "Only this team's leader or assistant leader can assign tasks." });
    }
    const { title, description, assigned_to, priority, due_date } = req.body || {};
    const assignedTo = Number(assigned_to || 0);
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle || !assignedTo) return res.status(400).json({ error: 'A title and an assignee are required.' });

    const [assigneeRows] = await pool.query('SELECT 1 FROM project_team_members WHERE team_id = ? AND user_id = ?', [
      teamId,
      assignedTo,
    ]);
    if (!assigneeRows.length) return res.status(400).json({ error: 'That person is not on this team.' });

    const [result] = await pool.query(
      `INSERT INTO tasks (title, description, assigned_to, assigned_by, project_team_id, priority, due_date)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        cleanTitle,
        description ? String(description).trim() || null : null,
        assignedTo,
        req.member.id,
        teamId,
        ['low', 'medium', 'high'].includes(priority) ? priority : 'medium',
        due_date || null,
      ]
    );
    logAudit({ req, action: 'team.task_create', entityType: 'project_team', entityId: teamId, details: { task_id: result.insertId } });
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

export default router;
