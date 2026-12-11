const ROLES = Object.freeze({ STUDENT: 'student', EMPLOYER: 'employer', ADMIN: 'admin' });

// Where the client sends each role after login; mirrored in src/utils/roles.js.
const DASHBOARD_PATHS = Object.freeze({
  student: '/student/opportunities',
  employer: '/employer/dashboard',
  admin: '/admin/dashboard',
});

module.exports = { ROLES, DASHBOARD_PATHS };
