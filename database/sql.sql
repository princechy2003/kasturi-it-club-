-- ============================================================
-- KASTURI IT CLUB PLATFORM
-- Complete database schema (all phases, one file)
--
-- Every statement in this file is written to be safe to run against:
--   (a) a brand-new, empty database (after database/fresh_install.sql
--       for local dev, or after creating a database in your cPanel UI
--       for production), or
--   (b) an EXISTING, already-populated database — every CREATE TABLE
--       uses IF NOT EXISTS, every ALTER TABLE uses
--       ADD COLUMN IF NOT EXISTS, and every seed INSERT is guarded by
--       a "WHERE NOT EXISTS (...)" check. Re-running this file only
--       adds whatever is actually missing; it never touches existing
--       rows or drops anything.
--
-- This is why there's no "DROP DATABASE" / "CREATE DATABASE" / "USE"
-- here — this file doesn't assume a database name or that it's safe
-- to wipe one. Select your real database first (phpMyAdmin's database
-- picker, or `mysql -u USER -p YOUR_DB_NAME < database/sql.sql`), then
-- run this file as-is. For a from-scratch local/dev database, run
-- database/fresh_install.sql first to create one named `it_core`.
--
-- What this includes, in the order it was built:
--   - one `users` identity for every person (member / officer /
--     admin) instead of separate voters/admins tables
--   - elections + election_positions are DATA, not hardcoded PHP
--     constants, so any number of elections (and any number of
--     positions per election) can exist, now and in the future
--   - votes remain 100% anonymous: `ballots` and `votes` never
--     contain a user_id / voter_id column, by design
--   - events + RSVPs + QR/manual check-in
--   - announcements + suggestions
--   - teacher evaluation module
--   - portfolio
--   - IT Club core (skills, sub-groups, points, ranks, badges)
--   - fees, tasks, letterhead generator
--   - surveys
--   - officer tools: treasury (expenses), meeting minutes
--   - code of conduct gate, registration-fee custody chain, officer
--     co-assistants, subgroup meetings, lightweight polling
--   - RBAC permissions layer, audit logging, password reset
--   - membership types, expiry/grace period, renewal history
-- ============================================================

-- ------------------------------------------------------------
-- 1. USERS — the single identity table. Every person (member,
--    officer, admin) is exactly one row here. Authentication
--    lives here; everything else about the person lives in
--    user_profiles or is derived through roles.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    uuid            CHAR(36) NOT NULL,
    username        VARCHAR(50) NOT NULL,
    password_hash   VARCHAR(255) NOT NULL,
    status          ENUM('pending','active','inactive','alumni') NOT NULL DEFAULT 'pending',
    failed_attempts INT UNSIGNED NOT NULL DEFAULT 0,
    locked_until    DATETIME NULL DEFAULT NULL,
    -- Bumped on every password change. A login token carries the value it
    -- was issued with, so bumping this cancels every older session.
    token_version   INT UNSIGNED NOT NULL DEFAULT 0,
    last_login_at   DATETIME NULL DEFAULT NULL,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_users_uuid (uuid),
    UNIQUE KEY uniq_users_username (username),
    INDEX idx_users_status (status)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 2. USER PROFILES — everything that isn't login/security.
--    1:1 with users. Kept separate so auth code never has to
--    touch (or accidentally leak) profile fields.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_profiles (
    id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id           INT UNSIGNED NOT NULL,
    member_id         VARCHAR(50) NOT NULL,
    full_name         VARCHAR(150) NOT NULL,
    email             VARCHAR(150) NULL,
    phone             VARCHAR(30) NULL,
    academic_level    VARCHAR(50) NULL,
    -- Phase 5.6: Class/Semester/Section/Skill are admin-managed lists
    -- (see profile_options below) — these four columns still just
    -- hold the chosen label as text, same as before, but the
    -- application layer only ever writes a value that matches an
    -- active profile_options row (or the literal "Other") — see
    -- validate_profile_list_value() in includes/functions.php.
    semester          VARCHAR(50) NULL,
    section           VARCHAR(50) NULL,
    primary_interest  VARCHAR(100) NULL,
    assigned_track    VARCHAR(100) NULL,
    photo_path        VARCHAR(255) NULL,
    bio               TEXT NULL,
    -- Phase 5.4: public-portfolio "active member" badge (distinct
    -- from users.status, which governs login access).
    is_active_member  TINYINT(1) NOT NULL DEFAULT 0,
    -- Phase 5.5: Level 0 standalone member identity QR — a public
    -- random token, resolved server-side, never the member's
    -- password/session/email. NULL until first requested (see
    -- includes/qr_checkin.php::get_or_create_member_qr_token()).
    qr_token          VARCHAR(64) NULL,
    created_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_profiles_user (user_id),
    UNIQUE KEY uniq_profiles_member_id (member_id),
    UNIQUE KEY uniq_profiles_email (email), -- supports login-by-email; NULL emails don't collide under InnoDB
    UNIQUE KEY uniq_profile_qr_token (qr_token),
    CONSTRAINT fk_profile_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 3. ROLES / USER_ROLES — real roles (member / officer / admin)
--    instead of a binary voter/admin split. Not hardcoded in
--    PHP: gated through includes/rbac.php's require_role().
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS roles (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(30) NOT NULL,
    description VARCHAR(255) NULL,
    UNIQUE KEY uniq_role_name (name)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_roles (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id     INT UNSIGNED NOT NULL,
    role_id     INT UNSIGNED NOT NULL,
    committee   VARCHAR(100) NULL,
    assigned_by INT UNSIGNED NULL,
    created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_user_role (user_id, role_id),
    CONSTRAINT fk_userrole_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_userrole_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
    CONSTRAINT fk_userrole_assigned_by FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 4. ELECTIONS / ELECTION_POSITIONS — data-driven. Any number
--    of elections, each with its own positions, can exist.
--    Nothing in the app hardcodes "President/VP/Secretary/..."
--    anymore; admin/elections.php manages this table.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS elections (
    id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    uuid                CHAR(36) NOT NULL,
    title               VARCHAR(200) NOT NULL,
    type                ENUM('club_election','teacher_vote','custom') NOT NULL DEFAULT 'club_election',
    status              ENUM('draft','open','closed') NOT NULL DEFAULT 'draft',
    opens_at            DATETIME NULL,
    closes_at           DATETIME NULL,
    results_visible_at  DATETIME NULL,
    -- Teacher Evaluation module: OPTIONAL combined-scoring weights.
    -- Default 100/0 preserves pure student-vote behavior. Only
    -- editable while status is 'draft' (see admin/evaluations.php) —
    -- locked once an election opens so results can't be gamed
    -- retroactively (student_vote_weight + teacher_eval_weight must
    -- always sum to 100, enforced in application code on save).
    student_vote_weight TINYINT UNSIGNED NOT NULL DEFAULT 100,
    teacher_eval_weight TINYINT UNSIGNED NOT NULL DEFAULT 0,
    -- Self-service candidate filing + partial-ballot voting (both
    -- default to today's behavior: no self-filing, every position
    -- required — see candidate_apply.php / vote.php).
    candidacy_open       TINYINT(1) NOT NULL DEFAULT 0,
    require_all_positions TINYINT(1) NOT NULL DEFAULT 1,
    allow_self_vote      TINYINT(1) NOT NULL DEFAULT 1,
    created_by          INT UNSIGNED NULL,
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_election_uuid (uuid),
    INDEX idx_elections_status (status),
    CONSTRAINT fk_election_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS election_positions (
    id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    election_id    INT UNSIGNED NOT NULL,
    name           VARCHAR(150) NOT NULL,
    display_order  INT UNSIGNED NOT NULL DEFAULT 0,
    -- Comma-separated academic_level values eligible to self-file for
    -- this position (e.g. "Bachelor", or "Class 12,Bachelor"). NULL =
    -- open to every academic level. Admin-configured, never hardcoded.
    eligible_academic_levels VARCHAR(255) NULL,
    created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_position_per_election (election_id, name),
    CONSTRAINT fk_position_election FOREIGN KEY (election_id) REFERENCES elections(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 5. CANDIDATES — belongs to one election + one position within
--    that election.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS candidates (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    election_id     INT UNSIGNED NOT NULL,
    position_id     INT UNSIGNED NOT NULL,
    candidate_name  VARCHAR(150) NOT NULL,
    photo_path      VARCHAR(255) NULL,
    bio             TEXT NULL,
    is_active       TINYINT(1) NOT NULL DEFAULT 1,
    -- Self-service candidate filing (candidate_apply.php). Admin-added
    -- candidates default to 'approved' / submitted_by NULL — no
    -- behavior change for the existing admin/candidates.php flow.
    application_status ENUM('self_pending','approved','rejected') NOT NULL DEFAULT 'approved',
    submitted_by       INT UNSIGNED NULL,
    rejection_reason   VARCHAR(255) NULL,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_candidates_election (election_id),
    INDEX idx_candidates_position (position_id),
    UNIQUE KEY uniq_candidate_applicant (election_id, position_id, submitted_by),
    CONSTRAINT fk_candidate_election FOREIGN KEY (election_id) REFERENCES elections(id) ON DELETE CASCADE,
    CONSTRAINT fk_candidate_position FOREIGN KEY (position_id) REFERENCES election_positions(id) ON DELETE CASCADE,
    CONSTRAINT fk_candidate_submitted_by FOREIGN KEY (submitted_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 5b. CANDIDATE_STATEMENTS — Phase 4.2 rich profiles. Flexible
--     section table (platform / work plan / contributions /
--     custom) instead of election-type-specific columns.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS candidate_statements (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    candidate_id    INT UNSIGNED NOT NULL,
    section_key     VARCHAR(40)  NOT NULL,
    section_label   VARCHAR(80)  NOT NULL,
    content         TEXT NOT NULL,
    display_order   INT UNSIGNED NOT NULL DEFAULT 0,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_candidate_section (candidate_id, section_key),
    CONSTRAINT fk_statement_candidate FOREIGN KEY (candidate_id) REFERENCES candidates(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 6. ELECTION_VOTERS — per-election eligibility + has_voted flag.
--    Replaces the old single global `voters.has_voted` column, so
--    the same person can vote in Election A and, separately, in
--    Election B. This table NEVER records what was voted for —
--    only that a vote happened. That's what preserves anonymity
--    while still preventing double voting.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS election_voters (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    election_id INT UNSIGNED NOT NULL,
    user_id     INT UNSIGNED NOT NULL,
    eligible    TINYINT(1) NOT NULL DEFAULT 1,
    has_voted   TINYINT(1) NOT NULL DEFAULT 0,
    voted_at    DATETIME NULL DEFAULT NULL,
    created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_election_voter (election_id, user_id),
    INDEX idx_ev_election (election_id),
    INDEX idx_ev_user (user_id),
    INDEX idx_ev_has_voted (has_voted),
    CONSTRAINT fk_ev_election FOREIGN KEY (election_id) REFERENCES elections(id) ON DELETE CASCADE,
    CONSTRAINT fk_ev_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 7. BALLOTS / VOTES — the anonymity boundary.
--
--    `ballots` and `votes` deliberately contain NO user_id /
--    voter_id column anywhere. The system knows a person "has
--    voted" (election_voters.has_voted) but never which ballot
--    is theirs. This is the same guarantee Phase 1 had — now
--    generalized to work across any number of elections.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ballots (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    election_id   INT UNSIGNED NOT NULL,
    ballot_token  CHAR(64) NOT NULL,
    submitted_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_ballot_token (ballot_token),
    INDEX idx_ballots_election (election_id),
    CONSTRAINT fk_ballot_election FOREIGN KEY (election_id) REFERENCES elections(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS votes (
    id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    ballot_id    INT UNSIGNED NOT NULL,
    position_id  INT UNSIGNED NOT NULL,
    candidate_id INT UNSIGNED NOT NULL,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_vote_per_position (ballot_id, position_id),
    INDEX idx_votes_ballot (ballot_id),
    INDEX idx_votes_position (position_id),
    INDEX idx_votes_candidate (candidate_id),
    CONSTRAINT fk_vote_ballot FOREIGN KEY (ballot_id) REFERENCES ballots(id) ON DELETE CASCADE,
    CONSTRAINT fk_vote_position FOREIGN KEY (position_id) REFERENCES election_positions(id) ON DELETE CASCADE,
    CONSTRAINT fk_vote_candidate FOREIGN KEY (candidate_id) REFERENCES candidates(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 8. EVENTS / RSVPs / CHECK-INS — Phase 3.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS events (
    id                    INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    uuid                  CHAR(36) NOT NULL,
    title                 VARCHAR(200) NOT NULL,
    description           TEXT NULL,
    location              VARCHAR(200) NULL,
    is_online             TINYINT(1) NOT NULL DEFAULT 0,
    meeting_link          VARCHAR(255) NULL,
    starts_at             DATETIME NOT NULL,
    ends_at               DATETIME NULL,
    capacity              INT UNSIGNED NULL,
    organizing_committee  VARCHAR(100) NULL,
    status                ENUM('draft','published','cancelled') NOT NULL DEFAULT 'draft',
    created_by            INT UNSIGNED NULL,
    created_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_events_uuid (uuid),
    INDEX idx_events_starts_at (starts_at),
    INDEX idx_events_status (status),
    CONSTRAINT fk_events_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS event_rsvps (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    event_id    INT UNSIGNED NOT NULL,
    user_id     INT UNSIGNED NOT NULL,
    status      ENUM('going','waitlisted','cancelled') NOT NULL DEFAULT 'going',
    rsvp_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_event_user (event_id, user_id),
    INDEX idx_rsvp_event_status (event_id, status),
    CONSTRAINT fk_rsvp_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    CONSTRAINT fk_rsvp_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS event_checkins (
    id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    event_id            INT UNSIGNED NOT NULL,
    user_id             INT UNSIGNED NOT NULL,
    -- Phase 5.5: 'qr' is the original member-shown-QR flow (events.php);
    -- the other four are the new admin-displayed-QR levels 0–3.
    method              ENUM('qr','manual','member_qr','static_event_qr','rotating_event_qr','high_security_qr') NOT NULL DEFAULT 'manual',
    -- Which event_checkin_sessions row (Level 1-3) produced this
    -- check-in, if any. NULL for the original member-QR flow and for
    -- manual check-ins not tied to a session.
    checkin_session_id  INT UNSIGNED NULL,
    verification_level  TINYINT UNSIGNED NULL,
    -- Free-form extra detail: manual check-in reason, proximity
    -- verification summary, etc. Never sensitive/location-history data.
    metadata            JSON NULL,
    checked_in_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    checked_in_by       INT UNSIGNED NULL,
    UNIQUE KEY uniq_event_checkin (event_id, user_id),
    INDEX idx_checkin_event (event_id),
    INDEX idx_checkin_user (user_id),
    INDEX idx_checkin_session (checkin_session_id),
    CONSTRAINT fk_checkin_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    CONSTRAINT fk_checkin_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_checkin_officer FOREIGN KEY (checked_in_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 8b. QR ATTENDANCE SYSTEM (Phase 5.5) — Levels 1-3. Level 0 (the
--     member's own standalone identity QR) needs no session table;
--     it lives entirely on user_profiles.qr_token above.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS event_checkin_sessions (
    id                                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    event_id                          INT UNSIGNED NOT NULL,
    -- 1 = static_event_qr, 2 = rotating_event_qr, 3 = high_security_qr.
    -- Numbers, not an ENUM of strings — the one place levels are
    -- named is includes/qr_checkin.php's QR_LEVEL_* constants.
    verification_level                TINYINT UNSIGNED NOT NULL,
    status                            ENUM('draft','scheduled','open','paused','closed','expired') NOT NULL DEFAULT 'draft',
    qr_regeneration_interval_seconds  INT UNSIGNED NULL,
    token_validity_seconds            INT UNSIGNED NULL,
    grace_period_seconds              INT UNSIGNED NOT NULL DEFAULT 0,
    proximity_mode                    ENUM('none','gps','network') NOT NULL DEFAULT 'none',
    proximity_config                  JSON NULL,
    starts_at                         DATETIME NULL,
    ends_at                           DATETIME NULL,
    opened_at                         DATETIME NULL,
    created_by                        INT UNSIGNED NULL,
    created_at                        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at                        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_checkin_session_event (event_id),
    INDEX idx_checkin_session_status (status),
    CONSTRAINT fk_checkin_session_event   FOREIGN KEY (event_id)   REFERENCES events(id) ON DELETE CASCADE,
    CONSTRAINT fk_checkin_session_creator FOREIGN KEY (created_by) REFERENCES users(id)  ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS event_qr_tokens (
    id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    checkin_session_id  INT UNSIGNED NOT NULL,
    token_hash          CHAR(64) NOT NULL,
    valid_from          DATETIME NOT NULL,
    valid_until         DATETIME NULL,
    revoked_at          DATETIME NULL,
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_qr_token_hash (token_hash),
    INDEX idx_qr_token_session (checkin_session_id, valid_from, valid_until),
    CONSTRAINT fk_qr_token_session FOREIGN KEY (checkin_session_id) REFERENCES event_checkin_sessions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- event_checkins.checkin_session_id's FK is added here (not inside
-- the CREATE TABLE event_checkins block above) simply because
-- event_checkin_sessions has to exist first — MySQL resolves FOREIGN
-- KEY targets at CREATE TABLE time, and this script runs top to
-- bottom with foreign key checks on.
SET @fk_exists := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'fk_checkin_session'
);
SET @sql := IF(@fk_exists = 0,
  'ALTER TABLE event_checkins ADD CONSTRAINT fk_checkin_session FOREIGN KEY (checkin_session_id) REFERENCES event_checkin_sessions(id) ON DELETE SET NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 9. AUDIT LOGS — lightweight admin action trail. Never logs a
--    candidate selection together with an identity (that would
--    defeat anonymous voting).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
    id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id      INT UNSIGNED NULL,
    action       VARCHAR(60) NOT NULL,
    entity_type  VARCHAR(60) NULL,
    entity_id    INT UNSIGNED NULL,
    ip_address   VARCHAR(45) NULL,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_audit_user (user_id),
    INDEX idx_audit_created (created_at),
    CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 10. CLUB_SETTINGS — Phase 4.1 branding. Single-row table (id
--     is always 1) holding the club name/logo/accent color so
--     they're no longer hardcoded per page.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS club_settings (
    id                 TINYINT UNSIGNED PRIMARY KEY DEFAULT 1,
    club_name          VARCHAR(150) NOT NULL DEFAULT 'IT Club Platform',
    tagline            VARCHAR(200) NULL,
    -- Phase 5.3: second, independent logo slot for the top bar's
    -- right-hand college logo (club logo above stays on the left).
    college_name       VARCHAR(150) NULL,
    college_logo_path  VARCHAR(255) NULL,
    -- Club logo is the static /logo.png file shipped with the app, not
    -- a DB-stored upload (removed — see database/migrations).
    primary_color      VARCHAR(7)   NULL, -- '#1F6F63' style; NULL = use the CSS default teal
    -- Launch event controls: maintenance mode hides the app behind the launch
    -- page; preview_code lets a visitor unlock preview mode (case-insensitive).
    maintenance_mode    TINYINT(1) NOT NULL DEFAULT 0,
    maintenance_title   VARCHAR(150) NULL,
    maintenance_message TEXT NULL,
    preview_code        VARCHAR(50) NULL,
    updated_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT chk_club_settings_single_row CHECK (id = 1)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 9a2. PROFILE OPTION LISTS — Phase 5.6. Admin-managed choices for
--      the four member-profile fields that must NOT be free text:
--      Class (academic_level), Semester, Section, Skill
--      (primary_interest). admin/profile_lists.php is the only place
--      that writes this table; every other write path only ever
--      reads it to validate a submission (see
--      validate_profile_list_value() in includes/functions.php).
--
--      The literal "Other" choice is NOT a row here — it's appended
--      in code (profile_option_choices()) so it always exists,
--      always sorts last, and can't be duplicated/deleted/reordered
--      by mistake.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS profile_options (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    list_type     ENUM('class','semester','section','skill') NOT NULL,
    label         VARCHAR(100) NOT NULL,
    display_order INT NOT NULL DEFAULT 0,
    is_active     TINYINT(1) NOT NULL DEFAULT 1,
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_profile_option (list_type, label),
    INDEX idx_profile_options_list (list_type, is_active, display_order)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Starter lists so the dropdowns aren't empty on a fresh install —
-- an admin can rename/remove/add to any of these from
-- admin/profile_lists.php at any time.
INSERT IGNORE INTO profile_options (list_type, label, display_order) VALUES
('class', 'Class 9', 1), ('class', 'Class 10', 2), ('class', 'Class 11', 3), ('class', 'Class 12', 4), ('class', 'Bachelor', 5),
('semester', '1st Semester', 1), ('semester', '2nd Semester', 2), ('semester', '3rd Semester', 3), ('semester', '4th Semester', 4),
('section', 'A', 1), ('section', 'B', 2), ('section', 'C', 3),
('skill', 'Web Development', 1), ('skill', 'Graphic Design', 2), ('skill', 'Cybersecurity', 3), ('skill', 'App Development', 4), ('skill', 'Public Speaking', 5);

-- ------------------------------------------------------------
-- 9b. TEACHER EVALUATION MODULE — completely independent of
--     anonymous student voting. No table here ever stores
--     "student X voted for candidate Y"; evaluations are
--     identified by evaluator_id on purpose (teachers are
--     auditable, students remain anonymous — see votes/ballots
--     above, which are untouched by this module).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS evaluation_templates (
    id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    election_id  INT UNSIGNED NOT NULL,
    name         VARCHAR(150) NOT NULL,
    description  TEXT NULL,
    status       ENUM('draft','active','archived') NOT NULL DEFAULT 'draft',
    -- Phase 5.1: 'assigned' = admin creates one evaluation_assignments
    -- row per (teacher, candidate) via admin/evaluation_assign.php
    -- (today's behavior). 'open' = every active teacher/principal is
    -- implicitly eligible for every active candidate in this
    -- template's election; the assignment row is created just-in-time
    -- by evaluate_start.php the first time a teacher opens a candidate.
    mode         ENUM('assigned','open') NOT NULL DEFAULT 'assigned',
    created_by   INT UNSIGNED NULL,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_eval_templates_election (election_id),
    CONSTRAINT fk_evaltemplate_election FOREIGN KEY (election_id) REFERENCES elections(id) ON DELETE CASCADE,
    CONSTRAINT fk_evaltemplate_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS evaluation_criteria (
    id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    template_id    INT UNSIGNED NOT NULL,
    name           VARCHAR(150) NOT NULL,
    description    TEXT NULL,
    max_points     SMALLINT UNSIGNED NOT NULL,
    weight         DECIMAL(5,2) NOT NULL DEFAULT 1.00,
    display_order  INT UNSIGNED NOT NULL DEFAULT 0,
    is_required    TINYINT(1) NOT NULL DEFAULT 1,
    created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_eval_criteria_template (template_id),
    CONSTRAINT fk_criterion_template FOREIGN KEY (template_id) REFERENCES evaluation_templates(id) ON DELETE CASCADE,
    CONSTRAINT chk_criterion_max_points CHECK (max_points > 0)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS evaluation_assignments (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    election_id   INT UNSIGNED NOT NULL,
    template_id   INT UNSIGNED NOT NULL,
    evaluator_id  INT UNSIGNED NOT NULL,
    candidate_id  INT UNSIGNED NOT NULL,
    position_id   INT UNSIGNED NOT NULL,
    status        ENUM('pending','completed') NOT NULL DEFAULT 'pending',
    assigned_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at  DATETIME NULL,
    UNIQUE KEY uniq_assignment (election_id, evaluator_id, candidate_id, position_id),
    INDEX idx_assignment_evaluator (evaluator_id, status),
    INDEX idx_assignment_candidate (candidate_id),
    -- Phase 5.2: speeds the COUNT(*) / SUM(status='completed') GROUP BY
    -- election_id pattern used by get_evaluation_progress[_bulk](),
    -- which matters more once Open mode (5.1) means far more rows per
    -- election.
    INDEX idx_assignment_election_status (election_id, status),
    CONSTRAINT fk_assignment_election  FOREIGN KEY (election_id)  REFERENCES elections(id)  ON DELETE CASCADE,
    CONSTRAINT fk_assignment_template  FOREIGN KEY (template_id)  REFERENCES evaluation_templates(id) ON DELETE CASCADE,
    CONSTRAINT fk_assignment_evaluator FOREIGN KEY (evaluator_id) REFERENCES users(id)      ON DELETE CASCADE,
    CONSTRAINT fk_assignment_candidate FOREIGN KEY (candidate_id) REFERENCES candidates(id)  ON DELETE CASCADE,
    CONSTRAINT fk_assignment_position  FOREIGN KEY (position_id)  REFERENCES election_positions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS candidate_evaluations (
    id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    assignment_id  INT UNSIGNED NOT NULL,
    evaluator_id   INT UNSIGNED NOT NULL,
    candidate_id   INT UNSIGNED NOT NULL,
    position_id    INT UNSIGNED NOT NULL,
    total_points   DECIMAL(7,2) NOT NULL DEFAULT 0,
    maximum_points DECIMAL(7,2) NOT NULL DEFAULT 0,
    percentage     DECIMAL(5,2) NOT NULL DEFAULT 0,
    comments       TEXT NULL,
    status         ENUM('completed') NOT NULL DEFAULT 'completed',
    submitted_at   DATETIME NOT NULL,
    created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_eval_per_assignment (assignment_id),
    INDEX idx_eval_candidate (candidate_id),
    CONSTRAINT fk_eval_assignment FOREIGN KEY (assignment_id) REFERENCES evaluation_assignments(id) ON DELETE CASCADE,
    CONSTRAINT fk_eval_evaluator  FOREIGN KEY (evaluator_id)  REFERENCES users(id)     ON DELETE CASCADE,
    CONSTRAINT fk_eval_candidate  FOREIGN KEY (candidate_id)  REFERENCES candidates(id) ON DELETE CASCADE,
    CONSTRAINT fk_eval_position   FOREIGN KEY (position_id)   REFERENCES election_positions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS candidate_evaluation_scores (
    id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    evaluation_id  INT UNSIGNED NOT NULL,
    criterion_id   INT UNSIGNED NOT NULL,
    points         DECIMAL(6,2) NOT NULL,
    created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_score_per_criterion (evaluation_id, criterion_id),
    CONSTRAINT fk_score_evaluation FOREIGN KEY (evaluation_id) REFERENCES candidate_evaluations(id) ON DELETE CASCADE,
    CONSTRAINT fk_score_criterion  FOREIGN KEY (criterion_id)  REFERENCES evaluation_criteria(id)   ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 11. ANNOUNCEMENTS / SUGGESTIONS — Phase 4.4. Turns the
--     announcements.php placeholder into a real one-way (admin ->
--     member) broadcast channel, and suggestions gives members a
--     lightweight way to send feedback the other direction.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS announcements (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    title         VARCHAR(200) NOT NULL,
    body          TEXT NOT NULL,
    audience      ENUM('all','members','officers') NOT NULL DEFAULT 'all',
    is_pinned     TINYINT(1) NOT NULL DEFAULT 0,
    published_at  DATETIME NULL DEFAULT NULL,
    expires_at    DATETIME NULL DEFAULT NULL,
    created_by    INT UNSIGNED NULL,
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_ann_published (published_at),
    INDEX idx_ann_audience (audience),
    INDEX idx_ann_pinned (is_pinned),
    CONSTRAINT fk_ann_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS suggestions (
    id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id         INT UNSIGNED NULL,
    subject         VARCHAR(150) NOT NULL,
    message         TEXT NOT NULL,
    status          ENUM('new','reviewed','resolved','dismissed') NOT NULL DEFAULT 'new',
    admin_response  TEXT NULL,
    responded_by    INT UNSIGNED NULL,
    responded_at    DATETIME NULL DEFAULT NULL,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_sugg_status (status),
    INDEX idx_sugg_user (user_id),
    CONSTRAINT fk_sugg_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_sugg_responder FOREIGN KEY (responded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- PUBLIC PORTFOLIO — backs the public, no-login portfolio page.
-- user_id is nullable because a portfolio "leader" or event photo can
-- outlive/predate an actual member account (e.g. an alumni leader
-- whose account was later removed, or an event photo with no
-- associated user at all).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS portfolio_leaders (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id       INT UNSIGNED NULL,
    full_name     VARCHAR(150) NOT NULL,
    role_title    VARCHAR(100) NOT NULL,
    term_label    VARCHAR(50)  NULL,
    bio           TEXT NULL,
    photo_path    VARCHAR(255) NULL,
    is_current    TINYINT(1) NOT NULL DEFAULT 1,
    display_order INT NOT NULL DEFAULT 0,
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_leader_current (is_current, display_order),
    CONSTRAINT fk_leader_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS portfolio_events (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    event_id      INT UNSIGNED NULL,
    title         VARCHAR(200) NOT NULL,
    summary       TEXT NULL,
    photo_path    VARCHAR(255) NULL,
    event_date    DATE NULL,
    category      VARCHAR(60) NULL,
    display_order INT NOT NULL DEFAULT 0,
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_portfolio_event_date (event_date),
    CONSTRAINT fk_portfolio_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ============================================================
-- BASELINE SEED DATA — every install needs these to function.
-- All guarded (INSERT IGNORE / WHERE NOT EXISTS) so this section is
-- safe to run against a database that already has some or all of it.
-- ============================================================

INSERT IGNORE INTO roles (name, description) VALUES
('admin',     'Full platform administrator — manage members, roles, elections, events'),
('officer',   'Club officer — manage candidates, elections, and events, but not members/roles'),
('member',    'Regular club member — can vote and RSVP to events'),
('teacher',   'Evaluator — scores candidates on point-based criteria. Logs in and evaluates from the normal member dashboard, same as any member.'),
('principal', 'Evaluator with school-wide oversight — scores candidates the same way a Teacher does.');

-- Phase 4.1: single branding settings row. Leave everything but
-- club_name NULL until an admin configures it in Admin → Club
-- Settings — the site renders identically to today until then.
-- INSERT IGNORE: if this row already exists (e.g. an admin already
-- customized club_name/primary_color/etc.), this is a no-op — it will
-- NOT overwrite their existing settings.
INSERT IGNORE INTO club_settings (id, club_name) VALUES (1, 'Kasturi IT Club');

-- Want a bootstrap admin account and/or sample election data for a
-- fresh local/dev install? See database/seed_demo_data.sql — kept
-- separate on purpose so it's never accidentally run against a real,
-- already-populated (production) database.

-- ============================================================
-- IT CLUB CORE — Skills, Sub-groups, Points, Ranks, Badges. All
-- guarded (WHERE NOT EXISTS / ON DUPLICATE KEY UPDATE) so this
-- section is safe to run against a database that already has some or
-- all of it.
-- ============================================================

-- ------------------------------------------------------------
-- 0. New role: group_leader. Roles remain DATA (the `roles`
--    table) — nothing below hardcodes this name anywhere except
--    as a role LABEL (client-side ROLE_LABELS).
-- ------------------------------------------------------------
INSERT INTO roles (name, description)
SELECT 'group_leader', 'Sub-group leader — can view and manage members of their assigned sub-group where permitted'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name = 'group_leader');

-- ------------------------------------------------------------
-- 1. SKILLS — admin-configurable, never hardcoded in PHP.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS skills (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(100) NOT NULL,
    description VARCHAR(255) NULL,
    status      ENUM('active','inactive') NOT NULL DEFAULT 'active',
    created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_skill_name (name),
    INDEX idx_skills_status (status)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- A member can hold several skills, each with its own level.
-- Level lives on the relationship, never on `skills` itself.
CREATE TABLE IF NOT EXISTS member_skills (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id     INT UNSIGNED NOT NULL,
    skill_id    INT UNSIGNED NOT NULL,
    level       ENUM('Beginner','Intermediate','Advanced','Expert') NOT NULL DEFAULT 'Beginner',
    is_primary  TINYINT(1) NOT NULL DEFAULT 0,
    created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_member_skill (user_id, skill_id),
    INDEX idx_member_skills_user (user_id),
    INDEX idx_member_skills_skill (skill_id),
    CONSTRAINT fk_memberskill_user  FOREIGN KEY (user_id)  REFERENCES users(id)  ON DELETE CASCADE,
    CONSTRAINT fk_memberskill_skill FOREIGN KEY (skill_id) REFERENCES skills(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Only one skill per member may be flagged primary — enforced in
-- includes/kitc.php (kitc_set_member_skill), not by the DB, since
-- MySQL has no partial-unique-index equivalent here without a
-- generated column; the app always clears any other is_primary=1
-- row for that user inside the same transaction before setting a
-- new one.

-- ------------------------------------------------------------
-- 2. SUB-GROUPS — admin-configurable teams within the club.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS subgroups (
    id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name                VARCHAR(100) NOT NULL,
    description         VARCHAR(500) NULL,
    leader_user_id      INT UNSIGNED NULL,
    assistant_leader_id INT UNSIGNED NULL,
    status              ENUM('active','inactive') NOT NULL DEFAULT 'active',
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_subgroup_name (name),
    INDEX idx_subgroups_status (status),
    CONSTRAINT fk_subgroup_leader    FOREIGN KEY (leader_user_id)      REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_subgroup_assistant FOREIGN KEY (assistant_leader_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Membership history. A member's CURRENT sub-group is also cached
-- on user_profiles.subgroup_id for fast reads (dashboard, header,
-- etc.) — the cache and this history table are only ever written
-- together, inside kitc_set_member_subgroup().
CREATE TABLE IF NOT EXISTS subgroup_members (
    id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    subgroup_id  INT UNSIGNED NOT NULL,
    user_id      INT UNSIGNED NOT NULL,
    joined_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    left_at      DATETIME NULL DEFAULT NULL,
    INDEX idx_subgroup_members_subgroup (subgroup_id, left_at),
    INDEX idx_subgroup_members_user (user_id, left_at),
    CONSTRAINT fk_sgmember_subgroup FOREIGN KEY (subgroup_id) REFERENCES subgroups(id) ON DELETE CASCADE,
    CONSTRAINT fk_sgmember_user     FOREIGN KEY (user_id)     REFERENCES users(id)      ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 3. POINTS — transaction-based. Never a manually editable total.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS point_transactions (
    id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id      INT UNSIGNED NOT NULL,
    points       INT NOT NULL, -- signed: positive award, negative correction/removal
    category     VARCHAR(60) NOT NULL, -- e.g. Workshop, Project, Volunteer, Leadership, Meeting
    reason       VARCHAR(255) NOT NULL,
    awarded_by   INT UNSIGNED NULL,
    reference_id VARCHAR(100) NULL, -- optional free-form pointer (e.g. an event UUID)
    status       ENUM('valid','voided') NOT NULL DEFAULT 'valid',
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_points_user (user_id, status),
    INDEX idx_points_awarded_by (awarded_by),
    INDEX idx_points_created (created_at),
    CONSTRAINT fk_points_user       FOREIGN KEY (user_id)    REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_points_awarded_by FOREIGN KEY (awarded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 4. RANKS — configurable, with eligible vs. approved states.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ranks (
    id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name           VARCHAR(100) NOT NULL,
    level          INT UNSIGNED NOT NULL,
    description    VARCHAR(500) NULL,
    min_points     INT UNSIGNED NOT NULL DEFAULT 0,
    icon           VARCHAR(32) NULL, -- a short emoji/glyph, not an uploaded file
    -- When 1, a member who crosses min_points is auto-approved for
    -- this rank (no admin action needed). Default 0 = manual
    -- approval required, per spec (esp. the top rank).
    auto_approve   TINYINT(1) NOT NULL DEFAULT 0,
    status         ENUM('active','inactive') NOT NULL DEFAULT 'active',
    created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_rank_level (level),
    INDEX idx_ranks_status (status),
    INDEX idx_ranks_min_points (min_points)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS member_ranks (
    id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id        INT UNSIGNED NOT NULL,
    rank_id        INT UNSIGNED NOT NULL,
    points_at_evaluation INT UNSIGNED NOT NULL DEFAULT 0,
    status         ENUM('eligible','approved') NOT NULL DEFAULT 'eligible',
    eligible_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    approved_at    DATETIME NULL,
    approved_by    INT UNSIGNED NULL,
    UNIQUE KEY uniq_member_rank (user_id, rank_id),
    INDEX idx_member_ranks_user (user_id, status),
    CONSTRAINT fk_memberrank_user     FOREIGN KEY (user_id)     REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_memberrank_rank     FOREIGN KEY (rank_id)     REFERENCES ranks(id) ON DELETE CASCADE,
    CONSTRAINT fk_memberrank_approver FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 5. BADGES — configurable, admin awards/revokes.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS badges (
    id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name         VARCHAR(100) NOT NULL,
    description  VARCHAR(500) NULL,
    category     VARCHAR(60) NULL,
    icon         VARCHAR(32) NULL, -- short emoji/glyph
    requirement  VARCHAR(255) NULL, -- human-readable, informational only (not enforced by the DB)
    status       ENUM('active','inactive') NOT NULL DEFAULT 'active',
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_badge_name (name),
    INDEX idx_badges_status (status)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS member_badges (
    id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id      INT UNSIGNED NOT NULL,
    badge_id     INT UNSIGNED NOT NULL,
    awarded_by   INT UNSIGNED NULL,
    awarded_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reason       VARCHAR(255) NULL,
    UNIQUE KEY uniq_member_badge (user_id, badge_id),
    INDEX idx_member_badges_user (user_id),
    CONSTRAINT fk_memberbadge_user     FOREIGN KEY (user_id)    REFERENCES users(id)  ON DELETE CASCADE,
    CONSTRAINT fk_memberbadge_badge    FOREIGN KEY (badge_id)   REFERENCES badges(id) ON DELETE CASCADE,
    CONSTRAINT fk_memberbadge_awarder  FOREIGN KEY (awarded_by) REFERENCES users(id)  ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 6. user_profiles caches — current sub-group, cached total
--    points, and current (highest APPROVED) rank. All three are
--    read-mostly caches: the source of truth stays
--    subgroup_members / point_transactions / member_ranks, and
--    every write path that changes one of those recomputes the
--    matching cache in the same DB transaction (see
--    includes/kitc.php).
-- ------------------------------------------------------------
ALTER TABLE user_profiles
    ADD COLUMN IF NOT EXISTS subgroup_id  INT UNSIGNED NULL AFTER assigned_track,
    ADD COLUMN IF NOT EXISTS total_points INT UNSIGNED NOT NULL DEFAULT 0 AFTER subgroup_id,
    ADD COLUMN IF NOT EXISTS current_rank_id INT UNSIGNED NULL AFTER total_points;

-- MySQL/MariaDB versions without ADD COLUMN IF NOT EXISTS support
-- (MariaDB < 10.0.2 / very old MySQL) will error on the block above —
-- if so, run the three ALTER TABLE ... ADD COLUMN statements below
-- individually instead (they are commented out to avoid a duplicate-
-- column error when the IF NOT EXISTS form above already succeeded):
--
-- ALTER TABLE user_profiles ADD COLUMN subgroup_id INT UNSIGNED NULL AFTER assigned_track;
-- ALTER TABLE user_profiles ADD COLUMN total_points INT UNSIGNED NOT NULL DEFAULT 0 AFTER subgroup_id;
-- ALTER TABLE user_profiles ADD COLUMN current_rank_id INT UNSIGNED NULL AFTER total_points;

-- Add the FKs separately (IF NOT EXISTS on constraints isn't portable).
SET @fk_exists := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'fk_profile_subgroup'
);
SET @sql := IF(@fk_exists = 0,
  'ALTER TABLE user_profiles ADD CONSTRAINT fk_profile_subgroup FOREIGN KEY (subgroup_id) REFERENCES subgroups(id) ON DELETE SET NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @fk_exists := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'fk_profile_rank'
);
SET @sql := IF(@fk_exists = 0,
  'ALTER TABLE user_profiles ADD CONSTRAINT fk_profile_rank FOREIGN KEY (current_rank_id) REFERENCES ranks(id) ON DELETE SET NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 7. SEED DATA — the same starter lists the spec calls out as
--    examples. All fully editable/deactivatable by an admin
--    afterwards; nothing here is hardcoded into PHP.
-- ------------------------------------------------------------
INSERT INTO skills (name, description) VALUES
('Web Development', NULL), ('App Development', NULL), ('Programming', NULL),
('UI/UX', NULL), ('Graphic Design', NULL), ('Video Editing', NULL),
('Cybersecurity', NULL), ('Robotics', NULL), ('IoT', NULL), ('AI', NULL),
('Public Speaking', NULL), ('Content Creation', NULL), ('Photography', NULL),
('Research', NULL), ('Event Management', NULL)
ON DUPLICATE KEY UPDATE name = name;

INSERT INTO subgroups (name, description) VALUES
('Development', 'Web, app, and software projects'),
('Cybersecurity', 'Security research, CTFs, and defense'),
('Design & Creative', 'UI/UX, graphic design, and video'),
('Robotics & Hardware', 'Robotics and IoT builds'),
('Media & Communication', 'Content, photography, and outreach'),
('Research & Innovation', 'Research projects and emerging tech'),
('Operations', 'Logistics and club operations')
ON DUPLICATE KEY UPDATE name = name;

INSERT INTO ranks (name, level, description, min_points, icon, auto_approve) VALUES
('Explorer', 1, 'Just getting started with the club.', 30, '🧭', 1),
('Contributor', 2, 'Actively contributing to club activities.', 60, '🛠️', 1),
('Skilled Member', 3, 'A recognized, capable club member.', 100, '⭐', 0),
('Leader', 4, 'Takes initiative and leads others.', 150, '🚀', 0),
('KITC Elite', 5, 'The club''s highest honor — intentionally difficult to reach.', 250, '👑', 0)
ON DUPLICATE KEY UPDATE name = name;

INSERT INTO badges (name, description, category, icon) VALUES
('Developer', 'Recognized for strong development contributions.', 'Skill', '💻'),
('Designer', 'Recognized for strong design contributions.', 'Skill', '🎨'),
('Cyber Defender', 'Recognized for cybersecurity contributions.', 'Skill', '🛡️'),
('Team Player', 'Consistently supports fellow members.', 'Conduct', '🤝'),
('Volunteer', 'Regularly volunteers for club activities.', 'Contribution', '🙋'),
('Innovator', 'Brings new ideas that move the club forward.', 'Contribution', '💡'),
('Mentor', 'Helps newer members grow their skills.', 'Conduct', '🧑‍🏫'),
('Event Leader', 'Led or organized a club event.', 'Contribution', '📅')
ON DUPLICATE KEY UPDATE name = name;


-- ------------------------------------------------------------
-- 8. FEES, TASKS, LETTERHEAD — Phase 8. Financial tracking
--    (registration/badge/contribution fees), officer task
--    assignment, and the secretary's letterhead generator.
-- ------------------------------------------------------------
-- ------------------------------------------------------------
-- Officer roles. Seeded as data (roles table), same as every
-- other role — nothing about "President"/"Treasurer"/etc. is
-- hardcoded in PHP. group_leader already existed (Phase 5).
-- ------------------------------------------------------------
INSERT INTO roles (name, description)
SELECT 'president', 'Club president — oversight role; can assign tasks and sign secretary-drafted letters'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name = 'president');

INSERT INTO roles (name, description)
SELECT 'vice_president', 'Club vice president — can assign tasks'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name = 'vice_president');

INSERT INTO roles (name, description)
SELECT 'secretary', 'Club secretary — can assign tasks and drafts/generates official letters'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name = 'secretary');

INSERT INTO roles (name, description)
SELECT 'treasurer', 'Club treasurer — can assign tasks and manages fee types / member payments'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name = 'treasurer');

INSERT INTO roles (name, description)
SELECT 'public_relations_head', 'Public relations head — can assign tasks'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name = 'public_relations_head');

-- ------------------------------------------------------------
-- 1. FEES — admin/treasurer-configurable fee types (Registration,
--    Badge, Contribution, etc.) + a transaction-style ledger of
--    what each member has been charged/paid, same "never a
--    manually-edited total" philosophy as point_transactions.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS fee_types (
    id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name           VARCHAR(100) NOT NULL,          -- 'Registration Fee', 'Badge Fee', 'Contribution', ...
    description    VARCHAR(255) NULL,
    default_amount DECIMAL(10,2) NULL,             -- suggested amount; the actual charge is still entered per-transaction
    status         ENUM('active','inactive') NOT NULL DEFAULT 'active',
    created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_fee_type_name (name),
    INDEX idx_fee_types_status (status)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS member_fees (
    id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id      INT UNSIGNED NOT NULL,
    fee_type_id  INT UNSIGNED NOT NULL,
    amount       DECIMAL(10,2) NOT NULL,
    status       ENUM('pending','paid','waived') NOT NULL DEFAULT 'pending',
    due_date     DATE NULL,
    paid_date    DATE NULL,
    note         VARCHAR(255) NULL,
    recorded_by  INT UNSIGNED NULL,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_member_fees_user (user_id, status),
    INDEX idx_member_fees_type (fee_type_id),
    CONSTRAINT fk_memberfee_user     FOREIGN KEY (user_id)     REFERENCES users(id)      ON DELETE CASCADE,
    CONSTRAINT fk_memberfee_type     FOREIGN KEY (fee_type_id) REFERENCES fee_types(id)  ON DELETE RESTRICT,
    CONSTRAINT fk_memberfee_recorder FOREIGN KEY (recorded_by) REFERENCES users(id)      ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 2. TASKS — sub-group leaders and officers (president, VP,
--    secretary, treasurer, PR head) can assign tasks to members.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tasks (
    id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    title        VARCHAR(150) NOT NULL,
    description  TEXT NULL,
    assigned_to  INT UNSIGNED NOT NULL,
    assigned_by  INT UNSIGNED NOT NULL,
    subgroup_id  INT UNSIGNED NULL,               -- set when a sub-group leader assigns within their own group
    priority     ENUM('low','medium','high') NOT NULL DEFAULT 'medium',
    status       ENUM('pending','in_progress','completed','cancelled') NOT NULL DEFAULT 'pending',
    due_date     DATE NULL,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_tasks_assigned_to (assigned_to, status),
    INDEX idx_tasks_assigned_by (assigned_by),
    CONSTRAINT fk_task_assignee FOREIGN KEY (assigned_to) REFERENCES users(id)     ON DELETE CASCADE,
    CONSTRAINT fk_task_assigner FOREIGN KEY (assigned_by) REFERENCES users(id)     ON DELETE CASCADE,
    CONSTRAINT fk_task_subgroup FOREIGN KEY (subgroup_id) REFERENCES subgroups(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 3. OFFICER SIGNATURES — the President and Secretary each
--    upload their own signature image once; the letter generator
--    picks one of these two, whichever the secretary chooses for
--    that letter.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS officer_signatures (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    role        ENUM('president','secretary') NOT NULL,
    user_id     INT UNSIGNED NULL,                -- who currently holds that role, for display under the signature
    image_path  VARCHAR(255) NULL,
    updated_by  INT UNSIGNED NULL,
    updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_signature_role (role),
    CONSTRAINT fk_signature_user    FOREIGN KEY (user_id)    REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_signature_updater FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 4. LETTERS — secretary composes on a letterhead template; a
--    draft can be edited/re-previewed, then finalized (locked)
--    before download as PDF or DOC.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS letters (
    id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    reference_no VARCHAR(40) NULL,                -- e.g. KITC/2026/014, assigned on finalize
    subject      VARCHAR(200) NOT NULL,
    recipient    VARCHAR(150) NULL,
    body         TEXT NOT NULL,
    signatory    ENUM('president','secretary') NOT NULL DEFAULT 'secretary',
    status       ENUM('draft','finalized') NOT NULL DEFAULT 'draft',
    letter_date  DATE NOT NULL,
    created_by   INT UNSIGNED NOT NULL,
    finalized_at DATETIME NULL,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_letters_created_by (created_by),
    INDEX idx_letters_status (status),
    CONSTRAINT fk_letter_author FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Starter fee types — admin/treasurer can rename, deactivate, or add more from admin/fees.php.
INSERT INTO fee_types (name, description, default_amount)
-- Left empty on purpose. The club must set its own amount in
-- Admin → Fees → Fee Types. Until it is set, the server prints a warning
-- at startup and the Registration Fees page shows a banner, so a new
-- member never quietly owes Rs 0 without anyone noticing.
SELECT * FROM (SELECT 'Registration Fee' AS name, 'One-time fee on joining the club' AS description, NULL AS default_amount) AS tmp
WHERE NOT EXISTS (SELECT 1 FROM fee_types WHERE name = 'Registration Fee');

INSERT INTO fee_types (name, description, default_amount)
SELECT * FROM (SELECT 'Badge Fee', 'Charged when a badge with a physical/printed cost is awarded', NULL) AS tmp
WHERE NOT EXISTS (SELECT 1 FROM fee_types WHERE name = 'Badge Fee');

INSERT INTO fee_types (name, description, default_amount)
SELECT * FROM (SELECT 'Contribution', 'Voluntary or event-specific contribution', NULL) AS tmp
WHERE NOT EXISTS (SELECT 1 FROM fee_types WHERE name = 'Contribution');

-- ============================================================
-- PHASE 7.1 — Drop DB-stored club logo (now static /logo.png)
-- Safe on fresh installs: DROP COLUMN IF EXISTS is a no-op.
-- ============================================================
ALTER TABLE club_settings DROP COLUMN IF EXISTS logo_path;

-- ============================================================
-- PHASE 9.1 — Ensure allow_self_vote column exists on elections.
-- Already in the CREATE TABLE above for fresh installs; this
-- covers existing installs that were created before it was added.
-- ============================================================
SET @col = (SELECT COUNT(*) FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = 'elections' AND column_name = 'allow_self_vote');
SET @sql = IF(@col = 0,
    'ALTER TABLE elections ADD COLUMN allow_self_vote TINYINT(1) NOT NULL DEFAULT 1 AFTER require_all_positions',
    'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ============================================================
-- PHASE 10 — Surveys (Google Forms–style).
-- Admin/officer creates surveys with questions; members fill
-- them; admin/officer views aggregated reports.
-- ============================================================
CREATE TABLE IF NOT EXISTS surveys (
    id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    title        VARCHAR(200) NOT NULL,
    description  TEXT NULL,
    status       ENUM('draft','open','closed') NOT NULL DEFAULT 'draft',
    created_by   INT UNSIGNED NOT NULL,
    opens_at     DATETIME NULL,
    closes_at    DATETIME NULL,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_surveys_status (status),
    CONSTRAINT fk_survey_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS survey_questions (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    survey_id     INT UNSIGNED NOT NULL,
    question_text TEXT NOT NULL,
    question_type ENUM('text','textarea','single_choice','multiple_choice','rating') NOT NULL DEFAULT 'text',
    options       JSON NULL,
    is_required   TINYINT(1) NOT NULL DEFAULT 1,
    display_order INT UNSIGNED NOT NULL DEFAULT 0,
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_sq_survey FOREIGN KEY (survey_id) REFERENCES surveys(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS survey_responses (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    survey_id   INT UNSIGNED NOT NULL,
    user_id     INT UNSIGNED NOT NULL,
    submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_survey_user (survey_id, user_id),
    CONSTRAINT fk_sr_survey FOREIGN KEY (survey_id) REFERENCES surveys(id) ON DELETE CASCADE,
    CONSTRAINT fk_sr_user   FOREIGN KEY (user_id)   REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS survey_answers (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    response_id INT UNSIGNED NOT NULL,
    question_id INT UNSIGNED NOT NULL,
    answer_text TEXT NULL,
    created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_sa_response FOREIGN KEY (response_id) REFERENCES survey_responses(id) ON DELETE CASCADE,
    CONSTRAINT fk_sa_question FOREIGN KEY (question_id) REFERENCES survey_questions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ============================================================
-- PHASE 11 — Officer tools: treasury (expenses) and meeting minutes.
-- ============================================================
CREATE TABLE IF NOT EXISTS club_expenses (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    category      VARCHAR(100) NOT NULL,
    description   VARCHAR(500) NULL,
    amount        DECIMAL(10,2) NOT NULL,
    expense_date  DATE NOT NULL,
    status        ENUM('recorded','approved') NOT NULL DEFAULT 'recorded',
    recorded_by   INT UNSIGNED NOT NULL,
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_expense_recorded_by FOREIGN KEY (recorded_by) REFERENCES users(id),
    KEY idx_expenses_date (expense_date)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS meeting_minutes (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    title         VARCHAR(200) NOT NULL,
    meeting_date  DATE NOT NULL,
    attendees     TEXT NULL,
    agenda        TEXT NULL,
    notes         TEXT NULL,
    decisions     TEXT NULL,
    status        ENUM('draft','published') NOT NULL DEFAULT 'draft',
    created_by    INT UNSIGNED NOT NULL,
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_minutes_created_by FOREIGN KEY (created_by) REFERENCES users(id),
    KEY idx_minutes_date (meeting_date)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ============================================================
-- PHASE 12 — "Club OS" additions: code of conduct gate,
-- registration-fee custody chain, officer co-assistants, subgroup
-- meetings, and polling.
--
-- Requires MariaDB 10.0.2+ / MySQL 8.0.29+ for the
-- `ADD COLUMN IF NOT EXISTS` clauses used from here on. If your host
-- is older, strip the "IF NOT EXISTS" text from those lines and
-- re-run once (they'll error harmlessly on a second run otherwise).
-- ============================================================

-- ---- Code of Conduct (single row, versioned) ----
CREATE TABLE IF NOT EXISTS code_of_conduct (
    id          TINYINT UNSIGNED PRIMARY KEY DEFAULT 1,
    content     MEDIUMTEXT NOT NULL,
    version     INT UNSIGNED NOT NULL DEFAULT 1,
    updated_by  INT UNSIGNED NULL,
    updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT chk_coc_singleton CHECK (id = 1)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT IGNORE INTO code_of_conduct (id, content, version) VALUES (
  1,
  'Members are expected to treat each other with respect, participate honestly in elections and evaluations, protect club property and funds, and represent the club professionally at all times. Violations may result in suspension or removal from the club.',
  1
);

-- Track which version each user agreed to, and when.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS agreed_conduct_version INT UNSIGNED NULL AFTER status,
  ADD COLUMN IF NOT EXISTS agreed_conduct_at TIMESTAMP NULL AFTER agreed_conduct_version;

-- ---- Registration fee custody chain ----
-- pending (unpaid) -> collected (an officer is holding the cash)
-- -> paid (treasurer has accepted/counted it) -> officially club income.
-- 'waived' bypasses the chain entirely.
ALTER TABLE member_fees
  MODIFY COLUMN status ENUM('pending','collected','paid','waived') NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS collected_by INT UNSIGNED NULL AFTER recorded_by,
  ADD COLUMN IF NOT EXISTS collected_at TIMESTAMP NULL AFTER collected_by,
  ADD COLUMN IF NOT EXISTS accepted_by INT UNSIGNED NULL AFTER collected_at,
  ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMP NULL AFTER accepted_by;

-- Who recruited/referred each member (optional), so that person can be
-- the one who "collects" their registration fee before handing it to the
-- treasurer.
ALTER TABLE user_profiles
  ADD COLUMN IF NOT EXISTS recruited_by VARCHAR(150) NULL AFTER assigned_track,
  ADD COLUMN IF NOT EXISTS last_announcements_seen_at TIMESTAMP NULL;

-- ---- Officer co-assistants ----
-- One assistant slot per officer role (vice_president, treasurer,
-- secretary, public_relations_head). The assistant gets the same
-- system access as that officer role for delegated work.
CREATE TABLE IF NOT EXISTS officer_assistants (
    id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    officer_role     VARCHAR(40) NOT NULL,
    assistant_user_id INT UNSIGNED NOT NULL,
    assigned_by      INT UNSIGNED NOT NULL,
    created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_officer_role (officer_role),
    CONSTRAINT fk_assistant_user FOREIGN KEY (assistant_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ---- Subgroup meetings ----
ALTER TABLE subgroups
  ADD COLUMN IF NOT EXISTS meeting_link VARCHAR(500) NULL,
  ADD COLUMN IF NOT EXISTS meeting_schedule VARCHAR(200) NULL;

-- Core leadership team meeting details (single settings row).
ALTER TABLE club_settings
  ADD COLUMN IF NOT EXISTS core_meeting_link VARCHAR(500) NULL,
  ADD COLUMN IF NOT EXISTS core_meeting_schedule VARCHAR(200) NULL;

-- ---- Lightweight polling (distinct from full elections) ----
CREATE TABLE IF NOT EXISTS polls (
    id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    question     VARCHAR(300) NOT NULL,
    options      JSON NOT NULL,
    scope        ENUM('club','subgroup') NOT NULL DEFAULT 'club',
    subgroup_id  INT UNSIGNED NULL,
    status       ENUM('open','closed') NOT NULL DEFAULT 'open',
    closes_at    TIMESTAMP NULL,
    created_by   INT UNSIGNED NOT NULL,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_poll_subgroup FOREIGN KEY (subgroup_id) REFERENCES subgroups(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS poll_votes (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    poll_id     INT UNSIGNED NOT NULL,
    user_id     INT UNSIGNED NOT NULL,
    option_index INT UNSIGNED NOT NULL,
    created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_poll_voter (poll_id, user_id),
    CONSTRAINT fk_pollvote_poll FOREIGN KEY (poll_id) REFERENCES polls(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ============================================================
-- PHASE 14 — Club OS V1, Phase 1: Foundation & Security. Layers a
-- fine-grained `resource.action` permission system on top of the
-- existing roles table (every existing requireRole([...]) check keeps
-- working exactly as before), adds self-service + admin-triggered
-- password resets, and extends audit_logs to hold structured detail.
-- ============================================================

-- ------------------------------------------------------------
-- 1. PERMISSIONS / ROLE_PERMISSIONS
--
--    Adds a `resource.action` permission layer beside (not instead
--    of) the existing roles table. Existing code paths that call
--    requireRole([...]) are untouched; new/updated code can instead
--    call requirePermission('members.edit') and get the same result
--    driven by data instead of a hardcoded role list, so future role
--    changes (e.g. a new "events_coordinator" role) don't require a
--    code change everywhere that role needs access.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS permissions (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(60) NOT NULL,
    description VARCHAR(255) NULL,
    UNIQUE KEY uniq_permission_name (name)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS role_permissions (
    id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    role_id       INT UNSIGNED NOT NULL,
    permission_id INT UNSIGNED NOT NULL,
    UNIQUE KEY uniq_role_permission (role_id, permission_id),
    CONSTRAINT fk_role_perm_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
    CONSTRAINT fk_role_perm_perm FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO permissions (name, description)
SELECT * FROM (SELECT
    'members.view' AS name, 'View member directory and profiles' AS description UNION ALL
    SELECT 'members.create', 'Approve/create new member accounts' UNION ALL
    SELECT 'members.edit', 'Edit member profile fields, status, subgroup' UNION ALL
    SELECT 'members.delete', 'Permanently remove a member account' UNION ALL
    SELECT 'members.roles', 'Assign or remove roles from a member' UNION ALL
    SELECT 'events.view', 'View events' UNION ALL
    SELECT 'events.create', 'Create new events' UNION ALL
    SELECT 'events.manage', 'Edit events, view RSVPs, manage check-in' UNION ALL
    SELECT 'attendance.view', 'View attendance records/reports' UNION ALL
    SELECT 'attendance.manage', 'Record or correct attendance' UNION ALL
    SELECT 'tasks.view', 'View tasks' UNION ALL
    SELECT 'tasks.create', 'Create tasks' UNION ALL
    SELECT 'tasks.assign', 'Assign tasks to members/teams' UNION ALL
    SELECT 'tasks.manage', 'Edit/close/reassign any task' UNION ALL
    SELECT 'projects.view', 'View projects' UNION ALL
    SELECT 'projects.create', 'Create projects' UNION ALL
    SELECT 'projects.manage', 'Manage project milestones/status' UNION ALL
    SELECT 'teams.view', 'View subgroups/teams' UNION ALL
    SELECT 'teams.create', 'Create subgroups/teams' UNION ALL
    SELECT 'teams.manage', 'Manage subgroup rosters/leaders' UNION ALL
    SELECT 'meetings.view', 'View meetings/minutes' UNION ALL
    SELECT 'meetings.create', 'Schedule meetings' UNION ALL
    SELECT 'meetings.manage', 'Edit minutes, decisions, action items' UNION ALL
    SELECT 'certificates.view', 'View issued certificates' UNION ALL
    SELECT 'certificates.issue', 'Issue new certificates' UNION ALL
    SELECT 'certificates.manage', 'Revoke/manage certificate templates' UNION ALL
    SELECT 'treasury.view', 'View treasury/financial reports' UNION ALL
    SELECT 'treasury.manage', 'Record income/expenses, manage budgets' UNION ALL
    SELECT 'documents.view', 'View club documents' UNION ALL
    SELECT 'documents.manage', 'Upload/manage club documents' UNION ALL
    SELECT 'surveys.manage', 'Create/manage surveys' UNION ALL
    SELECT 'polls.manage', 'Create/manage polls' UNION ALL
    SELECT 'elections.view', 'View election configuration/results' UNION ALL
    SELECT 'elections.manage', 'Create/configure/open/close elections' UNION ALL
    SELECT 'administration.manage', 'Full system administration (settings, audit log, RBAC)'
) seed
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE permissions.name = seed.name);

-- Baseline mapping. Admin gets everything. Officer roles get the
-- subset that matches what they already do in the app today (see
-- server/src/middleware/auth.js requireRole(...) call sites) so this
-- migration doesn't silently grant *more* than the current behavior.
-- Tighten/expand per-club as real needs surface — this table is meant
-- to be edited going forward instead of touching code.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name = 'admin'
  AND NOT EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id);

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name = 'secretary'
  AND p.name IN ('members.view','members.create','meetings.view','meetings.create','meetings.manage',
                 'tasks.view','tasks.create','tasks.assign','documents.view','documents.manage')
  AND NOT EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id);

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name = 'treasurer'
  AND p.name IN ('treasury.view','treasury.manage','tasks.view','tasks.create','tasks.assign')
  AND NOT EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id);

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name = 'president'
  AND p.name IN ('events.view','events.create','events.manage','tasks.view','tasks.create','tasks.assign',
                 'meetings.view','meetings.create','teams.view')
  AND NOT EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id);

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name = 'vice_president'
  AND p.name IN ('events.view','events.create','events.manage','tasks.view','tasks.create','tasks.assign',
                 'teams.view','teams.manage')
  AND NOT EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id);

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name = 'public_relations_head'
  AND p.name IN ('events.view','events.manage','tasks.view','tasks.create','tasks.assign')
  AND NOT EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id);

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name = 'officer'
  AND p.name IN ('events.view','events.create','events.manage','elections.view')
  AND NOT EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id);

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name = 'group_leader'
  AND p.name IN ('teams.view','teams.manage','tasks.view','tasks.assign','meetings.view')
  AND NOT EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id);

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name = 'member'
  AND p.name IN ('events.view','tasks.view','teams.view','meetings.view','certificates.view')
  AND NOT EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id);

-- ------------------------------------------------------------
-- 2. PASSWORD_RESETS — self-service "forgot password" tokens, plus
--    admin-triggered resets. Never stores the raw token, only its
--    SHA-256 hash (same principle as the existing event_qr_tokens
--    table), so a leaked database dump can't be replayed directly.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS password_resets (
    id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id      INT UNSIGNED NOT NULL,
    token_hash   CHAR(64) NOT NULL,
    requested_by INT UNSIGNED NULL, -- NULL = self-service; set = admin/secretary triggered it
    expires_at   DATETIME NOT NULL,
    used_at      DATETIME NULL,
    created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_reset_token_hash (token_hash),
    INDEX idx_reset_user (user_id),
    CONSTRAINT fk_reset_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_reset_requested_by FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 3. AUDIT_LOGS — extend the existing (already-present, previously
--    unwired) table with a structured `details` blob and the actor's
--    role-at-the-time, so a log entry is still meaningful even after
--    someone's roles later change. Existing columns are untouched.
-- ------------------------------------------------------------
ALTER TABLE audit_logs
    ADD COLUMN IF NOT EXISTS details JSON NULL AFTER entity_id,
    ADD COLUMN IF NOT EXISTS actor_role VARCHAR(60) NULL AFTER user_id;

-- ------------------------------------------------------------
-- 4. USERS — brute-force/lockout columns already existed
--    (failed_attempts, locked_until); nothing to add there. This
--    just documents that Phase 1 security hardening (rate limiting,
--    helmet, forgot/reset password) intentionally reuses them rather
--    than introducing a parallel mechanism.
-- ------------------------------------------------------------

-- ============================================================
-- PHASE 15 — Club OS V1, Phase 2: Member & Membership Core.
-- Membership *type*, expiry, grace period, renewal history, and a
-- active/grace/lapsed status — separate from users.status (login
-- access), the same way a gym membership is separate from a login.
-- ============================================================

-- ------------------------------------------------------------
-- 1. MEMBERSHIP_TYPES — admin-configurable, data-driven (same
--    philosophy as election_positions / profile_options: nothing
--    about "Annual" vs "Semester" is hardcoded).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS membership_types (
    id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name                VARCHAR(100) NOT NULL,
    description         VARCHAR(255) NULL,
    cadence             ENUM('annual','semester','custom') NOT NULL DEFAULT 'annual',
    duration_days       INT UNSIGNED NOT NULL DEFAULT 365,
    grace_period_days   INT UNSIGNED NOT NULL DEFAULT 14,
    renewal_fee_amount  DECIMAL(10,2) NULL,   -- NULL = free renewal for this type
    is_default          TINYINT(1) NOT NULL DEFAULT 0,
    status              ENUM('active','inactive') NOT NULL DEFAULT 'active',
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_membership_type_name (name)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 2. USER_PROFILES — membership fields. All nullable so existing
--    members aren't retroactively considered lapsed the moment this
--    migration runs; use POST /api/admin/membership/recalculate
--    (or assign a membership type per-member) to opt existing
--    members into tracking on your own timeline.
-- ------------------------------------------------------------
ALTER TABLE user_profiles
    ADD COLUMN IF NOT EXISTS membership_type_id INT UNSIGNED NULL AFTER subgroup_id,
    ADD COLUMN IF NOT EXISTS membership_start_date DATE NULL AFTER membership_type_id,
    ADD COLUMN IF NOT EXISTS membership_expiry_date DATE NULL AFTER membership_start_date,
    ADD COLUMN IF NOT EXISTS membership_status ENUM('active','grace','lapsed') NOT NULL DEFAULT 'active' AFTER membership_expiry_date;

-- FK is added separately (same reasoning/pattern as the subgroup_id
-- and current_rank_id FKs already in sql.sql): membership_types must
-- exist first, and "IF NOT EXISTS" on a constraint isn't portable.
SET @fk_exists := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'fk_profile_membership_type'
);
SET @sql := IF(@fk_exists = 0,
  'ALTER TABLE user_profiles ADD CONSTRAINT fk_profile_membership_type FOREIGN KEY (membership_type_id) REFERENCES membership_types(id) ON DELETE SET NULL',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Same "IF NOT EXISTS isn't portable for this object" reasoning applies
-- to indexes on older MariaDB, so guard it the same way as the FK above.
SET @idx_exists := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_profiles' AND INDEX_NAME = 'idx_profiles_membership_status'
);
SET @sql := IF(@idx_exists = 0,
  'CREATE INDEX idx_profiles_membership_status ON user_profiles (membership_status)',
  'SELECT 1');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ------------------------------------------------------------
-- 3. MEMBERSHIP_RENEWALS — full renewal history. One row per
--    completed (or waived) renewal period, independent of
--    member_fees so the renewal record survives even if a fee type
--    is later renamed/removed.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS membership_renewals (
    id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id             INT UNSIGNED NOT NULL,
    membership_type_id  INT UNSIGNED NOT NULL,
    period_start        DATE NOT NULL,
    period_end          DATE NOT NULL,
    fee_id              INT UNSIGNED NULL,   -- linked member_fees row, if a renewal fee was charged
    renewed_by          INT UNSIGNED NULL,   -- staff who processed it; NULL = system/auto-initialized
    note                VARCHAR(255) NULL,
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_renewals_user (user_id, period_end),
    CONSTRAINT fk_renewal_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_renewal_type FOREIGN KEY (membership_type_id) REFERENCES membership_types(id) ON DELETE RESTRICT,
    CONSTRAINT fk_renewal_fee FOREIGN KEY (fee_id) REFERENCES member_fees(id) ON DELETE SET NULL,
    CONSTRAINT fk_renewal_by FOREIGN KEY (renewed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 4. Seed a default membership type + a renewal fee type, matching
--    the existing "starter fee types" pattern from phase8.
-- ------------------------------------------------------------
INSERT INTO membership_types (name, description, cadence, duration_days, grace_period_days, renewal_fee_amount, is_default)
SELECT 'General Membership', 'Standard club membership, renewed annually.', 'annual', 365, 14, NULL, 1
WHERE NOT EXISTS (SELECT 1 FROM membership_types WHERE name = 'General Membership');

INSERT INTO fee_types (name, description, default_amount)
SELECT 'Membership Renewal Fee', 'Charged when a member renews their membership for a new period', NULL
WHERE NOT EXISTS (SELECT 1 FROM fee_types WHERE name = 'Membership Renewal Fee');

-- ------------------------------------------------------------
-- 5. New permission rows for the RBAC layer introduced in Phase 1.
--    Reuses the same permissions/role_permissions tables — no schema
--    change needed here, just data.
-- ------------------------------------------------------------
INSERT INTO permissions (name, description)
SELECT * FROM (SELECT
    'membership.view' AS name, 'View membership status/expiry/renewal history' AS description UNION ALL
    SELECT 'membership.manage', 'Configure membership types and process renewals'
) seed
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE permissions.name = seed.name);

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name = 'admin' AND p.name IN ('membership.view','membership.manage')
  AND NOT EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id);

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name = 'treasurer' AND p.name IN ('membership.view','membership.manage')
  AND NOT EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id);

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name = 'secretary' AND p.name = 'membership.view'
  AND NOT EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id);

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name = 'member' AND p.name = 'membership.view'
  AND NOT EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id);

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

-- ============================================================
-- KASTURI IT CLUB PLATFORM — optional demo/sample data
--
-- ⚠️  For a fresh LOCAL/DEV database only. NEVER run this against
-- production (it creates a bootstrap admin account with a known
-- default password, and a fake sample election).
--
-- Usage, after fresh_install.sql + sql.sql have already been run:
--   mysql -u root -p it_core < database/seed_demo_data.sql
-- ============================================================

-- One bootstrap admin account.
-- Default password is "ChangeMe123!" — CHANGE THIS IMMEDIATELY after
-- first login (Profile → Change Password once logged in).
INSERT INTO users (uuid, username, password_hash, status) VALUES
(UUID(), 'admin', '$2b$10$VfAnZQJOY0EqQRHfHDcCqeinHTqyokJtrpS6OtszF3ualK0E/kJEy', 'active');

INSERT INTO user_profiles (user_id, member_id, full_name, email) VALUES
(LAST_INSERT_ID(), 'ADMIN001', 'Platform Administrator', NULL);

INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u, roles r WHERE u.username = 'admin' AND r.name = 'admin';

-- Sample election with a handful of fake candidates, so a fresh dev
-- environment has something to click through immediately.
INSERT INTO elections (uuid, title, type, status) VALUES
(UUID(), 'IT Club General Election (Demo)', 'club_election', 'draft');

SET @election_id = LAST_INSERT_ID();

INSERT INTO election_positions (election_id, name, display_order) VALUES
(@election_id, 'President', 1),
(@election_id, 'Vice-President', 2),
(@election_id, 'Secretary', 3),
(@election_id, 'Treasurer', 4),
(@election_id, 'Public Relations (PR)', 5);

INSERT INTO candidates (election_id, position_id, candidate_name)
SELECT @election_id, ep.id, c.name
FROM election_positions ep
JOIN (
    SELECT 'President' AS position, 'Candidate A' AS name UNION ALL
    SELECT 'President', 'Candidate B' UNION ALL
    SELECT 'President', 'Candidate C' UNION ALL
    SELECT 'Vice-President', 'Candidate A' UNION ALL
    SELECT 'Vice-President', 'Candidate B' UNION ALL
    SELECT 'Secretary', 'Candidate A' UNION ALL
    SELECT 'Secretary', 'Candidate B' UNION ALL
    SELECT 'Treasurer', 'Candidate A' UNION ALL
    SELECT 'Treasurer', 'Candidate B' UNION ALL
    SELECT 'Public Relations (PR)', 'Candidate A' UNION ALL
    SELECT 'Public Relations (PR)', 'Candidate B'
) c ON c.position = ep.name
WHERE ep.election_id = @election_id;

-- ============================================================
-- Phase 20 — Co- roles (see database/migrations/phase20_01_co_roles.sql)
-- Four real roles with the tools of the seat they support.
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
