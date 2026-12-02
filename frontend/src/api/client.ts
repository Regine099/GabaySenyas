import { getToken } from '../lib/session';

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError('NETWORK_ERROR', 'Cannot reach the backend. Is it running?', 0);
  }

  const json = await response.json().catch(() => null);
  if (!response.ok || !json || !('data' in json)) {
    const apiError = json?.error;
    if (apiError?.code) throw new ApiError(apiError.code, apiError.message, response.status);
    if (response.status === 404 && path.startsWith('/dev/')) {
      throw new ApiError('NOT_FOUND', 'Enable DEV_RECOGNITION=true in backend/.env for local testing.', 404);
    }
    // The Vite dev proxy answers 5xx with no envelope when the backend is down.
    if (response.status >= 500) {
      throw new ApiError('NETWORK_ERROR', 'Cannot reach the backend. Is it running?', response.status);
    }
    throw new ApiError('UNKNOWN', `Request failed (${response.status})`, response.status);
  }

  return json.data as T;
}

export function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  return request<T>('GET', path, undefined, signal);
}

export function apiPost<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  return request<T>('POST', path, body, signal);
}

export function apiPut<T>(path: string, body?: unknown): Promise<T> {
  return request<T>('PUT', path, body);
}

export function apiDelete<T>(path: string): Promise<T> {
  return request<T>('DELETE', path);
}
