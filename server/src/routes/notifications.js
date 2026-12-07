import { Router } from 'express';
import { pool } from '../db.js';
import { requireLogin } from '../middleware/auth.js';
import { visibleAnnouncements } from '../utils/kitc.js';

const router = Router();
router.use(requireLogin);

router.get('/summary', async (req, res, next) => {
  try {
    const member = req.member;

    // Announcements: unread if newest published_at is after the user's last-seen mark.
    const announcements = await visibleAnnouncements(pool, member.roles);
    const [[profileRow]] = await pool.query('SELECT last_announcements_seen_at FROM user_profiles WHERE user_id = ?', [member.id]);
    const lastSeen = profileRow?.last_announcements_seen_at ? new Date(profileRow.last_announcements_seen_at) : null;
    const unreadAnnouncements = announcements.filter((a) => !lastSeen || new Date(a.published_at) > lastSeen).length;

    res.json({ unread_announcements: unreadAnnouncements });
  } catch (err) {
    next(err);
  }
});

router.post('/announcements/seen', async (req, res, next) => {
  try {
    await pool.query('UPDATE user_profiles SET last_announcements_seen_at = NOW() WHERE user_id = ?', [req.member.id]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
