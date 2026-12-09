import { Router } from 'express';
import { pool, withTransaction } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';
import { createDelegation, revokeDelegation } from '../../utils/delegations.js';
import { invalidateMemberCache } from '../../middleware/auth.js';
import { logAudit } from '../../utils/audit.js';

const router = Router();
router.use(requireLogin, requireRole(['admin', 'president']));

const OFFICER_ROLES = ['president', 'vice_president', 'treasurer', 'secretary', 'public_relations_head'];
// Every officer role except President can have co-leaders — the plan is
// explicit that the President has 0 recommended co-leaders (a single,
// clearly accountable holder), while VP/Secretary/Treasurer/PR Head can
// each have up to club_settings.max_co_leaders.
const CO_LEADER_ELIGIBLE_ROLES = ['vice_president', 'treasurer', 'secretary', 'public_relations_head'];

router.get('/', async (req, res, next) => {
  try {
    const placeholders = OFFICER_ROLES.map(() => '?').join(',');
    const [holders] = await pool.query(
      `SELECT r.name AS role, u.id AS user_id, p.full_name, p.member_id
       FROM roles r
       JOIN user_roles ur ON ur.role_id = r.id
       JOIN users u ON u.id = ur.user_id
       JOIN user_profiles p ON p.user_id = u.id
       WHERE r.name IN (${placeholders}) AND u.status = 'active'`,
      OFFICER_ROLES
    );
    const [delegations] = await pool.query(
      `SELECT d.id, d.officer_role, d.delegated_to, d.module, d.scope_note, d.start_date, d.end_date,
              d.approval_required, d.status, p.full_name, p.member_id
       FROM delegations d JOIN user_profiles p ON p.user_id = d.delegated_to
       WHERE d.officer_role IN (${placeholders}) AND d.status IN ('active','pending')
       ORDER BY d.created_at ASC`,
      OFFICER_ROLES
    );
    const [[settings]] = await pool.query('SELECT max_co_leaders FROM club_settings WHERE id = 1');

    const holderByRole = {};
    for (const h of holders) holderByRole[h.role] = { user_id: h.user_id, full_name: h.full_name, member_id: h.member_id };
    const delegationsByRole = {};
    for (const d of delegations) (delegationsByRole[d.officer_role] ||= []).push(d);

    res.json({
      max_co_leaders: settings?.max_co_leaders ?? 2,
      officers: OFFICER_ROLES.map((role) => ({
        role,
        holder: holderByRole[role] || null,
        co_leaders: delegationsByRole[role] || [],
        co_leader_eligible: CO_LEADER_ELIGIBLE_ROLES.includes(role),
      })),
    });
  } catch (err) {
    next(err);
  }
});

// Sets who holds an officer position — removes the role from whoever holds
// it now (each of these five roles is single-holder) and grants it to the
// chosen member. Pass user_id: null to vacate the position.
router.put('/:role', async (req, res, next) => {
  try {
    const role = req.params.role;
    if (!OFFICER_ROLES.includes(role)) return res.status(400).json({ error: 'Not an officer role.' });
    const userId = req.body?.user_id ? Number(req.body.user_id) : null;

    await withTransaction(async (conn) => {
      const [roleRows] = await conn.query('SELECT id FROM roles WHERE name = ?', [role]);
      const roleId = roleRows[0]?.id;
      if (!roleId) throw Object.assign(new Error('Role not found.'), { status: 404 });

      await conn.query('DELETE FROM user_roles WHERE role_id = ?', [roleId]);
      if (userId) {
        await conn.query('INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, ?)', [
          userId,
          roleId,
          req.member.id,
        ]);
      }
    });
    // Two people change here: the new holder gains the role and the
    // previous holder loses it. Clear the whole cache rather than look up
    // who held it before.
    invalidateMemberCache();
    logAudit({ req, action: 'officer.holder_change', entityType: 'role', entityId: role, details: { user_id: userId } });
    res.json({ ok: true });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

// ---- Co-leaders / delegations ----
// Full-role (no `module`) delegations are capped at club_settings.max_co_leaders
// per role; module-scoped delegations (e.g. "just event photography") are not
// really "co-leader" seats and don't count against that cap.
router.post('/:role/delegations', async (req, res, next) => {
  try {
    const role = req.params.role;
    if (!OFFICER_ROLES.includes(role)) return res.status(400).json({ error: 'Not an officer role.' });
    if (!req.body?.module && !CO_LEADER_ELIGIBLE_ROLES.includes(role)) {
      return res.status(400).json({ error: 'This position does not support full co-leaders.' });
    }
    const userId = Number(req.body?.user_id);
    if (!userId) return res.status(400).json({ error: 'user_id is required.' });

    const id = await createDelegation(pool, {
      officerRole: role,
      delegatedTo: userId,
      delegatedBy: req.member.id,
      module: req.body?.module || null,
      scopeNote: req.body?.scope_note || null,
      startDate: req.body?.start_date || null,
      endDate: req.body?.end_date || null,
      approvalRequired: !!req.body?.approval_required,
    });
    invalidateMemberCache(userId);
    logAudit({
      req,
      action: 'officer.delegation_create',
      entityType: 'delegation',
      entityId: id,
      details: { officer_role: role, user_id: userId, module: req.body?.module || null },
    });
    res.json({ ok: true, id });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

router.delete('/:role/delegations/:id', async (req, res, next) => {
  try {
    await revokeDelegation(pool, Number(req.params.id));
    invalidateMemberCache();
    logAudit({ req, action: 'officer.delegation_revoke', entityType: 'delegation', entityId: Number(req.params.id) });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Acting President ----
// A time-boxed, fully-audited delegation of the 'president' role
// itself — normally to the VP, per the plan's "temporary Acting
// President authority" concept. Deliberately its own endpoint (rather
// than reusing POST /president/delegations directly) so it's easy to
// find, reason about, and restrict later if needed — right now it
// shares the same admin/president-only gate as everything else here.
router.post('/president/acting', async (req, res, next) => {
  try {
    const userId = Number(req.body?.user_id);
    if (!userId) return res.status(400).json({ error: 'user_id is required.' });
    if (!req.body?.start_date || !req.body?.end_date) {
      return res.status(400).json({ error: 'Acting President requires both a start date and an end date.' });
    }
    const id = await createDelegation(pool, {
      officerRole: 'president',
      delegatedTo: userId,
      delegatedBy: req.member.id,
      module: null,
      scopeNote: req.body?.scope_note || 'Acting President',
      startDate: req.body.start_date,
      endDate: req.body.end_date,
      approvalRequired: false,
    });
    invalidateMemberCache(userId);
    logAudit({
      req,
      action: 'officer.acting_president_grant',
      entityType: 'delegation',
      entityId: id,
      details: { user_id: userId, start_date: req.body.start_date, end_date: req.body.end_date },
    });
    res.json({ ok: true, id });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

export default router;
