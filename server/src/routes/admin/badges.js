import { Router } from 'express';
import { pool } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';

const router = Router();
router.use(requireLogin, requireRole(['admin']));

router.get('/', async (req, res, next) => {
  try {
    const [badges] = await pool.query('SELECT * FROM badges ORDER BY category, name');
    res.json({ badges });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { name, description, category, icon, requirement } = req.body || {};
    if (!String(name || '').trim()) return res.status(400).json({ error: 'Name is required.' });
    const [result] = await pool.query(
      'INSERT INTO badges (name, description, category, icon, requirement) VALUES (?, ?, ?, ?, ?)',
      [name.trim(), description || null, category || null, icon || null, requirement || null]
    );
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { name, description, category, icon, requirement, status } = req.body || {};
    await pool.query('UPDATE badges SET name=?, description=?, category=?, icon=?, requirement=?, status=? WHERE id=?', [
      name?.trim(),
      description || null,
      category || null,
      icon || null,
      requirement || null,
      ['active', 'inactive'].includes(status) ? status : 'active',
      Number(req.params.id),
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM badges WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/award', async (req, res, next) => {
  try {
    const badgeId = Number(req.params.id);
    const userId = Number(req.body?.user_id);
    const reason = req.body?.reason || null;
    if (!userId) return res.status(400).json({ error: 'user_id is required.' });
    await pool.query(
      `INSERT INTO member_badges (user_id, badge_id, awarded_by, reason) VALUES (?, ?, ?, ?)
       ON CONFLICT (user_id, badge_id) DO UPDATE SET reason = excluded.reason`,
      [userId, badgeId, req.member.id, reason]
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id/award/:userId', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM member_badges WHERE badge_id = ? AND user_id = ?', [
      Number(req.params.id),
      Number(req.params.userId),
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
