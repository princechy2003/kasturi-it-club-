import { Router } from 'express';
import { pool } from '../db.js';
import {
  isPreviewUnlocked,
  normalizePreviewCode,
  previewCookieValue,
  PREVIEW_COOKIE,
} from '../middleware/maintenance.js';

const router = Router();

// Public on purpose: club name/tagline/brand color are shown on the
// public login screen (before anyone is authenticated), so this can't
// sit behind requireLogin the way /api/admin/settings does. Only the
// handful of genuinely public branding fields are exposed here — never
// the full club_settings row, and never the preview code itself.
router.get('/public', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT club_name, tagline, primary_color, maintenance_mode, maintenance_title, maintenance_message, preview_code
       FROM club_settings WHERE id = 1`
    );
    const s = rows[0] || {};
    res.json({
      club_name: s.club_name || 'IT Core',
      tagline: s.tagline || null,
      primary_color: s.primary_color || null,
      maintenance: {
        mode: Number(s.maintenance_mode) === 1,
        title: s.maintenance_title || null,
        message: s.maintenance_message || null,
        preview_enabled: !!normalizePreviewCode(s.preview_code),
        preview_active: isPreviewUnlocked(req, s.preview_code),
      },
    });
  } catch (err) {
    next(err);
  }
});

// Unlock preview mode with the preview code. The check ignores letter case
// on both sides, so a code saved in lowercase still works when typed in caps.
router.post('/preview', async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT preview_code FROM club_settings WHERE id = 1');
    const stored = rows[0]?.preview_code;
    if (!normalizePreviewCode(stored)) {
      return res.status(400).json({ error: 'Preview mode is not set up.' });
    }
    const input = normalizePreviewCode(req.body?.code);
    if (!input) return res.status(400).json({ error: 'Enter the preview code.' });
    if (input !== normalizePreviewCode(stored)) {
      return res.status(401).json({ error: 'That preview code is not correct.' });
    }
    res.cookie(PREVIEW_COOKIE, previewCookieValue(stored), {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });
    res.json({ ok: true, preview_active: true });
  } catch (err) {
    next(err);
  }
});

export default router;
