/**
 * Readable names for role keys. Keep in step with ROLE_LABELS in
 * server/src/utils/helpers.js — the server sends role keys, not labels.
 */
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

export function roleLabel(role) {
  return ROLE_LABELS[role] || role;
}
