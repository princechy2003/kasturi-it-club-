import { withTransaction } from '../db.js';

/** Adds `days` to a Date (or date string) and returns a Date at midnight UTC. */
function addDays(date, days) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + Number(days));
  return d;
}

function toDateOnly(d) {
  return new Date(d).toISOString().slice(0, 10);
}

/**
 * Pure function: given an expiry date and a grace period, what membership_status
 * should apply today? Exported mainly so it's unit-testable without a DB.
 */
export function computeMembershipStatus(expiryDate, gracePeriodDays, today = new Date()) {
  if (!expiryDate) return 'active'; // no membership assigned yet — don't invent a lapsed state
  const expiry = new Date(expiryDate);
  const graceEnd = addDays(expiry, gracePeriodDays || 0);
  const now = new Date(toDateOnly(today));
  if (now <= expiry) return 'active';
  if (now <= graceEnd) return 'grace';
  return 'lapsed';
}

/**
 * Called when a member first becomes active (registration fee paid/waived —
 * see utils/adminKitc.js maybeAutoActivateMember, and the admin role-grant
 * path in routes/admin/members.js). If they don't already have a membership
 * type assigned, gives them the default one and starts their first period.
 * Safe to call repeatedly — it's a no-op once membership_type_id is set.
 */
export async function ensureMembershipInitialized(pool, userId) {
  return withTransaction(async (conn) => {
    const [[profile]] = await conn.query('SELECT membership_type_id FROM user_profiles WHERE user_id = ?', [userId]);
    if (!profile || profile.membership_type_id) return false;

    const [[defaultType]] = await conn.query(
      "SELECT * FROM membership_types WHERE is_default = 1 AND status = 'active' ORDER BY id LIMIT 1"
    );
    if (!defaultType) return false; // no membership types configured — nothing to assign

    const start = toDateOnly(new Date());
    const expiry = toDateOnly(addDays(start, defaultType.duration_days));

    await conn.query(
      `UPDATE user_profiles
       SET membership_type_id = ?, membership_start_date = ?, membership_expiry_date = ?, membership_status = 'active'
       WHERE user_id = ?`,
      [defaultType.id, start, expiry, userId]
    );
    await conn.query(
      `INSERT INTO membership_renewals (user_id, membership_type_id, period_start, period_end, note)
       VALUES (?, ?, ?, ?, 'Initial membership period')`,
      [userId, defaultType.id, start, expiry]
    );
    return true;
  });
}

/**
 * Recomputes and persists membership_status for one member based on their
 * current membership_expiry_date + their membership type's grace period.
 * Cheap (single row), safe to call on every read of that member's own data.
 */
export async function syncMembershipStatus(pool, userId) {
  const [[row]] = await pool.query(
    `SELECT p.membership_expiry_date, COALESCE(mt.grace_period_days, 0) AS grace_period_days
     FROM user_profiles p LEFT JOIN membership_types mt ON mt.id = p.membership_type_id
     WHERE p.user_id = ?`,
    [userId]
  );
  if (!row) return null;
  const status = computeMembershipStatus(row.membership_expiry_date, row.grace_period_days);
  await pool.query('UPDATE user_profiles SET membership_status = ? WHERE user_id = ?', [status, userId]);
  return status;
}

/**
 * Bulk version — recomputes membership_status for every member with a
 * membership type assigned. Exposed as an admin-triggered action
 * (POST /api/admin/membership/recalculate) rather than a cron job, since
 * this environment has no scheduler; running it daily from any admin
 * visiting the Membership page keeps statuses fresh in practice.
 */
export async function syncMembershipStatusForAll(pool) {
  const [rows] = await pool.query(
    `SELECT p.user_id, p.membership_expiry_date, COALESCE(mt.grace_period_days, 0) AS grace_period_days
     FROM user_profiles p JOIN membership_types mt ON mt.id = p.membership_type_id`
  );
  let changed = 0;
  await withTransaction(async (conn) => {
    for (const row of rows) {
      const status = computeMembershipStatus(row.membership_expiry_date, row.grace_period_days);
      const [result] = await conn.query(
        "UPDATE user_profiles SET membership_status = ? WHERE user_id = ? AND membership_status != ?",
        [status, row.user_id, status]
      );
      changed += result.affectedRows;
    }
  });
  return { checked: rows.length, changed };
}

/**
 * Processes a renewal for one member: extends their membership period from
 * whichever is later (today or their current expiry — so renewing early
 * doesn't lose unused time), records the history row, and optionally
 * charges the membership type's renewal fee via the existing member_fees
 * ledger (same table/workflow the registration fee already uses).
 *
 * @param {object} opts
 * @param {number} opts.userId
 * @param {number} [opts.membershipTypeId] - switch membership type at renewal time; defaults to their current type
 * @param {'paid'|'pending'|'waived'} [opts.feeStatus] - if the type has a renewal fee, how to record it. Defaults to 'pending'.
 * @param {number} opts.renewedBy - staff user id processing this
 * @param {string} [opts.note]
 */
export async function processRenewal(pool, { userId, membershipTypeId, feeStatus = 'pending', renewedBy, note }) {
  return withTransaction(async (conn) => {
    const [[profile]] = await conn.query('SELECT membership_type_id, membership_expiry_date FROM user_profiles WHERE user_id = ?', [
      userId,
    ]);
    if (!profile) throw new Error('Member not found.');

    const typeId = membershipTypeId || profile.membership_type_id;
    if (!typeId) throw new Error('Member has no membership type to renew — assign one first.');

    const [[type]] = await conn.query('SELECT * FROM membership_types WHERE id = ?', [typeId]);
    if (!type) throw new Error('Membership type not found.');

    const today = new Date();
    const currentExpiry = profile.membership_expiry_date ? new Date(profile.membership_expiry_date) : null;
    const periodStart = toDateOnly(currentExpiry && currentExpiry > today ? currentExpiry : today);
    const periodEnd = toDateOnly(addDays(periodStart, type.duration_days));

    let feeId = null;
    if (type.renewal_fee_amount != null) {
      const [[feeType]] = await conn.query("SELECT id FROM fee_types WHERE name = 'Membership Renewal Fee'");
      if (feeType) {
        const [feeResult] = await conn.query(
          `INSERT INTO member_fees (user_id, fee_type_id, amount, status, due_date, paid_date, note, recorded_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            userId,
            feeType.id,
            type.renewal_fee_amount,
            feeStatus,
            feeStatus === 'pending' ? periodStart : null,
            feeStatus === 'paid' ? toDateOnly(today) : null,
            note || `Renewal for ${type.name} (${periodStart} – ${periodEnd})`,
            renewedBy,
          ]
        );
        feeId = feeResult.insertId;
      }
    }

    await conn.query(
      `UPDATE user_profiles
       SET membership_type_id = ?, membership_start_date = ?, membership_expiry_date = ?, membership_status = 'active'
       WHERE user_id = ?`,
      [typeId, periodStart, periodEnd, userId]
    );
    const [renewalResult] = await conn.query(
      `INSERT INTO membership_renewals (user_id, membership_type_id, period_start, period_end, fee_id, renewed_by, note)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [userId, typeId, periodStart, periodEnd, feeId, renewedBy, note || null]
    );

    return { renewalId: renewalResult.insertId, periodStart, periodEnd, feeId };
  });
}
