import { beginOperationActivity, finishOperationActivity, getOperationActivity, isReconnecting, noteNetworkFailure, noteNetworkRecovery } from '../ui/operation-activity';

const betaWebHost = typeof window !== 'undefined' && (
  window.location.hostname.toLowerCase().startsWith('beta.') ||
  window.location.hostname.toLowerCase().endsWith('.orbytechat.pages.dev')
);
// Cloudflare Pages previews are static assets and do not proxy /api requests.
// Point beta browser builds at the beta API Worker directly; using the Pages
// origin made valid credentials hit a static 404/HTML response instead.
export const API_BASE_URL = betaWebHost
  ? 'https://beta.api.orbyte.fun'
  : (process.env.EXPO_PUBLIC_ORBYTE_API_URL || 'https://api.orbyte.fun');

/** Normalize Orbyte's mix of absolute CDN URLs and API-relative media paths. */
export function resolveMediaURL(value?: string | null): string | null {
  if (!value?.trim()) return null;
  const input = value.trim();
  if (/^(https?:|data:|file:|content:|blob:)/i.test(input)) return input;
  try { return new URL(input, API_BASE_URL || (typeof window !== 'undefined' ? window.location.origin : 'https://api.orbyte.fun')).toString(); } catch { return null; }
}

export type ApiMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly retryAfterSeconds?: number,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type RequestOptions = {
  method?: ApiMethod;
  token?: string | null;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  silentOperationActivity?: boolean;
};

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', token, body, headers = {}, signal, silentOperationActivity = false } = options;
  let response: Response;
  let managedMutationActivity = false;
  if (!silentOperationActivity && method !== 'GET' && getOperationActivity()?.phase !== 'working') {
    const lowerPath = path.toLowerCase();
    const messageSend = method === 'POST' && /message/.test(lowerPath);
    const label = messageSend ? 'Sending message' : /message/.test(lowerPath) ? 'Updating message' : /profile/.test(lowerPath) ? 'Saving profile' : /role|channel|server/.test(lowerPath) ? 'Saving server changes' : 'Saving changes';
    beginOperationActivity(label, messageSend ? 'paperplane.fill' : 'arrow.down.to.line');
    managedMutationActivity = true;
  }
  if (!silentOperationActivity && isReconnecting()) beginOperationActivity('Reconnecting', 'wifi.slash');
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      signal,
      headers: {
        Accept: 'application/json',
        ...(body === undefined || (typeof FormData !== 'undefined' && body instanceof FormData) || body instanceof Blob ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
        ...(body === undefined ? {} : { body: typeof FormData !== 'undefined' && body instanceof FormData ? body : body instanceof Blob ? body : JSON.stringify(body) }),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error;
    noteNetworkFailure();
    throw new ApiError('Could not connect to Orbyte. Check your connection and try again.', 0, 'NETWORK');
  }
  if (response.status >= 500) noteNetworkFailure();
  else noteNetworkRecovery();

  const raw = await response.text();
  let payload: unknown = null;
  if (raw) {
    try {
      payload = JSON.parse(raw);
    } catch {
      payload = raw;
    }
  }
  if (!response.ok) {
    const value = payload && typeof payload === 'object' ? payload as Record<string, unknown> : {};
    const retryHeader = Number(response.headers.get('Retry-After'));
    const retryBody = Number(value.retry_after ?? value.retryAfter ?? value.retry_after_seconds);
    const message = typeof value.error === 'string' ? value.error : typeof value.message === 'string' ? value.message : `Orbyte returned ${response.status}.`;
    const statusMessage = response.status === 401 && token ? 'Your session expired. Sign in again.'
      : response.status === 403 ? `Permission needed: ${message}`
      : response.status === 429 ? `${message}${Number.isFinite(retryHeader) && retryHeader > 0 ? ` Try again in ${formatRetry(retryHeader)}.` : Number.isFinite(retryBody) && retryBody > 0 ? ` Try again in ${formatRetry(retryBody)}.` : ''}`
      : response.status >= 500 ? 'Orbyte is having trouble right now. Try again shortly.'
      : message;
    throw new ApiError(
      statusMessage,
      response.status,
      typeof value.code === 'string' ? value.code : undefined,
      Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : Number.isFinite(retryBody) && retryBody > 0 ? retryBody : undefined,
      payload,
    );
  }
  if (managedMutationActivity) finishOperationActivity('Changes saved', 'checkmark');
  return payload as T;
}

function formatRetry(seconds: number) {
  const safe = Math.ceil(seconds);
  if (safe < 60) return `${safe} second${safe === 1 ? '' : 's'}`;
  const minutes = Math.ceil(safe / 60);
  return `${minutes} minute${minutes === 1 ? '' : 's'}`;
}

export const api = {
  get: <T>(path: string, token?: string | null, signal?: AbortSignal) => apiRequest<T>(path, { token, signal }),
  post: <T>(path: string, body?: unknown, token?: string | null, signal?: AbortSignal) => apiRequest<T>(path, { method: 'POST', body, token, signal }),
  put: <T>(path: string, body?: unknown, token?: string | null, signal?: AbortSignal) => apiRequest<T>(path, { method: 'PUT', body, token, signal }),
  patch: <T>(path: string, body?: unknown, token?: string | null, signal?: AbortSignal) => apiRequest<T>(path, { method: 'PATCH', body, token, signal }),
  delete: <T>(path: string, token?: string | null, body?: unknown, signal?: AbortSignal) => apiRequest<T>(path, { method: 'DELETE', token, body, signal }),
  uploadRaw: async <T>(path: string, uri: string, contentType: string, token: string, method: 'POST' | 'PUT' = 'POST') => {
    const response = await fetch(uri);
    if (!response.ok) throw new ApiError('Could not read the selected file.', response.status);
    return apiRequest<T>(path, { method, token, headers: { 'Content-Type': contentType }, body: await response.blob() });
  },
  uploadMessage: <T>(path: string, content: string, replyToID: string | undefined, files: { uri: string; name: string; type: string; file?: Blob }[], token: string) => {
    const form = new FormData();
    form.append('content', content);
    if (replyToID) form.append('reply_to_id', replyToID);
    for (const file of files) {
      if (file.file) form.append('files', file.file, file.name);
      else form.append('files', { uri: file.uri, name: file.name, type: file.type } as unknown as Blob);
    }
    return apiRequest<T>(path, { method: 'POST', token, body: form });
  },
  uploadSocial: async <T>(path: string, fields: Record<string, string>, file: { uri: string; name: string; type: string } | null, token: string) => {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.append(key, value);
    if (file) form.append('file', { uri: file.uri, name: file.name, type: file.type } as unknown as Blob);
    return apiRequest<T>(path, { method: 'POST', token, body: form });
  },
};
