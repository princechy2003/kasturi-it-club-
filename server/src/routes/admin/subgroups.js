import { Router } from 'express';
import { pool, withTransaction } from '../../db.js';
import { requireLogin, requireRole, invalidateMemberCache } from '../../middleware/auth.js';

const router = Router();
router.use(requireLogin, requireRole(['admin', 'vice_president', 'co_vice_president']));

router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT sg.*, lu.full_name AS leader_name, au.full_name AS assistant_name,
              (SELECT COUNT(*) FROM user_profiles p WHERE p.subgroup_id = sg.id) AS member_count
       FROM subgroups sg
       LEFT JOIN user_profiles lu ON lu.user_id = sg.leader_user_id
       LEFT JOIN user_profiles au ON au.user_id = sg.assistant_leader_id
       ORDER BY sg.name`
    );
    res.json({ subgroups: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { name, description, leader_user_id, assistant_leader_id, meeting_link, meeting_schedule } = req.body || {};
    if (!String(name || '').trim()) return res.status(400).json({ error: 'Name is required.' });
    const [result] = await pool.query(
      'INSERT INTO subgroups (name, description, leader_user_id, assistant_leader_id, meeting_link, meeting_schedule) VALUES (?, ?, ?, ?, ?, ?)',
      [name.trim(), description || null, leader_user_id || null, assistant_leader_id || null, meeting_link || null, meeting_schedule || null]
    );
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const { name, description, leader_user_id, assistant_leader_id, status, meeting_link, meeting_schedule } = req.body || {};
    await pool.query(
      `UPDATE subgroups SET name=?, description=?, leader_user_id=?, assistant_leader_id=?, status=?, meeting_link=?, meeting_schedule=? WHERE id=?`,
      [
        name?.trim(),
        description || null,
        leader_user_id || null,
        assistant_leader_id || null,
        ['active', 'inactive'].includes(status) ? status : 'active',
        meeting_link || null,
        meeting_schedule || null,
        Number(req.params.id),
      ]
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await pool.query('DELETE FROM subgroups WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/members', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT p.user_id, p.full_name, p.member_id FROM user_profiles p WHERE p.subgroup_id = ? ORDER BY p.full_name`,
      [Number(req.params.id)]
    );
    res.json({ members: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/members', async (req, res, next) => {
  try {
    const subgroupId = Number(req.params.id);
    const userId = Number(req.body?.user_id);
    if (!userId) return res.status(400).json({ error: 'user_id is required.' });
    await withTransaction(async (conn) => {
      await conn.query('UPDATE subgroup_members SET left_at = CURRENT_TIMESTAMP WHERE user_id = ? AND left_at IS NULL', [userId]);
      await conn.query('INSERT INTO subgroup_members (subgroup_id, user_id) VALUES (?, ?)', [subgroupId, userId]);
      await conn.query('UPDATE user_profiles SET subgroup_id = ? WHERE user_id = ?', [subgroupId, userId]);
    });
    // subgroup_id is part of the cached session (it drives the dashboard
    // and subgroup-scoped polls).
    invalidateMemberCache(userId);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id/members/:userId', async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    await withTransaction(async (conn) => {
      await conn.query('UPDATE subgroup_members SET left_at = CURRENT_TIMESTAMP WHERE subgroup_id = ? AND user_id = ? AND left_at IS NULL', [
        Number(req.params.id),
        userId,
      ]);
      await conn.query('UPDATE user_profiles SET subgroup_id = NULL WHERE user_id = ?', [userId]);
    });
    invalidateMemberCache(userId);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
