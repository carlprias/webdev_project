UPDATE users
   SET email_verified = TRUE,
       account_status = 'active'
 WHERE role = 'student'
   AND account_status = 'pending_verification';
