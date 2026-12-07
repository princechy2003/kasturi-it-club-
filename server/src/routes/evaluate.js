import { Router } from 'express';
import { pool, withTransaction } from '../db.js';
import { requireLogin } from '../middleware/auth.js';
import { isEvaluator } from '../utils/helpers.js';

const router = Router();

function requireEvaluator(req, res, next) {
  if (!isEvaluator(req.member.roles)) return res.status(403).json({ error: 'Evaluator role required.' });
  next();
}

async function getOpenModeEvaluations(conn, electionId, templateId, evaluatorId) {
  const [rows] = await conn.query(
    `SELECT ea.id AS assignment_id, COALESCE(ea.status, 'pending') AS status, ea.assigned_at, ea.completed_at,
            c.id AS candidate_id, c.candidate_name, c.photo_path,
            p.id AS position_id, p.name AS position_name,
            el.id AS election_id, el.title AS election_title, el.type AS election_type,
            ? AS template_id
     FROM candidates c
     JOIN election_positions p ON p.id = c.position_id
     JOIN elections el ON el.id = c.election_id
     LEFT JOIN evaluation_assignments ea
            ON ea.candidate_id = c.id AND ea.template_id = ? AND ea.evaluator_id = ?
     WHERE c.election_id = ? AND c.is_active = 1
     ORDER BY (COALESCE(ea.status, 'pending') = 'pending') DESC, p.display_order, c.candidate_name`,
    [templateId, templateId, evaluatorId, electionId]
  );
  return rows;
}

router.get('/', requireLogin, requireEvaluator, async (req, res, next) => {
  try {
    const electionId = Number(req.query.election || 0);
    let sql = `SELECT ea.id AS assignment_id, ea.status, ea.assigned_at, ea.completed_at,
                      c.id AS candidate_id, c.candidate_name, c.photo_path,
                      p.name AS position_name,
                      el.id AS election_id, el.title AS election_title, el.type AS election_type,
                      t.mode AS template_mode, t.id AS template_id
               FROM evaluation_assignments ea
               JOIN candidates c ON c.id = ea.candidate_id
               JOIN election_positions p ON p.id = ea.position_id
               JOIN elections el ON el.id = ea.election_id
               JOIN evaluation_templates t ON t.id = ea.template_id
               WHERE ea.evaluator_id = ?`;
    const params = [req.member.id];
    if (electionId) {
      sql += ' AND ea.election_id = ?';
      params.push(electionId);
    }
    sql += " ORDER BY (ea.status = 'pending') DESC, el.title, p.display_order, c.candidate_name";
    const [assignments] = await pool.query(sql, params);

    const seen = new Set(assignments.map((a) => `${a.template_id}:${a.candidate_id}`));

    let openTplSql = "SELECT t.id, t.election_id FROM evaluation_templates t WHERE t.mode = 'open'";
    const openParams = [];
    if (electionId) {
      openTplSql += ' AND t.election_id = ?';
      openParams.push(electionId);
    }
    const [openTemplates] = await pool.query(openTplSql, openParams);

    let combined = [...assignments];
    for (const tpl of openTemplates) {
      const openRows = await getOpenModeEvaluations(pool, tpl.election_id, tpl.id, req.member.id);
      for (const row of openRows) {
        const key = `${row.template_id}:${row.candidate_id}`;
        if (seen.has(key)) continue;
        combined.push({ ...row, template_mode: 'open' });
        seen.add(key);
      }
    }

    combined.sort((a, b) => {
      const aPending = a.status === 'pending';
      const bPending = b.status === 'pending';
      if (aPending !== bPending) return aPending ? -1 : 1;
      return String(a.election_title).localeCompare(String(b.election_title));
    });

    const pending = combined.filter((a) => a.status === 'pending').length;
    res.json({
      assignments: combined,
      pending,
      completed: combined.length - pending,
      evaluator_label: req.member.roles.includes('principal') ? 'Principal' : 'Teacher',
    });
  } catch (err) {
    next(err);
  }
});

// Just-in-time create the assignment row for open-mode templates, then hand off to the candidate view.
router.post('/start', requireLogin, requireEvaluator, async (req, res, next) => {
  try {
    const electionId = Number(req.body?.election || 0);
    const templateId = Number(req.body?.template || 0);
    const candidateId = Number(req.body?.candidate || 0);

    const [tplRows] = await pool.query("SELECT * FROM evaluation_templates WHERE id = ? AND election_id = ? AND mode = 'open'", [
      templateId,
      electionId,
    ]);
    if (!tplRows[0]) return res.status(404).json({ error: 'Evaluation template not found.' });

    const [candRows] = await pool.query('SELECT * FROM candidates WHERE id = ? AND election_id = ? AND is_active = 1', [
      candidateId,
      electionId,
    ]);
    const candidate = candRows[0];
    if (!candidate) return res.status(404).json({ error: 'Candidate not found.' });

    const [existing] = await pool.query(
      'SELECT id FROM evaluation_assignments WHERE election_id=? AND template_id=? AND evaluator_id=? AND candidate_id=?',
      [electionId, templateId, req.member.id, candidateId]
    );
    let assignmentId;
    if (existing.length) {
      assignmentId = existing[0].id;
    } else {
      const [result] = await pool.query(
        `INSERT INTO evaluation_assignments (election_id, template_id, evaluator_id, candidate_id, position_id, status)
         VALUES (?, ?, ?, ?, ?, 'pending')`,
        [electionId, templateId, req.member.id, candidateId, candidate.position_id]
      );
      assignmentId = result.insertId;
    }
    res.json({ ok: true, assignment_id: assignmentId });
  } catch (err) {
    next(err);
  }
});

router.get('/:assignmentId', requireLogin, requireEvaluator, async (req, res, next) => {
  try {
    const assignmentId = Number(req.params.assignmentId);
    const [rows] = await pool.query(
      `SELECT ea.*, c.candidate_name, c.photo_path, c.bio, p.name AS position_name,
              el.title AS election_title, el.type AS election_type, t.name AS template_name
       FROM evaluation_assignments ea
       JOIN candidates c ON c.id = ea.candidate_id
       JOIN election_positions p ON p.id = ea.position_id
       JOIN elections el ON el.id = ea.election_id
       JOIN evaluation_templates t ON t.id = ea.template_id
       WHERE ea.id = ?`,
      [assignmentId]
    );
    const assignment = rows[0];
    if (!assignment || assignment.evaluator_id !== req.member.id) {
      return res.status(404).json({ error: 'Evaluation assignment not found.' });
    }

    const [criteria] = await pool.query('SELECT * FROM evaluation_criteria WHERE template_id = ? ORDER BY display_order, id', [
      assignment.template_id,
    ]);
    const [statements] = await pool.query(
      'SELECT * FROM candidate_statements WHERE candidate_id = ? ORDER BY display_order, id',
      [assignment.candidate_id]
    );

    let existingScores = null;
    if (assignment.status === 'completed') {
      const [evalRows] = await pool.query('SELECT * FROM candidate_evaluations WHERE assignment_id = ?', [assignmentId]);
      if (evalRows[0]) {
        const [scoreRows] = await pool.query('SELECT * FROM candidate_evaluation_scores WHERE evaluation_id = ?', [
          evalRows[0].id,
        ]);
        existingScores = { evaluation: evalRows[0], scores: scoreRows };
      }
    }

    res.json({ assignment, criteria, statements, existing: existingScores });
  } catch (err) {
    next(err);
  }
});

router.post('/:assignmentId/submit', requireLogin, requireEvaluator, async (req, res, next) => {
  const assignmentId = Number(req.params.assignmentId);
  const scoresInput = req.body?.scores || {}; // { criterion_id: number }
  const comments = req.body?.comments ? String(req.body.comments).trim() : null;

  try {
    await withTransaction(async (conn) => {
      const [lockRows] = await conn.query('SELECT * FROM evaluation_assignments WHERE id = ? FOR UPDATE', [assignmentId]);
      const locked = lockRows[0];
      if (!locked || locked.evaluator_id !== req.member.id) {
        throw Object.assign(new Error('You are not authorized to submit this evaluation.'), { status: 403 });
      }
      if (locked.status !== 'pending') {
        throw Object.assign(new Error('This evaluation has already been submitted.'), { status: 409 });
      }

      const [criteria] = await conn.query('SELECT * FROM evaluation_criteria WHERE template_id = ? ORDER BY display_order, id', [
        locked.template_id,
      ]);

      const scores = {};
      let total = 0;
      let max = 0;
      for (const c of criteria) {
        max += Number(c.max_points);
        const raw = scoresInput[c.id];
        if (raw === undefined || raw === null || raw === '') {
          if (c.is_required) {
            throw Object.assign(new Error(`Please score "${c.name}" before submitting.`), { status: 400 });
          }
          scores[c.id] = 0;
          continue;
        }
        const points = Number(raw);
        if (Number.isNaN(points) || points < 0 || points > Number(c.max_points)) {
          throw Object.assign(new Error(`"${c.name}" must be between 0 and ${c.max_points}.`), { status: 400 });
        }
        scores[c.id] = points;
        total += points;
      }
      const percentage = max > 0 ? Math.round((total / max) * 10000) / 100 : 0;
      const now = new Date();

      const [evalResult] = await conn.query(
        `INSERT INTO candidate_evaluations
           (assignment_id, evaluator_id, candidate_id, position_id, total_points, maximum_points, percentage, comments, status, submitted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?)`,
        [assignmentId, locked.evaluator_id, locked.candidate_id, locked.position_id, total, max, percentage, comments, now]
      );
      const evaluationId = evalResult.insertId;

      for (const [criterionId, points] of Object.entries(scores)) {
        await conn.query('INSERT INTO candidate_evaluation_scores (evaluation_id, criterion_id, points) VALUES (?, ?, ?)', [
          evaluationId,
          criterionId,
          points,
        ]);
      }

      await conn.query("UPDATE evaluation_assignments SET status = 'completed', completed_at = ? WHERE id = ?", [
        now,
        assignmentId,
      ]);
    });

    res.json({ ok: true });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

export default router;
