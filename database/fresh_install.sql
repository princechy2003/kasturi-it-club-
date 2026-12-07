-- ============================================================
-- KASTURI IT CLUB PLATFORM — Fresh install bootstrap
--
-- Only for a brand-new LOCAL/DEV database. Creates an empty `it_core`
-- database (dropping any old `it_core`/`it_club_voting`/
-- `it_club_platform` database first), then you import the real schema
-- (database/sql.sql) into it.
--
-- ⚠️  DO NOT run this against your live cPanel database. cPanel
-- accounts can't create/drop databases via SQL anyway (that's done in
-- the cPanel UI), and your production database is NOT named `it_core`
-- — it already exists with its own name. For an existing,
-- already-populated install (including your live cPanel database),
-- skip this file entirely and just run database/sql.sql directly
-- against your real database — every statement in it is written to be
-- safe to (re-)run against a database that already has some or all of
-- these tables (CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS
-- throughout), so it will only add what's actually missing.
--
-- Usage (fresh local/dev database only):
--   mysql -u root -p < database/fresh_install.sql
--   mysql -u root -p it_core < database/sql.sql
-- ============================================================

DROP DATABASE IF EXISTS it_club_voting;
DROP DATABASE IF EXISTS it_club_platform;
DROP DATABASE IF EXISTS it_core;

CREATE DATABASE it_core
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
