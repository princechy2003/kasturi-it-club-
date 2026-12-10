import { Router } from 'express';
import { pool, withTransaction } from '../db.js';
import { requireLogin } from '../middleware/auth.js';
import { userHasAnyRole } from '../utils/helpers.js';

const router = Router();
router.use(requireLogin);

const CREATOR_ROLES = [
  'admin',
  'president',
  'vice_president',
  'co_vice_president',
  'secretary',
  'co_secretary',
  'public_relations_head',
  'co_public_relations_head',
  'group_leader',
];

router.get('/', async (req, res, next) => {
  try {
    const member = req.member;
    let sql = `SELECT p.*, sg.name AS subgroup_name FROM polls p LEFT JOIN subgroups sg ON sg.id = p.subgroup_id
               WHERE p.scope = 'club'`;
    const params = [];
    if (member.subgroup_id) {
      sql = `SELECT p.*, sg.name AS subgroup_name FROM polls p LEFT JOIN subgroups sg ON sg.id = p.subgroup_id
             WHERE p.scope = 'club' OR (p.scope = 'subgroup' AND p.subgroup_id = ?)`;
      params.push(member.subgroup_id);
    }
    sql += " ORDER BY (p.status = 'open') DESC, p.created_at DESC LIMIT 100";
    const [polls] = await pool.query(sql, params);

    const ids = polls.map((p) => p.id);
    let myVotes = {};
    let counts = {};
    if (ids.length) {
      const placeholders = ids.map(() => '?').join(',');
      const [voteRows] = await pool.query(`SELECT poll_id, option_index FROM poll_votes WHERE user_id = ? AND poll_id IN (${placeholders})`, [
        member.id,
        ...ids,
      ]);
      for (const v of voteRows) myVotes[v.poll_id] = v.option_index;

      const [countRows] = await pool.query(
        `SELECT poll_id, option_index, COUNT(*) AS c FROM poll_votes WHERE poll_id IN (${placeholders}) GROUP BY poll_id, option_index`,
        ids
      );
      for (const c of countRows) {
        (counts[c.poll_id] ||= {})[c.option_index] = Number(c.c);
      }
    }

    res.json({
      polls: polls.map((p) => ({
        ...p,
        options: JSON.parse(p.options),
        my_vote: myVotes[p.id] ?? null,
        results: counts[p.id] || {},
      })),
      can_create: userHasAnyRole(member.roles, CREATOR_ROLES),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    if (!userHasAnyRole(req.member.roles, CREATOR_ROLES)) {
      return res.status(403).json({ error: 'You do not have permission to create polls.' });
    }
    const { question, options, scope, closes_at } = req.body || {};
    const opts = Array.isArray(options) ? options.map((o) => String(o).trim()).filter(Boolean) : [];
    if (!String(question || '').trim() || opts.length < 2) {
      return res.status(400).json({ error: 'A question and at least two options are required.' });
    }

    let finalScope = 'club';
    let subgroupId = null;
    if (scope === 'subgroup') {
      if (!req.member.subgroup_id && !req.member.roles.includes('admin')) {
        return res.status(400).json({ error: 'You are not in a subgroup.' });
      }
      finalScope = 'subgroup';
      subgroupId = req.member.subgroup_id || Number(req.body.subgroup_id) || null;
      if (!subgroupId) return res.status(400).json({ error: 'A subgroup is required for a subgroup-scoped poll.' });
    }
    // Only club-wide leadership roles may post club-wide polls.
    if (
      finalScope === 'club' &&
      !userHasAnyRole(req.member.roles, [
        'admin',
        'president',
        'vice_president',
        'co_vice_president',
        'public_relations_head',
        'co_public_relations_head',
      ])
    ) {
      return res.status(403).json({ error: 'Only club leadership can post club-wide polls. Try a subgroup poll instead.' });
    }

    const [result] = await pool.query(
      'INSERT INTO polls (question, options, scope, subgroup_id, closes_at, created_by) VALUES (?, ?, ?, ?, ?, ?)',
      [question.trim(), JSON.stringify(opts), finalScope, subgroupId, closes_at || null, req.member.id]
    );
    res.json({ ok: true, id: result.insertId });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/vote', async (req, res, next) => {
  try {
    const pollId = Number(req.params.id);
    const optionIndex = Number(req.body?.option_index);

    await withTransaction(async (conn) => {
      const [rows] = await conn.query("SELECT * FROM polls WHERE id = ? AND status = 'open' FOR UPDATE", [pollId]);
      const poll = rows[0];
      if (!poll) throw Object.assign(new Error('This poll is not open.'), { status: 404 });
      const options = JSON.parse(poll.options);
      if (Number.isNaN(optionIndex) || optionIndex < 0 || optionIndex >= options.length) {
        throw Object.assign(new Error('Invalid option.'), { status: 400 });
      }
      if (poll.scope === 'subgroup' && poll.subgroup_id !== req.member.subgroup_id && !req.member.roles.includes('admin')) {
        throw Object.assign(new Error('This poll is not visible to you.'), { status: 403 });
      }
      await conn.query(
        `INSERT INTO poll_votes (poll_id, user_id, option_index) VALUES (?, ?, ?)
         ON CONFLICT (poll_id, user_id) DO UPDATE SET option_index = excluded.option_index`,
        [pollId, req.member.id, optionIndex]
      );
    });
    res.json({ ok: true });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

router.post('/:id/close', async (req, res, next) => {
  try {
    const pollId = Number(req.params.id);
    const [rows] = await pool.query('SELECT created_by FROM polls WHERE id = ?', [pollId]);
    if (!rows[0]) return res.status(404).json({ error: 'Poll not found.' });
    const isOwner = rows[0].created_by === req.member.id;
    if (!isOwner && !req.member.roles.includes('admin')) {
      return res.status(403).json({ error: 'Only the poll creator or an admin can close this poll.' });
    }
    await pool.query("UPDATE polls SET status = 'closed' WHERE id = ?", [pollId]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
