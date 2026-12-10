import { withTransaction } from '../db.js';

/** Returns 'leader' | 'assistant_leader' | 'member' | null for this user on this team. */
export async function getTeamRole(pool, teamId, userId) {
  const [[row]] = await pool.query('SELECT team_role FROM project_team_members WHERE team_id = ? AND user_id = ?', [
    teamId,
    userId,
  ]);
  return row?.team_role || null;
}

/** Can this member manage the team's roster/details/tasks — as its leader/assistant, or via the platform-wide teams.manage permission? */
export async function canManageTeam(pool, teamId, member) {
  if (member.roles?.includes('admin')) return true;
  if (member.permissions?.includes('teams.manage')) return true;
  const role = await getTeamRole(pool, teamId, member.id);
  return role === 'leader' || role === 'assistant_leader';
}

/** Only the leader (or an admin/teams.manage holder) can change who else leads — an assistant leader can't promote/demote people. */
export async function canManageLeadership(pool, teamId, member) {
  if (member.roles?.includes('admin')) return true;
  if (member.permissions?.includes('teams.manage')) return true;
  const role = await getTeamRole(pool, teamId, member.id);
  return role === 'leader';
}

/**
 * Sets a member's role on a team, enforcing "at most one leader and one
 * assistant leader" at the application layer (see the migration file for
 * why this isn't a DB constraint). Demotes whoever previously held that
 * slot to 'member' rather than erroring, so re-assigning leadership is a
 * single call instead of a manual demote-then-promote dance.
 */
export async function setTeamRole(pool, teamId, userId, role) {
  if (!['leader', 'assistant_leader', 'member'].includes(role)) throw new Error('Invalid team role.');
  return withTransaction(async (conn) => {
    if (role === 'leader' || role === 'assistant_leader') {
      await conn.query('UPDATE project_team_members SET team_role = ? WHERE team_id = ? AND team_role = ? AND user_id != ?', [
        'member',
        teamId,
        role,
        userId,
      ]);
    }
    await conn.query('UPDATE project_team_members SET team_role = ? WHERE team_id = ? AND user_id = ?', [role, teamId, userId]);
  });
}

/** Task completion, roster size, and schedule summary for a team's report view. */
export async function teamReport(pool, teamId) {
  const [[team]] = await pool.query('SELECT * FROM project_teams WHERE id = ?', [teamId]);
  if (!team) return null;

  const [[memberCounts]] = await pool.query('SELECT COUNT(*) AS total FROM project_team_members WHERE team_id = ?', [teamId]);
  const [[taskCounts]] = await pool.query(
    `SELECT
       COUNT(*) AS total,
       SUM(status = 'completed') AS completed,
       SUM(status = 'in_progress') AS in_progress,
       SUM(status = 'pending') AS pending,
       SUM(status = 'cancelled') AS cancelled
     FROM tasks WHERE project_team_id = ?`,
    [teamId]
  );
  const [upcomingEvents] = await pool.query(
    `SELECT id, uuid, title, starts_at FROM events WHERE project_team_id = ? AND starts_at >= CURRENT_TIMESTAMP ORDER BY starts_at ASC LIMIT 5`,
    [teamId]
  );

  const total = Number(taskCounts.total) || 0;
  const completed = Number(taskCounts.completed) || 0;

  let daysRemaining = null;
  if (team.end_date) {
    daysRemaining = Math.ceil((new Date(team.end_date) - new Date()) / 86400000);
  }

  return {
    team,
    member_count: Number(memberCounts.total),
    tasks: {
      total,
      completed,
      in_progress: Number(taskCounts.in_progress) || 0,
      pending: Number(taskCounts.pending) || 0,
      cancelled: Number(taskCounts.cancelled) || 0,
      completion_pct: total > 0 ? Math.round((completed / total) * 100) : null,
    },
    upcoming_events: upcomingEvents,
    days_remaining: daysRemaining,
  };
}
