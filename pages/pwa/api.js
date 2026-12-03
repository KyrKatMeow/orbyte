const isBetaHost = typeof location !== 'undefined' && (
  location.hostname.toLowerCase().startsWith('beta.') ||
  location.hostname.toLowerCase().endsWith('.orbytechat.pages.dev')
);
// Until the beta API has its own isolated database, Pages proxies beta requests
// to the supported API so preview hosts do not fail its browser CORS allowlist.
export const API_ORIGIN = isBetaHost ? location.origin : 'https://api.orbyte.fun';
const ORIGIN = API_ORIGIN;
const TOKEN = 'orbyte.pwa.session';
const inFlightGets = new Map();

export const session = {
  get token() { return localStorage.getItem(TOKEN) || ''; },
  set token(value) { value ? localStorage.setItem(TOKEN, value) : localStorage.removeItem(TOKEN); },
  get device() {
    let id = localStorage.getItem('orbyte.pwa.device');
    if (!id) { id = crypto.randomUUID(); localStorage.setItem('orbyte.pwa.device', id); }
    return id;
  }
};

export async function request(path, options = {}) {
  const method=options.method||'GET';
  // Several screens can ask for the same read while bootstrapping or rendering.
  // Share only the in-flight GET; never cache the response beyond that request.
  if(method==='GET'&&!options.signal){
    const key=`${session.token}\n${path}`;
    let pending=inFlightGets.get(key);
    if(!pending){pending=requestOnce(path,options);inFlightGets.set(key,pending);}
    try{
      const data=await pending;
      return typeof structuredClone==='function'?structuredClone(data):JSON.parse(JSON.stringify(data));
    }finally{if(inFlightGets.get(key)===pending)inFlightGets.delete(key);}
  }
  return requestOnce(path,options);
}

async function requestOnce(path, { method = 'GET', body, signal, timeoutMs } = {}) {
  const headers = new Headers({ Accept: 'application/json' });
  if (session.token) headers.set('Authorization', `Bearer ${session.token}`);
  if (body !== undefined && !(body instanceof FormData) && !(body instanceof Blob)) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(body);
  }
  const controller = new AbortController();
  const upload = body instanceof FormData || body instanceof Blob;
  const timeout = Number.isFinite(Number(timeoutMs)) ? Math.max(1000, Number(timeoutMs)) : (upload ? 90000 : 20000);
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeout);
  const abortFromCaller = () => controller.abort(signal?.reason);
  if (signal?.aborted) abortFromCaller();
  else signal?.addEventListener('abort', abortFromCaller, { once: true });
  try {
    const response = await fetch(ORIGIN + path, { method, headers, body, signal: controller.signal, cache: 'no-store', credentials: 'omit' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.message || data.error || `Request failed (${response.status})`);
      error.status = response.status;
      error.code = data.code || '';
      error.errorID = data.error_id || '';
      const retryHeader=Number(response.headers.get('Retry-After'));
      const retryBody=Number(data.retry_after||0);
      error.retryAfterSeconds = Number.isFinite(retryHeader)&&retryHeader>0?retryHeader:Number.isFinite(retryBody)&&retryBody>0?retryBody:0;
      throw error;
    }
    return data;
  } catch (error) {
    if (timedOut) {
      const timeoutError = new Error('Orbyte took too long to respond. Check your connection and try again.');
      timeoutError.name = 'TimeoutError';
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abortFromCaller);
  }
}

export function saveSession(result) {
  const token = result.token || result.session_token || result.access_token || result.auth_token;
  if (!token) throw new Error('The server did not return a session.');
  session.token = token;
}

