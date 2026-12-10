import { Router } from 'express';
import { pool, withTransaction } from '../db.js';
import { requireLogin, requirePermission } from '../middleware/auth.js';
import { generateCheckinToken } from '../utils/helpers.js';
import { eventRsvpCounts } from '../utils/kitc.js';
import { logAudit } from '../utils/audit.js';

const router = Router();
const QR_SECRET = process.env.QR_SECRET || 'dev-qr-secret';

router.get('/', requireLogin, async (req, res, next) => {
  try {
    const [events] = await pool.query(
      `SELECT e.*, c.name AS category_name FROM events e LEFT JOIN event_categories c ON c.id = e.category_id
       WHERE e.status IN ('published','cancelled') ORDER BY e.starts_at ASC`
    );
    const [myRsvps] = await pool.query('SELECT event_id, status, fee_status FROM event_rsvps WHERE user_id = ?', [req.member.id]);
    const myRsvpByEvent = {};
    for (const r of myRsvps) myRsvpByEvent[r.event_id] = r;

    const [checkins] = await pool.query('SELECT event_id FROM event_checkins WHERE user_id = ?', [req.member.id]);
    const checkedInEvents = new Set(checkins.map((c) => c.event_id));

    const [feedbackRows] = await pool.query(
      'SELECT event_id, rating, comment FROM event_feedback WHERE user_id = ?',
      [req.member.id]
    );
    const feedbackGiven = new Set(feedbackRows.map((f) => f.event_id));
    const myFeedbackByEvent = {};
    for (const f of feedbackRows) myFeedbackByEvent[f.event_id] = { rating: f.rating, comment: f.comment };

    const shaped = [];
    for (const ev of events) {
      const capacity = ev.capacity !== null ? Number(ev.capacity) : null;
      const counts = await eventRsvpCounts(pool, ev.id, capacity);
      const myRsvp = myRsvpByEvent[ev.id] || null;
      const checkedIn = checkedInEvents.has(ev.id);
      const registrationClosed = ev.registration_deadline ? new Date(ev.registration_deadline) < new Date() : false;
      shaped.push({
        ...ev,
        counts,
        my_status: myRsvp?.status || null,
        my_fee_status: myRsvp?.fee_status || null,
        checked_in: checkedIn,
        checkin_token: myRsvp?.status === 'going' && !checkedIn ? generateCheckinToken(ev.id, req.member.id, QR_SECRET) : null,
        registration_closed: registrationClosed,
        feedback_given: feedbackGiven.has(ev.id),
        my_feedback: myFeedbackByEvent[ev.id] || null,
        event_ended: new Date(ev.ends_at || ev.starts_at) < new Date(),
      });
    }

    res.json({ events: shaped });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/rsvp', requireLogin, async (req, res, next) => {
  try {
    const eventId = Number(req.params.id);
    const action = req.body?.action; // 'going' | 'cancel'
    const [rows] = await pool.query('SELECT * FROM events WHERE id = ?', [eventId]);
    const event = rows[0];
    if (!event || event.status !== 'published') return res.status(404).json({ error: 'Event not found.' });

    if (event.registration_deadline && new Date(event.registration_deadline) < new Date()) {
      return res.status(400).json({ error: 'Registration for this event has closed.' });
    }

    if (action === 'going') {
      await withTransaction(async (conn) => {
        await conn.query('SELECT id FROM events WHERE id = ? FOR UPDATE', [eventId]);
        // Events flagged requires_approval need the organizer to confirm
        // each registrant individually (see POST /admin/events/:id/rsvps/:userId/confirm)
        // rather than auto-confirming into 'going' — e.g. a
        // selective-admission workshop.
        let newStatus;
        if (event.requires_approval) {
          newStatus = 'pending';
        } else {
          const counts = await eventRsvpCounts(conn, eventId, event.capacity !== null ? Number(event.capacity) : null);
          newStatus = counts.full ? 'waitlisted' : 'going';
        }
        const feeStatus = event.fee_amount != null ? 'pending' : 'not_required';
        await conn.query(
          `INSERT INTO event_rsvps (event_id, user_id, status, fee_status) VALUES (?, ?, ?, ?)
           ON CONFLICT (event_id, user_id) DO UPDATE SET status = excluded.status, fee_status = excluded.fee_status, rsvp_at = CURRENT_TIMESTAMP`,
          [eventId, req.member.id, newStatus, feeStatus]
        );
      });
    } else if (action === 'cancel') {
      await withTransaction(async (conn) => {
        await conn.query('SELECT id FROM events WHERE id = ? FOR UPDATE', [eventId]);
        await conn.query("UPDATE event_rsvps SET status = 'cancelled' WHERE event_id = ? AND user_id = ?", [
          eventId,
          req.member.id,
        ]);
        const capacity = event.capacity !== null ? Number(event.capacity) : null;
        if (capacity !== null) {
          const counts = await eventRsvpCounts(conn, eventId, capacity);
          if (counts.going < capacity) {
            const [nextRows] = await conn.query(
              "SELECT id FROM event_rsvps WHERE event_id = ? AND status = 'waitlisted' ORDER BY rsvp_at ASC LIMIT 1",
              [eventId]
            );
            if (nextRows[0]) {
              await conn.query("UPDATE event_rsvps SET status = 'going' WHERE id = ?", [nextRows[0].id]);
            }
          }
        }
      });
    }

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/feedback', requireLogin, async (req, res, next) => {
  try {
    const eventId = Number(req.params.id);
    const rating = Number(req.body?.rating);
    if (!rating || rating < 1 || rating > 5) return res.status(400).json({ error: 'A rating from 1 to 5 is required.' });

    const [[rsvp]] = await pool.query("SELECT status FROM event_rsvps WHERE event_id = ? AND user_id = ? AND status = 'going'", [
      eventId,
      req.member.id,
    ]);
    if (!rsvp) return res.status(403).json({ error: 'Only members who attended this event can leave feedback.' });

    await pool.query(
      `INSERT INTO event_feedback (event_id, user_id, rating, comment) VALUES (?, ?, ?, ?)
       ON CONFLICT (event_id, user_id) DO UPDATE SET rating = excluded.rating, comment = excluded.comment`,
      [eventId, req.member.id, rating, req.body?.comment ? String(req.body.comment).trim().slice(0, 1000) : null]
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Confirm/reject a pending registration on a requires_approval event.
// Not under /admin — any of the event's normal manager roles can act
// on it (mirrors the roles allowed in routes/admin/events.js).
router.post('/:id/rsvps/:userId/confirm', requireLogin, requirePermission('events.manage'), async (req, res, next) => {
  try {
    const eventId = Number(req.params.id);
    const userId = Number(req.params.userId);
    const [[event]] = await pool.query('SELECT capacity FROM events WHERE id = ?', [eventId]);
    if (!event) return res.status(404).json({ error: 'Event not found.' });
    const counts = await eventRsvpCounts(pool, eventId, event.capacity !== null ? Number(event.capacity) : null);
    const newStatus = counts.full ? 'waitlisted' : 'going';
    await pool.query("UPDATE event_rsvps SET status = ? WHERE event_id = ? AND user_id = ? AND status = 'pending'", [
      newStatus,
      eventId,
      userId,
    ]);
    logAudit({ req, action: 'event.rsvp_confirm', entityType: 'event', entityId: eventId, details: { user_id: userId, status: newStatus } });
    res.json({ ok: true, status: newStatus });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/rsvps/:userId/reject', requireLogin, requirePermission('events.manage'), async (req, res, next) => {
  try {
    const eventId = Number(req.params.id);
    const userId = Number(req.params.userId);
    await pool.query("UPDATE event_rsvps SET status = 'rejected' WHERE event_id = ? AND user_id = ? AND status = 'pending'", [
      eventId,
      userId,
    ]);
    logAudit({ req, action: 'event.rsvp_reject', entityType: 'event', entityId: eventId, details: { user_id: userId } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
