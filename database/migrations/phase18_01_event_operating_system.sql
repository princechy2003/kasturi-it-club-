-- ============================================================
-- Phase 18.1 — Event Operating System (registration approval,
-- categories, fees, feedback) + the Attendance side is already
-- covered by the existing multi-level QR check-in system
-- (event_checkins/event_checkin_sessions/event_qr_tokens) — nothing
-- needed there.
--
-- Workflow this adds: Draft -> (optional) Pending Approval -> Approved
-- -> Published -> Attendance (existing) -> Feedback -> Report.
-- Certificates and reminders are later phases (8 and 10 in the plan)
-- and aren't part of this migration.
--
-- Purely additive, same rules as every migration since Phase 14:
-- guarded CREATE/ALTER/INSERT, safe to run against a database that
-- already has some or all of this. No "USE <database>;" line — select
-- your real database first.
-- ============================================================

CREATE TABLE IF NOT EXISTS event_categories (
    id      INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name    VARCHAR(80) NOT NULL,
    status  ENUM('active','inactive') NOT NULL DEFAULT 'active',
    UNIQUE KEY uniq_event_category_name (name)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT IGNORE INTO event_categories (name) VALUES
('Workshop'), ('Seminar'), ('Competition'), ('Social'), ('Meeting'), ('Other');

ALTER TABLE events
  ADD COLUMN IF NOT EXISTS category_id INT UNSIGNED NULL AFTER organizing_committee,
  ADD COLUMN IF NOT EXISTS event_type ENUM('physical','online','hybrid') NOT NULL DEFAULT 'physical' AFTER is_online,
  ADD COLUMN IF NOT EXISTS registration_deadline DATETIME NULL AFTER starts_at,
  ADD COLUMN IF NOT EXISTS requires_approval TINYINT(1) NOT NULL DEFAULT 0 AFTER status,
  ADD COLUMN IF NOT EXISTS approval_status ENUM('not_required','pending','approved','rejected') NOT NULL DEFAULT 'not_required' AFTER requires_approval,
  ADD COLUMN IF NOT EXISTS fee_amount DECIMAL(10,2) NULL AFTER capacity,
  ADD COLUMN IF NOT EXISTS budget_amount DECIMAL(10,2) NULL AFTER fee_amount;

-- event_type carries forward from the existing is_online boolean so
-- events created before this migration don't all reset to "physical".
UPDATE events SET event_type = 'online' WHERE is_online = 1 AND event_type = 'physical';

SET @fk_exists := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'fk_event_category'
);
SET @sql := IF(@fk_exists = 0,
  'ALTER TABLE events ADD CONSTRAINT fk_event_category FOREIGN KEY (category_id) REFERENCES event_categories(id) ON DELETE SET NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Registration workflow: 'pending' (awaiting organizer approval before
-- counting toward capacity) and 'rejected' are new; 'going'/'waitlisted'/
-- 'cancelled' already existed and every existing row keeps working.
ALTER TABLE event_rsvps
  MODIFY COLUMN status ENUM('pending','going','waitlisted','rejected','cancelled') NOT NULL DEFAULT 'going',
  ADD COLUMN IF NOT EXISTS fee_status ENUM('not_required','pending','paid','waived') NOT NULL DEFAULT 'not_required';

CREATE TABLE IF NOT EXISTS event_feedback (
    id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    event_id   INT UNSIGNED NOT NULL,
    user_id    INT UNSIGNED NOT NULL,
    rating     TINYINT UNSIGNED NOT NULL,
    comment    VARCHAR(1000) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_event_feedback (event_id, user_id),
    CONSTRAINT chk_feedback_rating CHECK (rating BETWEEN 1 AND 5),
    CONSTRAINT fk_feedback_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    CONSTRAINT fk_feedback_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- New permission for the approval step specifically (separate from
-- events.manage, since "can edit/run this event" and "can approve
-- someone else's event proposal" are different responsibilities per
-- the plan's Approval Engine concept).
INSERT INTO permissions (name, description)
SELECT 'events.approve', 'Approve or reject a proposed event before it can be published'
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE name = 'events.approve');

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name IN ('admin','president') AND p.name = 'events.approve'
  AND NOT EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id);
