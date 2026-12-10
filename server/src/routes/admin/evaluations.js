import { Router } from 'express';
import { pool, withTransaction } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';

const router = Router();
router.use(requireLogin, requireRole(['admin']));

router.get('/templates', async (req, res, next) => {
  try {
    const electionId = req.query.election ? Number(req.query.election) : null;
    let sql = `SELECT t.*, e.title AS election_title,
                      (SELECT COUNT(*) FROM evaluation_criteria c WHERE c.template_id = t.id) AS criteria_count,
                      (SELECT COUNT(*) FROM evaluation_assignments a WHERE a.template_id = t.id) AS assignment_count
               FROM evaluation_templates t JOIN elections e ON e.id = t.election_id`;
    const params = [];
    if (electionId) {
      sql += ' WHERE t.election_id = ?';
      params.push(electionId);
    }
    sql += ' ORDER BY t.created_at DESC';
    const [rows] = await pool.query(sql, params);
    res.json({ templates: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/templates', async (req, res, next) => {
  try {
    const { election_id, name, description, mode } = req.body || {};
    if (!election_id || !String(name || '').trim()) {
      return res.status(400).json({ error: 'Election and name are required.' });
    }
    const [result] = await pool.query(
      'INSERT INTO evaluation_templates (election_id, name, description, mode, created_by) VALUES (?, ?, ?, ?, ?)',
      [Number(election_id), name.trim(), description || null, ['assigned', 'open'].includes(mode) ? mode : 'assigned', req.member.id]
    );
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.get('/templates/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query('SELECT * FROM evaluation_templates WHERE id = ?', [id]);
    const template = rows[0];
    if (!template) return res.status(404).json({ error: 'Template not found.' });
    const [criteria] = await pool.query('SELECT * FROM evaluation_criteria WHERE template_id = ? ORDER BY display_order', [id]);
    res.json({ template, criteria });
  } catch (err) {
    next(err);
  }
});

router.put('/templates/:id', async (req, res, next) => {
  try {
    const { name, description, status, mode } = req.body || {};
    await pool.query('UPDATE evaluation_templates SET name=?, description=?, status=?, mode=? WHERE id=?', [
      name?.trim(),
      description || null,
      ['draft', 'active', 'archived'].includes(status) ? status : 'draft',
      ['assigned', 'open'].includes(mode) ? mode : 'assigned',
      Number(req.params.id),
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/templates/:id', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM evaluation_templates WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/templates/:id/criteria', async (req, res, next) => {
  try {
    const templateId = Number(req.params.id);
    const { name, description, max_points, weight, is_required, display_order } = req.body || {};
    if (!String(name || '').trim() || !max_points) {
      return res.status(400).json({ error: 'Name and max points are required.' });
    }
    const [result] = await pool.query(
      `INSERT INTO evaluation_criteria (template_id, name, description, max_points, weight, is_required, display_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [templateId, name.trim(), description || null, Number(max_points), Number(weight || 1), is_required === false ? 0 : 1, Number(display_order || 0)]
    );
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.delete('/criteria/:criterionId', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM evaluation_criteria WHERE id = ?', [Number(req.params.criterionId)]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Bulk-assign: every active teacher/principal evaluates every active candidate in the template's election.
router.post('/templates/:id/assign-all', async (req, res, next) => {
  try {
    const templateId = Number(req.params.id);
    const [tplRows] = await pool.query('SELECT * FROM evaluation_templates WHERE id = ?', [templateId]);
    const template = tplRows[0];
    if (!template) return res.status(404).json({ error: 'Template not found.' });

    const [evaluators] = await pool.query(
      `SELECT DISTINCT u.id FROM users u
       JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
       WHERE r.name IN ('teacher','principal') AND u.status = 'active'`
    );
    const [candidates] = await pool.query('SELECT id, position_id FROM candidates WHERE election_id = ? AND is_active = 1', [
      template.election_id,
    ]);

    let created = 0;
    await withTransaction(async (conn) => {
      for (const ev of evaluators) {
        for (const c of candidates) {
          const [result] = await conn.query(
            `INSERT OR IGNORE INTO evaluation_assignments (election_id, template_id, evaluator_id, candidate_id, position_id)
             VALUES (?, ?, ?, ?, ?)`,
            [template.election_id, templateId, ev.id, c.id, c.position_id]
          );
          if (result.affectedRows) created++;
        }
      }
    });
    res.json({ ok: true, created, evaluator_count: evaluators.length, candidate_count: candidates.length });
  } catch (err) {
    next(err);
  }
});

router.get('/templates/:id/progress', async (req, res, next) => {
  try {
    const templateId = Number(req.params.id);
    const [rows] = await pool.query(
      `SELECT ea.evaluator_id, p.full_name, COUNT(*) AS assigned, SUM(ea.status = 'completed') AS completed
       FROM evaluation_assignments ea JOIN user_profiles p ON p.user_id = ea.evaluator_id
       WHERE ea.template_id = ? GROUP BY ea.evaluator_id, p.full_name ORDER BY p.full_name`,
      [templateId]
    );
    res.json({ progress: rows.map((r) => ({ ...r, assigned: Number(r.assigned), completed: Number(r.completed) })) });
  } catch (err) {
    next(err);
  }
});

export default router;
