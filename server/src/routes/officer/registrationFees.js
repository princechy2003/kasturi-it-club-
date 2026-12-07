import { Router } from 'express';
import { pool } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';
import { maybeAutoActivateMember } from '../../utils/adminKitc.js';

const router = Router();
const OFFICER_ROLES = ['admin', 'president', 'vice_president', 'treasurer', 'secretary', 'public_relations_head'];

router.use(requireLogin, requireRole(OFFICER_ROLES));

// All registration-fee records, newest first, with custody state.
router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT mf.*, p.full_name, p.member_id, p.recruited_by,
              cb.full_name AS collected_by_name, ab.full_name AS accepted_by_name
       FROM member_fees mf
       JOIN fee_types ft ON ft.id = mf.fee_type_id AND ft.name = 'Registration Fee'
       JOIN user_profiles p ON p.user_id = mf.user_id
       LEFT JOIN user_profiles cb ON cb.user_id = mf.collected_by
       LEFT JOIN user_profiles ab ON ab.user_id = mf.accepted_by
       ORDER BY (mf.status = 'pending') DESC, (mf.status = 'collected') DESC, mf.created_at DESC`
    );
    res.json({ records: rows });
  } catch (err) {
    next(err);
  }
});

// Any officer/admin can mark a registration fee "collected" — they are now
// physically holding that cash and are responsible for handing it to the
// treasurer.
router.post('/:id/collect', async (req, res, next) => {
  try {
    const [result] = await pool.query(
      "UPDATE member_fees SET status='collected', collected_by=?, collected_at=NOW() WHERE id=? AND status='pending'",
      [req.member.id, Number(req.params.id)]
    );
    if (!result.affectedRows) return res.status(409).json({ error: 'This fee is not awaiting collection.' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Only the treasurer (or admin) can accept custody of cash and mark it as
// officially recorded club income.
router.post('/:id/accept', requireRole(['admin', 'treasurer']), async (req, res, next) => {
  try {
    const feeId = Number(req.params.id);
    const [result] = await pool.query(
      "UPDATE member_fees SET status='paid', accepted_by=?, accepted_at=NOW(), paid_date=CURDATE() WHERE id=? AND status='collected'",
      [req.member.id, feeId]
    );
    if (!result.affectedRows) return res.status(409).json({ error: 'This fee has not been collected yet.' });
    const [rows] = await pool.query('SELECT user_id FROM member_fees WHERE id = ?', [feeId]);
    if (rows[0]) await maybeAutoActivateMember(pool, rows[0].user_id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Admin-only escape hatch: mark paid directly, skipping the chain.
router.post('/:id/force-paid', requireRole(['admin']), async (req, res, next) => {
  try {
    const feeId = Number(req.params.id);
    await pool.query("UPDATE member_fees SET status='paid', accepted_by=?, accepted_at=NOW(), paid_date=CURDATE() WHERE id=?", [
      req.member.id,
      feeId,
    ]);
    const [rows] = await pool.query('SELECT user_id FROM member_fees WHERE id = ?', [feeId]);
    if (rows[0]) await maybeAutoActivateMember(pool, rows[0].user_id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
