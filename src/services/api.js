import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

// Silent session refresh: when the short-lived access cookie expires, rotate it once and retry.
let refreshing = null;
const NO_REFRESH = ['/auth/login', '/auth/verify-login-otp', '/auth/refresh', '/auth/logout', '/auth/register'];

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    const code = error.response?.data?.code;
    const skip = !original || original._retried || NO_REFRESH.some((p) => original.url?.startsWith(p));
    if (error.response?.status === 401 && code === 'TOKEN_EXPIRED' && !skip) {
      original._retried = true;
      refreshing = refreshing || api.post('/auth/refresh').finally(() => { refreshing = null; });
      try {
        await refreshing;
        return api(original);
      } catch (refreshError) {
        return Promise.reject(refreshError);
      }
    }
    return Promise.reject(error);
  }
);

export default api;
