import api from './api';

const data = (p) => p.then((r) => r.data);

export const applicationService = {
  // multipart/form-data: the browser sets the boundary header itself
  submit: (formData) => data(api.post('/applications', formData)),

  // A student's own applications
  listMine: (params) => data(api.get('/students/applications', { params })),
  getMine: (id) => data(api.get(`/students/applications/${id}`)),
  deleteSelfie: (id) => data(api.delete(`/applications/${id}/selfie`)),

  // An employer's applicants (their own postings only)
  list: (params) => data(api.get('/applications', { params })),
  get: (id) => data(api.get(`/applications/${id}`)),
  setResubmission: (id, allowed) => data(api.patch(`/applications/${id}/resubmission`, { allowed })),
  updateStatus: (id, status, remarks, interviewScheduledAt) => data(api.patch(`/applications/${id}/status`, { status, remarks, interviewScheduledAt })),
};
