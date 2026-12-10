import { Router } from 'express';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { pool, withTransaction } from '../db.js';
import {
  requireLogin,
  signSession,
  setSessionCookie,
  clearSessionCookie,
  loadMember,
  invalidateMemberCache,
} from '../middleware/auth.js';
import { sendMail } from '../utils/email.js';
import { logAudit } from '../utils/audit.js';
import { authLimiter } from '../middleware/security.js';
import {
  MEMBER_PROFILE_FIELDS,
  collectProfileSubmission,
  profileOptionChoices,
  memberIdInsertWithRetry,
  newUuid,
  isLocked,
} from '../utils/helpers.js';

const router = Router();

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 10;

const UPLOAD_DIR = process.env.DATA_DIR
  ? path.join(process.env.DATA_DIR, 'uploads', 'candidates')
  : path.resolve(process.cwd(), '../server-uploads/candidates');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => {
      const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.mimetype] || 'jpg';
      cb(null, crypto.randomBytes(16).toString('hex') + '.' + ext);
    },
  }),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype));
  },
});

async function findUserByUsernameOrEmail(identifier) {
  identifier = identifier.trim();
  if (!identifier) return null;
  let rows;
  if (identifier.includes('@')) {
    [rows] = await pool.query(
      `SELECT u.* FROM users u JOIN user_profiles p ON p.user_id = u.id
       WHERE LOWER(p.email) = LOWER(?) LIMIT 1`,
      [identifier]
    );
  } else {
    [rows] = await pool.query('SELECT * FROM users WHERE username = ? LIMIT 1', [identifier]);
  }
  return rows[0] || null;
}

router.post('/register', authLimiter, async (req, res, next) => {
  try {
    const body = req.body || {};
    const fullName = String(body.full_name || '').trim();
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    const confirm = String(body.confirm_password || '');

    if (!fullName || !username) {
      return res.status(400).json({ error: 'Please fill in Full Name and Username.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }
    if (password !== confirm) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }
    if (!body.agree_conduct) {
      return res.status(400).json({ error: 'You must read and agree to the Code of Conduct to apply for membership.' });
    }

    const [conductRows] = await pool.query('SELECT version FROM code_of_conduct WHERE id = 1');
    const conductVersion = conductRows[0]?.version || 1;
    const recruitedBy = body.recruited_by ? String(body.recruited_by).trim().slice(0, 150) : null;

    let memberId;
    try {
      memberId = await withTransaction(async (conn) => {
        const profile = await collectProfileSubmission(conn, body, profileOptionChoices);
        const uuid = newUuid();
        const hash = await bcrypt.hash(password, 10);
        const [userResult] = await conn.query(
          `INSERT INTO users (uuid, username, password_hash, status, agreed_conduct_version, agreed_conduct_at)
           VALUES (?, ?, ?, 'pending', ?, CURRENT_TIMESTAMP)`,
          [uuid, username, hash, conductVersion]
        );
        const userId = userResult.insertId;

        const assignedMemberId = await memberIdInsertWithRetry(conn, async (mid) => {
          await conn.query(
            `INSERT INTO user_profiles (user_id, member_id, full_name, email, phone, academic_level, semester, section, primary_interest, assigned_track, recruited_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              userId,
              mid,
              fullName,
              profile.email,
              profile.phone,
              profile.academic_level,
              profile.semester,
              profile.section,
              profile.primary_interest,
              profile.assigned_track,
              recruitedBy,
            ]
          );
        });

        await conn.query(
          "INSERT INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE name = 'member'",
          [userId]
        );

        // Registration fee starts the custody chain: pending -> collected (by
        // whoever recruited/collected cash) -> paid (treasurer accepts).
        const [feeTypeRows] = await conn.query("SELECT id, default_amount FROM fee_types WHERE name = 'Registration Fee' LIMIT 1");
        if (feeTypeRows[0]) {
          await conn.query(
            `INSERT INTO member_fees (user_id, fee_type_id, amount, status) VALUES (?, ?, ?, 'pending')`,
            [userId, feeTypeRows[0].id, feeTypeRows[0].default_amount || 0]
          );
        }

        return assignedMemberId;
      });
    } catch (err) {
      if (String(err?.message || '').includes('username')) {
        return res.status(409).json({ error: 'That Username is already in use. Please choose another.' });
      }
      throw err;
    }

    res.json({
      ok: true,
      member_id: memberId,
      message: `Application submitted! Your Member ID is ${memberId}. Your account is pending approval.`,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', authLimiter, async (req, res, next) => {
  try {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    if (!username || !password) {
      return res.status(400).json({ error: 'Please enter both username/email and password.' });
    }

    const user = await findUserByUsernameOrEmail(username);

    if (user && isLocked(user.locked_until)) {
      return res.status(423).json({ error: 'This account is temporarily locked due to repeated failed attempts. Try again later.' });
    }
    if (user && user.status === 'pending') {
      return res.status(403).json({ error: 'Your membership application is still pending approval by a club admin.' });
    }

    const ok = user && user.status === 'active' && (await bcrypt.compare(password, user.password_hash));

    if (ok) {
      await pool.query('UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = CURRENT_TIMESTAMP WHERE id = ?', [user.id]);
      const token = signSession(user.id, user.token_version);
      setSessionCookie(res, token);
      const member = await loadMember(user.id);
      delete member.token_version;
      // Only staff logins are worth an audit trail entry — logging
      // every member login would just be noise in the admin log.
      if (member.roles.some((r) => r !== 'member')) {
        logAudit({ userId: user.id, action: 'auth.login', entityType: 'user', entityId: user.id, req });
      }
      return res.json({ ok: true, member });
    }

    if (user) {
      const attempts = Number(user.failed_attempts) + 1;
      let lockUntil = null;
      if (attempts >= MAX_ATTEMPTS) {
        lockUntil = new Date(Date.CURRENT_TIMESTAMP + LOCK_MINUTES * 60 * 1000);
      }
      await pool.query('UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?', [attempts, lockUntil, user.id]);
    }
    return res.status(401).json({ error: 'Invalid username or password.' });
  } catch (err) {
    next(err);
  }
});

const RESET_TOKEN_MINUTES = 60;

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// Self-service "forgot password". Always returns the same generic
// message regardless of whether the identifier matched an account —
// this avoids leaking which usernames/emails exist. If SMTP isn't
// configured yet (see server/src/utils/email.js), the reset link is
// also echoed back in the JSON response outside production, so this
// still works end-to-end during setup/testing.
router.post('/forgot-password', authLimiter, async (req, res, next) => {
  try {
    const identifier = String(req.body?.identifier || '').trim();
    const generic = { ok: true, message: 'If that account exists, a password reset link has been sent.' };
    if (!identifier) return res.json(generic);

    const user = await findUserByUsernameOrEmail(identifier);
    if (!user) return res.json(generic);

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.CURRENT_TIMESTAMP + RESET_TOKEN_MINUTES * 60 * 1000);
    await pool.query(
      'INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
      [user.id, hashToken(token), expiresAt]
    );

    const [profileRows] = await pool.query('SELECT email, full_name FROM user_profiles WHERE user_id = ?', [user.id]);
    const email = profileRows[0]?.email;
    const resetUrl = `${process.env.CLIENT_ORIGIN || 'http://localhost:5173'}/reset-password?token=${token}`;

    if (email) {
      await sendMail({
        to: email,
        subject: 'Reset your password',
        text: `Hi ${profileRows[0]?.full_name || ''},\n\nUse this link to reset your password (valid ${RESET_TOKEN_MINUTES} minutes):\n${resetUrl}\n\nIf you didn't request this, you can ignore this email.`,
      });
    }

    logAudit({ userId: user.id, action: 'auth.password_reset_requested', entityType: 'user', entityId: user.id, req });

    res.json(process.env.NODE_ENV === 'production' ? generic : { ...generic, dev_reset_url: resetUrl });
  } catch (err) {
    next(err);
  }
});

router.post('/reset-password', authLimiter, async (req, res, next) => {
  try {
    const token = String(req.body?.token || '');
    const newPassword = String(req.body?.new_password || '');
    const confirmPassword = String(req.body?.confirm_password || '');
    if (!token) return res.status(400).json({ error: 'Missing reset token.' });
    if (newPassword.length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    if (newPassword !== confirmPassword) return res.status(400).json({ error: 'Passwords do not match.' });

    const [rows] = await pool.query(
      `SELECT * FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > CURRENT_TIMESTAMP LIMIT 1`,
      [hashToken(token)]
    );
    const reset = rows[0];
    if (!reset) return res.status(400).json({ error: 'This reset link is invalid or has expired. Please request a new one.' });

    const newHash = await bcrypt.hash(newPassword, 10);
    await withTransaction(async (conn) => {
      await conn.query(
        'UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL, token_version = token_version + 1 WHERE id = ?',
        [newHash, reset.user_id]
      );
      await conn.query('UPDATE password_resets SET used_at = CURRENT_TIMESTAMP WHERE id = ?', [reset.id]);
      // Any other still-outstanding reset links for this account are
      // invalidated too, so an old leaked link can't be used later.
      await conn.query('UPDATE password_resets SET used_at = CURRENT_TIMESTAMP WHERE user_id = ? AND used_at IS NULL', [reset.user_id]);
    });

    invalidateMemberCache(reset.user_id);
    logAudit({ userId: reset.user_id, action: 'auth.password_reset_completed', entityType: 'user', entityId: reset.user_id, req });
    res.json({ ok: true, message: 'Password updated. You can now log in with your new password.' });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/me', requireLogin, (req, res) => {
  res.json({ member: req.member });
});

router.get('/profile-options/:listType', async (req, res, next) => {
  try {
    const choices = await profileOptionChoices(pool, req.params.listType);
    res.json({ choices });
  } catch (err) {
    next(err);
  }
});

router.get('/profile-fields', (req, res) => {
  res.json({ fields: MEMBER_PROFILE_FIELDS });
});

router.put('/profile', requireLogin, upload.single('photo'), async (req, res, next) => {
  try {
    const body = req.body || {};
    const profile = await collectProfileSubmission(pool, body, profileOptionChoices);
    const bio = String(body.bio || '').trim() || null;

    let photoFilename = null;
    if (req.file) {
      photoFilename = req.file.filename;
      if (req.member.photo_path) {
        try {
          fs.unlinkSync(path.join(UPLOAD_DIR, req.member.photo_path));
        } catch {
          /* ignore */
        }
      }
    }

    if (photoFilename) {
      await pool.query(
        `UPDATE user_profiles SET email=?, phone=?, academic_level=?, semester=?, section=?, primary_interest=?, assigned_track=?, bio=?, photo_path=? WHERE user_id=?`,
        [
          profile.email,
          profile.phone,
          profile.academic_level,
          profile.semester,
          profile.section,
          profile.primary_interest,
          profile.assigned_track,
          bio,
          photoFilename,
          req.member.id,
        ]
      );
    } else {
      await pool.query(
        `UPDATE user_profiles SET email=?, phone=?, academic_level=?, semester=?, section=?, primary_interest=?, assigned_track=?, bio=? WHERE user_id=?`,
        [
          profile.email,
          profile.phone,
          profile.academic_level,
          profile.semester,
          profile.section,
          profile.primary_interest,
          profile.assigned_track,
          bio,
          req.member.id,
        ]
      );
    }
    const member = await loadMember(req.member.id);
    res.json({ ok: true, member });
  } catch (err) {
    next(err);
  }
});

router.post('/profile/photo', requireLogin, upload.single('photo'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Please select an image file.' });
    if (req.member.photo_path) {
      try {
        fs.unlinkSync(path.join(UPLOAD_DIR, req.member.photo_path));
      } catch {
        /* ignore */
      }
    }
    await pool.query('UPDATE user_profiles SET photo_path = ? WHERE user_id = ?', [req.file.filename, req.member.id]);
    const member = await loadMember(req.member.id);
    res.json({ ok: true, member });
  } catch (err) {
    next(err);
  }
});

router.put('/profile/password', requireLogin, async (req, res, next) => {
  try {
    const currentPassword = String(req.body?.current_password || '');
    const newPassword = String(req.body?.new_password || '');
    const confirmPassword = String(req.body?.confirm_password || '');

    const [rows] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [req.member.id]);
    const hash = rows[0]?.password_hash;

    if (!hash || !(await bcrypt.compare(currentPassword, hash))) {
      return res.status(400).json({ error: 'Your current password is incorrect.' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'New password and confirmation do not match.' });
    }
    if (await bcrypt.compare(newPassword, hash)) {
      return res.status(400).json({ error: 'New password must be different from your current password.' });
    }
    const newHash = await bcrypt.hash(newPassword, 10);
    // Bumping token_version signs out every other device. This device gets
    // a fresh cookie below so the member is not thrown out of the page they
    // are standing on.
    await pool.query('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', [
      newHash,
      req.member.id,
    ]);
    const [tvRows] = await pool.query('SELECT token_version FROM users WHERE id = ?', [req.member.id]);
    invalidateMemberCache(req.member.id);
    setSessionCookie(res, signSession(req.member.id, tvRows[0]?.token_version || 0));
    res.json({ ok: true, message: 'Password updated. Other devices have been signed out.' });
  } catch (err) {
    next(err);
  }
});

router.get('/profile/attendance', requireLogin, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT ev.title, ev.starts_at, c.checked_in_at, c.method
       FROM event_checkins c JOIN events ev ON ev.id = c.event_id
       WHERE c.user_id = ? ORDER BY c.checked_in_at DESC`,
      [req.member.id]
    );
    res.json({ attendance: rows });
  } catch (err) {
    next(err);
  }
});

export { UPLOAD_DIR };
export default router;
