import { Router } from 'express';
import { pool } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';

const router = Router();
router.use(requireLogin, requireRole(['admin', 'president', 'public_relations_head', 'co_public_relations_head']));

router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT * FROM announcements ORDER BY created_at DESC');
    res.json({ announcements: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { title, body, audience, is_pinned, published_at, expires_at } = req.body || {};
    if (!String(title || '').trim() || !String(body || '').trim()) {
      return res.status(400).json({ error: 'Title and body are required.' });
    }
    const [result] = await pool.query(
      `INSERT INTO announcements (title, body, audience, is_pinned, published_at, expires_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        title.trim(),
        body.trim(),
        ['all', 'members', 'officers'].includes(audience) ? audience : 'all',
        is_pinned ? 1 : 0,
        published_at || new Date(),
        expires_at || null,
        req.member.id,
      ]
    );
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { title, body, audience, is_pinned, published_at, expires_at } = req.body || {};
    await pool.query(
      `UPDATE announcements SET title=?, body=?, audience=?, is_pinned=?, published_at=?, expires_at=? WHERE id=?`,
      [
        title?.trim(),
        body?.trim(),
        audience,
        is_pinned ? 1 : 0,
        published_at || null,
        expires_at || null,
        Number(req.params.id),
      ]
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM announcements WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
