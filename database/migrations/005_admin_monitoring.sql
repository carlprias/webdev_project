-- 005_admin_monitoring.sql
-- Phase 9: administrators can remove inappropriate postings without destroying students' application records,
-- and system-wide settings are stored in the database.

-- A removed posting keeps its row (and its applications) but disappears from public pages and can no longer be changed
-- by its employer. Only an administrator can restore it.
ALTER TABLE job_postings
  ADD COLUMN removed_at     TIMESTAMPTZ,
  ADD COLUMN removed_by     BIGINT REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN removal_reason TEXT;
CREATE INDEX idx_jobs_removed ON job_postings (removed_at) WHERE removed_at IS NOT NULL;

CREATE TABLE system_settings (
  key        VARCHAR(60) PRIMARY KEY,
  value      JSONB       NOT NULL,
  updated_by BIGINT      REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_activity_user_created ON activity_logs (user_id, created_at DESC);
