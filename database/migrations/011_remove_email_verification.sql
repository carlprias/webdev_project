UPDATE users
   SET email_verified = TRUE,
       account_status = CASE WHEN account_status = 'pending_verification' THEN 'active' ELSE account_status END
 WHERE email_verified = FALSE OR account_status = 'pending_verification';

ALTER TABLE users ALTER COLUMN email_verified SET DEFAULT TRUE;
ALTER TABLE users ALTER COLUMN account_status SET DEFAULT 'active';
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_account_status_check;
ALTER TABLE users ADD CONSTRAINT users_account_status_check
  CHECK (account_status IN ('active', 'deactivated', 'suspended'));

DELETE FROM otp_verifications WHERE purpose IN ('registration', 'login');
ALTER TABLE otp_verifications DROP CONSTRAINT IF EXISTS otp_verifications_purpose_check;
ALTER TABLE otp_verifications ADD CONSTRAINT otp_verifications_purpose_check
  CHECK (purpose IN ('password_reset', 'reset_token'));
