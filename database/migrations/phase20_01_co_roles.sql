-- ============================================================
-- Phase 20 — Co- roles
--
-- Adds four real roles: Co-Vice President, Co-Secretary,
-- Co-Treasurer and Co-Public Relations Head. Each one carries the
-- same permissions as the seat it supports, so a co- holder gets
-- the same tools without being the seat itself (no officer holder
-- slot, no co-leader limit).
--
-- Permissions are copied from the parent role as they stand when
-- this runs. If a new permission is later given to a seat, give it
-- to the matching co- role too.
--
-- Safe to run more than once.
-- ============================================================

INSERT INTO roles (name, description)
SELECT 'co_vice_president', 'Co-Vice President — supports the Vice President; same tools'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name = 'co_vice_president');

INSERT INTO roles (name, description)
SELECT 'co_secretary', 'Co-Secretary — supports the General Secretary; same tools'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name = 'co_secretary');

INSERT INTO roles (name, description)
SELECT 'co_treasurer', 'Co-Treasurer — supports the Treasurer; same tools'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name = 'co_treasurer');

INSERT INTO roles (name, description)
SELECT 'co_public_relations_head', 'Co-Public Relations Head — supports the PR Head; same tools'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name = 'co_public_relations_head');

-- Copy permissions from each seat to its co- role.
INSERT INTO role_permissions (role_id, permission_id)
SELECT co.id, rp.permission_id
FROM roles co
JOIN roles seat ON seat.name = CASE co.name
    WHEN 'co_vice_president' THEN 'vice_president'
    WHEN 'co_secretary' THEN 'secretary'
    WHEN 'co_treasurer' THEN 'treasurer'
    WHEN 'co_public_relations_head' THEN 'public_relations_head'
  END
JOIN role_permissions rp ON rp.role_id = seat.id
WHERE co.name IN ('co_vice_president', 'co_secretary', 'co_treasurer', 'co_public_relations_head')
  AND NOT EXISTS (
    SELECT 1 FROM role_permissions x WHERE x.role_id = co.id AND x.permission_id = rp.permission_id
  );
