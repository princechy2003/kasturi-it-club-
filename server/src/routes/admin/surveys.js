import { Router } from 'express';
import { pool, withTransaction } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';

const router = Router();
router.use(requireLogin, requireRole(['admin']));

router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT s.*, (SELECT COUNT(*) FROM survey_responses sr WHERE sr.survey_id = s.id) AS response_count
       FROM surveys s ORDER BY s.created_at DESC`
    );
    res.json({ surveys: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { title, description, status, questions } = req.body || {};
    if (!String(title || '').trim()) return res.status(400).json({ error: 'Title is required.' });
    const id = await withTransaction(async (conn) => {
      const [result] = await conn.query('INSERT INTO surveys (title, description, status, created_by) VALUES (?, ?, ?, ?)', [
        title.trim(),
        description || null,
        ['draft', 'open', 'closed'].includes(status) ? status : 'draft',
        req.member.id,
      ]);
      const surveyId = result.insertId;
      if (Array.isArray(questions)) {
        let order = 0;
        for (const q of questions) {
          await conn.query(
            `INSERT INTO survey_questions (survey_id, question_text, question_type, options, is_required, display_order)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
              surveyId,
              q.question_text,
              q.question_type || 'text',
              q.options ? JSON.stringify(q.options) : null,
              q.is_required === false ? 0 : 1,
              order++,
            ]
          );
        }
      }
      return surveyId;
    });
    res.json({ ok: true, id });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [surveyRows] = await pool.query('SELECT * FROM surveys WHERE id = ?', [id]);
    const survey = surveyRows[0];
    if (!survey) return res.status(404).json({ error: 'Survey not found.' });
    const [questions] = await pool.query('SELECT * FROM survey_questions WHERE survey_id = ? ORDER BY display_order', [id]);
    res.json({ survey, questions: questions.map((q) => ({ ...q, options: q.options ? JSON.parse(q.options) : [] })) });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { title, description, status } = req.body || {};
    await pool.query('UPDATE surveys SET title=?, description=?, status=? WHERE id=?', [
      title?.trim(),
      description || null,
      status,
      Number(req.params.id),
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM surveys WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/questions', async (req, res, next) => {
  try {
    const surveyId = Number(req.params.id);
    const { question_text, question_type, options, is_required, display_order } = req.body || {};
    if (!String(question_text || '').trim()) return res.status(400).json({ error: 'Question text is required.' });
    const [result] = await pool.query(
      `INSERT INTO survey_questions (survey_id, question_text, question_type, options, is_required, display_order)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        surveyId,
        question_text.trim(),
        question_type || 'text',
        options ? JSON.stringify(options) : null,
        is_required === false ? 0 : 1,
        Number(display_order || 0),
      ]
    );
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.delete('/questions/:questionId', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM survey_questions WHERE id = ?', [Number(req.params.questionId)]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/results', async (req, res, next) => {
  try {
    const surveyId = Number(req.params.id);
    const [questions] = await pool.query('SELECT * FROM survey_questions WHERE survey_id = ? ORDER BY display_order', [
      surveyId,
    ]);
    const results = [];
    for (const q of questions) {
      const [answers] = await pool.query(
        'SELECT answer_text FROM survey_answers WHERE question_id = ?',
        [q.id]
      );
      results.push({ question: q, answers: answers.map((a) => a.answer_text) });
    }
    const [[{ responseCount }]] = await pool.query('SELECT COUNT(*) AS responseCount FROM survey_responses WHERE survey_id = ?', [
      surveyId,
    ]);
    res.json({ results, response_count: Number(responseCount) });
  } catch (err) {
    next(err);
  }
});

export default router;
