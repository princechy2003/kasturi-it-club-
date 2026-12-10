import { pool } from '../db.js';

// Tiny in-process cache: role -> permission names. Permissions change
// rarely (an admin editing role_permissions directly in the DB), so a
// short TTL keeps this from adding a query to every request while
// still picking up changes within a few seconds.
const CACHE_TTL_MS = 30_000;
let cache = { at: 0, byRole: new Map() };

async function loadRolePermissionMap() {
  if (Date.CURRENT_TIMESTAMP - cache.at < CACHE_TTL_MS && cache.byRole.size) return cache.byRole;
  const [rows] = await pool.query(
    `SELECT r.name AS role_name, p.name AS permission_name
     FROM role_permissions rp
     JOIN roles r ON r.id = rp.role_id
     JOIN permissions p ON p.id = rp.permission_id`
  );
  const byRole = new Map();
  for (const row of rows) {
    if (!byRole.has(row.role_name)) byRole.set(row.role_name, new Set());
    byRole.get(row.role_name).add(row.permission_name);
  }
  cache = { at: Date.CURRENT_TIMESTAMP, byRole };
  return byRole;
}

/** Returns the de-duplicated list of permission names granted by any of `roleNames`. */
export async function permissionsForRoles(roleNames) {
  const byRole = await loadRolePermissionMap();
  const perms = new Set();
  for (const role of roleNames || []) {
    for (const p of byRole.get(role) || []) perms.add(p);
  }
  return [...perms];
}

/**
 * Express middleware: requires the logged-in member (req.member, set by
 * requireLogin) to hold `permission` via at least one of their roles.
 * Attaches req.member.permissions as a side effect so downstream
 * handlers/views can check other permissions without another query.
 */
export function requirePermission(permission) {
  return async (req, res, next) => {
    try {
      const roles = req.member?.roles || [];
      const granted = await permissionsForRoles(roles);
      req.member.permissions = granted;
      if (!granted.includes(permission)) {
        return res.status(403).json({ error: 'You do not have permission to do that.' });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

/** Call once after requireLogin to populate req.member.permissions without gating the route. */
export async function attachPermissions(req, res, next) {
  try {
    if (req.member) {
      req.member.permissions = await permissionsForRoles(req.member.roles || []);
    }
    next();
  } catch (err) {
    next(err);
  }
}

export function clearPermissionsCache() {
  cache = { at: 0, byRole: new Map() };
}
