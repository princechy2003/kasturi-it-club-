import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { pool } from '../db.js';
import { loadMember, COOKIE_NAME } from './auth.js';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

export const PREVIEW_COOKIE = 'itclub_preview';
const BYPASS_ROLES = ['admin', 'president'];
const CACHE_TTL_MS = 3_000;

// Preview codes are never case-sensitive. Both the server and the client
// normalize a code with trim + lowercase before they compare it, so a code
// saved as "launch2026" also works as "LAUNCH2026".
export function normalizePreviewCode(code) {
  return String(code ?? '').trim().toLowerCase();
}

export function previewCookieValue(code) {
  const normalized = normalizePreviewCode(code);
  if (!normalized) return null;
  return crypto.createHmac('sha256', JWT_SECRET).update(normalized).digest('hex');
}

let cache = { value: null, expiresAt: 0 };

export function invalidateMaintenanceCache() {
  cache = { value: null, expiresAt: 0 };
}

export async function getMaintenanceSettings() {
  const now = Date.now();
  if (cache.value && cache.expiresAt > now) return cache.value;
  const [rows] = await pool.query(
    'SELECT maintenance_mode, maintenance_title, maintenance_message, preview_code FROM club_settings WHERE id = 1'
  );
  const row = rows[0] || {};
  const value = {
    mode: Number(row.maintenance_mode) === 1,
    title: row.maintenance_title || '',
    message: row.maintenance_message || '',
    preview_code: row.preview_code || '',
  };
  cache = { value, expiresAt: now + CACHE_TTL_MS };
  return value;
}

export function isPreviewUnlocked(req, storedCode) {
  const cookie = req.cookies?.[PREVIEW_COOKIE];
  const expected = previewCookieValue(storedCode);
  return !!(cookie && expected && cookie === expected);
}

// API paths that must keep working while maintenance mode is on: the launch
// page needs the public settings, preview unlock, staff login and session check.
const OPEN_PATHS = ['/health', '/settings/public', '/settings/preview', '/auth/login', '/auth/me', '/auth/logout'];

function isOpenPath(path) {
  return OPEN_PATHS.some((p) => path === p || path.startsWith(p + '/'));
}

/**
 * Blocks API access while maintenance mode is on, unless the visitor has
 * unlocked preview mode or is signed in as an admin/president (so staff can
 * turn maintenance mode back off). Mounted under /api.
 */
export async function maintenanceGate(req, res, next) {
  try {
    if (req.method === 'OPTIONS') return next();
    const settings = await getMaintenanceSettings();
    if (!settings.mode) return next();
    if (isOpenPath(req.path)) return next();
    if (isPreviewUnlocked(req, settings.preview_code)) return next();

    const token = req.cookies?.[COOKIE_NAME];
    if (token) {
      try {
        const payload = jwt.verify(token, JWT_SECRET);
        const member = await loadMember(payload.uid);
        if (
          member &&
          Number(payload.tv || 0) === Number(member.token_version || 0) &&
          member.roles.some((r) => BYPASS_ROLES.includes(r))
        ) {
          return next();
        }
      } catch {
        /* bad or stale token: treat as a normal visitor */
      }
    }

    return res.status(503).json({
      error: settings.title || 'We are getting ready to launch.',
      maintenance: true,
    });
  } catch (err) {
    next(err);
  }
}
