import { Router } from 'express';
import { pool } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';

const router = Router();
// Audit trail is admin-only — it's the record of what everyone else did.
router.use(requireLogin, requireRole(['admin']));

router.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.page_size) || 50));
    const offset = (page - 1) * pageSize;

    const params = [];
    let where = 'WHERE 1=1';
    if (req.query.action) {
      where += ' AND al.action LIKE ?';
      params.push(`%${req.query.action}%`);
    }
    if (req.query.entity_type) {
      where += ' AND al.entity_type = ?';
      params.push(req.query.entity_type);
    }
    if (req.query.user_id) {
      where += ' AND al.user_id = ?';
      params.push(Number(req.query.user_id));
    }

    const [rows] = await pool.query(
      `SELECT al.id, al.user_id, al.actor_role, al.action, al.entity_type, al.entity_id,
              al.details, al.ip_address, al.created_at, p.full_name AS actor_name, p.member_id AS actor_member_id
       FROM audit_logs al
       LEFT JOIN user_profiles p ON p.user_id = al.user_id
       ${where}
       ORDER BY al.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );
    const [countRows] = await pool.query(`SELECT COUNT(*) AS total FROM audit_logs al ${where}`, params);

    res.json({
      logs: rows.map((r) => ({ ...r, details: r.details ? (typeof r.details === 'string' ? JSON.parse(r.details) : r.details) : null })),
      page,
      page_size: pageSize,
      total: countRows[0].total,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
