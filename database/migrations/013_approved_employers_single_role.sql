UPDATE users u
   SET role = 'employer'
  FROM employer_applications ea
 WHERE ea.user_id = u.id
   AND ea.status = 'approved'
   AND u.role = 'student';
