import { withTransaction } from '../db.js';
import { ensureMembershipInitialized } from './membership.js';
import { shouldActivateMember } from './feeCustody.js';
import { invalidateMemberCache } from '../middleware/auth.js';

/** Recomputes user_profiles.total_points from point_transactions, inside the given connection. */
async function recomputeTotalPoints(conn, userId) {
  const [rows] = await conn.query(
    "SELECT COALESCE(SUM(points), 0) AS total FROM point_transactions WHERE user_id = ? AND status = 'valid'",
    [userId]
  );
  const total = Number(rows[0].total);
  await conn.query('UPDATE user_profiles SET total_points = ? WHERE user_id = ?', [Math.max(0, total), userId]);
  return total;
}

/**
 * Ensures a member_ranks row exists (status 'eligible') for every active rank
 * whose min_points they now meet, auto-approving ranks flagged auto_approve.
 * Also refreshes user_profiles.current_rank_id to the highest APPROVED rank.
 * Call after any points change.
 */
async function syncRanksForUser(conn, userId, actingAdminId = null) {
  const [[{ total }]] = await conn.query('SELECT total_points AS total FROM user_profiles WHERE user_id = ?', [userId]);
  const [ranks] = await conn.query("SELECT * FROM ranks WHERE status = 'active' AND min_points <= ? ORDER BY level ASC", [
    total,
  ]);

  for (const rank of ranks) {
    const [existing] = await conn.query('SELECT id, status FROM member_ranks WHERE user_id = ? AND rank_id = ?', [
      userId,
      rank.id,
    ]);
    if (existing.length) continue; // already eligible/approved — never downgrade automatically
    if (Number(rank.auto_approve) === 1) {
      await conn.query(
        `INSERT INTO member_ranks (user_id, rank_id, points_at_evaluation, status, approved_at, approved_by)
         VALUES (?, ?, ?, 'approved', CURRENT_TIMESTAMP, ?)`,
        [userId, rank.id, total, actingAdminId]
      );
    } else {
      await conn.query(
        `INSERT INTO member_ranks (user_id, rank_id, points_at_evaluation, status) VALUES (?, ?, ?, 'eligible')`,
        [userId, rank.id, total]
      );
    }
  }

  const [[topApproved]] = await conn.query(
    `SELECT r.id FROM member_ranks mr JOIN ranks r ON r.id = mr.rank_id
     WHERE mr.user_id = ? AND mr.status = 'approved' ORDER BY r.level DESC LIMIT 1`,
    [userId]
  );
  await conn.query('UPDATE user_profiles SET current_rank_id = ? WHERE user_id = ?', [topApproved?.id || null, userId]);
}

/** Awards (or deducts, if points < 0) points to a member and keeps caches in sync. */
export async function awardPoints(pool, userId, points, category, reason, awardedBy) {
  const id = await withTransaction(async (conn) => {
    const [result] = await conn.query(
      `INSERT INTO point_transactions (user_id, points, category, reason, awarded_by) VALUES (?, ?, ?, ?, ?)`,
      [userId, points, category, reason, awardedBy]
    );
    await recomputeTotalPoints(conn, userId);
    await syncRanksForUser(conn, userId, awardedBy);
    return result.insertId;
  });
  // total_points and current_rank_id are part of the cached session.
  invalidateMemberCache(userId);
  return id;
}

/** Voids a point transaction (soft-delete) and re-syncs caches. */
export async function voidPointTransaction(pool, transactionId) {
  let affectedUserId = null;
  const changed = await withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT user_id, status FROM point_transactions WHERE id = ?', [transactionId]);
    const tx = rows[0];
    if (!tx || tx.status === 'voided') return false;
    affectedUserId = tx.user_id;
    await conn.query("UPDATE point_transactions SET status = 'voided' WHERE id = ?", [transactionId]);
    await recomputeTotalPoints(conn, tx.user_id);
    await syncRanksForUser(conn, tx.user_id);
    return true;
  });
  if (changed) invalidateMemberCache(affectedUserId);
  return changed;
}

/** Approves a pending (eligible) member_ranks row, updating the current_rank_id cache. */
export async function approveRank(pool, memberRankId, approvedBy) {
  let affectedUserId = null;
  const changed = await withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT * FROM member_ranks WHERE id = ?', [memberRankId]);
    const mr = rows[0];
    if (!mr || mr.status !== 'eligible') return false;
    affectedUserId = mr.user_id;
    await conn.query("UPDATE member_ranks SET status = 'approved', approved_at = CURRENT_TIMESTAMP, approved_by = ? WHERE id = ?", [
      approvedBy,
      memberRankId,
    ]);
    await syncRanksForUser(conn, mr.user_id, approvedBy);
    return true;
  });
  if (changed) invalidateMemberCache(affectedUserId);
  return changed;
}

export async function rejectRank(pool, memberRankId) {
  const [result] = await pool.query("DELETE FROM member_ranks WHERE id = ? AND status = 'eligible'", [memberRankId]);
  return result.affectedRows > 0;
}

/** Runs eligibility sync for every active member — call after creating/editing a rank. */
export async function syncRanksForAllMembers(pool) {
  const [users] = await pool.query("SELECT id FROM users WHERE status = 'active'");
  await withTransaction(async (conn) => {
    for (const u of users) {
      await syncRanksForUser(conn, u.id);
    }
  });
  // Every active member's rank may have moved.
  invalidateMemberCache();
}

/** If a member's Registration Fee has reached 'paid' or 'waived' and they're
 * still pending, auto-activate them — the fee is the approval gate itself. */
export async function maybeAutoActivateMember(pool, userId) {
  const [rows] = await pool.query(
    `SELECT mf.status FROM member_fees mf JOIN fee_types ft ON ft.id = mf.fee_type_id
     WHERE mf.user_id = ? AND ft.name = 'Registration Fee' ORDER BY mf.id DESC LIMIT 1`,
    [userId]
  );
  const feeStatus = rows[0]?.status;
  if (shouldActivateMember(feeStatus)) {
    await pool.query("UPDATE users SET status = 'active' WHERE id = ? AND status = 'pending'", [userId]);
    // Phase 2: starting membership tracking the moment someone actually
    // becomes a member — not before, since a pending applicant isn't a
    // member yet and shouldn't accrue an expiry date.
    await ensureMembershipInitialized(pool, userId);
    // A pending member has no cached session, but a re-activation might.
    invalidateMemberCache(userId);
  }
}
