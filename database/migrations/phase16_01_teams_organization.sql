-- ============================================================
-- Phase 16.1 — Club OS V1, Phase 3: Teams & Organization
--
-- Adds *temporary project teams* (Hackathon Organizing Team, Website
-- Project Team, ...) alongside the existing *permanent* subgroups
-- (Technical Team, Media Team, ...). The two are deliberately separate
-- tables — a subgroup is "which department are you permanently in,"
-- a project team is "which short-lived project are you working on
-- right now, possibly alongside people from several different
-- subgroups." Nothing about subgroups changes here.
--
-- Purely additive, same rules as everything since Phase 14: guarded
-- CREATE/ALTER/INSERT so this is safe to run against a database that
-- already has some or all of it. No "USE <database>;" line — select
-- your real database first.
-- ============================================================

CREATE TABLE IF NOT EXISTS project_teams (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    uuid        CHAR(36) NOT NULL,
    name        VARCHAR(150) NOT NULL,
    description TEXT NULL,
    start_date  DATE NULL,
    end_date    DATE NULL,
    status      ENUM('active','completed','archived') NOT NULL DEFAULT 'active',
    created_by  INT UNSIGNED NOT NULL,
    created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_project_team_uuid (uuid),
    INDEX idx_project_teams_status (status),
    CONSTRAINT fk_project_team_creator FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- team_role is enforced at the application layer (server/src/utils/teams.js):
-- at most one 'leader' and one 'assistant_leader' per team. A DB-level
-- partial unique index isn't portable across MySQL/MariaDB versions,
-- so this mirrors how subgroups already handles the same constraint
-- (subgroups.leader_user_id / assistant_leader_id are just columns,
-- not enforced by a unique index either).
CREATE TABLE IF NOT EXISTS project_team_members (
    team_id    INT UNSIGNED NOT NULL,
    user_id    INT UNSIGNED NOT NULL,
    team_role  ENUM('leader','assistant_leader','member') NOT NULL DEFAULT 'member',
    joined_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (team_id, user_id),
    CONSTRAINT fk_team_member_team FOREIGN KEY (team_id) REFERENCES project_teams(id) ON DELETE CASCADE,
    CONSTRAINT fk_team_member_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Team-scoped tasks and events. Nullable, exactly like tasks.subgroup_id
-- already works — a task/event either belongs to a project team or it
-- doesn't; nothing about the existing (non-team) task/event flows changes.
ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS project_team_id INT UNSIGNED NULL AFTER subgroup_id;

ALTER TABLE events
  ADD COLUMN IF NOT EXISTS project_team_id INT UNSIGNED NULL AFTER organizing_committee;

SET @fk_exists := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'fk_task_project_team'
);
SET @sql := IF(@fk_exists = 0,
  'ALTER TABLE tasks ADD CONSTRAINT fk_task_project_team FOREIGN KEY (project_team_id) REFERENCES project_teams(id) ON DELETE SET NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @fk_exists := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'fk_event_project_team'
);
SET @sql := IF(@fk_exists = 0,
  'ALTER TABLE events ADD CONSTRAINT fk_event_project_team FOREIGN KEY (project_team_id) REFERENCES project_teams(id) ON DELETE SET NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Reuses the teams.view/teams.create/teams.manage permissions already
-- seeded in Phase 1 (originally written with subgroups in mind — the
-- names are generic enough to cover project teams too, so no new
-- permission rows are needed, just new grants). Anyone who can already
-- manage subgroups can also spin up project teams; group_leader and
-- vice_president additionally get 'teams.create' explicitly, which
-- they didn't need before (subgroups are admin-created; project teams
-- are meant to be created more freely by officers).
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name IN ('vice_president','group_leader','president')
  AND p.name = 'teams.create'
  AND NOT EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id);
