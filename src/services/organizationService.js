import api from './api';

export const organizationService = {
  list: (params) => api.get('/organizations', { params }).then((r) => r.data),
  get: (id) => api.get(`/organizations/${id}`).then((r) => r.data),
};
