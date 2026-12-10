import crypto from 'crypto';

/**
 * The transactional core of casting one anonymous ballot.
 *
 * Runs entirely on the connection it is given — it never begins, commits or
 * rolls back by itself. The caller (`withTransaction` in `db.js`) owns the
 * transaction, so a failure at ANY step (including the final `has_voted`
 * flip) undoes the ballot and its votes together. A half-written ballot is
 * worse than a rejected vote: it would change the tally without marking the
 * voter, letting them vote twice.
 *
 * Anonymity rule: `ballots` and `votes` are written with no column linking
 * back to the voter. Only `election_voters.has_voted` records that a vote
 * happened. Do not add the voter's id to any of the statements below.
 *
 * @param {object} conn  a mysql2 connection/pool inside an open transaction
 * @param {{electionId: number, memberId: number, submitted: Record<number, number>}} args
 * @returns {Promise<{ballotId: number, voteCount: number}>}
 */
export async function castBallot(conn, { electionId, memberId, submitted }) {
  // Lock this voter's row first: two concurrent submissions cannot both read
  // has_voted = 0 and proceed.
  const [lockRows] = await conn.query(
    'SELECT * FROM election_voters WHERE election_id = ? AND user_id = ? FOR UPDATE',
    [electionId, memberId]
  );
  const lockedVoter = lockRows[0];
  if (!lockedVoter || Number(lockedVoter.eligible) === 0) {
    throw Object.assign(new Error('You are not eligible to vote in this election.'), { status: 403 });
  }
  if (Number(lockedVoter.has_voted) === 1) {
    throw Object.assign(new Error('ALREADY_VOTED'), { status: 409 });
  }

  // Re-check the election is still open inside the transaction — it may have
  // closed between the pre-checks and here.
  const [electionRows] = await conn.query("SELECT * FROM elections WHERE id = ? AND status = 'open' FOR UPDATE", [
    electionId,
  ]);
  const election = electionRows[0];
  if (!election) {
    throw Object.assign(new Error('This election is not currently open.'), { status: 400 });
  }

  const allowSelfVote = Number(election.allow_self_vote ?? 1) === 1;
  if (!allowSelfVote) {
    const candIds = Object.values(submitted);
    if (candIds.length) {
      const placeholders = candIds.map(() => '?').join(',');
      const [selfCheck] = await conn.query(
        `SELECT id FROM candidates WHERE id IN (${placeholders}) AND submitted_by = ?`,
        [...candIds, memberId]
      );
      if (selfCheck.length) {
        throw Object.assign(new Error('You cannot vote for yourself in this election.'), { status: 400 });
      }
    }
  }

  // Verify every selection belongs to this election AND this position before
  // writing anything.
  const verified = {};
  for (const [positionId, candidateId] of Object.entries(submitted)) {
    const [checkRows] = await conn.query(
      'SELECT id FROM candidates WHERE id = ? AND election_id = ? AND position_id = ? AND is_active = 1',
      [candidateId, electionId, positionId]
    );
    if (!checkRows.length) {
      throw Object.assign(new Error('One or more selections are invalid.'), { status: 400 });
    }
    verified[positionId] = candidateId;
  }

  const ballotToken = crypto.randomBytes(32).toString('hex');
  const [ballotResult] = await conn.query('INSERT INTO ballots (election_id, ballot_token) VALUES (?, ?)', [
    electionId,
    ballotToken,
  ]);
  const ballotId = ballotResult.insertId;

  for (const [positionId, candidateId] of Object.entries(verified)) {
    await conn.query('INSERT INTO votes (ballot_id, position_id, candidate_id) VALUES (?, ?, ?)', [
      ballotId,
      positionId,
      candidateId,
    ]);
  }

  // The only voter-linked write in the whole flow.
  await conn.query('UPDATE election_voters SET has_voted = 1, voted_at = CURRENT_TIMESTAMP WHERE election_id = ? AND user_id = ?', [
    electionId,
    memberId,
  ]);

  return { ballotId, voteCount: Object.keys(verified).length };
}
