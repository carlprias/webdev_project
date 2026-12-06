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
