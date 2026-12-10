import { Router } from 'express';
import { pool } from '../db.js';
import { requireLogin, requireRole } from '../middleware/auth.js';

const router = Router();

// Public — must be readable before someone has an account.
router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT content, version, updated_at FROM code_of_conduct WHERE id = 1');
    res.json({ code_of_conduct: rows[0] || null });
  } catch (err) {
    next(err);
  }
});

router.put('/', requireLogin, requireRole(['admin', 'president']), async (req, res, next) => {
  try {
    const content = String(req.body?.content || '').trim();
    if (!content) return res.status(400).json({ error: 'Content is required.' });
    await pool.query(
      `INSERT INTO code_of_conduct (id, content, version, updated_by) VALUES (1, ?, 1, ?)
       ON CONFLICT (id) DO UPDATE SET content = excluded.content, version = version + 1, updated_by = excluded.updated_by`,
      [content, req.member.id]
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
