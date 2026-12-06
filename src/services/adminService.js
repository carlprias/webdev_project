import api from './api';

const data = (p) => p.then((r) => r.data);

export const adminService = {
  listUsers: (params) => data(api.get('/admin/users', { params })),
  getUser: (id) => data(api.get(`/admin/users/${id}`)),
  createUser: (payload) => data(api.post('/admin/users', payload)),
  updateUser: (id, payload) => data(api.put(`/admin/users/${id}`, payload)),
  setStatus: (id, status) => data(api.patch(`/admin/users/${id}/status`, { status })),
  setRole: (id, role, organizationName) => data(api.patch(`/admin/users/${id}/role`, { role, organizationName })),
  setVerification: (id, emailVerified) => data(api.patch(`/admin/users/${id}/verification`, { emailVerified })),
  employerApplications: (status = 'pending') => data(api.get('/admin/employer-applications', { params: { status } })),
  reviewEmployerApplication: (id, decision, note = '') => data(api.patch(`/admin/employer-applications/${id}`, { decision, note })),

  // Phase 9: monitoring
  dashboard: () => data(api.get('/admin/dashboard')),
  listJobs: (params) => data(api.get('/admin/jobs', { params })),
  getJob: (id) => data(api.get(`/admin/jobs/${id}`)),
  removeJob: (id, reason) => data(api.post(`/admin/jobs/${id}/remove`, { reason })),
  restoreJob: (id) => data(api.post(`/admin/jobs/${id}/restore`)),
  listApplications: (params) => data(api.get('/admin/applications', { params })),
  statusChanges: (params) => data(api.get('/admin/status-changes', { params })),
  activityLogs: (params) => data(api.get('/admin/activity-logs', { params })),
  getSettings: () => data(api.get('/admin/settings')),
  updateSettings: (body) => data(api.put('/admin/settings', body)),
  closeExpired: () => data(api.post('/admin/maintenance/close-expired')),
  sendReminders: () => data(api.post('/admin/maintenance/send-reminders')),
};
