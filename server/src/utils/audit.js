import { pool } from '../db.js';

/**
 * Writes one row to audit_logs. Fire-and-forget by design: an audit
 * write should never fail the request it's describing, so any error
 * here is logged to the server console and swallowed.
 *
 * @param {object} opts
 * @param {import('express').Request} [opts.req] - if provided, actor
 *   (req.member) and ip_address are pulled from it automatically.
 * @param {number|null} [opts.userId] - explicit actor id (overrides req.member).
 * @param {string} opts.action - short verb, e.g. 'member.role_change'.
 * @param {string} [opts.entityType] - e.g. 'user', 'election', 'event'.
 * @param {number|string} [opts.entityId]
 * @param {object} [opts.details] - JSON-serializable context (before/after, etc).
 */
export async function logAudit(opts = {}) {
  try {
    const { req } = opts;
    const userId = opts.userId ?? req?.member?.id ?? null;
    const actorRole = req?.member?.roles?.[0] ?? null;
    const ip =
      opts.ip ?? req?.headers?.['x-forwarded-for']?.toString().split(',')[0]?.trim() ?? req?.socket?.remoteAddress ?? null;

    await pool.query(
      `INSERT INTO audit_logs (user_id, actor_role, action, entity_type, entity_id, details, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        actorRole,
        String(opts.action || '').slice(0, 60),
        opts.entityType ? String(opts.entityType).slice(0, 60) : null,
        opts.entityId ?? null,
        opts.details ? JSON.stringify(opts.details) : null,
        ip,
      ]
    );
  } catch (err) {
    // Never let audit logging break the actual request.
    console.error('[audit] failed to write log entry:', err.message);
  }
}

/** Express middleware factory: logs after a successful response (2xx/3xx). */
export function auditAction(action, { entityType, entityId, details } = {}) {
  return (req, res, next) => {
    res.on('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 400) {
        logAudit({
          req,
          action,
          entityType: typeof entityType === 'function' ? entityType(req) : entityType,
          entityId: typeof entityId === 'function' ? entityId(req) : entityId ?? req.params?.id,
          details: typeof details === 'function' ? details(req) : details,
        });
      }
    });
    next();
  };
}
