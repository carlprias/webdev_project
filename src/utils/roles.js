export const ROLES = { STUDENT: 'student', EMPLOYER: 'employer', ADMIN: 'admin' };

export const ROLE_LABELS = { student: 'Student', employer: 'Staff / Employer', admin: 'Administrator' };

// Mirrors server/utils/roles.js. The server also returns redirectTo after login.
export const DASHBOARD_PATHS = {
  student: '/student/opportunities',
  employer: '/employer/dashboard',
  admin: '/admin/dashboard',
};

export const dashboardFor = (role) => DASHBOARD_PATHS[role] || '/login';
