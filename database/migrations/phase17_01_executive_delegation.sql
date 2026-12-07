-- ============================================================
-- Phase 17.1 — Executive System: Co-Leaders & Delegation Engine
--
-- Replaces the narrow "one assistant per officer role" model
-- (officer_assistants — kept in place, un-migrated data is copied
-- forward below, table itself is left alone rather than dropped) with
-- a general-purpose delegations table: any number of co-leaders per
-- position (configurable club-wide max, default 2), optional module
-- scoping instead of always granting full role access, start/end
-- dates, an approval flag, and a status lifecycle — including the
-- "temporary Acting President" case, which is just a time-boxed
-- delegation of the 'president' role to someone (normally the VP).
--
-- Purely additive, same rules as every migration since Phase 14:
-- guarded CREATE/ALTER/INSERT, safe to run against a database that
-- already has some or all of this. No "USE <database>;" line — select
-- your real database first.
-- ============================================================

ALTER TABLE club_settings
  ADD COLUMN IF NOT EXISTS max_co_leaders TINYINT UNSIGNED NOT NULL DEFAULT 2;

CREATE TABLE IF NOT EXISTS delegations (
    id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    officer_role      VARCHAR(40) NOT NULL,   -- whose authority is being shared (e.g. 'treasurer'; 'president' for Acting President)
    delegated_to      INT UNSIGNED NOT NULL,
    delegated_by      INT UNSIGNED NOT NULL,
    module            VARCHAR(60) NULL,       -- NULL = full role access (matches legacy officer_assistants behavior); a value like 'treasury.receipts' narrows it
    scope_note        VARCHAR(255) NULL,      -- free-text: which team/project/event this delegation is limited to, if any
    start_date        DATE NULL,
    end_date          DATE NULL,
    approval_required TINYINT(1) NOT NULL DEFAULT 0,
    approved_by       INT UNSIGNED NULL,
    approved_at       TIMESTAMP NULL,
    status            ENUM('pending','active','revoked','expired') NOT NULL DEFAULT 'active',
    created_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_delegations_lookup (delegated_to, status, module),
    INDEX idx_delegations_role (officer_role, status),
    CONSTRAINT fk_delegation_to FOREIGN KEY (delegated_to) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_delegation_by FOREIGN KEY (delegated_by) REFERENCES users(id),
    CONSTRAINT fk_delegation_approved_by FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Carry forward any existing single-assistant assignments as full,
-- undated, active, non-approval-required delegations — so nobody
-- loses access the moment this migration runs. officer_assistants
-- itself is left in place (not dropped) in case a rollback is needed.
INSERT INTO delegations (officer_role, delegated_to, delegated_by, module, status)
SELECT oa.officer_role, oa.assistant_user_id, oa.assigned_by, NULL, 'active'
FROM officer_assistants oa
WHERE NOT EXISTS (
  SELECT 1 FROM delegations d
  WHERE d.officer_role = oa.officer_role AND d.delegated_to = oa.assistant_user_id AND d.module IS NULL
);
