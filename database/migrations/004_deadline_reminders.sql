-- 004_deadline_reminders.sql
-- Phase 8: records which deadline reminders were already sent, so each student gets each reminder at most once,
-- even if the reminder job runs on several servers at the same time (the UNIQUE constraint is the claim).
CREATE TABLE deadline_reminders (
  id             BIGSERIAL PRIMARY KEY,
  user_id        BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_posting_id BIGINT      NOT NULL REFERENCES job_postings(id) ON DELETE CASCADE,
  days_before    SMALLINT    NOT NULL CHECK (days_before > 0),
  sent_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, job_posting_id, days_before)
);
CREATE INDEX idx_deadline_reminders_job ON deadline_reminders (job_posting_id);
