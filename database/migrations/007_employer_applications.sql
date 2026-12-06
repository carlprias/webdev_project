CREATE TABLE employer_applications (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  organization_name VARCHAR(160) NOT NULL,
  contact_person VARCHAR(160) NOT NULL,
  business_email CITEXT NOT NULL,
  business_phone VARCHAR(20) NOT NULL,
  organization_address VARCHAR(255) NOT NULL,
  industry VARCHAR(120) NOT NULL,
  organization_description TEXT NOT NULL,
  organization_logo VARCHAR(255),
  website VARCHAR(255),
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  review_note TEXT,
  reviewed_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_employer_applications_status ON employer_applications(status, created_at);
CREATE TRIGGER trg_employer_applications_updated BEFORE UPDATE ON employer_applications
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE employer_profiles
  ADD COLUMN business_email CITEXT,
  ADD COLUMN business_phone VARCHAR(20),
  ADD COLUMN industry VARCHAR(120),
  ADD COLUMN website VARCHAR(255);
