import { Router } from 'express';
import crypto from 'crypto';
import { pool, withTransaction } from '../db.js';
import { requireLogin } from '../middleware/auth.js';
import { isEvaluator, memberMeetsPositionEligibility, eligibilitySummary } from '../utils/helpers.js';

const router = Router();

async function electionPositions(conn, electionId) {
  const [rows] = await conn.query(
    'SELECT * FROM election_positions WHERE election_id = ? ORDER BY display_order, name',
    [electionId]
  );
  return rows;
}

async function candidateStatementsBulk(conn, candidateIds) {
  if (!candidateIds.length) return {};
  const placeholders = candidateIds.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT * FROM candidate_statements WHERE candidate_id IN (${placeholders}) ORDER BY candidate_id, display_order, id`,
    candidateIds
  );
  const byCandidate = {};
  for (const row of rows) {
    (byCandidate[row.candidate_id] ||= []).push(row);
  }
  return byCandidate;
}

// List elections visible to members (open + closed), with vote status + evaluator assignment counts.
router.get('/', requireLogin, async (req, res, next) => {
  try {
    const member = req.member;
    const evaluator = isEvaluator(member.roles);

    const [elections] = await pool.query(
      `SELECT e.*,
              (SELECT COUNT(*) FROM candidates c WHERE c.election_id = e.id AND c.is_active = 1) AS candidate_count
       FROM elections e WHERE e.status IN ('open','closed')
       ORDER BY e.status = 'open' DESC, e.opens_at DESC`
    );

    const [votedRows] = await pool.query(
      'SELECT election_id, has_voted FROM election_voters WHERE user_id = ?',
      [member.id]
    );
    const votedMap = {};
    for (const r of votedRows) votedMap[r.election_id] = Number(r.has_voted);

    let evalCounts = {};
    if (evaluator) {
      const [rows] = await pool.query(
        `SELECT election_id, COUNT(*) AS assigned, SUM(status = 'completed') AS completed
         FROM evaluation_assignments WHERE evaluator_id = ? GROUP BY election_id`,
        [member.id]
      );
      for (const r of rows) evalCounts[r.election_id] = { assigned: Number(r.assigned), completed: Number(r.completed) };
    }

    const shaped = elections.map((e) => ({
      ...e,
      has_voted: votedMap[e.id] === 1,
      eval_counts: evalCounts[e.id] || null,
    }));

    res.json({ elections: shaped, is_evaluator: evaluator });
  } catch (err) {
    next(err);
  }
});

// Elections currently open to self-filed candidacy.
router.get('/candidacy-open', requireLogin, async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT * FROM elections WHERE candidacy_open = 1 ORDER BY created_at DESC');
    res.json({ elections: rows });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/candidacy', requireLogin, async (req, res, next) => {
  try {
    const electionId = Number(req.params.id);
    const [electionRows] = await pool.query(
      'SELECT * FROM elections WHERE id = ? AND candidacy_open = 1',
      [electionId]
    );
    const election = electionRows[0];
    if (!election) return res.status(404).json({ error: 'Candidacy is not open for this election.' });

    const positions = await electionPositions(pool, electionId);
    const [myAppRows] = await pool.query(
      'SELECT * FROM candidates WHERE election_id = ? AND submitted_by = ?',
      [electionId, req.member.id]
    );
    const myApplications = {};
    for (const row of myAppRows) myApplications[row.position_id] = row;

    const positionsWithEligibility = positions.map((p) => ({
      ...p,
      eligible: memberMeetsPositionEligibility(req.member.academic_level, p.eligible_academic_levels),
      eligibility_summary: eligibilitySummary(p.eligible_academic_levels),
      already_applied: !!myApplications[p.id],
      my_application: myApplications[p.id] || null,
    }));

    res.json({ election, positions: positionsWithEligibility });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/candidacy', requireLogin, async (req, res, next) => {
  try {
    const electionId = Number(req.params.id);
    const positionId = Number(req.body?.position_id || 0);
    const bio = String(req.body?.bio || '').trim();

    const [electionRows] = await pool.query('SELECT * FROM elections WHERE id = ? AND candidacy_open = 1', [electionId]);
    if (!electionRows[0]) return res.status(404).json({ error: 'Candidacy is not open for this election.' });

    const positions = await electionPositions(pool, electionId);
    const position = positions.find((p) => p.id === positionId);
    if (!position) return res.status(400).json({ error: 'Please choose a valid position.' });

    const [existing] = await pool.query(
      'SELECT id FROM candidates WHERE election_id = ? AND position_id = ? AND submitted_by = ?',
      [electionId, positionId, req.member.id]
    );
    if (existing.length) return res.status(409).json({ error: 'You have already applied for this position.' });

    if (!memberMeetsPositionEligibility(req.member.academic_level, position.eligible_academic_levels)) {
      return res.status(403).json({
        error: `You are not eligible for ${position.name}. This position is restricted to: ${eligibilitySummary(position.eligible_academic_levels)}.`,
      });
    }
    if (!bio) return res.status(400).json({ error: "Please write a short statement about why you're running." });

    const [result] = await pool.query(
      `INSERT INTO candidates (election_id, position_id, candidate_name, photo_path, bio, is_active, application_status, submitted_by)
       VALUES (?, ?, ?, ?, ?, 0, 'self_pending', ?)`,
      [electionId, positionId, req.member.full_name, req.member.photo_path, bio, req.member.id]
    );

    res.json({ ok: true, id: result.insertId, message: `Application submitted for ${position.name}. An admin will review it.` });
  } catch (err) {
    next(err);
  }
});

// Ballot for one open election: positions + candidates + this member's voter row (created lazily).
router.get('/:id/ballot', requireLogin, async (req, res, next) => {
  try {
    const electionId = Number(req.params.id);
    const [electionRows] = await pool.query("SELECT * FROM elections WHERE id = ? AND status = 'open'", [electionId]);
    const election = electionRows[0];
    if (!election) return res.status(404).json({ error: 'This election is not currently open.' });

    let [evRows] = await pool.query('SELECT * FROM election_voters WHERE election_id = ? AND user_id = ?', [
      electionId,
      req.member.id,
    ]);
    let ev = evRows[0];
    if (!ev) {
      await pool.query('INSERT INTO election_voters (election_id, user_id) VALUES (?, ?)', [electionId, req.member.id]);
      ev = { has_voted: 0, eligible: 1 };
    }
    if (!ev.eligible) return res.status(403).json({ error: 'You are not eligible to vote in this election.' });
    if (Number(ev.has_voted) === 1) {
      return res.json({ election, already_voted: true });
    }

    const positions = await electionPositions(pool, electionId);
    const [allCandidatesRaw] = await pool.query(
      `SELECT id, position_id, candidate_name, photo_path, bio, submitted_by
       FROM candidates WHERE election_id = ? AND is_active = 1 ORDER BY position_id, candidate_name`,
      [electionId]
    );

    const allowSelfVote = Number(election.allow_self_vote ?? 1) === 1;
    const selfPositions = {};
    let allCandidates = allCandidatesRaw;
    if (!allowSelfVote) {
      for (const c of allCandidatesRaw) {
        if (Number(c.submitted_by || 0) === req.member.id) selfPositions[c.position_id] = true;
      }
      allCandidates = allCandidatesRaw.filter((c) => Number(c.submitted_by || 0) !== req.member.id);
    }

    const statementsByCandidate = await candidateStatementsBulk(
      pool,
      allCandidates.map((c) => c.id)
    );

    const byPosition = {};
    for (const p of positions) byPosition[p.id] = [];
    for (const c of allCandidates) {
      byPosition[c.position_id]?.push({ ...c, statements: statementsByCandidate[c.id] || [] });
    }

    res.json({
      election,
      already_voted: false,
      require_all_positions: Number(election.require_all_positions) === 1,
      allow_self_vote: allowSelfVote,
      positions: positions.map((p) => ({
        ...p,
        is_self_position: !!selfPositions[p.id],
        candidates: byPosition[p.id] || [],
      })),
    });
  } catch (err) {
    next(err);
  }
});

// Submit a vote — anonymous ballot transaction, mirroring submit-vote.php exactly.
router.post('/:id/vote', requireLogin, async (req, res, next) => {
  const electionId = Number(req.params.id);
  const memberId = req.member.id;
  const selections = req.body?.selections || {}; // { position_id: candidate_id | null }

  try {
    const [electionRow] = await pool.query(
      'SELECT require_all_positions, allow_self_vote FROM elections WHERE id = ?',
      [electionId]
    );
    if (!electionRow[0]) return res.status(404).json({ error: 'Election not found.' });
    const requireAllPositions = Number(electionRow[0].require_all_positions ?? 1) === 1;
    const allowSelfVoteOuter = Number(electionRow[0].allow_self_vote ?? 1) === 1;

    const positions = await electionPositions(pool, electionId);
    if (!positions.length) return res.status(400).json({ error: 'This election has no positions.' });

    let selfPositions = {};
    if (!allowSelfVoteOuter) {
      const [candRows] = await pool.query(
        'SELECT position_id FROM candidates WHERE election_id = ? AND submitted_by = ? AND is_active = 1',
        [electionId, memberId]
      );
      for (const r of candRows) selfPositions[r.position_id] = true;
    }

    const submitted = {};
    for (const p of positions) {
      const val = selections[p.id];
      if (val === null || val === undefined || val === '') {
        const isSelfPosition = !!selfPositions[p.id];
        if (requireAllPositions && !isSelfPosition) {
          return res.status(400).json({ error: 'Please make a selection for every position before submitting.' });
        }
        continue;
      }
      if (!/^\d+$/.test(String(val))) {
        return res.status(400).json({ error: 'One or more selections are invalid.' });
      }
      submitted[p.id] = Number(val);
    }

    if (!requireAllPositions && Object.keys(submitted).length === 0) {
      const allSelf = positions.every((p) => !!selfPositions[p.id]);
      if (!allSelf) {
        return res.status(400).json({ error: 'Please select at least one candidate before submitting.' });
      }
    }

    await withTransaction(async (conn) => {
      const [lockRows] = await conn.query(
        'SELECT * FROM election_voters WHERE election_id = ? AND user_id = ? FOR UPDATE',
        [electionId, memberId]
      );
      const lockedVoter = lockRows[0];
      if (!lockedVoter || Number(lockedVoter.eligible) === 0) {
        throw Object.assign(new Error('You are not eligible to vote in this election.'), { status: 403 });
      }
      if (Number(lockedVoter.has_voted) === 1) {
        throw Object.assign(new Error('ALREADY_VOTED'), { status: 409 });
      }

      const [electionRows2] = await conn.query("SELECT * FROM elections WHERE id = ? AND status = 'open' FOR UPDATE", [
        electionId,
      ]);
      const election = electionRows2[0];
      if (!election) {
        throw Object.assign(new Error('This election is not currently open.'), { status: 400 });
      }

      const allowSelfVote = Number(election.allow_self_vote ?? 1) === 1;
      if (!allowSelfVote) {
        const candIds = Object.values(submitted);
        if (candIds.length) {
          const placeholders = candIds.map(() => '?').join(',');
          const [selfCheck] = await conn.query(
            `SELECT id FROM candidates WHERE id IN (${placeholders}) AND submitted_by = ?`,
            [...candIds, memberId]
          );
          if (selfCheck.length) {
            throw Object.assign(new Error('You cannot vote for yourself in this election.'), { status: 400 });
          }
        }
      }

      const verified = {};
      for (const [positionId, candidateId] of Object.entries(submitted)) {
        const [checkRows] = await conn.query(
          'SELECT id FROM candidates WHERE id = ? AND election_id = ? AND position_id = ? AND is_active = 1',
          [candidateId, electionId, positionId]
        );
        if (!checkRows.length) {
          throw Object.assign(new Error('One or more selections are invalid.'), { status: 400 });
        }
        verified[positionId] = candidateId;
      }

      const ballotToken = crypto.randomBytes(32).toString('hex');
      const [ballotResult] = await conn.query('INSERT INTO ballots (election_id, ballot_token) VALUES (?, ?)', [
        electionId,
        ballotToken,
      ]);
      const ballotId = ballotResult.insertId;

      for (const [positionId, candidateId] of Object.entries(verified)) {
        await conn.query('INSERT INTO votes (ballot_id, position_id, candidate_id) VALUES (?, ?, ?)', [
          ballotId,
          positionId,
          candidateId,
        ]);
      }

      await conn.query('UPDATE election_voters SET has_voted = 1, voted_at = NOW() WHERE election_id = ? AND user_id = ?', [
        electionId,
        memberId,
      ]);
    });

    res.json({ ok: true });
  } catch (err) {
    if (err.message === 'ALREADY_VOTED') {
      return res.json({ ok: true, already_voted: true });
    }
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

export default router;
