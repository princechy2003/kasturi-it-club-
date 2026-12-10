import { Router } from 'express';
import { pool } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';
import { maybeAutoActivateMember } from '../../utils/adminKitc.js';

const router = Router();
router.use(requireLogin, requireRole(['admin', 'treasurer', 'co_treasurer', 'president']));

router.get('/types', async (req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT * FROM fee_types ORDER BY name');
    res.json({ fee_types: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/types', async (req, res, next) => {
  try {
    const { name, description, default_amount } = req.body || {};
    if (!String(name || '').trim()) return res.status(400).json({ error: 'Name is required.' });
    const [result] = await pool.query('INSERT INTO fee_types (name, description, default_amount) VALUES (?, ?, ?)', [
      name.trim(),
      description || null,
      default_amount || null,
    ]);
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.put('/types/:id', async (req, res, next) => {
  try {
    const { name, description, default_amount, status } = req.body || {};
    await pool.query('UPDATE fee_types SET name=?, description=?, default_amount=?, status=? WHERE id=?', [
      name?.trim(),
      description || null,
      default_amount || null,
      ['active', 'inactive'].includes(status) ? status : 'active',
      Number(req.params.id),
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/records', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT mf.*, ft.name AS fee_type_name, p.full_name, p.member_id
       FROM member_fees mf JOIN fee_types ft ON ft.id = mf.fee_type_id JOIN user_profiles p ON p.user_id = mf.user_id
       ORDER BY mf.created_at DESC LIMIT 300`
    );
    res.json({ records: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/records', async (req, res, next) => {
  try {
    const { user_id, fee_type_id, amount, status, due_date, note } = req.body || {};
    const userId = Number(user_id);
    const feeTypeId = Number(fee_type_id);
    if (!userId || !feeTypeId || !amount) {
      return res.status(400).json({ error: 'Member, fee type, and amount are required.' });
    }
    const finalStatus = ['pending', 'paid', 'waived'].includes(status) ? status : 'pending';
    const [result] = await pool.query(
      `INSERT INTO member_fees (user_id, fee_type_id, amount, status, due_date, paid_date, note, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        feeTypeId,
        Number(amount),
        finalStatus,
        due_date || null,
        finalStatus === 'paid' ? new Date().toISOString().slice(0, 10) : null,
        note || null,
        req.member.id,
      ]
    );
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.put('/records/:id', async (req, res, next) => {
  try {
    const { status, note } = req.body || {};
    if (!['pending', 'paid', 'waived'].includes(status)) return res.status(400).json({ error: 'Invalid status.' });
    const feeId = Number(req.params.id);
    await pool.query('UPDATE member_fees SET status=?, note=?, paid_date=? WHERE id=?', [
      status,
      note || null,
      status === 'paid' ? new Date().toISOString().slice(0, 10) : null,
      feeId,
    ]);
    const [rows] = await pool.query('SELECT user_id FROM member_fees WHERE id = ?', [feeId]);
    if (rows[0]) await maybeAutoActivateMember(pool, rows[0].user_id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
