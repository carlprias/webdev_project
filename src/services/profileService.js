import api from './api';

const data = (p) => p.then((r) => r.data);
const upload = (url, file) => {
  const form = new FormData();
  form.append('file', file);
  return data(api.post(url, form, { headers: { 'Content-Type': 'multipart/form-data' } }));
};

export const studentService = {
  getDashboard: () => data(api.get('/students/dashboard')),
  getProfile: () => data(api.get('/students/profile')),
  updateProfile: (payload) => data(api.put('/students/profile', payload)),
  uploadResume: (file) => upload('/students/resume', file),
  deleteResume: () => data(api.delete('/students/resume')),
  uploadPhoto: (file) => upload('/students/photo', file),

  listSaved: (params) => data(api.get('/students/saved', { params })),
  saveJob: (jobId) => data(api.put(`/students/saved/${jobId}`)),
  unsaveJob: (jobId) => data(api.delete(`/students/saved/${jobId}`)),
  listDocuments: () => data(api.get('/students/documents')),
  addDocument: (file, label) => {
    const form = new FormData();
    form.append('label', label);
    form.append('file', file);
    return data(api.post('/students/documents', form, { headers: { 'Content-Type': 'multipart/form-data' } }));
  },
  deleteDocument: (id) => data(api.delete(`/students/documents/${id}`)),
};

export const employerService = {
  getProfile: () => data(api.get('/employer/profile')),
  updateProfile: (payload) => data(api.put('/employer/profile', payload)),
  uploadLogo: (file) => upload('/employer/logo', file),
};

export const employerApplicationService = {
  mine: () => data(api.get('/employer-applications/mine')),
  submit: (payload, logo) => {
    const form = new FormData();
    Object.entries(payload).forEach(([key, value]) => form.append(key, value ?? ''));
    if (logo) form.append('file', logo);
    return data(api.post('/employer-applications', form, { headers: { 'Content-Type': 'multipart/form-data' } }));
  },
};

export const accountService = {
  updateProfile: (payload) => data(api.put('/account/profile', payload)),
  changePassword: (payload) => data(api.put('/account/password', payload)),
};

// Files are served by authenticated endpoints; the browser sends the session cookie automatically.
const API = import.meta.env.VITE_API_URL || '/api';
export const fileUrls = {
  photo: (userId, v = '') => `${API}/files/photo/${userId}${v ? `?v=${v}` : ''}`,
  resume: (userId, view = false) => `${API}/files/resume/${userId}${view ? '?view=1' : ''}`,
  applicationResume: (applicationId) => `${API}/applications/${applicationId}/resume`,
  applicationDocument: (applicationId, docId, view = false) => `${API}/applications/${applicationId}/documents/${docId}${view ? '?view=1' : ''}`,
  libraryDocument: (id, view = false) => `${API}/students/documents/${id}/download${view ? '?view=1' : ''}`,
  logo: (userId, v = '') => `${API}/files/logo/${userId}${v ? `?v=${v}` : ''}`,
  adminUserLogo: (userId) => `${API}/admin/users/${userId}/logo`,
};
