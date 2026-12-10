import { Router } from 'express';
import { pool } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';

const router = Router();

const STAFF_ROLES = [
  'admin',
  'president',
  'vice_president',
  'treasurer',
  'secretary',
  'public_relations_head',
  'co_vice_president',
  'co_secretary',
  'co_treasurer',
  'co_public_relations_head',
  'group_leader',
];

router.use(requireLogin, requireRole(STAFF_ROLES));

// Minimal, non-sensitive member list for pickers/dropdowns (assign officer,
// record a fee, manage a subgroup roster, etc.) — any staff role can read
// this, unlike the full /admin/members endpoint.
router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT u.id, p.member_id, p.full_name, p.photo_path
       FROM users u JOIN user_profiles p ON p.user_id = u.id
       WHERE u.status = 'active' ORDER BY p.full_name ASC LIMIT 500`
    );
    res.json({ members: rows });
  } catch (err) {
    next(err);
  }
});

export default router;
