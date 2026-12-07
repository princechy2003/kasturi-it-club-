import { Router } from 'express';
import { pool } from '../db.js';

const router = Router();

// Public on purpose: club name/tagline/brand color are shown on the
// public login screen (before anyone is authenticated), so this can't
// sit behind requireLogin the way /api/admin/settings does. Only the
// handful of genuinely public branding fields are exposed here — never
// the full club_settings row (which also isn't sensitive, but there's
// no reason to widen the surface).
router.get('/public', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT club_name, tagline, primary_color FROM club_settings WHERE id = 1'
    );
    const s = rows[0] || {};
    res.json({
      club_name: s.club_name || 'IT Core',
      tagline: s.tagline || null,
      primary_color: s.primary_color || null,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
