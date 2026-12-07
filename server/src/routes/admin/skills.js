import { Router } from 'express';
import { pool } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';

const router = Router();
router.use(requireLogin, requireRole(['admin']));

router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT s.*, (SELECT COUNT(*) FROM member_skills ms WHERE ms.skill_id = s.id) AS member_count
       FROM skills s ORDER BY s.name`
    );
    res.json({ skills: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { name, description } = req.body || {};
    if (!String(name || '').trim()) return res.status(400).json({ error: 'Name is required.' });
    const [result] = await pool.query('INSERT INTO skills (name, description) VALUES (?, ?)', [
      name.trim(),
      description || null,
    ]);
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { name, description, status } = req.body || {};
    await pool.query('UPDATE skills SET name=?, description=?, status=? WHERE id=?', [
      name?.trim(),
      description || null,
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
    await pool.query('DELETE FROM skills WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
