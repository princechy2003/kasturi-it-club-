import crypto from 'crypto';

/** Optional member profile fields beyond the core login fields. */
export const MEMBER_PROFILE_FIELDS = {
  email: 'Email',
  phone: 'Phone / Contact No.',
  academic_level: 'Class',
  semester: 'Semester',
  section: 'Section',
  primary_interest: 'Skill',
  assigned_track: 'Assigned Track',
};

/** Which profile fields are constrained to an admin-managed list (profile_options table). */
export const MEMBER_LIST_FIELDS = {
  academic_level: 'class',
  semester: 'semester',
  section: 'section',
  primary_interest: 'skill',
};

export const PROFILE_OPTION_OTHER = 'Other';

export const ROLE_LABELS = {
  admin: 'Admin',
  officer: 'Officer',
  member: 'Member',
  teacher: 'Teacher',
  principal: 'Principal',
  group_leader: 'Group Leader',
  president: 'President',
  vice_president: 'Vice President',
  secretary: 'Secretary',
  treasurer: 'Treasurer',
  public_relations_head: 'Public Relations Head',
  co_vice_president: 'Co-Vice President',
  co_secretary: 'Co-Secretary',
  co_treasurer: 'Co-Treasurer',
  co_public_relations_head: 'Co-Public Relations Head',
};

/** The five officer seats. One holder each — see routes/admin/officers.js. */
export const OFFICER_ROLES = ['president', 'vice_president', 'secretary', 'treasurer', 'public_relations_head'];

/**
 * The four co- roles. They are real roles with their own label and the same
 * access as the seat they support, but they are not seats: no holder slot, no
 * officer record, and they do not count against the co-leader limit.
 */
export const CO_ROLES = ['co_vice_president', 'co_secretary', 'co_treasurer', 'co_public_relations_head'];

/** Seats plus co- roles: everyone who is part of the officer team. */
export const OFFICER_TEAM_ROLES = [...OFFICER_ROLES, ...CO_ROLES];

export function roleLabel(role) {
  return ROLE_LABELS[role] || role.charAt(0).toUpperCase() + role.slice(1);
}

export function userHasRole(userRoles, role) {
  return userRoles.includes(role);
}

export function userHasAnyRole(userRoles, roles) {
  return userRoles.some((r) => roles.includes(r));
}

export function isEvaluator(roles) {
  return userHasAnyRole(roles, ['teacher', 'principal']);
}

export function canAssignTasks(roles) {
  return userHasAnyRole(roles, [...OFFICER_TEAM_ROLES, 'group_leader', 'admin']);
}

/** Format a Member ID in the locked PREFIX-YY-### series, e.g. "KITC-26-001". */
export function formatMemberId(prefix, year2, number, pad = 3) {
  const cleanPrefix = (prefix.replace(/[^A-Z0-9]/gi, '') || 'KITC').toUpperCase();
  const width = Math.max(pad, String(number).length);
  const yy = String(year2).padStart(2, '0');
  return `${cleanPrefix}-${yy}-${String(number).padStart(width, '0')}`;
}

/** Work out the next Member ID in sequence for a given prefix + 2-digit year. */
export async function nextMemberId(conn, prefix = 'KITC', year2 = null) {
  const cleanPrefix = (prefix.replace(/[^A-Z0-9]/gi, '') || 'KITC').toUpperCase();
  const yy = year2 ?? new Date().getFullYear() % 100;
  const like = `${cleanPrefix}-${String(yy).padStart(2, '0')}-%`;
  const [rows] = await conn.query('SELECT member_id FROM user_profiles WHERE member_id LIKE ?', [like]);
  let maxNum = 0;
  for (const row of rows) {
    const parts = row.member_id.split('-');
    const suffix = parts[parts.length - 1];
    if (/^\d+$/.test(suffix)) {
      maxNum = Math.max(maxNum, parseInt(suffix, 10));
    }
  }
  return formatMemberId(cleanPrefix, yy, maxNum + 1);
}

/**
 * Run insertFn(memberId) up to maxAttempts times, generating a fresh
 * Member ID each try, retrying only on a duplicate member_id race.
 */
export async function memberIdInsertWithRetry(conn, insertFn, prefix = 'KITC', year2 = null, maxAttempts = 5) {
  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const memberId = await nextMemberId(conn, prefix, year2);
    try {
      await insertFn(memberId);
      return memberId;
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || '');
      if (!msg.includes('uniq_profiles_member_id')) {
        throw err;
      }
      // another signup grabbed this number a moment earlier — retry
    }
  }
  throw lastErr;
}

export function isLocked(lockedUntil) {
  if (!lockedUntil) return false;
  return new Date(lockedUntil).getTime() > Date.CURRENT_TIMESTAMP;
}

/** Reads MEMBER_PROFILE_FIELDS out of a body-shaped object; list fields validated against profile_options. */
export async function collectProfileSubmission(conn, source, profileOptionChoicesFn) {
  const profile = {};
  for (const key of Object.keys(MEMBER_PROFILE_FIELDS)) {
    const raw = String(source[key] ?? '').trim();
    if (MEMBER_LIST_FIELDS[key]) {
      if (raw === '') {
        profile[key] = null;
      } else {
        const choices = await profileOptionChoicesFn(conn, MEMBER_LIST_FIELDS[key]);
        profile[key] = choices.includes(raw) ? raw : null;
      }
    } else {
      profile[key] = raw !== '' ? raw : null;
    }
  }
  return profile;
}

export async function profileOptionChoices(conn, listType) {
  const [rows] = await conn.query(
    'SELECT label FROM profile_options WHERE list_type = ? AND is_active = 1 ORDER BY display_order ASC, label ASC',
    [listType]
  );
  return [...rows.map((r) => r.label), PROFILE_OPTION_OTHER];
}

export function newUuid() {
  return crypto.randomUUID();
}

export function generateCheckinToken(eventId, userId, secret) {
  const payload = `${eventId}:${userId}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return Buffer.from(`${payload}:${sig}`).toString('base64');
}

export function verifyCheckinToken(token, secret) {
  try {
    const decoded = Buffer.from(token, 'base64').toString('utf8');
    const parts = decoded.split(':');
    if (parts.length !== 3) return null;
    const [eventId, userId, sig] = parts;
    if (!/^\d+$/.test(eventId) || !/^\d+$/.test(userId)) return null;
    const expected = crypto.createHmac('sha256', secret).update(`${eventId}:${userId}`).digest('hex');
    if (expected !== sig) return null;
    return { event_id: Number(eventId), user_id: Number(userId) };
  } catch {
    return null;
  }
}

export function memberMeetsPositionEligibility(memberAcademicLevel, eligibleLevelsCsv) {
  const csv = (eligibleLevelsCsv || '').trim();
  if (csv === '') return true;
  if (!memberAcademicLevel) return false;
  const allowed = csv
    .split(',')
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(memberAcademicLevel.trim().toLowerCase());
}

export function eligibilitySummary(eligibleLevelsCsv) {
  const csv = (eligibleLevelsCsv || '').trim();
  return csv === '' ? 'Open to every class' : csv;
}
