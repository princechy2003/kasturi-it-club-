import { Router } from 'express';
import crypto from 'crypto';
import { pool, withTransaction } from '../../db.js';
import { requireLogin, requireRole } from '../../middleware/auth.js';
import { maybeAutoActivateMember } from '../../utils/adminKitc.js';
import { ensureMembershipInitialized } from '../../utils/membership.js';
import { logAudit } from '../../utils/audit.js';
import { invalidateMemberCache } from '../../middleware/auth.js';
import { sendMail } from '../../utils/email.js';

const router = Router();
// Secretary gets read access + the approve action (subject to the fee-paid
// barrier below); admin has no barrier anywhere in this file.
router.use(requireLogin, requireRole(['admin', 'secretary', 'co_secretary']));

router.get('/', async (req, res, next) => {
  try {
    const status = req.query.status;
    const search = req.query.search ? `%${req.query.search}%` : null;

    let sql = `SELECT u.id, u.username, u.status, u.last_login_at, u.created_at,
                      p.member_id, p.full_name, p.email, p.phone, p.academic_level, p.semester,
                      p.section, p.primary_interest, p.total_points, p.subgroup_id, sg.name AS subgroup_name,
                      p.recruited_by,
                      (SELECT mf.status FROM member_fees mf JOIN fee_types ft ON ft.id = mf.fee_type_id
                       WHERE mf.user_id = u.id AND ft.name = 'Registration Fee' ORDER BY mf.id DESC LIMIT 1) AS registration_fee_status
               FROM users u JOIN user_profiles p ON p.user_id = u.id
               LEFT JOIN subgroups sg ON sg.id = p.subgroup_id
               WHERE 1=1`;
    const params = [];
    if (status) {
      sql += ' AND u.status = ?';
      params.push(status);
    }
    if (search) {
      sql += ' AND (p.full_name LIKE ? OR p.member_id LIKE ? OR u.username LIKE ? OR p.email LIKE ?)';
      params.push(search, search, search, search);
    }
    sql += ' ORDER BY u.created_at DESC LIMIT 500';

    const [members] = await pool.query(sql, params);
    const ids = members.map((m) => m.id);
    let rolesByUser = {};
    if (ids.length) {
      const placeholders = ids.map(() => '?').join(',');
      const [roleRows] = await pool.query(
        `SELECT ur.user_id, r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id IN (${placeholders})`,
        ids
      );
      for (const r of roleRows) (rolesByUser[r.user_id] ||= []).push(r.name);
    }

    res.json({ members: members.map((m) => ({ ...m, roles: rolesByUser[m.id] || [] })) });
  } catch (err) {
    next(err);
  }
});

router.get('/roles', requireRole(['admin']), async (req, res, next) => {
  try {
    const [roles] = await pool.query('SELECT * FROM roles ORDER BY name');
    res.json({ roles });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query(
      `SELECT u.id, u.username, u.status, u.last_login_at, u.created_at,
              p.* FROM users u JOIN user_profiles p ON p.user_id = u.id WHERE u.id = ?`,
      [id]
    );
    const member = rows[0];
    if (!member) return res.status(404).json({ error: 'Member not found.' });
    const [roleRows] = await pool.query(
      'SELECT r.id, r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?',
      [id]
    );
    member.roles = roleRows;
    const [feeRows] = await pool.query(
      `SELECT mf.status FROM member_fees mf JOIN fee_types ft ON ft.id = mf.fee_type_id
       WHERE mf.user_id = ? AND ft.name = 'Registration Fee' ORDER BY mf.id DESC LIMIT 1`,
      [id]
    );
    member.registration_fee_status = feeRows[0]?.status || null;
    res.json({ member });
  } catch (err) {
    next(err);
  }
});

// Secretary can move pending -> active, but ONLY once the registration fee
// has reached the treasurer (status 'paid'). Admin can set any status with
// no barrier at all.
router.put('/:id/status', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const status = req.body?.status;
    if (!['pending', 'active', 'inactive', 'alumni'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status.' });
    }

    const isAdmin = req.member.roles.includes('admin');
    if (!isAdmin) {
      if (status !== 'active') {
        return res.status(403).json({ error: 'Secretary can only approve pending applications, not set this status.' });
      }
      const [feeRows] = await pool.query(
        `SELECT mf.status FROM member_fees mf JOIN fee_types ft ON ft.id = mf.fee_type_id
         WHERE mf.user_id = ? AND ft.name = 'Registration Fee' ORDER BY mf.id DESC LIMIT 1`,
        [id]
      );
      if (feeRows[0] && !['paid', 'waived'].includes(feeRows[0].status)) {
        return res.status(403).json({
          error: 'This member\u2019s registration fee has not reached the treasurer yet — it must be collected and accepted before you can approve them.',
        });
      }
    }

    await pool.query('UPDATE users SET status = ? WHERE id = ?', [status, id]);
    invalidateMemberCache(id);
    logAudit({ req, action: 'member.status_change', entityType: 'user', entityId: id, details: { status } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.put('/:id/profile', requireRole(['admin']), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { full_name, email, phone, academic_level, semester, section, primary_interest, assigned_track, subgroup_id } =
      req.body || {};
    await pool.query(
      `UPDATE user_profiles SET full_name=?, email=?, phone=?, academic_level=?, semester=?, section=?,
       primary_interest=?, assigned_track=?, subgroup_id=? WHERE user_id=?`,
      [
        full_name,
        email || null,
        phone || null,
        academic_level || null,
        semester || null,
        section || null,
        primary_interest || null,
        assigned_track || null,
        subgroup_id || null,
        id,
      ]
    );
    // The profile edit can change subgroup_id, which the session carries.
    invalidateMemberCache(id);
    logAudit({ req, action: 'member.profile_edit', entityType: 'user', entityId: id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Admin-triggered password reset: generates a reset link the same way
// the self-service /auth/forgot-password flow does (Phase 1), so an
// officer can help a locked-out member without ever seeing/setting
// their actual password.
router.post('/:id/reset-password', requireRole(['admin']), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query('SELECT email, full_name FROM user_profiles WHERE user_id = ?', [id]);
    if (!rows[0]) return res.status(404).json({ error: 'Member not found.' });

    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date(Date.CURRENT_TIMESTAMP + 60 * 60 * 1000);
    await pool.query(
      'INSERT INTO password_resets (user_id, token_hash, requested_by, expires_at) VALUES (?, ?, ?, ?)',
      [id, tokenHash, req.member.id, expiresAt]
    );
    // An admin forcing a reset also ends whatever sessions the member
    // already has open, in case the account is being taken over.
    await pool.query('UPDATE users SET token_version = token_version + 1 WHERE id = ?', [id]);
    invalidateMemberCache(id);

    const resetUrl = `${process.env.CLIENT_ORIGIN || 'http://localhost:5173'}/reset-password?token=${token}`;

    let delivered = false;
    if (rows[0].email) {
      const result = await sendMail({
        to: rows[0].email,
        subject: 'Your password has been reset by an administrator',
        text: `Hi ${rows[0].full_name || ''},\n\nAn admin started a password reset for your account. Use this link within 60 minutes to set a new password:\n${resetUrl}`,
      });
      delivered = result.delivered;
    }

    logAudit({ req, action: 'member.password_reset_triggered', entityType: 'user', entityId: id });
    res.json({
      ok: true,
      message: delivered ? 'A password reset email has been sent to the member.' : 'Reset link generated — email delivery is not configured, share this link with the member directly.',
      ...(delivered ? {} : { reset_url: resetUrl }),
    });
  } catch (err) {
    next(err);
  }
});

router.put('/:id/roles', requireRole(['admin']), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const roleNames = Array.isArray(req.body?.roles) ? req.body.roles : [];
    const [beforeRows] = await pool.query(
      'SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?',
      [id]
    );
    await withTransaction(async (conn) => {
      await conn.query('DELETE FROM user_roles WHERE user_id = ?', [id]);
      if (roleNames.length) {
        const placeholders = roleNames.map(() => '?').join(',');
        const [roleRows] = await conn.query(`SELECT id, name FROM roles WHERE name IN (${placeholders})`, roleNames);
        for (const r of roleRows) {
          await conn.query('INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES (?, ?, ?)', [
            id,
            r.id,
            req.member.id,
          ]);
        }
      }
      // Admins are added to the system without the fee barrier: making
      // someone admin activates them immediately and waives their
      // registration fee, if any is still outstanding.
      if (roleNames.includes('admin')) {
        await conn.query("UPDATE users SET status = 'active' WHERE id = ?", [id]);
        await conn.query(
          `UPDATE member_fees mf JOIN fee_types ft ON ft.id = mf.fee_type_id
           SET mf.status = 'waived' WHERE mf.user_id = ? AND ft.name = 'Registration Fee' AND mf.status != 'paid'`,
          [id]
        );
      }
    });
    // Roles decide what this member can reach, so drop the cached copy now
    // instead of letting the old roles live for up to 30 seconds.
    invalidateMemberCache(id);
    if (roleNames.includes('admin')) {
      await ensureMembershipInitialized(pool, id);
    }
    logAudit({
      req,
      action: 'member.role_change',
      entityType: 'user',
      entityId: id,
      details: { before: beforeRows.map((r) => r.name), after: roleNames },
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireRole(['admin']), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    logAudit({ req, action: 'member.delete', entityType: 'user', entityId: id });
    await pool.query('DELETE FROM users WHERE id = ?', [id]);
    invalidateMemberCache(id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
