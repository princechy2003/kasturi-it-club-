import { Router } from 'express';
import { pool } from '../db.js';
import { requireLogin } from '../middleware/auth.js';
import { isEvaluator } from '../utils/helpers.js';
import { memberTotalPoints, currentRank } from '../utils/kitc.js';

const router = Router();

router.get('/', requireLogin, async (req, res, next) => {
  try {
    const member = req.member;
    const evaluator = isEvaluator(member.roles);

    const kitcTotalPoints = await memberTotalPoints(pool, member.id);
    const kitcCurrentRank = await currentRank(pool, member.id);

    let subgroupRow = null;
    if (member.subgroup_id) {
      const [rows] = await pool.query('SELECT name FROM subgroups WHERE id = ?', [member.subgroup_id]);
      subgroupRow = rows[0] || null;
    }

    const [[{ badgeCount }]] = await pool.query(
      'SELECT COUNT(*) AS badgeCount FROM member_badges WHERE user_id = ?',
      [member.id]
    );

    const [openElections] = await pool.query(
      `SELECT e.id, e.title, e.type, COALESCE(ev.has_voted, 0) AS has_voted
       FROM elections e LEFT JOIN election_voters ev ON ev.election_id = e.id AND ev.user_id = ?
       WHERE e.status = 'open' ORDER BY e.opens_at DESC`,
      [member.id]
    );

    const [openSurveys] = await pool.query(
      `SELECT s.id, s.title, s.description FROM surveys s
       WHERE s.status = 'open'
         AND NOT EXISTS (SELECT 1 FROM survey_responses sr WHERE sr.survey_id = s.id AND sr.user_id = ?)
       ORDER BY s.created_at DESC`,
      [member.id]
    );

    let evalCountsByElection = {};
    if (evaluator) {
      const [rows] = await pool.query(
        `SELECT election_id, COUNT(*) AS assigned, SUM(status = 'completed') AS completed
         FROM evaluation_assignments WHERE evaluator_id = ? GROUP BY election_id`,
        [member.id]
      );
      for (const r of rows) {
        evalCountsByElection[r.election_id] = { assigned: Number(r.assigned), completed: Number(r.completed) };
      }
    }

    const [[{ upcomingCount }]] = await pool.query(
      "SELECT COUNT(*) AS upcomingCount FROM events WHERE status = 'published' AND starts_at >= NOW()"
    );
    const [nextEventRows] = await pool.query(
      `SELECT title, starts_at, location, is_online FROM events
       WHERE status = 'published' AND starts_at >= NOW() ORDER BY starts_at ASC LIMIT 1`
    );
    const [[{ candidacyOpenCount }]] = await pool.query(
      'SELECT COUNT(*) AS candidacyOpenCount FROM elections WHERE candidacy_open = 1'
    );
    const [pinnedRows] = await pool.query(
      `SELECT * FROM announcements
       WHERE is_pinned = 1 AND published_at IS NOT NULL AND published_at <= NOW()
         AND (expires_at IS NULL OR expires_at > NOW())
       ORDER BY published_at DESC LIMIT 1`
    );

    res.json({
      is_evaluator: evaluator,
      points: kitcTotalPoints,
      rank: kitcCurrentRank,
      badge_count: Number(badgeCount),
      subgroup: subgroupRow,
      open_elections: openElections,
      open_surveys: openSurveys,
      eval_counts_by_election: evalCountsByElection,
      upcoming_event_count: Number(upcomingCount),
      next_event: nextEventRows[0] || null,
      candidacy_open_count: Number(candidacyOpenCount),
      pinned_announcement: pinnedRows[0] || null,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
