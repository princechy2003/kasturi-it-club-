import { Router } from 'express';
import { pool } from '../db.js';
import { requireLogin } from '../middleware/auth.js';
import { OFFICER_TEAM_ROLES, userHasAnyRole } from '../utils/helpers.js';
import { kitcCanAssignTasks, assignableMembers, myTasks, tasksAssignedBy, updateTaskStatus } from '../utils/kitc.js';

const router = Router();

router.get('/', requireLogin, async (req, res, next) => {
  try {
    const canAssign = kitcCanAssignTasks(req.member.roles);
    const mine = await myTasks(pool, req.member.id);
    const assignedByMe = canAssign ? await tasksAssignedBy(pool, req.member.id) : [];
    const assignable = canAssign ? await assignableMembers(pool, req.member.id, req.member.roles) : [];
    res.json({ can_assign: canAssign, my_tasks: mine, assigned_by_me: assignedByMe, assignable_members: assignable });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireLogin, async (req, res, next) => {
  try {
    if (!kitcCanAssignTasks(req.member.roles)) {
      return res.status(403).json({ error: 'You do not have permission to assign tasks.' });
    }
    const { title, description, assigned_to, priority, due_date } = req.body || {};
    const assignedTo = Number(assigned_to || 0);
    const cleanTitle = String(title || '').trim();
    const cleanPriority = ['low', 'medium', 'high'].includes(priority) ? priority : 'medium';

    const allowed = (await assignableMembers(pool, req.member.id, req.member.roles)).map((m) => m.user_id);
    if (!cleanTitle || !assignedTo || !allowed.includes(assignedTo)) {
      return res.status(400).json({ error: "Please enter a title and choose a member you're allowed to assign to." });
    }

    const subgroupId = !userHasAnyRole(req.member.roles, [...OFFICER_TEAM_ROLES, 'admin']) ? req.member.subgroup_id || null : null;

    const [result] = await pool.query(
      `INSERT INTO tasks (title, description, assigned_to, assigned_by, subgroup_id, priority, due_date)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [cleanTitle, description ? String(description).trim() || null : null, assignedTo, req.member.id, subgroupId, cleanPriority, due_date || null]
    );
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.put('/:id/status', requireLogin, async (req, res, next) => {
  try {
    const taskId = Number(req.params.id);
    const status = req.body?.status;
    const isAdmin = req.member.roles.includes('admin');
    const ok = await updateTaskStatus(pool, taskId, status, req.member.id, isAdmin);
    if (!ok) return res.status(400).json({ error: 'Could not update that task.' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
