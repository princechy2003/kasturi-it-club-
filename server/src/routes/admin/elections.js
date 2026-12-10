import { Router } from 'express';
import crypto from 'crypto';
import { pool } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';
import { logAudit } from '../../utils/audit.js';

const router = Router();
router.use(requireLogin, requireRole(['admin']));

// ---- Elections ----

router.get('/', async (req, res, next) => {
  try {
    const [elections] = await pool.query(
      `SELECT e.*, (SELECT COUNT(*) FROM election_positions p WHERE p.election_id = e.id) AS position_count,
              (SELECT COUNT(*) FROM candidates c WHERE c.election_id = e.id) AS candidate_count,
              (SELECT COUNT(*) FROM election_voters v WHERE v.election_id = e.id AND v.has_voted = 1) AS votes_cast
       FROM elections e ORDER BY e.created_at DESC`
    );
    res.json({ elections });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { title, type, opens_at, closes_at, results_visible_at, candidacy_open, require_all_positions, allow_self_vote } =
      req.body || {};
    if (!String(title || '').trim()) return res.status(400).json({ error: 'Title is required.' });
    const [result] = await pool.query(
      `INSERT INTO elections (uuid, title, type, opens_at, closes_at, results_visible_at, candidacy_open, require_all_positions, allow_self_vote, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        title.trim(),
        ['club_election', 'teacher_vote', 'custom'].includes(type) ? type : 'club_election',
        opens_at || null,
        closes_at || null,
        results_visible_at || null,
        candidacy_open ? 1 : 0,
        require_all_positions === undefined ? 1 : require_all_positions ? 1 : 0,
        allow_self_vote === undefined ? 1 : allow_self_vote ? 1 : 0,
        req.member.id,
      ]
    );
    logAudit({
      req,
      action: 'election.create',
      entityType: 'election',
      entityId: result.insertId,
      details: { title: title.trim() },
    });
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query('SELECT * FROM elections WHERE id = ?', [id]);
    const election = rows[0];
    if (!election) return res.status(404).json({ error: 'Election not found.' });
    const [positions] = await pool.query('SELECT * FROM election_positions WHERE election_id = ? ORDER BY display_order', [
      id,
    ]);
    const [candidates] = await pool.query(
      `SELECT c.*, p.name AS position_name FROM candidates c JOIN election_positions p ON p.id = c.position_id
       WHERE c.election_id = ? ORDER BY p.display_order, c.candidate_name`,
      [id]
    );
    res.json({ election, positions, candidates });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const {
      title,
      type,
      status,
      opens_at,
      closes_at,
      results_visible_at,
      candidacy_open,
      require_all_positions,
      allow_self_vote,
      student_vote_weight,
      teacher_eval_weight,
    } = req.body || {};

    const [existingRows] = await pool.query('SELECT status FROM elections WHERE id = ?', [id]);
    if (!existingRows[0]) return res.status(404).json({ error: 'Election not found.' });

    if (status && !['draft', 'open', 'closed'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status.' });
    }
    if (
      student_vote_weight !== undefined &&
      teacher_eval_weight !== undefined &&
      Number(student_vote_weight) + Number(teacher_eval_weight) !== 100
    ) {
      return res.status(400).json({ error: 'Student vote weight + teacher eval weight must total 100.' });
    }

    await pool.query(
      `UPDATE elections SET
         title = COALESCE(?, title), type = COALESCE(?, type), status = COALESCE(?, status),
         opens_at = ?, closes_at = ?, results_visible_at = ?,
         candidacy_open = ?, require_all_positions = ?, allow_self_vote = ?,
         student_vote_weight = COALESCE(?, student_vote_weight), teacher_eval_weight = COALESCE(?, teacher_eval_weight)
       WHERE id = ?`,
      [
        title?.trim() || null,
        type || null,
        status || null,
        opens_at || null,
        closes_at || null,
        results_visible_at || null,
        candidacy_open ? 1 : 0,
        require_all_positions ? 1 : 0,
        allow_self_vote ? 1 : 0,
        student_vote_weight ?? null,
        teacher_eval_weight ?? null,
        id,
      ]
    );
    // Opening or closing an election is the moment that matters most in
    // the audit trail, so it gets its own action name.
    const statusChanged = status && status !== existingRows[0].status;
    logAudit({
      req,
      action: statusChanged ? 'election.status_change' : 'election.edit',
      entityType: 'election',
      entityId: id,
      details: statusChanged
        ? { from: existingRows[0].status, to: status }
        : { title: title?.trim() || null },
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM elections WHERE id = ?', [Number(req.params.id)]);
    logAudit({ req, action: 'election.delete', entityType: 'election', entityId: Number(req.params.id) });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Positions ----

router.post('/:id/positions', async (req, res, next) => {
  try {
    const electionId = Number(req.params.id);
    const { name, display_order, eligible_academic_levels } = req.body || {};
    if (!String(name || '').trim()) return res.status(400).json({ error: 'Position name is required.' });
    const [result] = await pool.query(
      'INSERT INTO election_positions (election_id, name, display_order, eligible_academic_levels) VALUES (?, ?, ?, ?)',
      [electionId, name.trim(), Number(display_order || 0), eligible_academic_levels || null]
    );
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.put('/positions/:positionId', async (req, res, next) => {
  try {
    const { name, display_order, eligible_academic_levels } = req.body || {};
    await pool.query('UPDATE election_positions SET name=?, display_order=?, eligible_academic_levels=? WHERE id=?', [
      name?.trim(),
      Number(display_order || 0),
      eligible_academic_levels || null,
      Number(req.params.positionId),
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/positions/:positionId', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM election_positions WHERE id = ?', [Number(req.params.positionId)]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Candidates ----

router.post('/:id/candidates', async (req, res, next) => {
  try {
    const electionId = Number(req.params.id);
    const { position_id, candidate_name, bio } = req.body || {};
    if (!position_id || !String(candidate_name || '').trim()) {
      return res.status(400).json({ error: 'Position and candidate name are required.' });
    }
    const [result] = await pool.query(
      `INSERT INTO candidates (election_id, position_id, candidate_name, bio, is_active, application_status)
       VALUES (?, ?, ?, ?, 1, 'approved')`,
      [electionId, Number(position_id), candidate_name.trim(), bio || null]
    );
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.put('/candidates/:candidateId', async (req, res, next) => {
  try {
    const { candidate_name, bio, is_active } = req.body || {};
    await pool.query('UPDATE candidates SET candidate_name=?, bio=?, is_active=? WHERE id=?', [
      candidate_name?.trim(),
      bio || null,
      is_active ? 1 : 0,
      Number(req.params.candidateId),
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/candidates/:candidateId/review', async (req, res, next) => {
  try {
    const decision = req.body?.decision; // 'approve' | 'reject'
    const reason = req.body?.reason || null;
    const candidateId = Number(req.params.candidateId);
    if (decision === 'approve') {
      await pool.query("UPDATE candidates SET application_status='approved', is_active=1, rejection_reason=NULL WHERE id=?", [
        candidateId,
      ]);
    } else if (decision === 'reject') {
      await pool.query("UPDATE candidates SET application_status='rejected', is_active=0, rejection_reason=? WHERE id=?", [
        reason,
        candidateId,
      ]);
    } else {
      return res.status(400).json({ error: 'decision must be "approve" or "reject".' });
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/candidates/:candidateId', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM candidates WHERE id = ?', [Number(req.params.candidateId)]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Candidate statements ----

router.get('/candidates/:candidateId/statements', async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT * FROM candidate_statements WHERE candidate_id = ? ORDER BY display_order', [
      Number(req.params.candidateId),
    ]);
    res.json({ statements: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/candidates/:candidateId/statements', async (req, res, next) => {
  try {
    const candidateId = Number(req.params.candidateId);
    const { section_key, section_label, content, display_order } = req.body || {};
    if (!section_key || !section_label || !content) {
      return res.status(400).json({ error: 'section_key, section_label, and content are required.' });
    }
    await pool.query(
      `INSERT INTO candidate_statements (candidate_id, section_key, section_label, content, display_order)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (candidate_id, section_key) DO UPDATE SET section_label=excluded.section_label, content=excluded.content, display_order=excluded.display_order`,
      [candidateId, section_key, section_label, content, Number(display_order || 0)]
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/statements/:statementId', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM candidate_statements WHERE id = ?', [Number(req.params.statementId)]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Voter eligibility ----

router.post('/:id/voters/init', async (req, res, next) => {
  try {
    const electionId = Number(req.params.id);
    await pool.query(
      `INSERT OR IGNORE INTO election_voters (election_id, user_id)
       SELECT ?, id FROM users WHERE status = 'active'`,
      [electionId]
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Results ----

router.get('/:id/results', async (req, res, next) => {
  try {
    const electionId = Number(req.params.id);
    const [electionRows] = await pool.query('SELECT * FROM elections WHERE id = ?', [electionId]);
    const election = electionRows[0];
    if (!election) return res.status(404).json({ error: 'Election not found.' });

    const [positions] = await pool.query('SELECT * FROM election_positions WHERE election_id = ? ORDER BY display_order', [
      electionId,
    ]);
    const [voteTally] = await pool.query(
      `SELECT v.position_id, v.candidate_id, COUNT(*) AS vote_count
       FROM votes v JOIN ballots b ON b.id = v.ballot_id
       WHERE b.election_id = ? GROUP BY v.position_id, v.candidate_id`,
      [electionId]
    );
    const [candidates] = await pool.query(
      'SELECT id, position_id, candidate_name, photo_path FROM candidates WHERE election_id = ? AND is_active = 1',
      [electionId]
    );
    const [evalAverages] = await pool.query(
      `SELECT ce.candidate_id, AVG(ce.percentage) AS avg_pct, COUNT(*) AS eval_count
       FROM candidate_evaluations ce WHERE ce.candidate_id IN (SELECT id FROM candidates WHERE election_id = ?)
       GROUP BY ce.candidate_id`,
      [electionId]
    );
    const evalByCandidate = {};
    for (const r of evalAverages) evalByCandidate[r.candidate_id] = { avg_pct: Number(r.avg_pct), eval_count: Number(r.eval_count) };

    const votesByCandidate = {};
    for (const v of voteTally) votesByCandidate[v.candidate_id] = Number(v.vote_count);

    const [[{ totalVoters }]] = await pool.query(
      'SELECT COUNT(*) AS totalVoters FROM election_voters WHERE election_id = ?',
      [electionId]
    );
    const [[{ votedCount }]] = await pool.query(
      'SELECT COUNT(*) AS votedCount FROM election_voters WHERE election_id = ? AND has_voted = 1',
      [electionId]
    );

    const byPosition = positions.map((p) => {
      const posCandidates = candidates
        .filter((c) => c.position_id === p.id)
        .map((c) => {
          const studentVotes = votesByCandidate[c.id] || 0;
          const studentPct =
            positions.length && votedCount > 0 ? Math.round((studentVotes / Math.max(1, votedCount)) * 10000) / 100 : 0;
          const evalData = evalByCandidate[c.id] || null;
          const combined =
            Number(election.teacher_eval_weight) > 0 && evalData
              ? Math.round(
                  (studentPct * Number(election.student_vote_weight) + evalData.avg_pct * Number(election.teacher_eval_weight)) /
                    100
                ) / 100
              : studentPct;
          return {
            candidate_id: c.id,
            candidate_name: c.candidate_name,
            photo_path: c.photo_path,
            student_votes: studentVotes,
            student_pct: studentPct,
            eval_avg_pct: evalData?.avg_pct ?? null,
            eval_count: evalData?.eval_count ?? 0,
            combined_score: combined,
          };
        })
        .sort((a, b) => b.combined_score - a.combined_score);
      return { position_id: p.id, position_name: p.name, candidates: posCandidates };
    });

    res.json({ election, turnout: { total_voters: totalVoters, voted: votedCount }, positions: byPosition });
  } catch (err) {
    next(err);
  }
});

export default router;
