import { describe, it, expect } from 'vitest';
import {
  canTransition,
  shouldActivateMember,
  collectRegistrationFee,
  acceptRegistrationFee,
  FEE_TRANSITIONS,
} from '../src/utils/feeCustody.js';

/**
 * In-memory stand-in for the `member_fees` table. It reproduces the one
 * property the chain depends on: an UPDATE only affects a row when the row is
 * in the status the WHERE clause demands.
 */
function makeFeeConn(seed) {
  const rows = new Map(seed.map((r) => [r.id, { ...r }]));
  const calls = [];
  return {
    rows,
    calls,
    async query(sql, params = []) {
      calls.push({ sql, params });
      const s = sql.trim();

      if (s.startsWith("UPDATE member_fees SET status='collected'")) {
        const [officerId, id] = params;
        const row = rows.get(Number(id));
        if (!row || row.status !== 'pending') return [{ affectedRows: 0 }];
        row.status = 'collected';
        row.collected_by = officerId;
        return [{ affectedRows: 1 }];
      }

      if (s.startsWith("UPDATE member_fees SET status='paid'")) {
        const [officerId, id] = params;
        const row = rows.get(Number(id));
        if (!row || row.status !== 'collected') return [{ affectedRows: 0 }];
        row.status = 'paid';
        row.accepted_by = officerId;
        return [{ affectedRows: 1 }];
      }

      if (s.startsWith('SELECT user_id FROM member_fees')) {
        const row = rows.get(Number(params[0]));
        return [row ? [{ user_id: row.user_id }] : []];
      }

      throw new Error(`feeCustody fake conn got unexpected SQL: ${s}`);
    },
  };
}

describe('fee custody state machine', () => {
  it('only allows the documented transitions', () => {
    expect(canTransition('pending', 'collected')).toBe(true);
    expect(canTransition('pending', 'waived')).toBe(true);
    expect(canTransition('collected', 'paid')).toBe(true);

    // No skipping custody, and nothing leaves a terminal state.
    expect(canTransition('pending', 'paid')).toBe(false);
    expect(canTransition('collected', 'waived')).toBe(false);
    expect(canTransition('paid', 'collected')).toBe(false);
    expect(canTransition('waived', 'paid')).toBe(false);
    expect(canTransition('nonsense', 'paid')).toBe(false);
  });

  it('treats paid and waived as the only activating statuses', () => {
    expect(shouldActivateMember('paid')).toBe(true);
    expect(shouldActivateMember('waived')).toBe(true);
    expect(shouldActivateMember('collected')).toBe(false);
    expect(shouldActivateMember('pending')).toBe(false);
    expect(shouldActivateMember(undefined)).toBe(false);
  });

  it('declares paid and waived as terminal', () => {
    expect(FEE_TRANSITIONS.paid).toEqual([]);
    expect(FEE_TRANSITIONS.waived).toEqual([]);
  });
});

describe('collectRegistrationFee', () => {
  it('moves a pending fee to collected and records who holds the cash', async () => {
    const conn = makeFeeConn([{ id: 1, user_id: 42, status: 'pending' }]);

    await expect(collectRegistrationFee(conn, 1, 7)).resolves.toBe(true);

    expect(conn.rows.get(1).status).toBe('collected');
    expect(conn.rows.get(1).collected_by).toBe(7);
  });

  it('is idempotent: a second collect changes nothing', async () => {
    const conn = makeFeeConn([{ id: 1, user_id: 42, status: 'pending' }]);
    await collectRegistrationFee(conn, 1, 7);

    // A double-click, a retry, or a second officer racing the first.
    await expect(collectRegistrationFee(conn, 1, 99)).resolves.toBe(false);
    expect(conn.rows.get(1).collected_by).toBe(7);
  });

  it('refuses to collect a fee that is already paid', async () => {
    const conn = makeFeeConn([{ id: 1, user_id: 42, status: 'paid' }]);

    await expect(collectRegistrationFee(conn, 1, 7)).resolves.toBe(false);
    expect(conn.rows.get(1).status).toBe('paid');
  });
});

describe('acceptRegistrationFee', () => {
  it('moves collected cash to paid and returns the member to activate', async () => {
    const conn = makeFeeConn([{ id: 1, user_id: 42, status: 'collected' }]);

    await expect(acceptRegistrationFee(conn, 1, 9)).resolves.toBe(42);
    expect(conn.rows.get(1).status).toBe('paid');
    expect(conn.rows.get(1).accepted_by).toBe(9);
  });

  it('refuses to accept a fee that was never collected', async () => {
    const conn = makeFeeConn([{ id: 1, user_id: 42, status: 'pending' }]);

    await expect(acceptRegistrationFee(conn, 1, 9)).resolves.toBeNull();
    expect(conn.rows.get(1).status).toBe('pending');
  });

  it('is idempotent: accepting twice reports no transition the second time', async () => {
    const conn = makeFeeConn([{ id: 1, user_id: 42, status: 'collected' }]);
    await acceptRegistrationFee(conn, 1, 9);

    await expect(acceptRegistrationFee(conn, 1, 9)).resolves.toBeNull();
  });

  it('returns null for a fee id that does not exist', async () => {
    const conn = makeFeeConn([]);
    await expect(acceptRegistrationFee(conn, 404, 9)).resolves.toBeNull();
  });
});

describe('fee custody chain end to end', () => {
  it('pending → collected → paid activates exactly once', async () => {
    const conn = makeFeeConn([{ id: 1, user_id: 42, status: 'pending' }]);

    const collected = await collectRegistrationFee(conn, 1, 7);
    const userId = await acceptRegistrationFee(conn, 1, 9);

    expect(collected).toBe(true);
    expect(userId).toBe(42);
    expect(conn.rows.get(1).status).toBe('paid');
    expect(shouldActivateMember(conn.rows.get(1).status)).toBe(true);

    // Nothing can re-trigger activation for the same fee.
    expect(await acceptRegistrationFee(conn, 1, 9)).toBeNull();
  });
});
