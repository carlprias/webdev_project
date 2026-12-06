import api from './api';

const data = (p) => p.then((r) => r.data);

export const notificationService = {
  list: (params) => data(api.get('/notifications', { params })),
  unreadCount: () => data(api.get('/notifications/unread-count')),
  markRead: (id) => data(api.patch(`/notifications/${id}/read`)),
  markAllRead: () => data(api.patch('/notifications/read-all')),
};
