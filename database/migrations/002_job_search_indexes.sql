-- 002_job_search_indexes.sql
-- Supports Phase 4 browsing: newest-first listing, opening-date visibility, and skill matching.
CREATE INDEX IF NOT EXISTS idx_jobs_created ON job_postings (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_opening ON job_postings (opening_date);
CREATE INDEX IF NOT EXISTS idx_jobs_skills ON job_postings USING GIN (required_skills);
