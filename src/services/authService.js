import api from './api';

const data = (p) => p.then((r) => r.data);

export const authService = {
  register: (payload) => data(api.post('/auth/register', payload)),
  verifyRegistration: (email, otp) => data(api.post('/auth/verify-registration', { email, otp })),
  login: (email, password) => data(api.post('/auth/login', { email, password })),
  verifyLoginOtp: (email, otp, rememberMe) => data(api.post('/auth/verify-login-otp', { email, otp, rememberMe })),
  resendOtp: (email, purpose) => data(api.post('/auth/resend-otp', { email, purpose })),
  forgotPassword: (email) => data(api.post('/auth/forgot-password', { email })),
  verifyResetOtp: (email, otp) => data(api.post('/auth/verify-reset-otp', { email, otp })),
  resetPassword: (payload) => data(api.post('/auth/reset-password', payload)),
  logout: () => data(api.post('/auth/logout')),
  me: () => data(api.get('/auth/me')),
  publicSettings: () => data(api.get('/settings/public')),
};
