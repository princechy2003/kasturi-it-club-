/**
 * Registration-fee custody chain.
 *
 * A registration fee is the club's membership gate, so its state machine is
 * deliberately tiny and enforced by SQL guards rather than by callers:
 *
 *   pending ──collect──▶ collected ──accept──▶ paid
 *      └─────────────waive────────────────────▶ waived
 *
 * `paid` and `waived` are terminal and both activate the member. `collected`
 * means an officer is physically holding cash but the treasurer has not
 * accepted custody yet — that separation is the control, so nothing may skip
 * straight from `pending` to `paid` except the admin-only force-paid route.
 *
 * The route handlers pass the pool/connection in, which is what lets these be
 * tested without a database.
 */

export const FEE_TRANSITIONS = {
  pending: ['collected', 'waived'],
  collected: ['paid'],
  paid: [],
  waived: [],
};

/** The only two statuses that make someone a member. */
export const ACTIVATING_FEE_STATUSES = ['paid', 'waived'];

export function canTransition(from, to) {
  return (FEE_TRANSITIONS[from] || []).includes(to);
}

export function shouldActivateMember(feeStatus) {
  return ACTIVATING_FEE_STATUSES.includes(feeStatus);
}

/**
 * Marks a pending fee as collected by the officer now holding the cash.
 * The `AND status='pending'` guard makes this idempotent: a second click, a
 * double-submit, or two officers racing all affect zero rows after the first.
 * @returns {Promise<boolean>} true only if THIS call changed the row.
 */
export async function collectRegistrationFee(conn, feeId, officerId) {
  const [result] = await conn.query(
    "UPDATE member_fees SET status='collected', collected_by=?, collected_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'",
    [officerId, feeId]
  );
  return result.affectedRows > 0;
}

/**
 * Treasurer accepts custody of collected cash: collected → paid.
 * Guarded the same way, so accepting twice (or accepting a fee that was never
 * collected) is a no-op rather than a second ledger entry.
 * @returns {Promise<number|null>} the member's user_id when the row changed,
 *   otherwise null — the caller only activates on a real transition.
 */
export async function acceptRegistrationFee(conn, feeId, officerId) {
  const [result] = await conn.query(
    "UPDATE member_fees SET status='paid', accepted_by=?, accepted_at=CURRENT_TIMESTAMP, paid_date=CURRENT_DATE WHERE id=? AND status='collected'",
    [officerId, feeId]
  );
  if (!result.affectedRows) return null;
  const [rows] = await conn.query('SELECT user_id FROM member_fees WHERE id = ?', [feeId]);
  return rows[0]?.user_id ?? null;
}
