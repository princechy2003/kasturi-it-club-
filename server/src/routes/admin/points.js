import { Router } from 'express';
import { pool } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';
import { awardPoints, voidPointTransaction } from '../../utils/adminKitc.js';

const router = Router();
router.use(requireLogin, requireRole(['admin']));

router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT pt.*, p.full_name, p.member_id, ab.full_name AS awarded_by_name
       FROM point_transactions pt JOIN user_profiles p ON p.user_id = pt.user_id
       LEFT JOIN user_profiles ab ON ab.user_id = pt.awarded_by
       ORDER BY pt.created_at DESC LIMIT 300`
    );
    res.json({ transactions: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/award', async (req, res, next) => {
  try {
    const { user_id, points, category, reason } = req.body || {};
    const userId = Number(user_id);
    const pts = Number(points);
    if (!userId || !pts || !String(category || '').trim() || !String(reason || '').trim()) {
      return res.status(400).json({ error: 'Member, points, category, and reason are all required.' });
    }
    const id = await awardPoints(pool, userId, pts, category.trim(), reason.trim(), req.member.id);
    res.json({ ok: true, id });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/void', async (req, res, next) => {
  try {
    const ok = await voidPointTransaction(pool, Number(req.params.id));
    if (!ok) return res.status(409).json({ error: 'This transaction is already voided.' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
