import { Router } from 'express';
import { pool } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';
import { logAudit } from '../../utils/audit.js';

const router = Router();
const VIEW_ROLES = ['secretary', 'co_secretary', 'president', 'vice_president', 'co_vice_president', 'admin'];
const EDIT_ROLES = ['secretary', 'co_secretary', 'admin'];

router.use(requireLogin, requireRole(VIEW_ROLES));

router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT m.*, p.full_name AS author_name FROM meeting_minutes m
       LEFT JOIN user_profiles p ON p.user_id = m.created_by
       ORDER BY m.meeting_date DESC`
    );
    res.json({ minutes: rows });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT * FROM meeting_minutes WHERE id = ?', [Number(req.params.id)]);
    if (!rows[0]) return res.status(404).json({ error: 'Not found.' });
    res.json({ minute: rows[0] });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireRole(EDIT_ROLES), async (req, res, next) => {
  try {
    const { title, meeting_date, attendees, agenda, notes, decisions, status } = req.body || {};
    if (!String(title || '').trim() || !meeting_date) {
      return res.status(400).json({ error: 'Title and meeting date are required.' });
    }
    const [result] = await pool.query(
      `INSERT INTO meeting_minutes (title, meeting_date, attendees, agenda, notes, decisions, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        title.trim(),
        meeting_date,
        attendees || null,
        agenda || null,
        notes || null,
        decisions || null,
        status === 'published' ? 'published' : 'draft',
        req.member.id,
      ]
    );
    logAudit({
      req,
      action: 'minutes.create',
      entityType: 'meeting_minutes',
      entityId: result.insertId,
      details: { title: title.trim(), status: status === 'published' ? 'published' : 'draft' },
    });
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', requireRole(EDIT_ROLES), async (req, res, next) => {
  try {
    const { title, meeting_date, attendees, agenda, notes, decisions, status } = req.body || {};
    await pool.query(
      `UPDATE meeting_minutes SET title=?, meeting_date=?, attendees=?, agenda=?, notes=?, decisions=?, status=? WHERE id=?`,
      [
        title?.trim(),
        meeting_date,
        attendees || null,
        agenda || null,
        notes || null,
        decisions || null,
        status === 'published' ? 'published' : 'draft',
        Number(req.params.id),
      ]
    );
    logAudit({
      req,
      action: 'minutes.edit',
      entityType: 'meeting_minutes',
      entityId: Number(req.params.id),
      details: { status: status === 'published' ? 'published' : 'draft' },
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireRole(EDIT_ROLES), async (req, res, next) => {
  try {
    await pool.query('DELETE FROM meeting_minutes WHERE id = ?', [Number(req.params.id)]);
    logAudit({ req, action: 'minutes.delete', entityType: 'meeting_minutes', entityId: Number(req.params.id) });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
