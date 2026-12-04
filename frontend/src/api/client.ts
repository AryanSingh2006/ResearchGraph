import axios, { AxiosError, type AxiosRequestConfig } from 'axios';
import { REFRESH_KEY, useAuthStore } from '../store/authStore';
import type { ErrorBody, TokenResponse } from './types';

export const BASE_URL = '/api/v1';

/** Every failed call ends up as this, with the backend's message and per-field details when there are any. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly details: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const http = axios.create({ baseURL: BASE_URL });

http.interceptors.request.use(async (config) => {
  const { accessToken, refreshToken } = useAuthStore.getState();
  let token = accessToken;
  // after a reload only the refresh token is left; get an access token first instead of collecting 401s
  if (!token && refreshToken) {
    token = await refreshAccessToken();
  }
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`);
  }
  return config;
});

let refreshing: Promise<string> | null = null;

/** The newest refresh token: another tab may have swapped it since this one loaded, and the old one is spent. */
function currentRefreshToken(): string | null {
  try {
    return localStorage.getItem(REFRESH_KEY) ?? useAuthStore.getState().refreshToken;
  } catch {
    return useAuthStore.getState().refreshToken;
  }
}

/** Runs one refresh at a time across all open tabs, where the browser supports it. */
function acrossTabs<T>(work: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  return locks ? (locks.request('rg-refresh', work) as Promise<T>) : work();
}

/**
 * Swaps the refresh token for a new pair. Parallel callers share one request, and tabs take turns, because the old
 * token works once: two tabs refreshing with the same token at the same time would sign one of them out.
 */
export function refreshAccessToken(): Promise<string> {
  if (!refreshing) {
    refreshing = acrossTabs(async () => {
      const refreshToken = currentRefreshToken();
      if (!refreshToken) {
        throw new ApiError('Not signed in', 401);
      }
      try {
        const { data } = await axios.post<TokenResponse>(`${BASE_URL}/auth/refresh`, { refreshToken });
        useAuthStore.getState().signIn(data);
        return data.accessToken;
      } catch (error) {
        useAuthStore.getState().signOut();
        throw toApiError(error);
      }
    }).finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

type RetriableConfig = AxiosRequestConfig & { retried?: boolean };

http.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const config = error.config as RetriableConfig | undefined;
    const isAuthCall = config?.url?.startsWith('/auth/');
    if (error.response?.status === 401 && config && !config.retried && !isAuthCall) {
      config.retried = true;
      const token = await refreshAccessToken();
      config.headers = { ...config.headers, Authorization: `Bearer ${token}` };
      return http(config);
    }
    // downloads ask for a Blob, so their error body arrives as one too
    if (error.response && error.response.data instanceof Blob) {
      try {
        error.response.data = JSON.parse(await error.response.data.text());
      } catch {
        error.response.data = undefined;
      }
    }
    throw toApiError(error);
  },
);

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) {
    return error;
  }
  if (axios.isAxiosError(error)) {
    const body = error.response?.data as Partial<ErrorBody> | undefined;
    if (body && typeof body.message === 'string') {
      return new ApiError(body.message, body.status ?? error.response?.status ?? 0, body.details ?? {});
    }
    // behind the dev proxy or nginx a stopped backend shows up as a bare 502 / 503 / 504
    if (!error.response || [502, 503, 504].includes(error.response.status)) {
      return new ApiError('The server cannot be reached. Is the backend running?', error.response?.status ?? 0);
    }
    return new ApiError(error.message, error.response.status);
  }
  return new ApiError(error instanceof Error ? error.message : 'Something went wrong', 0);
}

export async function get<T>(url: string, params?: object): Promise<T> {
  return (await http.get<T>(url, { params })).data;
}

export async function post<T>(url: string, body?: unknown): Promise<T> {
  return (await http.post<T>(url, body)).data;
}

export async function patch<T>(url: string, body: unknown): Promise<T> {
  return (await http.patch<T>(url, body)).data;
}

export async function put<T>(url: string, body: unknown): Promise<T> {
  return (await http.put<T>(url, body)).data;
}

export async function del(url: string): Promise<void> {
  await http.delete(url);
}
