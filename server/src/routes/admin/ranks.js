import { Router } from 'express';
import { pool } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';
import { approveRank, rejectRank, syncRanksForAllMembers } from '../../utils/adminKitc.js';

const router = Router();
router.use(requireLogin, requireRole(['admin']));

router.get('/', async (req, res, next) => {
  try {
    const [ranks] = await pool.query('SELECT * FROM ranks ORDER BY level ASC');
    res.json({ ranks });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { name, level, description, min_points, icon, auto_approve } = req.body || {};
    if (!String(name || '').trim() || level === undefined) {
      return res.status(400).json({ error: 'Name and level are required.' });
    }
    const [result] = await pool.query(
      'INSERT INTO ranks (name, level, description, min_points, icon, auto_approve) VALUES (?, ?, ?, ?, ?, ?)',
      [name.trim(), Number(level), description || null, Number(min_points || 0), icon || null, auto_approve ? 1 : 0]
    );
    await syncRanksForAllMembers(pool);
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { name, level, description, min_points, icon, auto_approve, status } = req.body || {};
    await pool.query(
      'UPDATE ranks SET name=?, level=?, description=?, min_points=?, icon=?, auto_approve=?, status=? WHERE id=?',
      [
        name?.trim(),
        Number(level),
        description || null,
        Number(min_points || 0),
        icon || null,
        auto_approve ? 1 : 0,
        ['active', 'inactive'].includes(status) ? status : 'active',
        Number(req.params.id),
      ]
    );
    await syncRanksForAllMembers(pool);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM ranks WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/pending/list', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT mr.*, r.name AS rank_name, r.icon, p.full_name, p.member_id
       FROM member_ranks mr JOIN ranks r ON r.id = mr.rank_id JOIN user_profiles p ON p.user_id = mr.user_id
       WHERE mr.status = 'eligible' ORDER BY mr.eligible_at ASC`
    );
    res.json({ pending: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/pending/:memberRankId/approve', async (req, res, next) => {
  try {
    const ok = await approveRank(pool, Number(req.params.memberRankId), req.member.id);
    if (!ok) return res.status(409).json({ error: 'This rank is no longer pending.' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/pending/:memberRankId/reject', async (req, res, next) => {
  try {
    const ok = await rejectRank(pool, Number(req.params.memberRankId));
    if (!ok) return res.status(409).json({ error: 'This rank is no longer pending.' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
