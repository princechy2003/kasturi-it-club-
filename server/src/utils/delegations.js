import { withTransaction } from '../db.js';

/** SQL fragment for "this delegation is in its active date window right now" — reused everywhere so the definition can't drift between call sites. */
const DATE_WINDOW_SQL = '(start_date IS NULL OR start_date <= CURRENT_DATE) AND (end_date IS NULL OR end_date >= CURRENT_DATE)';

/**
 * Officer roles this user currently holds *through delegation* (not
 * their own user_roles) — i.e. full-role (module IS NULL), active,
 * date-window-valid delegations. This is what lets a co-leader or a
 * temporary Acting President use the officer's tools without holding
 * the role directly. Called from middleware/auth.js's loadMember.
 */
export async function delegatedRolesForUser(pool, userId) {
  const [rows] = await pool.query(
    `SELECT DISTINCT officer_role FROM delegations
     WHERE delegated_to = ? AND module IS NULL AND status = 'active' AND ${DATE_WINDOW_SQL}`,
    [userId]
  );
  return rows.map((r) => r.officer_role);
}

/** How many active, full-role (module IS NULL) co-leader delegations currently exist for this officer role — used to enforce club_settings.max_co_leaders. */
export async function countActiveCoLeaders(pool, officerRole) {
  const [[row]] = await pool.query(
    `SELECT COUNT(*) AS n FROM delegations
     WHERE officer_role = ? AND module IS NULL AND status = 'active' AND ${DATE_WINDOW_SQL}`,
    [officerRole]
  );
  return Number(row.n);
}

/**
 * Creates a delegation. Enforces the club's configured co-leader cap
 * for full-role (module IS NULL) delegations — narrower, module-scoped
 * delegations (e.g. "just event photography") don't count against the
 * cap, since those aren't really "co-leaders," they're task-specific
 * grants.
 */
export async function createDelegation(
  pool,
  { officerRole, delegatedTo, delegatedBy, module, scopeNote, startDate, endDate, approvalRequired }
) {
  return withTransaction(async (conn) => {
    if (!module) {
      const [[settings]] = await conn.query('SELECT max_co_leaders FROM club_settings WHERE id = 1');
      const max = settings?.max_co_leaders ?? 2;
      const current = await countActiveCoLeaders(conn, officerRole);
      if (current >= max) {
        throw Object.assign(
          new Error(
            `${officerRole} already has the maximum of ${max} co-leader(s). Revoke one first, or raise the limit in Club Settings.`
          ),
          { status: 400 }
        );
      }
    }
    const [result] = await conn.query(
      `INSERT INTO delegations (officer_role, delegated_to, delegated_by, module, scope_note, start_date, end_date, approval_required, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        officerRole,
        delegatedTo,
        delegatedBy,
        module || null,
        scopeNote || null,
        startDate || null,
        endDate || null,
        approvalRequired ? 1 : 0,
        approvalRequired ? 'pending' : 'active',
      ]
    );
    return result.insertId;
  });
}

export async function revokeDelegation(pool, id) {
  await pool.query("UPDATE delegations SET status = 'revoked' WHERE id = ?", [id]);
}

// NOTE: no caller today. If a route starts using this, it must also call
// invalidateMemberCache(delegated_to) — the delegate's roles change here.
// (Not imported here on purpose: middleware/auth.js already imports this
// file, so importing it back would make a cycle.)
export async function approveDelegation(pool, id, approverId) {
  await pool.query(
    "UPDATE delegations SET status = 'active', approved_by = ?, approved_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'pending'",
    [approverId, id]
  );
}
