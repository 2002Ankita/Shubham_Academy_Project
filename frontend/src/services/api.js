import axios from 'axios';

const getBaseURL = () => {
  const rawEnvUrl = (import.meta.env.VITE_API_URL || '').trim();
  // Relative /api (default for local Vite proxy or same-origin reverse proxy)
  if (!rawEnvUrl || rawEnvUrl === '/api' || rawEnvUrl.startsWith('/')) {
    if (typeof window !== 'undefined') {
      return rawEnvUrl ? rawEnvUrl.replace(/\/+$/, '') || '/api' : '/api';
    }
    return 'http://127.0.0.1:8000/api';
  }
  const normalized = rawEnvUrl.replace(/\/+$/, '');
  return normalized.endsWith('/api') ? normalized : `${normalized}/api`;
};

const api = axios.create({
  baseURL: getBaseURL(),
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('accessToken');
  if (token) {
    const cleanToken = token.trim().replace(/^Bearer\s+/i, '');
    if (cleanToken && !cleanToken.toLowerCase().startsWith('mock_token')) {
      config.headers.Authorization = `Bearer ${cleanToken}`;
    }
  }
  return config;
}, (error) => {
  return Promise.reject(error);
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // 1. Transient Network Error Retry (e.g. backend reloading or temporary socket dropped)
    if (!error.response && error.message === 'Network Error' && originalRequest && !originalRequest._networkRetry) {
      originalRequest._networkRetry = true;
      try {
        await new Promise((resolve) => setTimeout(resolve, 600));
        return await api(originalRequest);
      } catch (retryErr) {
        // Continue to standard error rejection
      }
    }

    // 2. Authentication 401 handling: clear session and redirect to /login (never auto-login)
    const reqUrl = String(originalRequest?.url || '');
    const isAuthAttempt = reqUrl.includes('/auth/login') || reqUrl.includes('/auth/token') || reqUrl.includes('/auth/register');
    if (error.response && error.response.status === 401 && !isAuthAttempt) {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('user');
      localStorage.removeItem('student_profile_data');
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
