import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { useAuth } from '@/stores/auth';

export const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export const api = axios.create({
  baseURL: `${API_BASE}/api`,
  withCredentials: true, // the refresh token lives in an httpOnly cookie
  headers: { 'X-Requested-With': 'BlogSphere' },
});

api.interceptors.request.use((config) => {
  const token = useAuth.getState().accessToken;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let refreshing: Promise<string | null> | null = null;

/** Single-flight refresh: concurrent 401s wait for one /auth/refresh call. */
export function refreshAccessToken() {
  refreshing ??= axios
    .post(`${API_BASE}/api/auth/refresh`, null, { withCredentials: true, headers: { 'X-Requested-With': 'BlogSphere' } })
    .then((res) => {
      useAuth.getState().setSession(res.data.user, res.data.accessToken);
      return res.data.accessToken as string;
    })
    .catch(() => {
      useAuth.getState().clear();
      return null;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    const url = original?.url ?? '';
    if (error.response?.status === 401 && original && !original._retry && !url.includes('/auth/')) {
      original._retry = true;
      const token = await refreshAccessToken();
      if (token) {
        original.headers.Authorization = `Bearer ${token}`;
        return api(original);
      }
    }
    return Promise.reject(error);
  },
);

/** Human-readable message from an API error. */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Try again.') {
  if (axios.isAxiosError(err)) {
    if (!err.response) return 'Can’t reach the server. Check your connection and try again.';
    const data = err.response.data as { error?: { message?: string } } | undefined;
    return data?.error?.message ?? fallback;
  }
  return fallback;
}

export function fieldErrors(err: unknown): Record<string, string> {
  if (!axios.isAxiosError(err)) return {};
  const details = (err.response?.data as { error?: { details?: { path: string; message: string }[] } })?.error?.details;
  return Array.isArray(details) ? Object.fromEntries(details.map((d) => [d.path, d.message])) : {};
}
