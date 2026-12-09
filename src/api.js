import axios from 'axios';

const api = axios.create({
  baseURL: '/api/v1',
  withCredentials: true,
  xsrfCookieName: null,
  headers: {
    'Content-Type': 'application/json'
  }
});

let onSessionLost = null;
export const setSessionLostHandler = (fn) => {
  onSessionLost = fn;
};

const ACTIVE_WINDOW_MS = 60 * 1000;
const SAFE_METHODS = new Set(['get', 'head', 'options']);
let lastInputAt = Date.now();
let lastReportedAt = 0;
let csrfToken = '';

export const noteUserInput = () => {
  lastInputAt = Date.now();
};
export const idleForMs = () => Date.now() - lastInputAt;
export const sinceActivityReportedMs = () => Date.now() - lastReportedAt;

api.interceptors.request.use((config) => {
  if (Date.now() - lastInputAt < ACTIVE_WINDOW_MS) {
    config.headers['X-User-Active'] = '1';
    lastReportedAt = Date.now();
  }
  if (csrfToken && !SAFE_METHODS.has(String(config.method || 'get').toLowerCase())) {
    config.headers['X-CSRF-Token'] = csrfToken;
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    if (response.config?.url === '/auth/csrf' && typeof response.data?.csrfToken === 'string') {
      csrfToken = response.data.csrfToken;
    }
    return response;
  },
  async (error) => {
    const code = error.response?.data?.code;
    const url = error.config?.url || '';
    if (error.response?.status === 403 && code === 'CSRF_FAILED' && error.config && !error.config.csrfRetried) {
      try {
        await api.get('/auth/csrf');
      } catch {
        return Promise.reject(error);
      }
      return api({ ...error.config, csrfRetried: true });
    }
    const lost = error.response?.status === 401 && url !== '/auth/me' &&
      (code === 'SESSION_EXPIRED' || (!url.startsWith('/auth/') && (!code || code === 'MFA_REQUIRED')));
    if (lost && onSessionLost) {
      onSessionLost(code || '', error.response?.data?.message || '');
    }
    return Promise.reject(error);
  }
);

export default api;
