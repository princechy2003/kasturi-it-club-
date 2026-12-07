import { Router } from 'express';
import { pool } from '../db.js';
import { requireLogin } from '../middleware/auth.js';
import {
  SKILL_LEVELS,
  skillList,
  memberSkills,
  setMemberSkill,
  removeMemberSkill,
  subgroupFind,
  subgroupMembers,
  memberTotalPoints,
  memberPointHistory,
  rankList,
  currentRank,
  nextRank,
  memberRankHistory,
  badgeList,
  memberBadges,
} from '../utils/kitc.js';
import { syncMembershipStatus } from '../utils/membership.js';

const router = Router();

// ---- Skills ----
router.get('/skills', requireLogin, async (req, res, next) => {
  try {
    const mySkills = await memberSkills(pool, req.member.id);
    const myIds = new Set(mySkills.map((s) => s.skill_id));
    const all = await skillList(pool);
    const available = all.filter((s) => !myIds.has(s.id));
    res.json({ my_skills: mySkills, available, levels: SKILL_LEVELS });
  } catch (err) {
    next(err);
  }
});

router.post('/skills', requireLogin, async (req, res, next) => {
  try {
    const { skill_id, level, is_primary } = req.body || {};
    const skillId = Number(skill_id || 0);
    if (!skillId || !SKILL_LEVELS.includes(level)) {
      return res.status(400).json({ error: 'Please choose a skill and a level.' });
    }
    await setMemberSkill(pool, req.member.id, skillId, level, !!is_primary);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/skills/:skillId', requireLogin, async (req, res, next) => {
  try {
    await removeMemberSkill(pool, req.member.id, Number(req.params.skillId));
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Subgroup ----
router.get('/subgroup', requireLogin, async (req, res, next) => {
  try {
    if (!req.member.subgroup_id) return res.json({ subgroup: null, roster: [] });
    const subgroup = await subgroupFind(pool, req.member.subgroup_id);
    const roster = subgroup ? await subgroupMembers(pool, req.member.subgroup_id) : [];
    res.json({
      subgroup,
      roster,
      is_my_group_leader: subgroup && subgroup.leader_user_id === req.member.id,
      is_my_group_assistant: subgroup && subgroup.assistant_leader_id === req.member.id,
    });
  } catch (err) {
    next(err);
  }
});

// Group leaders/assistant leaders can set their own group's meeting link
// and schedule without needing full admin access.
router.put('/subgroup/meeting', requireLogin, async (req, res, next) => {
  try {
    if (!req.member.subgroup_id) return res.status(400).json({ error: 'You are not in a subgroup.' });
    const [rows] = await pool.query('SELECT leader_user_id, assistant_leader_id FROM subgroups WHERE id = ?', [
      req.member.subgroup_id,
    ]);
    const sg = rows[0];
    const isLeader = sg && (sg.leader_user_id === req.member.id || sg.assistant_leader_id === req.member.id);
    if (!isLeader && !req.member.roles.includes('admin')) {
      return res.status(403).json({ error: 'Only your group leader can update meeting details.' });
    }
    const { meeting_link, meeting_schedule } = req.body || {};
    await pool.query('UPDATE subgroups SET meeting_link = ?, meeting_schedule = ? WHERE id = ?', [
      meeting_link || null,
      meeting_schedule || null,
      req.member.subgroup_id,
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Points ----
router.get('/points', requireLogin, async (req, res, next) => {
  try {
    const total = await memberTotalPoints(pool, req.member.id);
    const history = await memberPointHistory(pool, req.member.id);
    res.json({ total, history });
  } catch (err) {
    next(err);
  }
});

// ---- Rank ----
router.get('/rank', requireLogin, async (req, res, next) => {
  try {
    const total = await memberTotalPoints(pool, req.member.id);
    const current = await currentRank(pool, req.member.id);
    const next_ = await nextRank(pool, current ? current.level : 0);
    const history = await memberRankHistory(pool, req.member.id);

    let progressPct = 0;
    if (next_) {
      const floor = current ? Number(current.min_points) : 0;
      const span = Math.max(1, Number(next_.min_points) - floor);
      progressPct = Math.max(0, Math.min(100, Math.round(((total - floor) / span) * 100)));
    }

    res.json({ total, current_rank: current, next_rank: next_, progress_pct: progressPct, history, all_ranks: await rankList(pool) });
  } catch (err) {
    next(err);
  }
});

// ---- Badges ----
router.get('/badges', requireLogin, async (req, res, next) => {
  try {
    const mine = await memberBadges(pool, req.member.id);
    const catalog = await badgeList(pool);
    res.json({ my_badges: mine, catalog });
  } catch (err) {
    next(err);
  }
});

// ---- Membership (Phase 2) ----
router.get('/membership', requireLogin, async (req, res, next) => {
  try {
    // Recompute on read (cheap — one row) so a member never sees a stale
    // "active" badge past their grace period, without needing a cron job.
    await syncMembershipStatus(pool, req.member.id);
    const [[profile]] = await pool.query(
      `SELECT p.membership_type_id, p.membership_start_date, p.membership_expiry_date, p.membership_status,
              mt.name AS type_name, mt.cadence, mt.grace_period_days, mt.renewal_fee_amount
       FROM user_profiles p LEFT JOIN membership_types mt ON mt.id = p.membership_type_id
       WHERE p.user_id = ?`,
      [req.member.id]
    );
    const [history] = await pool.query(
      `SELECT mr.id, mr.period_start, mr.period_end, mr.note, mr.created_at, mt.name AS type_name,
              mf.status AS fee_status, mf.amount AS fee_amount
       FROM membership_renewals mr
       JOIN membership_types mt ON mt.id = mr.membership_type_id
       LEFT JOIN member_fees mf ON mf.id = mr.fee_id
       WHERE mr.user_id = ? ORDER BY mr.period_start DESC`,
      [req.member.id]
    );
    res.json({ membership: profile, history });
  } catch (err) {
    next(err);
  }
});

export default router;
