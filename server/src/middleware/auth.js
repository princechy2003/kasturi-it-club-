import jwt from 'jsonwebtoken';
import { pool } from '../db.js';
import { delegatedRolesForUser } from '../utils/delegations.js';

const COOKIE_NAME = 'itclub_session';
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

// ---------------------------------------------------------------------
// Session cache
//
// loadMember costs three queries (member + profile, roles, delegations)
// and it used to run on every authenticated request — including the
// notification badge that the app polls. At club size that is mostly
// the same three answers over and over.
//
// Keep the answer for 30 seconds. Anything that can change what a
// member is allowed to do calls invalidateMemberCache (see the routes
// for member status, roles, password and delegations), so the worst case
// is a 30-second window on a change that was already in flight.
// ---------------------------------------------------------------------
const MEMBER_CACHE_TTL_MS = 30_000;
const MEMBER_CACHE_MAX = 5000;
/** @type {Map<number, { member: object, expiresAt: number }>} */
const memberCache = new Map();

/** Drops one member from the cache, or the whole cache when called with no id. */
export function invalidateMemberCache(userId) {
  if (userId === undefined || userId === null) memberCache.clear();
  else memberCache.delete(Number(userId));
}

/**
 * Signs a login token. `tokenVersion` is copied from users.token_version;
 * bumping that column (on a password change) makes every older token
 * stop working, which is how a session gets cancelled.
 */
export function signSession(userId, tokenVersion = 0) {
  return jwt.sign({ uid: userId, tv: Number(tokenVersion) || 0 }, JWT_SECRET, { expiresIn: '30d' });
}

export function setSessionCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 30 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

/** Loads the full member row (users + user_profiles + roles) for a user id, or null. */
export async function loadMember(userId) {
  const [rows] = await pool.query(
    `SELECT u.id, u.username, u.status, u.token_version,
            p.member_id, p.full_name, p.email, p.phone, p.academic_level, p.semester,
            p.section, p.primary_interest, p.assigned_track, p.photo_path, p.bio,
            p.subgroup_id, p.total_points, p.current_rank_id, p.last_announcements_seen_at
     FROM users u JOIN user_profiles p ON p.user_id = u.id
     WHERE u.id = ?`,
    [userId]
  );
  const member = rows[0];
  if (!member || member.status !== 'active') return null;

  const [roleRows] = await pool.query(
    'SELECT r.name FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?',
    [member.id]
  );
  const roles = new Set(roleRows.map((r) => r.name));

  // Co-leaders (and a temporary Acting President) inherit the officer
  // role's system access via a full-role delegation — see
  // utils/delegations.js and PHASE 3/4/5 of the executive-system plan.
  // This is the successor to the old single-assistant
  // `officer_assistants` table (data already carried forward by
  // database/migrations/phase17_01_executive_delegation.sql).
  const delegatedRoles = await delegatedRolesForUser(pool, member.id);
  for (const r of delegatedRoles) roles.add(r);

  member.roles = [...roles];
  return member;
}

/**
 * loadMember, but served from the 30-second cache when possible. Returns a
 * shallow copy so a route that touches req.member cannot change what the
 * next request sees.
 */
async function cachedMember(userId) {
  const now = Date.CURRENT_TIMESTAMP;
  const hit = memberCache.get(userId);
  if (hit && hit.expiresAt > now) {
    return { ...hit.member, roles: [...hit.member.roles] };
  }

  const member = await loadMember(userId);
  if (!member) {
    memberCache.delete(userId);
    return null;
  }
  if (memberCache.size >= MEMBER_CACHE_MAX) memberCache.clear();
  memberCache.set(userId, { member, expiresAt: now + MEMBER_CACHE_TTL_MS });
  return { ...member, roles: [...member.roles] };
}

/** Express middleware: requires a valid session, attaches req.member. 401 JSON if missing/invalid. */
export async function requireLogin(req, res, next) {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) return res.status(401).json({ error: 'Not logged in.' });
    let payload;
    try {
      payload = jwt.verify(token, JWT_SECRET);
    } catch {
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }
    const member = await cachedMember(payload.uid);
    if (!member) {
      clearSessionCookie(res);
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }
    // A password change bumps users.token_version, so a token issued
    // before that change is refused here even though it has not expired.
    if (Number(payload.tv || 0) !== Number(member.token_version || 0)) {
      clearSessionCookie(res);
      return res.status(401).json({ error: 'Session ended. Please log in again.' });
    }
    delete member.token_version;
    req.member = member;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Requires the logged-in member to hold `permission` (a `resource.action`
 * string from the permissions table) via any of their roles. This is the
 * fine-grained sibling of requireRole below — see
 * server/src/middleware/permissions.js. Both can coexist: existing routes
 * keep working unchanged with requireRole, new/updated routes can adopt
 * requirePermission incrementally.
 */
export { requirePermission, attachPermissions } from './permissions.js';

/** Requires the logged-in member to hold at least one of `roles`. Call after requireLogin. */
export function requireRole(roles) {
  return (req, res, next) => {
    const memberRoles = req.member?.roles || [];
    if (!memberRoles.some((r) => roles.includes(r))) {
      return res.status(403).json({ error: 'You do not have permission to do that.' });
    }
    next();
  };
}

export { COOKIE_NAME };
