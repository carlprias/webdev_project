-- 001_initial_schema.sql
-- Campus Internship and Job Portal: initial relational schema.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. users ---------------------------------------------------------------
CREATE TABLE users (
  id                BIGSERIAL PRIMARY KEY,
  first_name        VARCHAR(80)  NOT NULL,
  last_name         VARCHAR(80)  NOT NULL,
  middle_name       VARCHAR(80),
  address           VARCHAR(255) NOT NULL,
  city              VARCHAR(100) NOT NULL,
  contact_number    VARCHAR(20)  NOT NULL,
  sex               VARCHAR(10)  NOT NULL CHECK (sex IN ('male', 'female')),
  gender            VARCHAR(30)  NOT NULL
                    CHECK (gender IN ('man', 'woman', 'non_binary', 'other', 'prefer_not_to_say')),
  email             CITEXT       NOT NULL UNIQUE,
  age               SMALLINT     NOT NULL CHECK (age BETWEEN 15 AND 100),
  password_hash     VARCHAR(100) NOT NULL,
  role              VARCHAR(20)  NOT NULL DEFAULT 'student'
                    CHECK (role IN ('student', 'employer', 'admin')),
  email_verified    BOOLEAN      NOT NULL DEFAULT FALSE,
  account_status    VARCHAR(25)  NOT NULL DEFAULT 'pending_verification'
                    CHECK (account_status IN ('pending_verification', 'active', 'deactivated', 'suspended')),
  failed_login_attempts INTEGER  NOT NULL DEFAULT 0,
  locked_until      TIMESTAMPTZ,
  last_login_at     TIMESTAMPTZ,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_users_status ON users(account_status);
CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2. otp_verifications ---------------------------------------------------
-- Only a keyed hash of each OTP / reset token is stored, never the value.
-- 'reset_token' rows hold the short-lived token issued after a password-reset OTP is verified.
CREATE TABLE otp_verifications (
  id             BIGSERIAL PRIMARY KEY,
  user_id        BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  otp_hash       VARCHAR(128) NOT NULL,
  purpose        VARCHAR(25) NOT NULL
                 CHECK (purpose IN ('registration', 'login', 'password_reset', 'reset_token')),
  expires_at     TIMESTAMPTZ NOT NULL,
  verified_at    TIMESTAMPTZ,
  invalidated_at TIMESTAMPTZ,
  attempts       SMALLINT    NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_otp_user_purpose ON otp_verifications(user_id, purpose, created_at DESC);

-- Sessions (refresh tokens, hashed) so logout can truly invalidate a session.
CREATE TABLE sessions (
  id                  BIGSERIAL PRIMARY KEY,
  user_id             BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash  CHAR(64)    NOT NULL UNIQUE,
  user_agent          VARCHAR(255),
  ip_address          VARCHAR(64),
  expires_at          TIMESTAMPTZ NOT NULL,
  revoked_at          TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

-- 3. student_profiles ----------------------------------------------------
CREATE TABLE student_profiles (
  id                      BIGSERIAL PRIMARY KEY,
  user_id                 BIGINT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  profile_photo           VARCHAR(255),
  resume_path             VARCHAR(255),
  educational_background  JSONB NOT NULL DEFAULT '[]'::jsonb,
  skills                  TEXT[] NOT NULL DEFAULT '{}',
  work_experience         JSONB NOT NULL DEFAULT '[]'::jsonb,
  certifications          JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TRIGGER trg_student_profiles_updated BEFORE UPDATE ON student_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 4. employer_profiles ---------------------------------------------------
CREATE TABLE employer_profiles (
  id                        BIGSERIAL PRIMARY KEY,
  user_id                   BIGINT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  organization_name         VARCHAR(160) NOT NULL,
  organization_description  TEXT,
  organization_address      VARCHAR(255),
  contact_person            VARCHAR(160),
  organization_logo         VARCHAR(255),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_employer_org_name ON employer_profiles(organization_name);
CREATE TRIGGER trg_employer_profiles_updated BEFORE UPDATE ON employer_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 5. job_postings --------------------------------------------------------
-- employer_id references the employer's user account (role = 'employer').
CREATE TABLE job_postings (
  id                       BIGSERIAL PRIMARY KEY,
  employer_id              BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  title                    VARCHAR(200) NOT NULL,
  opportunity_type         VARCHAR(15)  NOT NULL CHECK (opportunity_type IN ('job', 'internship')),
  description              TEXT NOT NULL,
  responsibilities         TEXT,
  qualifications           TEXT,
  educational_requirements TEXT,
  required_skills          TEXT[] NOT NULL DEFAULT '{}',
  required_documents       TEXT[] NOT NULL DEFAULT '{}',
  employment_type          VARCHAR(15) NOT NULL
                           CHECK (employment_type IN ('internship', 'full_time', 'part_time', 'temporary')),
  work_location            VARCHAR(200) NOT NULL,
  work_arrangement         VARCHAR(10) CHECK (work_arrangement IN ('on_site', 'remote', 'hybrid')),
  internship_duration      VARCHAR(80),
  salary_or_allowance      VARCHAR(120),
  available_positions      INTEGER CHECK (available_positions IS NULL OR available_positions > 0),
  opening_date             DATE NOT NULL DEFAULT CURRENT_DATE,
  deadline                 DATE NOT NULL,
  posting_status           VARCHAR(10) NOT NULL DEFAULT 'open'
                           CHECK (posting_status IN ('draft', 'open', 'closed')),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (deadline >= opening_date)
);
CREATE INDEX idx_jobs_employer ON job_postings(employer_id);
CREATE INDEX idx_jobs_status_deadline ON job_postings(posting_status, deadline);
CREATE INDEX idx_jobs_type ON job_postings(opportunity_type);
CREATE TRIGGER trg_job_postings_updated BEFORE UPDATE ON job_postings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 6. applications --------------------------------------------------------
CREATE TABLE applications (
  id                      BIGSERIAL PRIMARY KEY,
  student_id              BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_posting_id          BIGINT NOT NULL REFERENCES job_postings(id) ON DELETE CASCADE,
  application_reference   VARCHAR(30) NOT NULL UNIQUE,
  cover_letter            TEXT,
  additional_information  TEXT,
  resume_path             VARCHAR(255) NOT NULL,
  application_status      VARCHAR(15) NOT NULL DEFAULT 'pending'
                          CHECK (application_status IN ('pending', 'shortlisted', 'rejected', 'accepted')),
  resubmission_allowed    BOOLEAN NOT NULL DEFAULT FALSE,
  applied_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, job_posting_id)
);
CREATE INDEX idx_applications_job ON applications(job_posting_id);
CREATE INDEX idx_applications_status ON applications(application_status);
CREATE TRIGGER trg_applications_updated BEFORE UPDATE ON applications
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 7. application_documents -----------------------------------------------
CREATE TABLE application_documents (
  id             BIGSERIAL PRIMARY KEY,
  application_id BIGINT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  document_name  VARCHAR(255) NOT NULL,
  document_path  VARCHAR(255) NOT NULL,
  document_type  VARCHAR(80)  NOT NULL,
  uploaded_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_app_docs_application ON application_documents(application_id);

-- 8. application_status_history ------------------------------------------
CREATE TABLE application_status_history (
  id              BIGSERIAL PRIMARY KEY,
  application_id  BIGINT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  previous_status VARCHAR(15)
                  CHECK (previous_status IS NULL OR previous_status IN ('pending', 'shortlisted', 'rejected', 'accepted')),
  new_status      VARCHAR(15) NOT NULL
                  CHECK (new_status IN ('pending', 'shortlisted', 'rejected', 'accepted')),
  changed_by      BIGINT REFERENCES users(id) ON DELETE SET NULL,
  remarks         TEXT,
  changed_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_status_history_application ON application_status_history(application_id, changed_at);

-- 9. notifications -------------------------------------------------------
CREATE TABLE notifications (
  id                      BIGSERIAL PRIMARY KEY,
  user_id                 BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title                   VARCHAR(160) NOT NULL,
  message                 TEXT NOT NULL,
  notification_type       VARCHAR(40) NOT NULL,
  related_application_id  BIGINT REFERENCES applications(id) ON DELETE SET NULL,
  related_job_posting_id  BIGINT REFERENCES job_postings(id) ON DELETE SET NULL,
  is_read                 BOOLEAN NOT NULL DEFAULT FALSE,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_notifications_user ON notifications(user_id, is_read, created_at DESC);

-- 10. activity_logs ------------------------------------------------------
CREATE TABLE activity_logs (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT REFERENCES users(id) ON DELETE SET NULL,
  action      VARCHAR(60) NOT NULL,
  description TEXT,
  ip_address  VARCHAR(64),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_activity_created ON activity_logs(created_at DESC);
CREATE INDEX idx_activity_action ON activity_logs(action);
CREATE INDEX idx_activity_user ON activity_logs(user_id);

-- 002_job_search_indexes.sql
-- Supports Phase 4 browsing: newest-first listing, opening-date visibility, and skill matching.
CREATE INDEX IF NOT EXISTS idx_jobs_created ON job_postings (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_opening ON job_postings (opening_date);
CREATE INDEX IF NOT EXISTS idx_jobs_skills ON job_postings USING GIN (required_skills);

-- 003_posting_drafts.sql
-- Phase 5: employers can save incomplete drafts. The columns that must exist on a published posting are made
-- nullable and enforced by a constraint that applies to every posting that is not a draft.
ALTER TABLE job_postings
  ALTER COLUMN description DROP NOT NULL,
  ALTER COLUMN employment_type DROP NOT NULL,
  ALTER COLUMN work_location DROP NOT NULL,
  ALTER COLUMN deadline DROP NOT NULL;

ALTER TABLE job_postings ADD CONSTRAINT chk_published_has_required_fields CHECK (
  posting_status = 'draft'
  OR (description IS NOT NULL AND employment_type IS NOT NULL AND work_location IS NOT NULL AND deadline IS NOT NULL)
);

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


-- 006_saved_and_documents.sql
-- Phase 10: students can save opportunities for later and keep a small library of reusable documents.

CREATE TABLE saved_jobs (
  student_id     BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_posting_id BIGINT      NOT NULL REFERENCES job_postings(id) ON DELETE CASCADE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (student_id, job_posting_id)
);
CREATE INDEX idx_saved_jobs_student ON saved_jobs (student_id, created_at DESC);
CREATE INDEX idx_saved_jobs_posting ON saved_jobs (job_posting_id);

CREATE TABLE student_documents (
  id            BIGSERIAL    PRIMARY KEY,
  student_id    BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label         VARCHAR(100) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  document_path VARCHAR(255) NOT NULL,
  size_bytes    INTEGER      NOT NULL CHECK (size_bytes >= 0),
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_student_documents_student ON student_documents (student_id, created_at DESC);
