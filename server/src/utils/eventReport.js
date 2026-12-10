export async function eventReport(pool, eventId) {
  const [[event]] = await pool.query(
    `SELECT e.*, c.name AS category_name FROM events e LEFT JOIN event_categories c ON c.id = e.category_id WHERE e.id = ?`,
    [eventId]
  );
  if (!event) return null;

  const [[rsvpCounts]] = await pool.query(
    `SELECT
       SUM(status = 'going') AS going,
       SUM(status = 'pending') AS pending,
       SUM(status = 'waitlisted') AS waitlisted,
       SUM(status = 'rejected') AS rejected,
       SUM(status = 'cancelled') AS cancelled
     FROM event_rsvps WHERE event_id = ?`,
    [eventId]
  );
  const [[checkinCount]] = await pool.query('SELECT COUNT(*) AS n FROM event_checkins WHERE event_id = ?', [eventId]);
  const [[feedback]] = await pool.query(
    'SELECT COUNT(*) AS n, AVG(rating) AS avg_rating FROM event_feedback WHERE event_id = ?',
    [eventId]
  );
  // What members wrote, so the club can read it later and not only the score.
  const [feedbackRows] = await pool.query(
    `SELECT f.rating, f.comment, f.created_at, p.full_name, p.member_id
     FROM event_feedback f JOIN user_profiles p ON p.user_id = f.user_id
     WHERE f.event_id = ?
     ORDER BY f.created_at DESC LIMIT 200`,
    [eventId]
  );

  const going = Number(rsvpCounts.going) || 0;
  const checkins = Number(checkinCount.n) || 0;

  return {
    event,
    rsvps: {
      going,
      pending: Number(rsvpCounts.pending) || 0,
      waitlisted: Number(rsvpCounts.waitlisted) || 0,
      rejected: Number(rsvpCounts.rejected) || 0,
      cancelled: Number(rsvpCounts.cancelled) || 0,
    },
    attendance: {
      checked_in: checkins,
      attendance_rate: going > 0 ? Math.round((checkins / going) * 100) : null,
    },
    feedback: {
      count: Number(feedback.n) || 0,
      average_rating: feedback.avg_rating != null ? Math.round(Number(feedback.avg_rating) * 10) / 10 : null,
      responses: feedbackRows,
    },
  };
}
