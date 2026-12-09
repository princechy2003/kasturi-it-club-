-- ============================================================
-- Phase 19 — Session revocation
--
-- Adds a version number to each user. A login token carries the
-- version it was issued with; changing a password (or an admin
-- forcing a reset) bumps the number, so every older token stops
-- working immediately.
--
-- Safe to run more than once.
-- ============================================================

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS token_version INT UNSIGNED NOT NULL DEFAULT 0
  AFTER locked_until;
