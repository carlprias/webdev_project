import api from './api';

const data = (p) => p.then((r) => r.data);

export const postingService = {
  dashboard: () => data(api.get('/employer/dashboard')),
  list: (params) => data(api.get('/employer/jobs', { params })),
  get: (id) => data(api.get(`/employer/jobs/${id}`)),
  create: (payload) => data(api.post('/jobs', payload)),
  update: (id, payload) => data(api.put(`/jobs/${id}`, payload)),
  setStatus: (id, status, deadline) => data(api.patch(`/jobs/${id}/status`, deadline ? { status, deadline } : { status })),
  remove: (id) => data(api.delete(`/jobs/${id}`)),
};
