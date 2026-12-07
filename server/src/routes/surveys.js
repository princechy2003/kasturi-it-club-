import { Router } from 'express';
import { pool, withTransaction } from '../db.js';
import { requireLogin } from '../middleware/auth.js';

const router = Router();

router.get('/', requireLogin, async (req, res, next) => {
  try {
    const [surveys] = await pool.query(
      `SELECT s.*, (SELECT COUNT(*) FROM survey_questions sq WHERE sq.survey_id = s.id) AS question_count
       FROM surveys s WHERE s.status = 'open' ORDER BY s.created_at DESC`
    );
    let filled = [];
    if (surveys.length) {
      const ids = surveys.map((s) => s.id);
      const placeholders = ids.map(() => '?').join(',');
      const [rows] = await pool.query(
        `SELECT survey_id FROM survey_responses WHERE user_id = ? AND survey_id IN (${placeholders})`,
        [req.member.id, ...ids]
      );
      filled = rows.map((r) => r.survey_id);
    }
    res.json({ surveys: surveys.map((s) => ({ ...s, already_filled: filled.includes(s.id) })) });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requireLogin, async (req, res, next) => {
  try {
    const surveyId = Number(req.params.id);
    const [surveyRows] = await pool.query("SELECT * FROM surveys WHERE id = ? AND status = 'open'", [surveyId]);
    const survey = surveyRows[0];
    if (!survey) return res.status(404).json({ error: 'This survey is not available.' });

    const [check] = await pool.query('SELECT id FROM survey_responses WHERE survey_id = ? AND user_id = ?', [
      surveyId,
      req.member.id,
    ]);
    if (check.length) return res.status(409).json({ error: 'You have already completed this survey.' });

    const [questions] = await pool.query(
      'SELECT * FROM survey_questions WHERE survey_id = ? ORDER BY display_order, id',
      [surveyId]
    );
    res.json({
      survey,
      questions: questions.map((q) => ({ ...q, options: q.options ? JSON.parse(q.options) : [] })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/submit', requireLogin, async (req, res, next) => {
  try {
    const surveyId = Number(req.params.id);
    const answers = req.body?.answers || {}; // { question_id: string | string[] }

    const [surveyRows] = await pool.query("SELECT id FROM surveys WHERE id = ? AND status = 'open'", [surveyId]);
    if (!surveyRows.length) return res.status(404).json({ error: 'This survey is not available.' });

    const [check] = await pool.query('SELECT id FROM survey_responses WHERE survey_id = ? AND user_id = ?', [
      surveyId,
      req.member.id,
    ]);
    if (check.length) return res.status(409).json({ error: 'You have already completed this survey.' });

    const [questions] = await pool.query('SELECT * FROM survey_questions WHERE survey_id = ?', [surveyId]);
    const questionMap = {};
    for (const q of questions) questionMap[q.id] = q;

    for (const q of questions) {
      if (q.is_required) {
        const val = answers[q.id];
        const empty = val === null || val === undefined || (Array.isArray(val) && val.length === 0) || (typeof val === 'string' && val.trim() === '');
        if (empty) return res.status(400).json({ error: 'Please answer all required questions.' });
      }
    }

    await withTransaction(async (conn) => {
      const [respResult] = await conn.query('INSERT INTO survey_responses (survey_id, user_id) VALUES (?, ?)', [
        surveyId,
        req.member.id,
      ]);
      const responseId = respResult.insertId;
      for (const [qid, val] of Object.entries(answers)) {
        if (!questionMap[qid]) continue;
        const text = Array.isArray(val) ? val.join(', ') : String(val).trim();
        await conn.query('INSERT INTO survey_answers (response_id, question_id, answer_text) VALUES (?, ?, ?)', [
          responseId,
          qid,
          text,
        ]);
      }
    });

    res.json({ ok: true, message: 'Survey submitted. Thank you!' });
  } catch (err) {
    next(err);
  }
});

export default router;
