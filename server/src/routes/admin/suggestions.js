import { Router } from 'express';
import { pool } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';

const router = Router();
router.use(requireLogin, requireRole(['admin', 'secretary', 'co_secretary', 'president']));

router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT s.*, p.full_name, p.member_id FROM suggestions s LEFT JOIN user_profiles p ON p.user_id = s.user_id
       ORDER BY (s.status = 'new') DESC, s.created_at DESC`
    );
    res.json({ suggestions: rows });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { status, admin_response } = req.body || {};
    if (!['new', 'reviewed', 'resolved', 'dismissed'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status.' });
    }
    await pool.query(
      `UPDATE suggestions SET status=?, admin_response=?, responded_by=?, responded_at=CURRENT_TIMESTAMP WHERE id=?`,
      [status, admin_response || null, req.member.id, Number(req.params.id)]
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
