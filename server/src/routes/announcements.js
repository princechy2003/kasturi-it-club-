import { Router } from 'express';
import { pool } from '../db.js';
import { requireLogin } from '../middleware/auth.js';
import { visibleAnnouncements } from '../utils/kitc.js';

const router = Router();

router.get('/', requireLogin, async (req, res, next) => {
  try {
    const rows = await visibleAnnouncements(pool, req.member.roles);
    res.json({ announcements: rows });
  } catch (err) {
    next(err);
  }
});

router.get('/suggestions', requireLogin, async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT * FROM suggestions WHERE user_id = ? ORDER BY created_at DESC', [req.member.id]);
    res.json({ suggestions: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/suggestions', requireLogin, async (req, res, next) => {
  try {
    const subject = String(req.body?.subject || '').trim();
    const message = String(req.body?.message || '').trim();
    if (!subject || !message) {
      return res.status(400).json({ error: 'Please fill in both the subject and your suggestion.' });
    }
    await pool.query('INSERT INTO suggestions (user_id, subject, message) VALUES (?, ?, ?)', [req.member.id, subject, message]);
    res.json({ ok: true, message: 'Thanks — your suggestion has been sent to the club admins.' });
  } catch (err) {
    next(err);
  }
});

export default router;
