import { Router } from 'express';
import { pool } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';

const router = Router();
router.use(requireLogin, requireRole(['admin']));

const LIST_TYPES = ['class', 'semester', 'section', 'skill'];

router.get('/:listType', async (req, res, next) => {
  try {
    if (!LIST_TYPES.includes(req.params.listType)) return res.status(400).json({ error: 'Invalid list type.' });
    const [rows] = await pool.query(
      'SELECT * FROM profile_options WHERE list_type = ? ORDER BY display_order, label',
      [req.params.listType]
    );
    res.json({ options: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/:listType', async (req, res, next) => {
  try {
    const listType = req.params.listType;
    if (!LIST_TYPES.includes(listType)) return res.status(400).json({ error: 'Invalid list type.' });
    const { label, display_order } = req.body || {};
    if (!String(label || '').trim()) return res.status(400).json({ error: 'Label is required.' });
    const [result] = await pool.query('INSERT INTO profile_options (list_type, label, display_order) VALUES (?, ?, ?)', [
      listType,
      label.trim(),
      Number(display_order || 0),
    ]);
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.put('/option/:id', async (req, res, next) => {
  try {
    const { label, display_order, is_active } = req.body || {};
    await pool.query('UPDATE profile_options SET label=?, display_order=?, is_active=? WHERE id=?', [
      label?.trim(),
      Number(display_order || 0),
      is_active === false ? 0 : 1,
      Number(req.params.id),
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/option/:id', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM profile_options WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
