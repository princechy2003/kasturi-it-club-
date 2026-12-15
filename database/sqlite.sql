CREATE TABLE IF NOT EXISTS users (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid            TEXT NOT NULL,
    username        TEXT NOT NULL,
    password_hash   TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'pending',
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until    TEXT NULL DEFAULT NULL,
    token_version   INTEGER NOT NULL DEFAULT 0,
    last_login_at   TEXT NULL DEFAULT NULL,
    created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (uuid),
    UNIQUE (username)) ;

CREATE TABLE IF NOT EXISTS user_profiles (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id           INTEGER NOT NULL,
    member_id         TEXT NOT NULL,
    full_name         TEXT NOT NULL,
    email             TEXT NULL,
    phone             TEXT NULL,
    academic_level    TEXT NULL,
    semester          TEXT NULL,
    section           TEXT NULL,
    primary_interest  TEXT NULL,
    assigned_track    TEXT NULL,
    photo_path        TEXT NULL,
    bio               TEXT NULL,
    is_active_member  INTEGER NOT NULL DEFAULT 0,
    qr_token          TEXT NULL,
    created_at        TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id),
    UNIQUE (member_id),
    UNIQUE (email),
    UNIQUE (qr_token)) ;

CREATE TABLE IF NOT EXISTS roles (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    description TEXT NULL,
    UNIQUE (name)
) ;

CREATE TABLE IF NOT EXISTS user_roles (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL,
    role_id     INTEGER NOT NULL,
    committee   TEXT NULL,
    assigned_by INTEGER NULL,
    created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, role_id)) ;

CREATE TABLE IF NOT EXISTS elections (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid                TEXT NOT NULL,
    title               TEXT NOT NULL,
    type                TEXT NOT NULL DEFAULT 'club_election',
    status              TEXT NOT NULL DEFAULT 'draft',
    opens_at            TEXT NULL,
    closes_at           TEXT NULL,
    results_visible_at  TEXT NULL,
    student_vote_weight INTEGER NOT NULL DEFAULT 100,
    teacher_eval_weight INTEGER NOT NULL DEFAULT 0,
    candidacy_open       INTEGER NOT NULL DEFAULT 0,
    require_all_positions INTEGER NOT NULL DEFAULT 1,
    allow_self_vote      INTEGER NOT NULL DEFAULT 1,
    created_by          INTEGER NULL,
    created_at          TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (uuid)) ;

CREATE TABLE IF NOT EXISTS election_positions (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    election_id    INTEGER NOT NULL,
    name           TEXT NOT NULL,
    display_order  INTEGER NOT NULL DEFAULT 0,
    eligible_academic_levels TEXT NULL,
    created_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (election_id, name)) ;

CREATE TABLE IF NOT EXISTS candidates (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    election_id     INTEGER NOT NULL,
    position_id     INTEGER NOT NULL,
    candidate_name  TEXT NOT NULL,
    photo_path      TEXT NULL,
    bio             TEXT NULL,
    is_active       INTEGER NOT NULL DEFAULT 1,
    application_status TEXT NOT NULL DEFAULT 'approved',
    submitted_by       INTEGER NULL,
    rejection_reason   TEXT NULL,
    created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (election_id, position_id, submitted_by)) ;

CREATE TABLE IF NOT EXISTS candidate_statements (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    candidate_id    INTEGER NOT NULL,
    section_key     TEXT  NOT NULL,
    section_label   TEXT  NOT NULL,
    content         TEXT NOT NULL,
    display_order   INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (candidate_id, section_key)) ;

CREATE TABLE IF NOT EXISTS election_voters (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    election_id INTEGER NOT NULL,
    user_id     INTEGER NOT NULL,
    eligible    INTEGER NOT NULL DEFAULT 1,
    has_voted   INTEGER NOT NULL DEFAULT 0,
    voted_at    TEXT NULL DEFAULT NULL,
    created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (election_id, user_id)) ;

CREATE TABLE IF NOT EXISTS ballots (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    election_id   INTEGER NOT NULL,
    ballot_token  TEXT NOT NULL,
    submitted_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (ballot_token)) ;

CREATE TABLE IF NOT EXISTS votes (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    ballot_id    INTEGER NOT NULL,
    position_id  INTEGER NOT NULL,
    candidate_id INTEGER NOT NULL,
    created_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (ballot_id, position_id)) ;

CREATE TABLE IF NOT EXISTS events (
    id                    INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid                  TEXT NOT NULL,
    title                 TEXT NOT NULL,
    description           TEXT NULL,
    location              TEXT NULL,
    is_online             INTEGER NOT NULL DEFAULT 0,
    meeting_link          TEXT NULL,
    starts_at             TEXT NOT NULL,
    ends_at               TEXT NULL,
    capacity              INTEGER NULL,
    organizing_committee  TEXT NULL,
    status                TEXT NOT NULL DEFAULT 'draft',
    created_by            INTEGER NULL,
    created_at            TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at            TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (uuid)) ;

CREATE TABLE IF NOT EXISTS event_rsvps (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id    INTEGER NOT NULL,
    user_id     INTEGER NOT NULL,
    status      TEXT NOT NULL DEFAULT 'going',
    rsvp_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (event_id, user_id)) ;

CREATE TABLE IF NOT EXISTS event_checkins (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id            INTEGER NOT NULL,
    user_id             INTEGER NOT NULL,
    method              TEXT NOT NULL DEFAULT 'manual',
    checkin_session_id  INTEGER NULL,
    verification_level  INTEGER NULL,
    metadata            TEXT NULL,
    checked_in_at       TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    checked_in_by       INTEGER NULL,
    UNIQUE (event_id, user_id)) ;

CREATE TABLE IF NOT EXISTS event_checkin_sessions (
    id                                INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id                          INTEGER NOT NULL,
    verification_level                INTEGER NOT NULL,
    status                            TEXT NOT NULL DEFAULT 'draft',
    qr_regeneration_interval_seconds  INTEGER NULL,
    token_validity_seconds            INTEGER NULL,
    grace_period_seconds              INTEGER NOT NULL DEFAULT 0,
    proximity_mode                    TEXT NOT NULL DEFAULT 'none',
    proximity_config                  TEXT NULL,
    starts_at                         TEXT NULL,
    ends_at                           TEXT NULL,
    opened_at                         TEXT NULL,
    created_by                        INTEGER NULL,
    created_at                        TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at                        TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) ;

CREATE TABLE IF NOT EXISTS event_qr_tokens (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    checkin_session_id  INTEGER NOT NULL,
    token_hash          TEXT NOT NULL,
    valid_from          TEXT NOT NULL,
    valid_until         TEXT NULL,
    revoked_at          TEXT NULL,
    created_at          TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (token_hash)) ;

CREATE TABLE IF NOT EXISTS audit_logs (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id      INTEGER NULL,
    action       TEXT NOT NULL,
    entity_type  TEXT NULL,
    entity_id    INTEGER NULL,
    ip_address   TEXT NULL,
    created_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) ;

CREATE TABLE IF NOT EXISTS club_settings (
    id                 INTEGER PRIMARY KEY DEFAULT 1,
    club_name          TEXT NOT NULL DEFAULT 'IT Club Platform',
    tagline            TEXT NULL,
    college_name       TEXT NULL,
    college_logo_path  TEXT NULL,
    primary_color      TEXT   NULL,
    maintenance_mode    INTEGER NOT NULL DEFAULT 0,
    maintenance_title   TEXT NULL,
    maintenance_message TEXT NULL,
    preview_code        TEXT NULL,
    updated_at         TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_club_settings_single_row CHECK (id = 1)
) ;

CREATE TABLE IF NOT EXISTS profile_options (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    list_type     TEXT NOT NULL,
    label         TEXT NOT NULL,
    display_order INT NOT NULL DEFAULT 0,
    is_active     INTEGER NOT NULL DEFAULT 1,
    created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (list_type, label)) ;

INSERT OR IGNORE INTO profile_options (list_type, label, display_order) VALUES
('class', 'Class 9', 1), ('class', 'Class 10', 2), ('class', 'Class 11', 3), ('class', 'Class 12', 4), ('class', 'Bachelor', 5),
('semester', '1st Semester', 1), ('semester', '2nd Semester', 2), ('semester', '3rd Semester', 3), ('semester', '4th Semester', 4),
('section', 'A', 1), ('section', 'B', 2), ('section', 'C', 3),
('skill', 'Web Development', 1), ('skill', 'Graphic Design', 2), ('skill', 'Cybersecurity', 3), ('skill', 'App Development', 4), ('skill', 'Public Speaking', 5);

CREATE TABLE IF NOT EXISTS evaluation_templates (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    election_id  INTEGER NOT NULL,
    name         TEXT NOT NULL,
    description  TEXT NULL,
    status       TEXT NOT NULL DEFAULT 'draft',
    mode         TEXT NOT NULL DEFAULT 'assigned',
    created_by   INTEGER NULL,
    created_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) ;

CREATE TABLE IF NOT EXISTS evaluation_criteria (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    template_id    INTEGER NOT NULL,
    name           TEXT NOT NULL,
    description    TEXT NULL,
    max_points     INTEGER NOT NULL,
    weight         REAL NOT NULL DEFAULT 1.00,
    display_order  INTEGER NOT NULL DEFAULT 0,
    is_required    INTEGER NOT NULL DEFAULT 1,
    created_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_criterion_max_points CHECK (max_points > 0)
) ;

CREATE TABLE IF NOT EXISTS evaluation_assignments (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    election_id   INTEGER NOT NULL,
    template_id   INTEGER NOT NULL,
    evaluator_id  INTEGER NOT NULL,
    candidate_id  INTEGER NOT NULL,
    position_id   INTEGER NOT NULL,
    status        TEXT NOT NULL DEFAULT 'pending',
    assigned_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at  TEXT NULL,
    UNIQUE (election_id, evaluator_id, candidate_id, position_id)) ;

CREATE TABLE IF NOT EXISTS candidate_evaluations (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    assignment_id  INTEGER NOT NULL,
    evaluator_id   INTEGER NOT NULL,
    candidate_id   INTEGER NOT NULL,
    position_id    INTEGER NOT NULL,
    total_points   REAL NOT NULL DEFAULT 0,
    maximum_points REAL NOT NULL DEFAULT 0,
    percentage     REAL NOT NULL DEFAULT 0,
    comments       TEXT NULL,
    status         TEXT NOT NULL DEFAULT 'completed',
    submitted_at   TEXT NOT NULL,
    created_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (assignment_id)) ;

CREATE TABLE IF NOT EXISTS candidate_evaluation_scores (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    evaluation_id  INTEGER NOT NULL,
    criterion_id   INTEGER NOT NULL,
    points         REAL NOT NULL,
    created_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (evaluation_id, criterion_id)) ;

CREATE TABLE IF NOT EXISTS announcements (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    title         TEXT NOT NULL,
    body          TEXT NOT NULL,
    audience      TEXT NOT NULL DEFAULT 'all',
    is_pinned     INTEGER NOT NULL DEFAULT 0,
    published_at  TEXT NULL DEFAULT NULL,
    expires_at    TEXT NULL DEFAULT NULL,
    created_by    INTEGER NULL,
    created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) ;

CREATE TABLE IF NOT EXISTS suggestions (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id         INTEGER NULL,
    subject         TEXT NOT NULL,
    message         TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'new',
    admin_response  TEXT NULL,
    responded_by    INTEGER NULL,
    responded_at    TEXT NULL DEFAULT NULL,
    created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) ;

CREATE TABLE IF NOT EXISTS portfolio_leaders (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id       INTEGER NULL,
    full_name     TEXT NOT NULL,
    role_title    TEXT NOT NULL,
    term_label    TEXT  NULL,
    bio           TEXT NULL,
    photo_path    TEXT NULL,
    is_current    INTEGER NOT NULL DEFAULT 1,
    display_order INT NOT NULL DEFAULT 0,
    created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) ;

CREATE TABLE IF NOT EXISTS portfolio_events (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id      INTEGER NULL,
    title         TEXT NOT NULL,
    summary       TEXT NULL,
    photo_path    TEXT NULL,
    event_date    DATE NULL,
    category      TEXT NULL,
    display_order INT NOT NULL DEFAULT 0,
    created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) ;

INSERT OR IGNORE INTO roles (name, description) VALUES
('admin',     'Full platform administrator — manage members, roles, elections, events'),
('officer',   'Club officer — manage candidates, elections, and events, but not members/roles'),
('member',    'Regular club member — can vote and RSVP to events'),
('teacher',   'Evaluator — scores candidates on point-based criteria. Logs in and evaluates from the normal member dashboard, same as any member.'),
('principal', 'Evaluator with school-wide oversight — scores candidates the same way a Teacher does.');

INSERT OR IGNORE INTO club_settings (id, club_name) VALUES (1, 'Kasturi IT Club');

INSERT INTO roles (name, description)
SELECT 'group_leader', 'Sub-group leader — can view and manage members of their assigned sub-group where permitted'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name = 'group_leader');

CREATE TABLE IF NOT EXISTS skills (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    description TEXT NULL,
    status      TEXT NOT NULL DEFAULT 'active',
    created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (name)) ;

CREATE TABLE IF NOT EXISTS member_skills (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL,
    skill_id    INTEGER NOT NULL,
    level       TEXT NOT NULL DEFAULT 'Beginner',
    is_primary  INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, skill_id)) ;

CREATE TABLE IF NOT EXISTS subgroups (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    name                TEXT NOT NULL,
    description         TEXT NULL,
    leader_user_id      INTEGER NULL,
    assistant_leader_id INTEGER NULL,
    status              TEXT NOT NULL DEFAULT 'active',
    created_at          TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (name)) ;

CREATE TABLE IF NOT EXISTS subgroup_members (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    subgroup_id  INTEGER NOT NULL,
    user_id      INTEGER NOT NULL,
    joined_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    left_at      TEXT NULL DEFAULT NULL) ;

CREATE TABLE IF NOT EXISTS point_transactions (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id      INTEGER NOT NULL,
    points       INT NOT NULL,
    category     TEXT NOT NULL,
    reason       TEXT NOT NULL,
    awarded_by   INTEGER NULL,
    reference_id TEXT NULL,
    status       TEXT NOT NULL DEFAULT 'valid',
    created_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) ;

CREATE TABLE IF NOT EXISTS ranks (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    name           TEXT NOT NULL,
    level          INTEGER NOT NULL,
    description    TEXT NULL,
    min_points     INTEGER NOT NULL DEFAULT 0,
    icon           TEXT NULL,
    auto_approve   INTEGER NOT NULL DEFAULT 0,
    status         TEXT NOT NULL DEFAULT 'active',
    created_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (level)) ;

CREATE TABLE IF NOT EXISTS member_ranks (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id        INTEGER NOT NULL,
    rank_id        INTEGER NOT NULL,
    points_at_evaluation INTEGER NOT NULL DEFAULT 0,
    status         TEXT NOT NULL DEFAULT 'eligible',
    eligible_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    approved_at    TEXT NULL,
    approved_by    INTEGER NULL,
    UNIQUE (user_id, rank_id)) ;

CREATE TABLE IF NOT EXISTS badges (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    name         TEXT NOT NULL,
    description  TEXT NULL,
    category     TEXT NULL,
    icon         TEXT NULL,
    requirement  TEXT NULL,
    status       TEXT NOT NULL DEFAULT 'active',
    created_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (name)) ;

CREATE TABLE IF NOT EXISTS member_badges (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id      INTEGER NOT NULL,
    badge_id     INTEGER NOT NULL,
    awarded_by   INTEGER NULL,
    awarded_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reason       TEXT NULL,
    UNIQUE (user_id, badge_id)) ;

ALTER TABLE user_profiles ADD COLUMN subgroup_id  INTEGER NULL;

ALTER TABLE user_profiles ADD COLUMN total_points INTEGER NOT NULL DEFAULT 0;

ALTER TABLE user_profiles ADD COLUMN current_rank_id INTEGER NULL;

INSERT INTO skills (name, description) VALUES
('Web Development', NULL), ('App Development', NULL), ('Programming', NULL),
('UI/UX', NULL), ('Graphic Design', NULL), ('Video Editing', NULL),
('Cybersecurity', NULL), ('Robotics', NULL), ('IoT', NULL), ('AI', NULL),
('Public Speaking', NULL), ('Content Creation', NULL), ('Photography', NULL),
('Research', NULL), ('Event Management', NULL)
;

INSERT INTO subgroups (name, description) VALUES
('Development', 'Web, app, and software projects'),
('Cybersecurity', 'Security research, CTFs, and defense'),
('Design & Creative', 'UI/UX, graphic design, and video'),
('Robotics & Hardware', 'Robotics and IoT builds'),
('Media & Communication', 'Content, photography, and outreach'),
('Research & Innovation', 'Research projects and emerging tech'),
('Operations', 'Logistics and club operations')
;

INSERT INTO ranks (name, level, description, min_points, icon, auto_approve) VALUES
('Explorer', 1, 'Just getting started with the club.', 30, '🧭', 1),
('Contributor', 2, 'Actively contributing to club activities.', 60, '🛠️', 1),
('Skilled Member', 3, 'A recognized, capable club member.', 100, '⭐', 0),
('Leader', 4, 'Takes initiative and leads others.', 150, '🚀', 0),
('KITC Elite', 5, 'The club''s highest honor — intentionally difficult to reach.', 250, '👑', 0)
;

INSERT INTO badges (name, description, category, icon) VALUES
('Developer', 'Recognized for strong development contributions.', 'Skill', '💻'),
('Designer', 'Recognized for strong design contributions.', 'Skill', '🎨'),
('Cyber Defender', 'Recognized for cybersecurity contributions.', 'Skill', '🛡️'),
('Team Player', 'Consistently supports fellow members.', 'Conduct', '🤝'),
('Volunteer', 'Regularly volunteers for club activities.', 'Contribution', '🙋'),
('Innovator', 'Brings new ideas that move the club forward.', 'Contribution', '💡'),
('Mentor', 'Helps newer members grow their skills.', 'Conduct', '🧑‍🏫'),
('Event Leader', 'Led or organized a club event.', 'Contribution', '📅')
;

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

CREATE TABLE IF NOT EXISTS fee_types (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    name           TEXT NOT NULL,         
    description    TEXT NULL,
    default_amount REAL NULL,            
    status         TEXT NOT NULL DEFAULT 'active',
    created_at     TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (name)) ;

CREATE TABLE IF NOT EXISTS member_fees (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id      INTEGER NOT NULL,
    fee_type_id  INTEGER NOT NULL,
    amount       REAL NOT NULL,
    status       TEXT NOT NULL DEFAULT 'pending',
    due_date     DATE NULL,
    paid_date    DATE NULL,
    note         TEXT NULL,
    recorded_by  INTEGER NULL,
    created_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) ;

CREATE TABLE IF NOT EXISTS tasks (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    title        TEXT NOT NULL,
    description  TEXT NULL,
    assigned_to  INTEGER NOT NULL,
    assigned_by  INTEGER NOT NULL,
    subgroup_id  INTEGER NULL,              
    priority     TEXT NOT NULL DEFAULT 'medium',
    status       TEXT NOT NULL DEFAULT 'pending',
    due_date     DATE NULL,
    created_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) ;

CREATE TABLE IF NOT EXISTS officer_signatures (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    role        TEXT NOT NULL,
    user_id     INTEGER NULL,               
    image_path  TEXT NULL,
    updated_by  INTEGER NULL,
    updated_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (role)) ;

CREATE TABLE IF NOT EXISTS letters (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    reference_no TEXT NULL,               
    subject      TEXT NOT NULL,
    recipient    TEXT NULL,
    body         TEXT NOT NULL,
    signatory    TEXT NOT NULL DEFAULT 'secretary',
    status       TEXT NOT NULL DEFAULT 'draft',
    letter_date  DATE NOT NULL,
    created_by   INTEGER NOT NULL,
    finalized_at TEXT NULL,
    created_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) ;

INSERT INTO fee_types (name, description, default_amount)
SELECT * FROM (SELECT 'Registration Fee' AS name, 'One-time fee on joining the club' AS description, NULL AS default_amount) AS tmp
WHERE NOT EXISTS (SELECT 1 FROM fee_types WHERE name = 'Registration Fee');

INSERT INTO fee_types (name, description, default_amount)
SELECT * FROM (SELECT 'Badge Fee', 'Charged when a badge with a physical/printed cost is awarded', NULL) AS tmp
WHERE NOT EXISTS (SELECT 1 FROM fee_types WHERE name = 'Badge Fee');

INSERT INTO fee_types (name, description, default_amount)
SELECT * FROM (SELECT 'Contribution', 'Voluntary or event-specific contribution', NULL) AS tmp
WHERE NOT EXISTS (SELECT 1 FROM fee_types WHERE name = 'Contribution');

CREATE TABLE IF NOT EXISTS surveys (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    title        TEXT NOT NULL,
    description  TEXT NULL,
    status       TEXT NOT NULL DEFAULT 'draft',
    created_by   INTEGER NOT NULL,
    opens_at     TEXT NULL,
    closes_at    TEXT NULL,
    created_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) ;

CREATE TABLE IF NOT EXISTS survey_questions (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    survey_id     INTEGER NOT NULL,
    question_text TEXT NOT NULL,
    question_type TEXT NOT NULL DEFAULT 'text',
    options       TEXT NULL,
    is_required   INTEGER NOT NULL DEFAULT 1,
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) ;

CREATE TABLE IF NOT EXISTS survey_responses (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    survey_id   INTEGER NOT NULL,
    user_id     INTEGER NOT NULL,
    submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (survey_id, user_id)) ;

CREATE TABLE IF NOT EXISTS survey_answers (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    response_id INTEGER NOT NULL,
    question_id INTEGER NOT NULL,
    answer_text TEXT NULL,
    created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) ;

CREATE TABLE IF NOT EXISTS club_expenses (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    category      TEXT NOT NULL,
    description   TEXT NULL,
    amount        REAL NOT NULL,
    expense_date  DATE NOT NULL,
    status        TEXT NOT NULL DEFAULT 'recorded',
    recorded_by   INTEGER NOT NULL,
    created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) ;

CREATE TABLE IF NOT EXISTS meeting_minutes (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    title         TEXT NOT NULL,
    meeting_date  DATE NOT NULL,
    attendees     TEXT NULL,
    agenda        TEXT NULL,
    notes         TEXT NULL,
    decisions     TEXT NULL,
    status        TEXT NOT NULL DEFAULT 'draft',
    created_by    INTEGER NOT NULL,
    created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) ;

CREATE TABLE IF NOT EXISTS code_of_conduct (
    id          INTEGER PRIMARY KEY DEFAULT 1,
    content     MEDIUMTEXT NOT NULL,
    version     INTEGER NOT NULL DEFAULT 1,
    updated_by  INTEGER NULL,
    updated_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_coc_singleton CHECK (id = 1)
) ;

INSERT OR IGNORE INTO code_of_conduct (id, content, version) VALUES (
  1,
  'Members are expected to treat each other with respect, participate honestly in elections and evaluations, protect club property and funds, and represent the club professionally at all times. Violations may result in suspension or removal from the club.',
  1
);

ALTER TABLE users ADD COLUMN agreed_conduct_version INTEGER NULL;

ALTER TABLE users ADD COLUMN agreed_conduct_at TEXT NULL;

ALTER TABLE member_fees ADD COLUMN collected_by INTEGER NULL;

ALTER TABLE member_fees ADD COLUMN collected_at TEXT NULL;

ALTER TABLE member_fees ADD COLUMN accepted_by INTEGER NULL;

ALTER TABLE member_fees ADD COLUMN accepted_at TEXT NULL;

ALTER TABLE user_profiles ADD COLUMN recruited_by TEXT NULL;

ALTER TABLE user_profiles ADD COLUMN last_announcements_seen_at TEXT NULL;

CREATE TABLE IF NOT EXISTS officer_assistants (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    officer_role     TEXT NOT NULL,
    assistant_user_id INTEGER NOT NULL,
    assigned_by      INTEGER NOT NULL,
    created_at       TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (officer_role)) ;

ALTER TABLE subgroups ADD COLUMN meeting_link TEXT NULL;

ALTER TABLE subgroups ADD COLUMN meeting_schedule TEXT NULL;

ALTER TABLE club_settings ADD COLUMN core_meeting_link TEXT NULL;

ALTER TABLE club_settings ADD COLUMN core_meeting_schedule TEXT NULL;

CREATE TABLE IF NOT EXISTS polls (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    question     TEXT NOT NULL,
    options      TEXT NOT NULL,
    scope        TEXT NOT NULL DEFAULT 'club',
    subgroup_id  INTEGER NULL,
    status       TEXT NOT NULL DEFAULT 'open',
    closes_at    TEXT NULL,
    created_by   INTEGER NOT NULL,
    created_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) ;

CREATE TABLE IF NOT EXISTS poll_votes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    poll_id     INTEGER NOT NULL,
    user_id     INTEGER NOT NULL,
    option_index INTEGER NOT NULL,
    created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (poll_id, user_id)) ;

CREATE TABLE IF NOT EXISTS permissions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    description TEXT NULL,
    UNIQUE (name)
) ;

CREATE TABLE IF NOT EXISTS role_permissions (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    role_id       INTEGER NOT NULL,
    permission_id INTEGER NOT NULL,
    UNIQUE (role_id, permission_id)) ;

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

CREATE TABLE IF NOT EXISTS password_resets (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id      INTEGER NOT NULL,
    token_hash   TEXT NOT NULL,
    requested_by INTEGER NULL,
    expires_at   TEXT NOT NULL,
    used_at      TEXT NULL,
    created_at   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (token_hash)) ;

ALTER TABLE audit_logs ADD COLUMN details TEXT NULL;

ALTER TABLE audit_logs ADD COLUMN actor_role TEXT NULL;

CREATE TABLE IF NOT EXISTS membership_types (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    name                TEXT NOT NULL,
    description         TEXT NULL,
    cadence             TEXT NOT NULL DEFAULT 'annual',
    duration_days       INTEGER NOT NULL DEFAULT 365,
    grace_period_days   INTEGER NOT NULL DEFAULT 14,
    renewal_fee_amount  REAL NULL,  
    is_default          INTEGER NOT NULL DEFAULT 0,
    status              TEXT NOT NULL DEFAULT 'active',
    created_at          TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (name)
) ;

ALTER TABLE user_profiles ADD COLUMN membership_type_id INTEGER NULL;

ALTER TABLE user_profiles ADD COLUMN membership_start_date DATE NULL;

ALTER TABLE user_profiles ADD COLUMN membership_expiry_date DATE NULL;

ALTER TABLE user_profiles ADD COLUMN membership_status TEXT NOT NULL DEFAULT 'active';

CREATE TABLE IF NOT EXISTS membership_renewals (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id             INTEGER NOT NULL,
    membership_type_id  INTEGER NOT NULL,
    period_start        DATE NOT NULL,
    period_end          DATE NOT NULL,
    fee_id              INTEGER NULL,  
    renewed_by          INTEGER NULL,  
    note                TEXT NULL,
    created_at          TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) ;

INSERT INTO membership_types (name, description, cadence, duration_days, grace_period_days, renewal_fee_amount, is_default)
SELECT 'General Membership', 'Standard club membership, renewed annually.', 'annual', 365, 14, NULL, 1
WHERE NOT EXISTS (SELECT 1 FROM membership_types WHERE name = 'General Membership');

INSERT INTO fee_types (name, description, default_amount)
SELECT 'Membership Renewal Fee', 'Charged when a member renews their membership for a new period', NULL
WHERE NOT EXISTS (SELECT 1 FROM fee_types WHERE name = 'Membership Renewal Fee');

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

CREATE TABLE IF NOT EXISTS project_teams (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid        TEXT NOT NULL,
    name        TEXT NOT NULL,
    description TEXT NULL,
    start_date  DATE NULL,
    end_date    DATE NULL,
    status      TEXT NOT NULL DEFAULT 'active',
    created_by  INTEGER NOT NULL,
    created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (uuid)) ;

CREATE TABLE IF NOT EXISTS project_team_members (
    team_id    INTEGER NOT NULL,
    user_id    INTEGER NOT NULL,
    team_role  TEXT NOT NULL DEFAULT 'member',
    joined_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (team_id, user_id)) ;

ALTER TABLE tasks ADD COLUMN project_team_id INTEGER NULL;

ALTER TABLE events ADD COLUMN project_team_id INTEGER NULL;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name IN ('vice_president','group_leader','president')
  AND p.name = 'teams.create'
  AND NOT EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id);

ALTER TABLE club_settings ADD COLUMN max_co_leaders INTEGER NOT NULL DEFAULT 2;

CREATE TABLE IF NOT EXISTS delegations (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    officer_role      TEXT NOT NULL,  
    delegated_to      INTEGER NOT NULL,
    delegated_by      INTEGER NOT NULL,
    module            TEXT NULL,      
    scope_note        TEXT NULL,     
    start_date        DATE NULL,
    end_date          DATE NULL,
    approval_required INTEGER NOT NULL DEFAULT 0,
    approved_by       INTEGER NULL,
    approved_at       TEXT NULL,
    status            TEXT NOT NULL DEFAULT 'active',
    created_at        TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) ;

INSERT INTO delegations (officer_role, delegated_to, delegated_by, module, status)
SELECT oa.officer_role, oa.assistant_user_id, oa.assigned_by, NULL, 'active'
FROM officer_assistants oa
WHERE NOT EXISTS (
  SELECT 1 FROM delegations d
  WHERE d.officer_role = oa.officer_role AND d.delegated_to = oa.assistant_user_id AND d.module IS NULL
);

CREATE TABLE IF NOT EXISTS event_categories (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    name    TEXT NOT NULL,
    status  TEXT NOT NULL DEFAULT 'active',
    UNIQUE (name)
) ;

INSERT OR IGNORE INTO event_categories (name) VALUES
('Workshop'), ('Seminar'), ('Competition'), ('Social'), ('Meeting'), ('Other');

ALTER TABLE events ADD COLUMN category_id INTEGER NULL;

ALTER TABLE events ADD COLUMN event_type TEXT NOT NULL DEFAULT 'physical';

ALTER TABLE events ADD COLUMN registration_deadline TEXT NULL;

ALTER TABLE events ADD COLUMN requires_approval INTEGER NOT NULL DEFAULT 0;

ALTER TABLE events ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'not_required';

ALTER TABLE events ADD COLUMN fee_amount REAL NULL;

ALTER TABLE events ADD COLUMN budget_amount REAL NULL;

ALTER TABLE event_rsvps ADD COLUMN fee_status TEXT NOT NULL DEFAULT 'not_required';

CREATE TABLE IF NOT EXISTS event_feedback (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id   INTEGER NOT NULL,
    user_id    INTEGER NOT NULL,
    rating     INTEGER NOT NULL,
    comment    TEXT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (event_id, user_id),
    CONSTRAINT chk_feedback_rating CHECK (rating BETWEEN 1 AND 5)) ;

INSERT INTO permissions (name, description)
SELECT 'events.approve', 'Approve or reject a proposed event before it can be published'
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE name = 'events.approve');

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.name IN ('admin','president') AND p.name = 'events.approve'
  AND NOT EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id AND rp.permission_id = p.id);

INSERT INTO users (uuid, username, password_hash, status) VALUES
(lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-'||lower(hex(randomblob(2)))||'-'||lower(hex(randomblob(2)))||'-'||lower(hex(randomblob(6))), 'admin', '$2b$10$VfAnZQJOY0EqQRHfHDcCqeinHTqyokJtrpS6OtszF3ualK0E/kJEy', 'active');

INSERT INTO user_profiles (user_id, member_id, full_name, email) VALUES
(last_insert_rowid(), 'ADMIN001', 'Platform Administrator', NULL);

INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u, roles r WHERE u.username = 'admin' AND r.name = 'admin';

INSERT INTO elections (uuid, title, type, status) VALUES
(lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-'||lower(hex(randomblob(2)))||'-'||lower(hex(randomblob(2)))||'-'||lower(hex(randomblob(6))), 'IT Club General Election (Demo)', 'club_election', 'draft');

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

-- Indexes

CREATE INDEX IF NOT EXISTS idx_users_status ON users (status);
CREATE INDEX IF NOT EXISTS idx_elections_status ON elections (status);
CREATE INDEX IF NOT EXISTS idx_candidates_election ON candidates (election_id);
CREATE INDEX IF NOT EXISTS idx_candidates_position ON candidates (position_id);
CREATE INDEX IF NOT EXISTS idx_ev_election ON election_voters (election_id);
CREATE INDEX IF NOT EXISTS idx_ev_user ON election_voters (user_id);
CREATE INDEX IF NOT EXISTS idx_ev_has_voted ON election_voters (has_voted);
CREATE INDEX IF NOT EXISTS idx_ballots_election ON ballots (election_id);
CREATE INDEX IF NOT EXISTS idx_votes_ballot ON votes (ballot_id);
CREATE INDEX IF NOT EXISTS idx_votes_position ON votes (position_id);
CREATE INDEX IF NOT EXISTS idx_votes_candidate ON votes (candidate_id);
CREATE INDEX IF NOT EXISTS idx_events_starts_at ON events (starts_at);
CREATE INDEX IF NOT EXISTS idx_events_status ON events (status);
CREATE INDEX IF NOT EXISTS idx_rsvp_event_status ON event_rsvps (event_id, status);
CREATE INDEX IF NOT EXISTS idx_checkin_event ON event_checkins (event_id);
CREATE INDEX IF NOT EXISTS idx_checkin_user ON event_checkins (user_id);
CREATE INDEX IF NOT EXISTS idx_checkin_session ON event_checkins (checkin_session_id);
CREATE INDEX IF NOT EXISTS idx_checkin_session_event ON event_checkin_sessions (event_id);
CREATE INDEX IF NOT EXISTS idx_checkin_session_status ON event_checkin_sessions (status);
CREATE INDEX IF NOT EXISTS idx_qr_token_session ON event_qr_tokens (checkin_session_id, valid_from, valid_until);
CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs (user_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs (created_at);
CREATE INDEX IF NOT EXISTS idx_profile_options_list ON profile_options (list_type, is_active, display_order);
CREATE INDEX IF NOT EXISTS idx_eval_templates_election ON evaluation_templates (election_id);
CREATE INDEX IF NOT EXISTS idx_eval_criteria_template ON evaluation_criteria (template_id);
CREATE INDEX IF NOT EXISTS idx_assignment_evaluator ON evaluation_assignments (evaluator_id, status);
CREATE INDEX IF NOT EXISTS idx_assignment_candidate ON evaluation_assignments (candidate_id);
CREATE INDEX IF NOT EXISTS idx_assignment_election_status ON evaluation_assignments (election_id, status);
CREATE INDEX IF NOT EXISTS idx_eval_candidate ON candidate_evaluations (candidate_id);
CREATE INDEX IF NOT EXISTS idx_ann_published ON announcements (published_at);
CREATE INDEX IF NOT EXISTS idx_ann_audience ON announcements (audience);
CREATE INDEX IF NOT EXISTS idx_ann_pinned ON announcements (is_pinned);
CREATE INDEX IF NOT EXISTS idx_sugg_status ON suggestions (status);
CREATE INDEX IF NOT EXISTS idx_sugg_user ON suggestions (user_id);
CREATE INDEX IF NOT EXISTS idx_leader_current ON portfolio_leaders (is_current, display_order);
CREATE INDEX IF NOT EXISTS idx_portfolio_event_date ON portfolio_events (event_date);
CREATE INDEX IF NOT EXISTS idx_skills_status ON skills (status);
CREATE INDEX IF NOT EXISTS idx_member_skills_user ON member_skills (user_id);
CREATE INDEX IF NOT EXISTS idx_member_skills_skill ON member_skills (skill_id);
CREATE INDEX IF NOT EXISTS idx_subgroups_status ON subgroups (status);
CREATE INDEX IF NOT EXISTS idx_subgroup_members_subgroup ON subgroup_members (subgroup_id, left_at);
CREATE INDEX IF NOT EXISTS idx_subgroup_members_user ON subgroup_members (user_id, left_at);
CREATE INDEX IF NOT EXISTS idx_points_user ON point_transactions (user_id, status);
CREATE INDEX IF NOT EXISTS idx_points_awarded_by ON point_transactions (awarded_by);
CREATE INDEX IF NOT EXISTS idx_points_created ON point_transactions (created_at);
CREATE INDEX IF NOT EXISTS idx_ranks_status ON ranks (status);
CREATE INDEX IF NOT EXISTS idx_ranks_min_points ON ranks (min_points);
CREATE INDEX IF NOT EXISTS idx_member_ranks_user ON member_ranks (user_id, status);
CREATE INDEX IF NOT EXISTS idx_badges_status ON badges (status);
CREATE INDEX IF NOT EXISTS idx_member_badges_user ON member_badges (user_id);
CREATE INDEX IF NOT EXISTS idx_fee_types_status ON fee_types (status);
CREATE INDEX IF NOT EXISTS idx_member_fees_user ON member_fees (user_id, status);
CREATE INDEX IF NOT EXISTS idx_member_fees_type ON member_fees (fee_type_id);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned_to ON tasks (assigned_to, status);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned_by ON tasks (assigned_by);
CREATE INDEX IF NOT EXISTS idx_letters_created_by ON letters (created_by);
CREATE INDEX IF NOT EXISTS idx_letters_status ON letters (status);
CREATE INDEX IF NOT EXISTS idx_surveys_status ON surveys (status);
CREATE INDEX IF NOT EXISTS idx_reset_user ON password_resets (user_id);
CREATE INDEX IF NOT EXISTS idx_renewals_user ON membership_renewals (user_id, period_end);
CREATE INDEX IF NOT EXISTS idx_project_teams_status ON project_teams (status);
CREATE INDEX IF NOT EXISTS idx_delegations_lookup ON delegations (delegated_to, status, module);
CREATE INDEX IF NOT EXISTS idx_delegations_role ON delegations (officer_role, status);
