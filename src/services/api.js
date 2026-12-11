import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    if (config.headers) {
      config.headers.delete?.('Content-Type');
      delete config.headers['Content-Type'];
      delete config.headers['content-type'];
    }
  }
  return config;
});

// Silent session refresh: when the short-lived access cookie expires, rotate it once and retry.
let refreshing = null;
const NO_REFRESH = ['/auth/login', '/auth/refresh', '/auth/logout', '/auth/register'];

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
