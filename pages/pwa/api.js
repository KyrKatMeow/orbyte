const ORIGIN = 'https://api.orbyte.fun';
const TOKEN = 'orbyte.pwa.session';

export const session = {
  get token() { return localStorage.getItem(TOKEN) || ''; },
  set token(value) { value ? localStorage.setItem(TOKEN, value) : localStorage.removeItem(TOKEN); },
  get device() {
    let id = localStorage.getItem('orbyte.pwa.device');
    if (!id) { id = crypto.randomUUID(); localStorage.setItem('orbyte.pwa.device', id); }
    return id;
  }
};

export async function request(path, { method = 'GET', body, signal } = {}) {
  const headers = new Headers({ Accept: 'application/json' });
  if (session.token) headers.set('Authorization', `Bearer ${session.token}`);
  if (body !== undefined && !(body instanceof FormData) && !(body instanceof Blob)) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(body);
  }
  const response = await fetch(ORIGIN + path, { method, headers, body, signal, cache: 'no-store', credentials: 'omit' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.message || data.error || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return data;
}

export function saveSession(result) {
  const token = result.token || result.session_token || result.access_token || result.auth_token;
  if (!token) throw new Error('The server did not return a session.');
  session.token = token;
}

