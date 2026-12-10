import { withTransaction } from '../db.js';
import { OFFICER_TEAM_ROLES, userHasAnyRole } from './helpers.js';

export const SKILL_LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'Expert'];

// ---------------- SKILLS ----------------

export async function skillList(conn, includeInactive = false) {
  const sql = `SELECT * FROM skills ${includeInactive ? '' : "WHERE status = 'active'"} ORDER BY name ASC`;
  const [rows] = await conn.query(sql);
  return rows;
}

export async function memberSkills(conn, userId) {
  const [rows] = await conn.query(
    `SELECT ms.id, ms.skill_id, ms.level, ms.is_primary, s.name, s.description, s.status
     FROM member_skills ms JOIN skills s ON s.id = ms.skill_id
     WHERE ms.user_id = ? ORDER BY ms.is_primary DESC, s.name ASC`,
    [userId]
  );
  return rows;
}

export async function setMemberSkill(pool, userId, skillId, level, isPrimary) {
  if (!SKILL_LEVELS.includes(level)) throw new Error('Invalid skill level.');
  await withTransaction(async (conn) => {
    if (isPrimary) {
      await conn.query('UPDATE member_skills SET is_primary = 0 WHERE user_id = ?', [userId]);
    }
    await conn.query(
      `INSERT INTO member_skills (user_id, skill_id, level, is_primary) VALUES (?, ?, ?, ?)
       ON CONFLICT (user_id, skill_id) DO UPDATE SET level = excluded.level, is_primary = excluded.is_primary`,
      [userId, skillId, level, isPrimary ? 1 : 0]
    );
  });
}

export async function removeMemberSkill(pool, userId, skillId) {
  await pool.query('DELETE FROM member_skills WHERE user_id = ? AND skill_id = ?', [userId, skillId]);
}

// ---------------- SUBGROUPS ----------------

export async function subgroupFind(conn, subgroupId) {
  const [rows] = await conn.query(
    `SELECT sg.*, lu.full_name AS leader_name, au.full_name AS assistant_name
     FROM subgroups sg
     LEFT JOIN user_profiles lu ON lu.user_id = sg.leader_user_id
     LEFT JOIN user_profiles au ON au.user_id = sg.assistant_leader_id
     WHERE sg.id = ?`,
    [subgroupId]
  );
  return rows[0] || null;
}

export async function subgroupMembers(conn, subgroupId) {
  const [rows] = await conn.query(
    `SELECT u.id AS user_id, p.member_id, p.full_name, p.photo_path, p.total_points, sm.joined_at
     FROM subgroup_members sm
     JOIN users u ON u.id = sm.user_id
     JOIN user_profiles p ON p.user_id = u.id
     WHERE sm.subgroup_id = ? AND sm.left_at IS NULL
     ORDER BY p.full_name ASC`,
    [subgroupId]
  );
  return rows;
}

// ---------------- POINTS ----------------

export async function memberTotalPoints(conn, userId) {
  const [rows] = await conn.query(
    "SELECT COALESCE(SUM(points), 0) AS total FROM point_transactions WHERE user_id = ? AND status = 'valid'",
    [userId]
  );
  return Number(rows[0].total);
}

export async function memberPointHistory(conn, userId, limit = 100) {
  const [rows] = await conn.query(
    `SELECT pt.*, p.full_name AS awarded_by_name
     FROM point_transactions pt
     LEFT JOIN user_profiles p ON p.user_id = pt.awarded_by
     WHERE pt.user_id = ? ORDER BY pt.created_at DESC LIMIT ?`,
    [userId, limit]
  );
  return rows;
}

// ---------------- RANKS ----------------

export async function rankList(conn, includeInactive = false) {
  const sql = `SELECT * FROM ranks ${includeInactive ? '' : "WHERE status = 'active'"} ORDER BY level ASC`;
  const [rows] = await conn.query(sql);
  return rows;
}

export async function currentRank(conn, userId) {
  const [rows] = await conn.query(
    `SELECT r.* FROM member_ranks mr JOIN ranks r ON r.id = mr.rank_id
     WHERE mr.user_id = ? AND mr.status = 'approved' ORDER BY r.level DESC LIMIT 1`,
    [userId]
  );
  return rows[0] || null;
}

export async function nextRank(conn, currentLevel) {
  const [rows] = await conn.query(
    "SELECT * FROM ranks WHERE status = 'active' AND level > ? ORDER BY level ASC LIMIT 1",
    [currentLevel]
  );
  return rows[0] || null;
}

export async function memberRankHistory(conn, userId) {
  const [rows] = await conn.query(
    `SELECT mr.*, r.name, r.level, r.icon, ap.full_name AS approved_by_name
     FROM member_ranks mr JOIN ranks r ON r.id = mr.rank_id
     LEFT JOIN user_profiles ap ON ap.user_id = mr.approved_by
     WHERE mr.user_id = ? ORDER BY r.level DESC`,
    [userId]
  );
  return rows;
}

// ---------------- BADGES ----------------

export async function badgeList(conn, includeInactive = false) {
  const sql = `SELECT * FROM badges ${includeInactive ? '' : "WHERE status = 'active'"} ORDER BY category ASC, name ASC`;
  const [rows] = await conn.query(sql);
  return rows;
}

export async function memberBadges(conn, userId) {
  const [rows] = await conn.query(
    `SELECT mb.*, b.name, b.description, b.category, b.icon, ap.full_name AS awarded_by_name
     FROM member_badges mb JOIN badges b ON b.id = mb.badge_id
     LEFT JOIN user_profiles ap ON ap.user_id = mb.awarded_by
     WHERE mb.user_id = ? ORDER BY mb.awarded_at DESC`,
    [userId]
  );
  return rows;
}

// ---------------- TASKS ----------------

export function kitcCanAssignTasks(roles) {
  return userHasAnyRole(roles, [...OFFICER_TEAM_ROLES, 'group_leader', 'admin']);
}

export async function assignableMembers(conn, assignerUserId, assignerRoles) {
  if (userHasAnyRole(assignerRoles, [...OFFICER_TEAM_ROLES, 'admin'])) {
    const [rows] = await conn.query(
      `SELECT u.id AS user_id, p.member_id, p.full_name, p.photo_path
       FROM users u JOIN user_profiles p ON p.user_id = u.id
       WHERE u.status = 'active' ORDER BY p.full_name ASC LIMIT 200`
    );
    return rows;
  }
  const [rows] = await conn.query(
    `SELECT u.id AS user_id, p.member_id, p.full_name, p.photo_path
     FROM subgroups sg
     JOIN user_profiles p ON p.subgroup_id = sg.id
     JOIN users u ON u.id = p.user_id
     WHERE (sg.leader_user_id = ? OR sg.assistant_leader_id = ?) AND u.status = 'active'
     ORDER BY p.full_name ASC`,
    [assignerUserId, assignerUserId]
  );
  return rows;
}

export async function myTasks(conn, userId) {
  const [rows] = await conn.query(
    `SELECT t.*, p.full_name AS assigned_by_name
     FROM tasks t LEFT JOIN user_profiles p ON p.user_id = t.assigned_by
     WHERE t.assigned_to = ?
     ORDER BY CASE t.status WHEN 'pending' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'completed' THEN 2 WHEN 'cancelled' THEN 3 ELSE 4 END, t.due_date IS NULL, t.due_date ASC`,
    [userId]
  );
  return rows;
}

export async function tasksAssignedBy(conn, userId) {
  const [rows] = await conn.query(
    `SELECT t.*, p.full_name AS assignee_name
     FROM tasks t JOIN user_profiles p ON p.user_id = t.assigned_to
     WHERE t.assigned_by = ? ORDER BY t.created_at DESC`,
    [userId]
  );
  return rows;
}

export async function updateTaskStatus(pool, taskId, status, actingUserId, actingIsAdmin) {
  if (!['pending', 'in_progress', 'completed', 'cancelled'].includes(status)) return false;
  const [rows] = await pool.query('SELECT assigned_to, assigned_by FROM tasks WHERE id = ?', [taskId]);
  const task = rows[0];
  if (!task) return false;
  const isAssignee = task.assigned_to === actingUserId;
  const isAssigner = task.assigned_by === actingUserId;
  if (!isAssignee && !isAssigner && !actingIsAdmin) return false;
  if (status === 'cancelled' && !isAssigner && !actingIsAdmin) return false;
  await pool.query('UPDATE tasks SET status = ? WHERE id = ?', [status, taskId]);
  return true;
}

// ---------------- FEES ----------------

export async function memberFeeHistory(conn, userId) {
  const [rows] = await conn.query(
    `SELECT mf.*, ft.name AS fee_type_name, p.full_name AS recorded_by_name
     FROM member_fees mf
     JOIN fee_types ft ON ft.id = mf.fee_type_id
     LEFT JOIN user_profiles p ON p.user_id = mf.recorded_by
     WHERE mf.user_id = ? ORDER BY mf.created_at DESC`,
    [userId]
  );
  return rows;
}

export async function memberFeeSummary(conn, userId) {
  const [rows] = await conn.query(
    'SELECT status, COALESCE(SUM(amount),0) AS total FROM member_fees WHERE user_id = ? GROUP BY status',
    [userId]
  );
  const totals = { paid: 0, pending: 0, waived: 0 };
  for (const r of rows) totals[r.status] = Number(r.total);
  return totals;
}

// ---------------- OFFICER SIGNATURES + LETTERS ----------------

export async function officerSignature(conn, role) {
  const [rows] = await conn.query(
    `SELECT s.*, p.full_name AS signer_name
     FROM officer_signatures s LEFT JOIN user_profiles p ON p.user_id = s.user_id
     WHERE s.role = ?`,
    [role]
  );
  return rows[0] || null;
}

export async function setOfficerSignature(pool, role, userId, imagePath, updatedBy) {
  await pool.query(
    `INSERT INTO officer_signatures (role, user_id, image_path, updated_by) VALUES (?, ?, ?, ?)
     ON CONFLICT (role) DO UPDATE SET user_id = excluded.user_id, image_path = excluded.image_path, updated_by = excluded.updated_by`,
    [role, userId, imagePath, updatedBy]
  );
}

export async function letterList(conn, limit = 100) {
  const [rows] = await conn.query(
    `SELECT l.*, p.full_name AS author_name FROM letters l JOIN user_profiles p ON p.user_id = l.created_by
     ORDER BY l.created_at DESC LIMIT ?`,
    [limit]
  );
  return rows;
}

export async function letterGet(conn, id) {
  const [rows] = await conn.query('SELECT * FROM letters WHERE id = ?', [id]);
  return rows[0] || null;
}

export async function createLetter(pool, subject, recipient, body, signatory, letterDate, createdBy) {
  const sig = ['president', 'secretary'].includes(signatory) ? signatory : 'secretary';
  const [result] = await pool.query(
    'INSERT INTO letters (subject, recipient, body, signatory, letter_date, created_by) VALUES (?, ?, ?, ?, ?, ?)',
    [subject, recipient, body, sig, letterDate, createdBy]
  );
  return result.insertId;
}

export async function updateLetter(pool, id, subject, recipient, body, signatory, letterDate) {
  const sig = ['president', 'secretary'].includes(signatory) ? signatory : 'secretary';
  const [result] = await pool.query(
    "UPDATE letters SET subject=?, recipient=?, body=?, signatory=?, letter_date=? WHERE id=? AND status='draft'",
    [subject, recipient, body, sig, letterDate, id]
  );
  return result.affectedRows > 0;
}

export async function finalizeLetter(pool, id) {
  const year = new Date().getFullYear();
  const [countRows] = await pool.query(
    "SELECT COUNT(*) AS c FROM letters WHERE status = 'finalized' AND strftime('%Y', finalized_at) = ?",
    [String(year)]
  );
  const seq = Number(countRows[0].c) + 1;
  const refNo = `KITC/${year}/${String(seq).padStart(3, '0')}`;
  const [result] = await pool.query(
    "UPDATE letters SET status='finalized', reference_no=?, finalized_at=CURRENT_TIMESTAMP WHERE id=? AND status='draft'",
    [refNo, id]
  );
  if (result.affectedRows === 0) return null;
  return refNo;
}

// ---------------- Events ----------------

export async function eventRsvpCounts(conn, eventId, capacity) {
  const [rows] = await conn.query(
    "SELECT status, COUNT(*) AS c FROM event_rsvps WHERE event_id = ? AND status IN ('going','waitlisted') GROUP BY status",
    [eventId]
  );
  const counts = { going: 0, waitlisted: 0 };
  for (const r of rows) counts[r.status] = Number(r.c);
  counts.full = capacity !== null && capacity !== undefined && counts.going >= capacity;
  return counts;
}

// ---------------- Announcements ----------------

export async function visibleAnnouncements(conn, roles) {
  const audiences = ['all', 'members'];
  if (userHasAnyRole(roles, ['admin', 'officer'])) audiences.push('officers');
  const placeholders = audiences.map(() => '?').join(',');
  const [rows] = await conn.query(
    `SELECT * FROM announcements
     WHERE published_at IS NOT NULL AND published_at <= CURRENT_TIMESTAMP
       AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
       AND audience IN (${placeholders})
     ORDER BY is_pinned DESC, published_at DESC`,
    audiences
  );
  return rows;
}
