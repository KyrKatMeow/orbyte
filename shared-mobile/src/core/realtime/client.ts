import { API_BASE_URL, api } from '../api/client';

export type RealtimeEvent = {
  type: string;
  kind?: 'dm' | 'channel' | string;
  target_id?: string;
  user_id?: string;
  status?: string;
  server_id?: string;
  scope?: string;
  reason?: string;
  expires_at?: number;
  message?: any;
};

type Listener = (event: RealtimeEvent) => void;
type StatusListener = (connected: boolean) => void;

const listeners = new Set<Listener>();
const statusListeners = new Set<StatusListener>();
let socket: WebSocket | null = null;
let currentToken: string | null = null;
let connected = false;
let generation = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let handshakeTimer: ReturnType<typeof setTimeout> | null = null;
let retryCount = 0;

export function subscribeRealtime(listener: Listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function subscribeRealtimeStatus(listener: StatusListener) {
  statusListeners.add(listener);
  listener(connected);
  return () => { statusListeners.delete(listener); };
}

export function isRealtimeConnected() { return connected; }

function setConnected(value: boolean) {
  if (connected === value) return;
  connected = value;
  statusListeners.forEach(listener => listener(value));
}

/** Connect using a short-lived server ticket; the account token is never put in the URL. */
export function connectRealtime(token: string) {
  if (currentToken === token && socket && socket.readyState <= WebSocket.OPEN) return () => undefined;
  disconnectRealtime();
  currentToken = token;
  const session = ++generation;
  retryCount = 0;
  void openSocket(session, token);
  return () => {
    if (generation === session && currentToken === token) disconnectRealtime();
  };
}

export function reconnectRealtimeIfNeeded() {
  if (!currentToken || (socket && socket.readyState <= WebSocket.OPEN)) return;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  if (handshakeTimer) clearTimeout(handshakeTimer);
  handshakeTimer = null;
  const token = currentToken;
  const session = ++generation;
  socket = null;
  void openSocket(session, token);
}

export function disconnectRealtime() {
  generation += 1;
  currentToken = null;
  retryCount = 0;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  setConnected(false);
  const active = socket;
  socket = null;
  if (active) {
    active.onopen = null;
    active.onmessage = null;
    active.onerror = null;
    active.onclose = null;
    try { active.close(1000, 'Session changed'); } catch { /* The socket may already be closed. */ }
  }
}

async function openSocket(session: number, token: string) {
  if (session !== generation || currentToken !== token) return;
  try {
    const ticketController = new AbortController();
    const ticketTimer = setTimeout(() => ticketController.abort(), 12_000);
    let ticketResponse: { ticket: string };
    try { ticketResponse = await api.post<{ ticket: string }>('/api/realtime/ticket', {}, token, ticketController.signal); }
    finally { clearTimeout(ticketTimer); }
    if (!ticketResponse.ticket || session !== generation || currentToken !== token) return;
    const endpoint = new URL('/api/realtime', API_BASE_URL);
    endpoint.protocol = endpoint.protocol === 'https:' ? 'wss:' : 'ws:';
    endpoint.searchParams.set('ticket', ticketResponse.ticket);
    const next = new WebSocket(endpoint.toString());
    socket = next;
    handshakeTimer = setTimeout(() => {
      if (next.readyState === WebSocket.CONNECTING) {
        try { next.close(4000, 'Connection timed out'); } catch { /* onclose owns reconnect. */ }
      }
    }, 12_000);
    next.onopen = () => { if (session === generation) { if (handshakeTimer) clearTimeout(handshakeTimer); handshakeTimer = null; retryCount = 0; setConnected(true); } };
    next.onmessage = message => {
      if (session !== generation || typeof message.data !== 'string') return;
      try {
        const event = JSON.parse(message.data) as RealtimeEvent;
        if (typeof event.type === 'string') listeners.forEach(listener => listener(event));
      } catch { /* Ignore non-JSON keepalives and malformed events. */ }
    };
    next.onerror = () => { try { next.close(); } catch { /* onclose owns reconnect. */ } };
    next.onclose = () => {
      if (handshakeTimer) clearTimeout(handshakeTimer);
      handshakeTimer = null;
      if (session !== generation || socket !== next) return;
      socket = null;
      setConnected(false);
      scheduleReconnect(session, token);
    };
  } catch {
    if (handshakeTimer) clearTimeout(handshakeTimer);
    if (session === generation && currentToken === token) { setConnected(false); scheduleReconnect(session, token); }
  }
}

function scheduleReconnect(session: number, token: string) {
  if (session !== generation || currentToken !== token || retryTimer) return;
  const delay = Math.min(30_000, 1_000 * (2 ** Math.min(retryCount, 5)));
  retryCount += 1;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void openSocket(session, token);
  }, delay);
}
