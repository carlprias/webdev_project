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
