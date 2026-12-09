-- ============================================================
-- KASTURI IT CLUB PLATFORM — optional demo/sample data
--
-- ⚠️  For a fresh LOCAL/DEV database only. NEVER run this against
-- production (it creates a bootstrap admin account with a known
-- default password, and a fake sample election).
--
-- Usage, after fresh_install.sql + sql.sql have already been run:
--   mysql -u root -p it_core < database/seed_demo_data.sql
--
-- Every statement is guarded, so this file is safe to run twice and
-- safe to run on a database where database/sql.sql already created
-- the bootstrap admin (it does that too). Before this guard existed,
-- running the seed after sql.sql failed with
-- "Duplicate entry 'admin' for key 'uniq_users_username'".
-- ============================================================

-- One bootstrap admin account.
-- Default password is "ChangeMe123!" — CHANGE THIS IMMEDIATELY after
-- first login (Profile → Change Password once logged in).
INSERT INTO users (uuid, username, password_hash, status)
SELECT UUID(), 'admin', '$2b$10$VfAnZQJOY0EqQRHfHDcCqeinHTqyokJtrpS6OtszF3ualK0E/kJEy', 'active'
WHERE NOT EXISTS (SELECT 1 FROM users WHERE username = 'admin');

INSERT INTO user_profiles (user_id, member_id, full_name, email)
SELECT u.id, 'ADMIN001', 'Platform Administrator', NULL
FROM users u
WHERE u.username = 'admin'
  AND NOT EXISTS (SELECT 1 FROM user_profiles p WHERE p.user_id = u.id);

INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u, roles r
WHERE u.username = 'admin' AND r.name = 'admin'
  AND NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id = u.id AND ur.role_id = r.id);

-- Sample election with a handful of fake candidates, so a fresh dev
-- environment has something to click through immediately.
INSERT INTO elections (uuid, title, type, status)
SELECT UUID(), 'IT Club General Election (Demo)', 'club_election', 'draft'
WHERE NOT EXISTS (SELECT 1 FROM elections WHERE title = 'IT Club General Election (Demo)');

SET @election_id = (SELECT id FROM elections WHERE title = 'IT Club General Election (Demo)' ORDER BY id LIMIT 1);

INSERT INTO election_positions (election_id, name, display_order)
SELECT @election_id, p.name, p.display_order
FROM (
    SELECT 'President' AS name, 1 AS display_order UNION ALL
    SELECT 'Vice-President', 2 UNION ALL
    SELECT 'Secretary', 3 UNION ALL
    SELECT 'Treasurer', 4 UNION ALL
    SELECT 'Public Relations (PR)', 5
) p
WHERE NOT EXISTS (
    SELECT 1 FROM election_positions ep WHERE ep.election_id = @election_id AND ep.name = p.name
);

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
WHERE ep.election_id = @election_id
  AND NOT EXISTS (
    SELECT 1 FROM candidates cand
    WHERE cand.election_id = @election_id AND cand.position_id = ep.id AND cand.candidate_name = c.name
  );
