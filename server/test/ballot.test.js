import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { castBallot } from '../src/utils/ballot.js';
import { pool, withTransaction } from '../src/db.js';

/**
 * In-memory stand-in for the tables a ballot touches. `failOn` makes a chosen
 * statement throw, which is how we prove that a failure late in the flow does
 * not leave a ballot behind.
 */
function makeBallotConn({ voter, election, candidates = [], failOn = null } = {}) {
  const state = {
    voter: voter ? { ...voter } : null,
    election: election ? { ...election } : null,
    ballots: [],
    votes: [],
    committed: false,
    rolledBack: false,
    released: false,
  };
  const calls = [];

  const conn = {
    state,
    calls,
    async beginTransaction() {
      calls.push({ sql: 'BEGIN', params: [] });
    },
    async commit() {
      state.committed = true;
    },
    async rollback() {
      state.rolledBack = true;
    },
    release() {
      state.released = true;
    },
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (failOn && failOn.test(sql)) throw new Error('simulated mid-transaction failure');
      const s = sql.trim();

      if (/FROM election_voters WHERE election_id = \? AND user_id = \? FOR UPDATE/i.test(s)) {
        return [state.voter ? [{ ...state.voter }] : []];
      }
      if (/FROM elections WHERE id = \? AND status = 'open' FOR UPDATE/i.test(s)) {
        return [state.election ? [{ ...state.election }] : []];
      }
      if (/FROM candidates WHERE id IN/i.test(s)) {
        const [candIds, submittedBy] = [params.slice(0, -1), params[params.length - 1]];
        const hits = candidates.filter((c) => candIds.includes(c.id) && c.submitted_by === submittedBy);
        return [hits.map((c) => ({ id: c.id }))];
      }
      if (/FROM candidates WHERE id = \? AND election_id = \?/i.test(s)) {
        const [candidateId, electionId, positionId] = params;
        const hit = candidates.find(
          (c) =>
            c.id === Number(candidateId) &&
            c.election_id === Number(electionId) &&
            c.position_id === Number(positionId) &&
            c.is_active === 1
        );
        return [hit ? [{ id: hit.id }] : []];
      }
      if (/^INSERT INTO ballots/i.test(s)) {
        const ballot = { id: state.ballots.length + 1, election_id: params[0], ballot_token: params[1] };
        state.ballots.push(ballot);
        return [{ insertId: ballot.id }];
      }
      if (/^INSERT INTO votes/i.test(s)) {
        state.votes.push({ ballot_id: params[0], position_id: params[1], candidate_id: params[2] });
        return [{ affectedRows: 1 }];
      }
      if (/^UPDATE election_voters SET has_voted = 1/i.test(s)) {
        state.voter.has_voted = 1;
        return [{ affectedRows: 1 }];
      }

      throw new Error(`ballot fake conn got unexpected SQL: ${s}`);
    },
  };
  return conn;
}

const ELECTION = { id: 5, status: 'open', allow_self_vote: 1 };
const VOTER = { election_id: 5, user_id: 42, eligible: 1, has_voted: 0 };
const CANDIDATES = [
  { id: 100, election_id: 5, position_id: 1, submitted_by: 7, is_active: 1 },
  { id: 101, election_id: 5, position_id: 2, submitted_by: 8, is_active: 1 },
];

describe('castBallot — the happy path', () => {
  it('writes one ballot, one vote per position, and flips has_voted', async () => {
    const conn = makeBallotConn({ voter: VOTER, election: ELECTION, candidates: CANDIDATES });

    const result = await castBallot(conn, {
      electionId: 5,
      memberId: 42,
      submitted: { 1: 100, 2: 101 },
    });

    expect(result.voteCount).toBe(2);
    expect(conn.state.ballots).toHaveLength(1);
    expect(conn.state.votes).toEqual([
      { ballot_id: 1, position_id: '1', candidate_id: 100 },
      { ballot_id: 1, position_id: '2', candidate_id: 101 },
    ]);
    expect(conn.state.voter.has_voted).toBe(1);
  });

  it('runs entirely on the connection it is given (never commits on its own)', async () => {
    const conn = makeBallotConn({ voter: VOTER, election: ELECTION, candidates: CANDIDATES });
    await castBallot(conn, { electionId: 5, memberId: 42, submitted: { 1: 100 } });

    expect(conn.state.committed).toBe(false);
    expect(conn.state.rolledBack).toBe(false);
    expect(conn.calls.some((c) => /^(BEGIN|COMMIT|ROLLBACK)/i.test(c.sql))).toBe(false);
  });
});

describe('castBallot — anonymity', () => {
  it('never writes the voter id into ballots or votes', async () => {
    const conn = makeBallotConn({ voter: VOTER, election: ELECTION, candidates: CANDIDATES });
    await castBallot(conn, { electionId: 5, memberId: 42, submitted: { 1: 100, 2: 101 } });

    const ballotWrites = conn.calls.filter((c) => /^(INSERT INTO ballots|INSERT INTO votes)/i.test(c.sql.trim()));
    expect(ballotWrites).toHaveLength(3);
    for (const write of ballotWrites) {
      expect(write.params).not.toContain(42);
    }
  });

  it('touches the voter row only through the has_voted flag', async () => {
    const conn = makeBallotConn({ voter: VOTER, election: ELECTION, candidates: CANDIDATES });
    await castBallot(conn, { electionId: 5, memberId: 42, submitted: { 1: 100 } });

    const voterWrites = conn.calls.filter((c) => /UPDATE election_voters/i.test(c.sql));
    expect(voterWrites).toHaveLength(1);
    expect(voterWrites[0].sql).not.toMatch(/ballot_id/i);
  });
});

describe('castBallot — rejected votes write nothing', () => {
  it('rejects a voter who is not on the roll', async () => {
    const conn = makeBallotConn({ voter: null, election: ELECTION, candidates: CANDIDATES });

    await expect(castBallot(conn, { electionId: 5, memberId: 42, submitted: { 1: 100 } })).rejects.toMatchObject({
      status: 403,
    });
    expect(conn.state.ballots).toHaveLength(0);
    expect(conn.state.votes).toHaveLength(0);
  });

  it('rejects a voter flagged ineligible', async () => {
    const conn = makeBallotConn({ voter: { ...VOTER, eligible: 0 }, election: ELECTION, candidates: CANDIDATES });

    await expect(castBallot(conn, { electionId: 5, memberId: 42, submitted: { 1: 100 } })).rejects.toMatchObject({
      status: 403,
    });
    expect(conn.state.ballots).toHaveLength(0);
  });

  it('rejects a second vote without writing another ballot', async () => {
    const conn = makeBallotConn({ voter: { ...VOTER, has_voted: 1 }, election: ELECTION, candidates: CANDIDATES });

    await expect(castBallot(conn, { electionId: 5, memberId: 42, submitted: { 1: 100 } })).rejects.toThrow(
      'ALREADY_VOTED'
    );
    expect(conn.state.ballots).toHaveLength(0);
  });

  it('rejects a vote cast after the election closed', async () => {
    const conn = makeBallotConn({ voter: VOTER, election: null, candidates: CANDIDATES });

    await expect(castBallot(conn, { electionId: 5, memberId: 42, submitted: { 1: 100 } })).rejects.toMatchObject({
      status: 400,
    });
    expect(conn.state.ballots).toHaveLength(0);
  });

  it('rejects a candidate that is not in this election/position, before writing', async () => {
    const conn = makeBallotConn({ voter: VOTER, election: ELECTION, candidates: CANDIDATES });

    // Candidate 999 does not exist.
    await expect(castBallot(conn, { electionId: 5, memberId: 42, submitted: { 1: 999 } })).rejects.toMatchObject({
      status: 400,
    });
    expect(conn.state.ballots).toHaveLength(0);
    expect(conn.state.votes).toHaveLength(0);
  });

  it('rejects a vote for yourself when the election forbids it', async () => {
    const conn = makeBallotConn({
      voter: VOTER,
      election: { ...ELECTION, allow_self_vote: 0 },
      candidates: CANDIDATES,
    });

    await expect(castBallot(conn, { electionId: 5, memberId: 7, submitted: { 1: 100 } })).rejects.toMatchObject({
      status: 400,
    });
    expect(conn.state.ballots).toHaveLength(0);
  });
});

describe('ballot atomicity — transaction behaviour', () => {
  let originalGetConnection;

  beforeEach(() => {
    originalGetConnection = pool.getConnection;
  });

  afterEach(() => {
    pool.getConnection = originalGetConnection;
  });

  it('withTransaction commits once and releases the connection', async () => {
    const conn = makeBallotConn({ voter: VOTER, election: ELECTION, candidates: CANDIDATES });
    pool.getConnection = vi.fn().mockResolvedValue(conn);

    const result = await withTransaction((c) => castBallot(c, { electionId: 5, memberId: 42, submitted: { 1: 100 } }));

    expect(result.voteCount).toBe(1);
    expect(conn.state.committed).toBe(true);
    expect(conn.state.rolledBack).toBe(false);
    expect(conn.state.released).toBe(true);
  });

  it('rolls back the whole ballot when the final has_voted update fails', async () => {
    const conn = makeBallotConn({
      voter: VOTER,
      election: ELECTION,
      candidates: CANDIDATES,
      failOn: /UPDATE election_voters SET has_voted/,
    });
    pool.getConnection = vi.fn().mockResolvedValue(conn);

    await expect(
      withTransaction((c) => castBallot(c, { electionId: 5, memberId: 42, submitted: { 1: 100 } }))
    ).rejects.toThrow('simulated mid-transaction failure');

    // The inserts happened, but the transaction was rolled back and never committed.
    expect(conn.state.ballots).toHaveLength(1);
    expect(conn.state.committed).toBe(false);
    expect(conn.state.rolledBack).toBe(true);
    expect(conn.state.released).toBe(true);
    // Critically: the voter is NOT marked as having voted.
    expect(conn.state.voter.has_voted).toBe(0);
  });

  it('rolls back and releases even when the failure happens before any write', async () => {
    const conn = makeBallotConn({
      voter: VOTER,
      election: ELECTION,
      candidates: CANDIDATES,
      failOn: /INSERT INTO votes/,
    });
    pool.getConnection = vi.fn().mockResolvedValue(conn);

    await expect(
      withTransaction((c) => castBallot(c, { electionId: 5, memberId: 42, submitted: { 1: 100 } }))
    ).rejects.toThrow('simulated mid-transaction failure');

    expect(conn.state.committed).toBe(false);
    expect(conn.state.rolledBack).toBe(true);
    expect(conn.state.released).toBe(true);
  });
});
