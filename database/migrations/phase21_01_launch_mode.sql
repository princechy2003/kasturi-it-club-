-- Phase 21: Launch event — maintenance mode and preview mode.
-- maintenance_mode hides the site behind the launch page; preview_code lets
-- a visitor unlock preview mode. Code checks ignore letter case.

ALTER TABLE club_settings
  ADD COLUMN IF NOT EXISTS maintenance_mode TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS maintenance_title VARCHAR(150) NULL,
  ADD COLUMN IF NOT EXISTS maintenance_message TEXT NULL,
  ADD COLUMN IF NOT EXISTS preview_code VARCHAR(50) NULL;
