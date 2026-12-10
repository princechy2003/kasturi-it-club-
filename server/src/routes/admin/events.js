import { Router } from 'express';
import crypto from 'crypto';
import { pool } from '../../db.js';
import { requireLogin, requireRole, requirePermission } from '../../middleware/auth.js';
import { eventReport } from '../../utils/eventReport.js';
import { logAudit } from '../../utils/audit.js';

const router = Router();
router.use(
  requireLogin,
  requireRole(['admin', 'president', 'vice_president', 'public_relations_head', 'co_vice_president', 'co_public_relations_head'])
);

// ---- Categories (admin-configurable, same pattern as profile_options) ----
router.get('/categories', async (req, res, next) => {
  try {
    const [categories] = await pool.query("SELECT * FROM event_categories WHERE status = 'active' ORDER BY name");
    res.json({ categories });
  } catch (err) {
    next(err);
  }
});

router.post('/categories', requireRole(['admin']), async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Name is required.' });
    await pool.query('INSERT IGNORE INTO event_categories (name) VALUES (?)', [name]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const [events] = await pool.query(
      `SELECT e.*, c.name AS category_name,
              (SELECT COUNT(*) FROM event_rsvps r WHERE r.event_id = e.id AND r.status = 'going') AS going_count,
              (SELECT COUNT(*) FROM event_checkins ck WHERE ck.event_id = e.id) AS checkin_count
       FROM events e LEFT JOIN event_categories c ON c.id = e.category_id
       ORDER BY e.starts_at DESC`
    );
    res.json({ events });
  } catch (err) {
    next(err);
  }
});

function eventFieldsFromBody(body) {
  const {
    title, description, location, is_online, event_type, meeting_link, starts_at, ends_at, registration_deadline,
    capacity, fee_amount, budget_amount, organizing_committee, category_id, requires_approval, status,
  } = body || {};
  return {
    title: title?.trim(),
    description: description || null,
    location: location || null,
    is_online: is_online ? 1 : 0,
    event_type: ['physical', 'online', 'hybrid'].includes(event_type) ? event_type : is_online ? 'online' : 'physical',
    meeting_link: meeting_link || null,
    starts_at,
    ends_at: ends_at || null,
    registration_deadline: registration_deadline || null,
    capacity: capacity || null,
    fee_amount: fee_amount === '' || fee_amount == null ? null : Number(fee_amount),
    budget_amount: budget_amount === '' || budget_amount == null ? null : Number(budget_amount),
    organizing_committee: organizing_committee || null,
    category_id: category_id || null,
    requires_approval: requires_approval ? 1 : 0,
    status: ['draft', 'published', 'cancelled'].includes(status) ? status : 'draft',
  };
}

router.post('/', async (req, res, next) => {
  try {
    const f = eventFieldsFromBody(req.body);
    if (!f.title || !f.starts_at) return res.status(400).json({ error: 'Title and start time are required.' });

    // An event that requires approval always starts as a draft
    // proposal, regardless of what status was requested — it can only
    // become "published" via the approve step below.
    const status = f.requires_approval ? 'draft' : f.status;
    const approvalStatus = f.requires_approval ? 'pending' : 'not_required';

    const [result] = await pool.query(
      `INSERT INTO events (uuid, title, description, location, is_online, event_type, meeting_link, starts_at, ends_at,
       registration_deadline, capacity, fee_amount, budget_amount, organizing_committee, category_id, requires_approval,
       approval_status, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        f.title,
        f.description,
        f.location,
        f.is_online,
        f.event_type,
        f.meeting_link,
        f.starts_at,
        f.ends_at,
        f.registration_deadline,
        f.capacity,
        f.fee_amount,
        f.budget_amount,
        f.organizing_committee,
        f.category_id,
        f.requires_approval,
        approvalStatus,
        status,
        req.member.id,
      ]
    );
    logAudit({ req, action: 'event.create', entityType: 'event', entityId: result.insertId, details: { title: f.title } });
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query(
      'SELECT e.*, c.name AS category_name FROM events e LEFT JOIN event_categories c ON c.id = e.category_id WHERE e.id = ?',
      [id]
    );
    const event = rows[0];
    if (!event) return res.status(404).json({ error: 'Event not found.' });
    const [rsvps] = await pool.query(
      `SELECT r.*, p.full_name, p.member_id FROM event_rsvps r JOIN user_profiles p ON p.user_id = r.user_id
       WHERE r.event_id = ? ORDER BY r.status, r.rsvp_at`,
      [id]
    );
    const [checkins] = await pool.query(
      `SELECT c.*, p.full_name, p.member_id FROM event_checkins c JOIN user_profiles p ON p.user_id = c.user_id
       WHERE c.event_id = ? ORDER BY c.checked_in_at DESC`,
      [id]
    );
    res.json({ event, rsvps, checkins });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const f = eventFieldsFromBody(req.body);
    await pool.query(
      `UPDATE events SET title=?, description=?, location=?, is_online=?, event_type=?, meeting_link=?, starts_at=?, ends_at=?,
       registration_deadline=?, capacity=?, fee_amount=?, budget_amount=?, organizing_committee=?, category_id=?,
       requires_approval=?, status=? WHERE id=?`,
      [
        f.title,
        f.description,
        f.location,
        f.is_online,
        f.event_type,
        f.meeting_link,
        f.starts_at,
        f.ends_at,
        f.registration_deadline,
        f.capacity,
        f.fee_amount,
        f.budget_amount,
        f.organizing_committee,
        f.category_id,
        f.requires_approval,
        f.status,
        id,
      ]
    );
    logAudit({ req, action: 'event.edit', entityType: 'event', entityId: id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM events WHERE id = ?', [Number(req.params.id)]);
    logAudit({ req, action: 'event.delete', entityType: 'event', entityId: Number(req.params.id) });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Approval workflow ----
router.post('/:id/submit-approval', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    await pool.query(
      "UPDATE events SET requires_approval = 1, approval_status = 'pending', status = 'draft' WHERE id = ?",
      [id]
    );
    logAudit({ req, action: 'event.submit_approval', entityType: 'event', entityId: id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/approve', requirePermission('events.approve'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    await pool.query("UPDATE events SET approval_status = 'approved', status = 'published' WHERE id = ?", [id]);
    logAudit({ req, action: 'event.approve', entityType: 'event', entityId: id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/reject', requirePermission('events.approve'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    await pool.query("UPDATE events SET approval_status = 'rejected', status = 'draft' WHERE id = ?", [id]);
    logAudit({ req, action: 'event.reject', entityType: 'event', entityId: id, details: { reason: req.body?.reason || null } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Report: RSVP breakdown, attendance rate, feedback summary ----
router.get('/:id/report', async (req, res, next) => {
  try {
    const report = await eventReport(pool, Number(req.params.id));
    if (!report) return res.status(404).json({ error: 'Event not found.' });
    res.json(report);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/checkin', async (req, res, next) => {
  try {
    const eventId = Number(req.params.id);
    const userId = Number(req.body?.user_id);
    if (!userId) return res.status(400).json({ error: 'user_id is required.' });
    await pool.query(
      `INSERT INTO event_checkins (event_id, user_id, method, checked_in_by) VALUES (?, ?, 'manual', ?)
       ON DUPLICATE KEY UPDATE checked_in_at = checked_in_at`,
      [eventId, userId, req.member.id]
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
