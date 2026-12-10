import { Router } from 'express';
import { pool } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';

const router = Router();
router.use(requireLogin, requireRole(['admin', 'president']));

router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT * FROM club_settings WHERE id = 1');
    res.json({ settings: rows[0] || null });
  } catch (err) {
    next(err);
  }
});

router.put('/', async (req, res, next) => {
  try {
    const { club_name, tagline, college_name, primary_color, core_meeting_link, core_meeting_schedule, max_co_leaders } =
      req.body || {};
    await pool.query(
      `INSERT INTO club_settings (id, club_name, tagline, college_name, primary_color, core_meeting_link, core_meeting_schedule, max_co_leaders)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET club_name=excluded.club_name, tagline=excluded.tagline, college_name=excluded.college_name,
         primary_color=excluded.primary_color, core_meeting_link=excluded.core_meeting_link, core_meeting_schedule=excluded.core_meeting_schedule,
         max_co_leaders=excluded.max_co_leaders`,
      [
        club_name || 'IT Club Platform',
        tagline || null,
        college_name || null,
        primary_color || null,
        core_meeting_link || null,
        core_meeting_schedule || null,
        Number(max_co_leaders) > 0 ? Number(max_co_leaders) : 2,
      ]
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
