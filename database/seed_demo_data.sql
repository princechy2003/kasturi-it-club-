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
