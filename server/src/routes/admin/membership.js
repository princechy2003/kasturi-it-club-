import { Router } from 'express';
import { pool } from '../../db.js';
import { requireLogin, requireRole, requirePermission, invalidateMemberCache } from '../../middleware/auth.js';
import { processRenewal, syncMembershipStatusForAll } from '../../utils/membership.js';
import { logAudit } from '../../utils/audit.js';

const router = Router();
// membership.view/manage covers admin + treasurer (view: also secretary) —
// see phase15_01_membership_core.sql role_permissions seed. requireRole is
// kept too, matching the rest of the admin API's current convention.
router.use(requireLogin, requireRole(['admin', 'treasurer', 'secretary', 'co_treasurer', 'co_secretary']));

// ---- Membership types (admin/treasurer only — secretary is view-only) ----
router.get('/types', async (req, res, next) => {
  try {
    const [types] = await pool.query('SELECT * FROM membership_types ORDER BY is_default DESC, name');
    res.json({ types });
  } catch (err) {
    next(err);
  }
});

router.post('/types', requirePermission('membership.manage'), async (req, res, next) => {
  try {
    const { name, description, cadence, duration_days, grace_period_days, renewal_fee_amount, is_default } = req.body || {};
    if (!String(name || '').trim()) return res.status(400).json({ error: 'Name is required.' });
    if (!['annual', 'semester', 'custom'].includes(cadence)) return res.status(400).json({ error: 'Invalid cadence.' });

    const [result] = await pool.query(
      `INSERT INTO membership_types (name, description, cadence, duration_days, grace_period_days, renewal_fee_amount, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        name.trim(),
        description || null,
        cadence,
        Number(duration_days) || 365,
        Number(grace_period_days) || 0,
        renewal_fee_amount === '' || renewal_fee_amount == null ? null : Number(renewal_fee_amount),
        is_default ? 1 : 0,
      ]
    );
    if (is_default) await pool.query('UPDATE membership_types SET is_default = 0 WHERE id != ?', [result.insertId]);
    logAudit({ req, action: 'membership_type.create', entityType: 'membership_type', entityId: result.insertId });
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.put('/types/:id', requirePermission('membership.manage'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { name, description, cadence, duration_days, grace_period_days, renewal_fee_amount, is_default, status } = req.body || {};
    await pool.query(
      `UPDATE membership_types SET name=?, description=?, cadence=?, duration_days=?, grace_period_days=?,
       renewal_fee_amount=?, is_default=?, status=? WHERE id=?`,
      [
        name?.trim(),
        description || null,
        ['annual', 'semester', 'custom'].includes(cadence) ? cadence : 'annual',
        Number(duration_days) || 365,
        Number(grace_period_days) || 0,
        renewal_fee_amount === '' || renewal_fee_amount == null ? null : Number(renewal_fee_amount),
        is_default ? 1 : 0,
        ['active', 'inactive'].includes(status) ? status : 'active',
        id,
      ]
    );
    if (is_default) await pool.query('UPDATE membership_types SET is_default = 0 WHERE id != ?', [id]);
    logAudit({ req, action: 'membership_type.edit', entityType: 'membership_type', entityId: id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/types/:id', requireRole(['admin']), async (req, res, next) => {
  try {
    // Deactivate rather than delete if it's in use, so history/reporting for
    // existing members who hold this type doesn't break.
    const id = Number(req.params.id);
    const [[inUse]] = await pool.query('SELECT COUNT(*) AS n FROM user_profiles WHERE membership_type_id = ?', [id]);
    if (Number(inUse.n) > 0) {
      await pool.query("UPDATE membership_types SET status = 'inactive' WHERE id = ?", [id]);
      logAudit({ req, action: 'membership_type.deactivate', entityType: 'membership_type', entityId: id });
      return res.json({ ok: true, deactivated: true });
    }
    await pool.query('DELETE FROM membership_types WHERE id = ?', [id]);
    logAudit({ req, action: 'membership_type.delete', entityType: 'membership_type', entityId: id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Overview: every member's membership status, searchable/filterable ----
router.get('/', requirePermission('membership.view'), async (req, res, next) => {
  try {
    const { status, q } = req.query;
    const params = [];
    let where = "WHERE u.status != 'pending'"; // pending applicants haven't been activated yet — see ensureMembershipInitialized
    if (status && ['active', 'grace', 'lapsed'].includes(status)) {
      where += ' AND p.membership_status = ?';
      params.push(status);
    }
    if (q) {
      where += ' AND (p.full_name LIKE ? OR p.member_id LIKE ?)';
      params.push(`%${q}%`, `%${q}%`);
    }
    const [members] = await pool.query(
      `SELECT p.user_id, p.member_id, p.full_name, p.membership_type_id, p.membership_start_date,
              p.membership_expiry_date, p.membership_status, mt.name AS type_name
       FROM user_profiles p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN membership_types mt ON mt.id = p.membership_type_id
       ${where}
       ORDER BY p.membership_expiry_date IS NULL, p.membership_expiry_date ASC`,
      params
    );
    const [[counts]] = await pool.query(
      `SELECT
         SUM(membership_status = 'active') AS active_count,
         SUM(membership_status = 'grace') AS grace_count,
         SUM(membership_status = 'lapsed') AS lapsed_count,
         SUM(membership_type_id IS NULL) AS unassigned_count
       FROM user_profiles p JOIN users u ON u.id = p.user_id WHERE u.status != 'pending'`
    );
    res.json({ members, counts });
  } catch (err) {
    next(err);
  }
});

// Admin-triggered recalculation — the substitute for a cron job in this
// environment (see utils/membership.js syncMembershipStatusForAll).
router.post('/recalculate', requirePermission('membership.manage'), async (req, res, next) => {
  try {
    const result = await syncMembershipStatusForAll(pool);
    // Statuses may have changed for many members at once.
    invalidateMemberCache();
    logAudit({ req, action: 'membership.recalculate', details: result });
    res.json({ ok: true, ...result });
  } catch (err) {
    next(err);
  }
});

// Assign/change a member's membership type without processing a renewal
// (e.g. correcting a mis-assigned type, or manually onboarding a member
// created before Phase 2 existed).
router.put('/:userId/assign', requirePermission('membership.manage'), async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    const { membership_type_id, membership_start_date, membership_expiry_date } = req.body || {};
    if (!membership_type_id) return res.status(400).json({ error: 'membership_type_id is required.' });
    await pool.query(
      `UPDATE user_profiles SET membership_type_id = ?, membership_start_date = ?, membership_expiry_date = ?
       WHERE user_id = ?`,
      [Number(membership_type_id), membership_start_date || null, membership_expiry_date || null, userId]
    );
    invalidateMemberCache(userId);
    logAudit({ req, action: 'membership.assign', entityType: 'user', entityId: userId, details: req.body });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:userId/renew', requirePermission('membership.manage'), async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    const { membership_type_id, fee_status, note } = req.body || {};
    const result = await processRenewal(pool, {
      userId,
      membershipTypeId: membership_type_id ? Number(membership_type_id) : undefined,
      feeStatus: ['paid', 'pending', 'waived'].includes(fee_status) ? fee_status : 'pending',
      renewedBy: req.member.id,
      note,
    });
    invalidateMemberCache(userId);
    logAudit({ req, action: 'membership.renew', entityType: 'user', entityId: userId, details: result });
    res.json({ ok: true, ...result });
  } catch (err) {
    if (err.message?.includes('Member not found') || err.message?.includes('no membership type')) {
      return res.status(400).json({ error: err.message });
    }
    next(err);
  }
});

router.get('/:userId/history', requirePermission('membership.view'), async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    const [history] = await pool.query(
      `SELECT mr.*, mt.name AS type_name, mf.status AS fee_status, mf.amount AS fee_amount, staff.full_name AS renewed_by_name
       FROM membership_renewals mr
       JOIN membership_types mt ON mt.id = mr.membership_type_id
       LEFT JOIN member_fees mf ON mf.id = mr.fee_id
       LEFT JOIN user_profiles staff ON staff.user_id = mr.renewed_by
       WHERE mr.user_id = ? ORDER BY mr.period_start DESC`,
      [userId]
    );
    res.json({ history });
  } catch (err) {
    next(err);
  }
});

export default router;
