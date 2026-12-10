import { Router } from 'express';
import { pool } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';

const router = Router();
router.use(requireLogin, requireRole(['admin', 'president', 'vice_president', 'co_vice_president']));

router.get('/', async (req, res, next) => {
  try {
    const [[{ pendingMembers }]] = await pool.query("SELECT COUNT(*) AS pendingMembers FROM users WHERE status = 'pending'");
    const [[{ activeMembers }]] = await pool.query("SELECT COUNT(*) AS activeMembers FROM users WHERE status = 'active'");
    const [[{ openElections }]] = await pool.query("SELECT COUNT(*) AS openElections FROM elections WHERE status = 'open'");
    const [[{ pendingCandidates }]] = await pool.query(
      "SELECT COUNT(*) AS pendingCandidates FROM candidates WHERE application_status = 'self_pending'"
    );
    const [[{ upcomingEvents }]] = await pool.query(
      "SELECT COUNT(*) AS upcomingEvents FROM events WHERE status = 'published' AND starts_at >= CURRENT_TIMESTAMP"
    );
    const [[{ newSuggestions }]] = await pool.query("SELECT COUNT(*) AS newSuggestions FROM suggestions WHERE status = 'new'");
    const [[{ pendingRanks }]] = await pool.query("SELECT COUNT(*) AS pendingRanks FROM member_ranks WHERE status = 'eligible'");
    const [[{ pendingFees }]] = await pool.query("SELECT COALESCE(SUM(amount),0) AS pendingFees FROM member_fees WHERE status = 'pending'");

    const [recentMembers] = await pool.query(
      `SELECT u.id, u.status, u.created_at, p.full_name, p.member_id FROM users u JOIN user_profiles p ON p.user_id = u.id
       ORDER BY u.created_at DESC LIMIT 5`
    );

    res.json({
      pending_members: Number(pendingMembers),
      active_members: Number(activeMembers),
      open_elections: Number(openElections),
      pending_candidates: Number(pendingCandidates),
      upcoming_events: Number(upcomingEvents),
      new_suggestions: Number(newSuggestions),
      pending_ranks: Number(pendingRanks),
      pending_fees_amount: Number(pendingFees),
      recent_members: recentMembers,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
