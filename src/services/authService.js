import api from './api';

const data = (p) => p.then((r) => r.data);

export const authService = {
  register: (payload) => data(api.post('/auth/register', payload)),
  login: (email, password, rememberMe) => data(api.post('/auth/login', { email, password, rememberMe })),
  resendOtp: (email, purpose) => data(api.post('/auth/resend-otp', { email, purpose })),
  forgotPassword: (email) => data(api.post('/auth/forgot-password', { email })),
  verifyResetOtp: (email, otp) => data(api.post('/auth/verify-reset-otp', { email, otp })),
  resetPassword: (payload) => data(api.post('/auth/reset-password', payload)),
  logout: () => data(api.post('/auth/logout')),
  me: () => data(api.get('/auth/me')),
  publicSettings: () => data(api.get('/settings/public')),
};
