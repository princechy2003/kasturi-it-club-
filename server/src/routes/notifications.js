import { Router } from 'express';
import { pool } from '../db.js';
import { requireLogin, invalidateMemberCache } from '../middleware/auth.js';


const router = Router();
router.use(requireLogin);

router.get('/summary', async (req, res, next) => {
  try {
    const member = req.member;

    // Announcements: unread if published after the user's last-seen mark.
    // This counts in the database instead of fetching every announcement
    // and filtering in JavaScript. The badge is polled, so the old way
    // grew slower with every notice the club ever posted.
    const audiences = ['all', 'members'];
    if (member.roles.some((r) => r === 'admin' || r === 'officer')) audiences.push('officers');
    const placeholders = audiences.map(() => '?').join(',');

    const [[countRow]] = await pool.query(
      `SELECT COUNT(*) AS unread FROM announcements
       WHERE published_at IS NOT NULL AND published_at <= CURRENT_TIMESTAMP
         AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
         AND audience IN (${placeholders})
         AND (? IS NULL OR published_at > ?)`,
      [...audiences, member.last_announcements_seen_at || null, member.last_announcements_seen_at || null]
    );

    res.json({ unread_announcements: Number(countRow?.unread || 0) });
  } catch (err) {
    next(err);
  }
});

router.post('/announcements/seen', async (req, res, next) => {
  try {
    await pool.query('UPDATE user_profiles SET last_announcements_seen_at = CURRENT_TIMESTAMP WHERE user_id = ?', [req.member.id]);
    // The cached member row carries the old mark, so drop it or the badge
    // would stay lit for up to 30 seconds after the member read the page.
    invalidateMemberCache(req.member.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
