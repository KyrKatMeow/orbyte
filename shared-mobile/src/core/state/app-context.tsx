/* eslint-disable react-hooks/set-state-in-effect */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { api, ApiError } from '../api/client';
import { clearSession, forgetAccount as forgetStoredAccount, getDeviceID, readAccountToken, readSavedAccounts, SavedAccount, saveAccount, readSession, writeSession } from '../auth/session';
import { beginOperationActivity, finishOperationActivity } from '../ui/operation-activity';
import { appendBootLog, initializeBootLog } from '../diagnostics/boot-log';
import { connectRealtime, reconnectRealtimeIfNeeded, subscribeRealtime } from '../realtime/client';

export type User = {
  id: string; user_id?: string; username: string; display_name?: string; avatar_url?: string | null;
  banner_url?: string | null; banner_color_1?: string | null; banner_color_2?: string | null;
  profile_gradient_angle?: number; profile_theme_enabled?: boolean; username_migrated?: boolean; previous_username_tag?: string | null;
  bio?: string | null; about?: string | null; status_text?: string | null; online?: boolean; presence_status?: string;
  last_seen_at?: number | null; badges?: string[]; role?: string;
  friendship_id?: string;
};
export type Server = { id: string; name: string; icon_url?: string | null; banner_url?: string | null; description?: string | null; member_count?: number; unread_count?: number; owner_id?: string; notification_level?: string };
export type Channel = { id: string; server_id: string; name: string; type?: string; category_id?: string | null; has_unread?: boolean; mention_count?: number };
export type DMParticipant = { user_id: string; username: string; display_name: string; avatar_url?: string | null; discriminator?: string; is_ai?: boolean };
export type DM = { id: string; display_name?: string; username?: string; avatar_url?: string; unread_count?: number; updated_at?: number; last_message?: string; is_saved_messages?: boolean; is_group?: boolean; kind?: string; name?: string | null; owner_id?: string | null; member_count?: number; participants?: DMParticipant[] };
export type MessageRequest = { id: string; user_id?: string; user?: User; display_name?: string; username?: string; avatar_url?: string; last_message?: string; message_count?: number; unread_count?: number; created_at?: number };
export type OAuthDevicePermission = { scope: string; label: string; description: string; risk: string };
export type OAuthDeviceRequest = { user_code: string; created_at: number; expires_at: number; app: { id: string; name: string; description?: string | null }; permissions: OAuthDevicePermission[]; id: string };
export type MessagePollOption = { id: string; label: string; votes: number; mine: boolean | number };
export type MessagePoll = { id: string; question: string; multiple: boolean | number; options: MessagePollOption[] };
export type Message = { id: string; content: string; created_at?: number; edited_at?: number; user?: User; user_id?: string; username?: string; display_name?: string; avatar_url?: string; reply_to_id?: string; reply?: { id: string; content: string; display_name?: string } | null; thread_id?: string; thread_count?: number; attachments?: Attachment[]; reactions?: { emoji: string; count: number; me?: boolean; user_ids?: string[] }[]; poll?: MessagePoll };
export type Attachment = { id?: string; url: string; name?: string; file_name?: string; content_type?: string; size?: number; file_size?: number; width?: number; height?: number };
function sameOAuthRequests(left: OAuthDeviceRequest[], right: OAuthDeviceRequest[]) {
  return left.length === right.length && left.every((request, index) => {
    const next = right[index];
    return request.id === next.id && request.user_code === next.user_code && request.created_at === next.created_at &&
      request.expires_at === next.expires_at && request.app.id === next.app.id && request.app.name === next.app.name &&
      request.app.description === next.app.description && JSON.stringify(request.permissions) === JSON.stringify(next.permissions);
  });
}
export type Bootstrap = {
  me?: User; servers: Server[]; channels: Channel[]; categories: any[];
  dms: DM[]; friends: User[]; friend_requests: User[]; sent_friend_requests: User[];
  message_requests?: MessageRequest[]; restricted?: boolean; restriction?: any; safety?: any;
};
type AuthMode = 'login' | 'signup';
type PendingAuth = { mode: AuthMode; identity: string; password: string; username?: string; displayName?: string; birthDate?: string };
type CaptchaState = { challenge_id: string; action?: string; prompt?: string; terms_version?: string; guidelines_version?: string; choices: { value: string; accessibility_label?: string }[] };
type Store = {
  ready: boolean; token: string | null; me: User | null; bootstrap: Bootstrap | null;
  savedAccounts: SavedAccount[];
  messageRequests: MessageRequest[];
  pendingOAuthDeviceRequests: OAuthDeviceRequest[];
  activeOAuthDeviceRequest: OAuthDeviceRequest | null;
  pendingAuth: PendingAuth | null; captcha: CaptchaState | null; mfa: any | null; error: string | null;
  restore: () => Promise<void>; beginAuth: (input: PendingAuth) => Promise<void>;
  answerCaptcha: (choice: string) => Promise<void>; refreshCaptcha: () => Promise<void>; cancelAuth: () => void; verifyMfa: (code: string) => Promise<void>;
  refresh: () => Promise<void>; logout: () => Promise<void>;
  markDMRead: (id: string) => Promise<void>;
  setActiveDM: (id: string | null) => void;
  addAccount: () => Promise<void>; switchAccount: (id: string) => Promise<void>; forgetAccount: (id: string) => Promise<void>;
  answerOAuthDeviceRequest: (request: OAuthDeviceRequest, approve: boolean) => Promise<{ status: 'approved' | 'denied' | 'expired' | 'failed'; message?: string }>;
  dismissExpiredOAuthDeviceRequest: (request: OAuthDeviceRequest) => void;
  reportError: (error: unknown) => void; clearError: () => void;
};
const StoreContext = createContext<Store | null>(null);
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Please try again.';

export function AppProvider({ children }: React.PropsWithChildren) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [me, setMe] = useState<User | null>(null);
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>([]);
  const [messageRequests, setMessageRequests] = useState<MessageRequest[]>([]);
  const [pendingOAuthDeviceRequests, setPendingOAuthDeviceRequests] = useState<OAuthDeviceRequest[]>([]);
  const [activeOAuthDeviceRequest, setActiveOAuthDeviceRequest] = useState<OAuthDeviceRequest | null>(null);
  const [pendingAuth, setPendingAuth] = useState<PendingAuth | null>(null);
  const [captcha, setCaptcha] = useState<CaptchaState | null>(null);
  const [mfa, setMfa] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeDMID, setActiveDMID] = useState<string | null>(null);
  const seenDMMessageIDs = useRef(new Set<string>());
  const resolvedOAuthCodes = useRef(new Set<string>());
  const oauthRevision = useRef(0);

  const loadBootstrap = useCallback(async (sessionToken: string) => {
    appendBootLog('Loading account and app data');
    let result: Bootstrap | null = null;
    const retryDelays = [0, 1000, 2500, 5000];
    let lastRetryAfter = 0;
    for (let attempt = 0; attempt < retryDelays.length; attempt++) {
      if (attempt) await new Promise(resolve => setTimeout(resolve, Math.max(retryDelays[attempt], Math.min(10000, lastRetryAfter * 1000))));
      try {
        try { result = await api.get<Bootstrap>('/api/bootstrap/core', sessionToken); }
        catch (err) {
          if (err instanceof ApiError && err.status === 404) { appendBootLog('Core bootstrap unavailable; using compatibility endpoint', 'WARN'); result = await api.get<Bootstrap>('/api/bootstrap', sessionToken); }
          else throw err;
        }
        break;
      } catch (err) {
        const status = err instanceof ApiError ? err.status : 0;
        lastRetryAfter = err instanceof ApiError ? Math.max(0, err.retryAfterSeconds || 0) : 0;
        const transient = status === 0 || status === 408 || status === 425 || status === 429 || status >= 500;
        if (!transient || attempt === retryDelays.length - 1) { appendBootLog(`Bootstrap failed${status ? ` (HTTP ${status})` : ''}`, 'ERROR'); throw err; }
        appendBootLog(`Temporary bootstrap failure${status ? ` (HTTP ${status})` : ''}; retry ${attempt + 1} of ${retryDelays.length - 1}`, 'WARN');
      }
    }
    if (!result?.me) throw new Error('Orbyte returned an account response this app cannot read.');
    await writeSession(sessionToken, result.me.id);
    const nextAccounts = await saveAccount({ id: result.me.id, username: result.me.username, displayName: result.me.display_name || result.me.username, avatarURL: result.me.avatar_url }, sessionToken);
    setSavedAccounts(nextAccounts);
    setToken(sessionToken); setMe(result.me); setBootstrap(result);
    setMessageRequests(result.message_requests || []);
    appendBootLog(`Account data ready: ${result.servers.length} servers, ${result.dms.length} conversations`);
    return result;
  }, []);

  const restore = useCallback(async () => {
    let storedToken: string | null = null;
    try {
      await initializeBootLog();
      appendBootLog('Orbyte startup started');
      appendBootLog('Reading saved sign-in session');
      const stored = await readSession();
      setSavedAccounts(await readSavedAccounts());
      storedToken = stored?.token ?? null;
      if (stored?.token) await loadBootstrap(stored.token);
      else appendBootLog('No saved session; opening sign-in');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) { appendBootLog('Saved session was rejected (HTTP 401)', 'WARN'); await clearSession(); setToken(null); setMe(null); setBootstrap(null); }
      else if (storedToken) { appendBootLog(`Startup failed${err instanceof ApiError ? ` (HTTP ${err.status})` : ''}`, 'ERROR'); setToken(storedToken); setError(errorText(err)); }
    }
    finally { appendBootLog('Startup complete'); setReady(true); }
  }, [loadBootstrap]);

  const beginAuth = useCallback(async (input: PendingAuth) => {
    setError(null); setPendingAuth(input); setMfa(null); setCaptcha(null);
    try { setCaptcha(await api.get<CaptchaState>(`/api/captcha/challenge?action=${input.mode}`)); }
    catch (err) { setError(errorText(err)); throw err; }
  }, []);

  const refreshCaptcha = useCallback(async () => {
    if (!pendingAuth) return;
    setError(null);
    try { setCaptcha(await api.get<CaptchaState>(`/api/captcha/challenge?action=${pendingAuth.mode}`)); }
    catch (err) { setError(errorText(err)); }
  }, [pendingAuth]);

  const cancelAuth = useCallback(() => { setPendingAuth(null); setCaptcha(null); setMfa(null); setError(null); }, []);

  const answerCaptcha = useCallback(async (choice: string) => {
    if (!pendingAuth || !captcha) return;
    setError(null);
    let authStarted = false;
    try {
      const verification = await api.post<{ token: string }>('/api/captcha/verify', { challenge_id: captcha.challenge_id, choice });
      const deviceID = await getDeviceID();
      const body = pendingAuth.mode === 'signup'
        ? { username: pendingAuth.username, display_name: pendingAuth.displayName || pendingAuth.username, password: pendingAuth.password, birth_date: pendingAuth.birthDate, accept_terms: true, terms_version: captcha.terms_version || '2026-11-07-r6', guidelines_version: captcha.guidelines_version || '2026-09-25-r2', captcha_token: verification.token }
        : { identity: pendingAuth.identity, password: pendingAuth.password, device_id: deviceID, captcha_token: verification.token };
      beginOperationActivity(pendingAuth.mode === 'signup' ? 'Creating account' : 'Logging in', pendingAuth.mode === 'signup' ? 'person.badge.plus' : 'faceid'); authStarted = true;
      const result = await api.post<any>(pendingAuth.mode === 'signup' ? '/api/auth/signup' : '/api/auth/login', body);
      if (result.two_factor_required) { setMfa(result); setCaptcha(null); finishOperationActivity('Verify your login', 'lock.shield'); authStarted = false; return; }
      if (result.parent_approval_required) { setError('Parent or guardian approval is required.'); finishOperationActivity('Approval required', 'lock.shield'); authStarted = false; return; }
      const sessionToken = result.token || result.session_token || result.access_token || result.auth_token;
      if (!sessionToken) throw new Error('The server did not return a login session.');
      await loadBootstrap(sessionToken);
      finishOperationActivity(pendingAuth.mode === 'signup' ? 'Welcome to Orbyte' : 'Welcome back', 'checkmark'); authStarted = false;
      setCaptcha(null); setPendingAuth(null);
    } catch (err) {
      if (authStarted) finishOperationActivity('Sign-in failed', 'exclamationmark');
      setError(errorText(err));
      if (err instanceof ApiError && err.status === 410) {
        try { setCaptcha(await api.get<CaptchaState>(`/api/captcha/challenge?action=${pendingAuth.mode}`)); setError('That check expired. A new check is ready.'); }
        catch (refreshError) { setError(errorText(refreshError)); }
      }
    }
  }, [captcha, loadBootstrap, pendingAuth]);

  const verifyMfa = useCallback(async (code: string) => {
    if (!mfa?.challenge_id) return;
    setError(null);
    try {
      const result = await api.post<any>('/api/auth/2fa/verify', { challenge_id: mfa.challenge_id, code, device_id: await getDeviceID() });
      const sessionToken = result.token || result.session_token || result.access_token || result.auth_token;
      if (!sessionToken) throw new Error('The server did not return a login session.');
      await loadBootstrap(sessionToken); setMfa(null); setPendingAuth(null);
    } catch (err) { setError(errorText(err)); }
  }, [loadBootstrap, mfa]);

  const refresh = useCallback(async () => { if (token) await loadBootstrap(token); }, [loadBootstrap, token]);
  const markDMRead = useCallback(async (id: string) => {
    if (!token || !id) return;
    await api.post(`/api/dms/${encodeURIComponent(id)}/read`, {}, token);
    setBootstrap(previous => {
      if (!previous) return previous;
      const current = previous.dms.find(dm => dm.id === id);
      if (!current || !current.unread_count) return previous;
      return { ...previous, dms: previous.dms.map(dm => dm.id === id ? { ...dm, unread_count: 0 } : dm) };
    });
  }, [token]);
  const setActiveDM = useCallback((id: string | null) => setActiveDMID(id), []);
  const logout = useCallback(async () => {
    try { if (token) await api.post('/api/auth/logout', {}, token); }
    finally {
      if (me?.id) setSavedAccounts(await forgetStoredAccount(me.id));
      await clearSession(); setToken(null); setMe(null); setBootstrap(null); setMessageRequests([]); setPendingAuth(null); setCaptcha(null); setMfa(null); setError(null);
    }
  }, [me?.id, token]);
  const addAccount = useCallback(async () => {
    if (token) { try { await api.post('/api/auth/logout', {}, token); } catch { /* Keep local account switching available if logout cannot reach the server. */ } }
    await clearSession(); setToken(null); setMe(null); setBootstrap(null); setMessageRequests([]); setPendingAuth(null); setCaptcha(null); setMfa(null); setError(null);
  }, [token]);
  const switchAccount = useCallback(async (id: string) => {
    if (id === me?.id) return;
    setError(null);
    try {
      const accountToken = await readAccountToken(id);
      if (!accountToken) throw new Error('This saved session is unavailable. Sign in to that account again.');
      await loadBootstrap(accountToken);
      await writeSession(accountToken, id);
    } catch (err) {
      setError(errorText(err));
    }
  }, [loadBootstrap, me?.id]);
  const forgetAccount = useCallback(async (id: string) => {
    if (id === me?.id) return;
    setSavedAccounts(await forgetStoredAccount(id));
  }, [me?.id]);
  const answerOAuthDeviceRequest = useCallback(async (request: OAuthDeviceRequest, approve: boolean) => {
    if (!token) return { status: 'failed' as const, message: 'Sign in to approve this app.' };
    const code = request.user_code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    try {
      const result = await api.post<{ status: string }>('/api/oauth2/device/authorize', { user_code: code, approve }, token);
      resolvedOAuthCodes.current.add(code);
      setPendingOAuthDeviceRequests(previous => previous.filter(item => item.user_code !== code));
      setActiveOAuthDeviceRequest(previous => previous?.user_code === code ? null : previous);
      return { status: result.status === 'approved' ? 'approved' as const : 'denied' as const };
    } catch (cause) {
      if (cause instanceof ApiError && [400, 409, 410].includes(cause.status)) {
        resolvedOAuthCodes.current.add(code);
        setPendingOAuthDeviceRequests(previous => previous.filter(item => item.user_code !== code));
        setActiveOAuthDeviceRequest(previous => previous?.user_code === code ? null : previous);
        return { status: 'expired' as const };
      }
      return { status: 'failed' as const, message: errorText(cause) };
    }
  }, [token]);
  const dismissExpiredOAuthDeviceRequest = useCallback((request: OAuthDeviceRequest) => {
    if (request.expires_at > Date.now()) return;
    setPendingOAuthDeviceRequests(previous => previous.filter(item => item.id !== request.id));
    setActiveOAuthDeviceRequest(previous => previous?.id === request.id ? null : previous);
  }, []);
  const value = useMemo<Store>(() => ({ ready, token, me, bootstrap, savedAccounts, messageRequests, pendingOAuthDeviceRequests, activeOAuthDeviceRequest, pendingAuth, captcha, mfa, error,
    restore, beginAuth, answerCaptcha, refreshCaptcha, cancelAuth, verifyMfa, refresh, logout, markDMRead, setActiveDM,
    addAccount, switchAccount, forgetAccount,
    answerOAuthDeviceRequest, dismissExpiredOAuthDeviceRequest,
    reportError: (err) => setError(errorText(err)), clearError: () => setError(null),
  }), [ready, token, me, bootstrap, savedAccounts, messageRequests, pendingOAuthDeviceRequests, activeOAuthDeviceRequest, pendingAuth, captcha, mfa, error, restore, beginAuth, answerCaptcha, refreshCaptcha, cancelAuth, verifyMfa, refresh, logout, markDMRead, setActiveDM, addAccount, switchAccount, forgetAccount, answerOAuthDeviceRequest, dismissExpiredOAuthDeviceRequest]);
  useEffect(() => { void restore(); }, [restore]);
  useEffect(() => {
    if (!token) return;
    return connectRealtime(token);
  }, [token]);
  useEffect(() => subscribeRealtime(event => {
    if (event.type === 'presence.updated' && event.user_id && event.status) {
      setBootstrap(previous => {
        if (!previous) return previous;
        let changed = false;
        const friends = previous.friends.map(friend => {
          if (friend.id !== event.user_id || (friend.presence_status || '') === event.status) return friend;
          changed = true;
          return { ...friend, online: event.status !== 'offline', presence_status: event.status };
        });
        return changed ? { ...previous, friends } : previous;
      });
      return;
    }
    if (event.type !== 'message.created' || event.kind !== 'dm' || !event.target_id || !event.message) return;
    const message = event.message as Message;
    if (message.id && seenDMMessageIDs.current.has(message.id)) return;
    if (message.id) {
      seenDMMessageIDs.current.add(message.id);
      if (seenDMMessageIDs.current.size > 1000) {
        const oldest = seenDMMessageIDs.current.values().next().value;
        if (oldest) seenDMMessageIDs.current.delete(oldest);
      }
    }
    const preview = String(message.content || '').trim() || (message.attachments?.length ? 'Sent an attachment' : 'New message');
    const timestamp = Number(message.created_at || Date.now());
    const authorID = message.user_id || message.user?.id;
    const incoming = Boolean(me?.id && authorID && authorID !== me.id);
    setBootstrap(previous => {
      if (!previous) return previous;
      const index = previous.dms.findIndex(dm => dm.id === event.target_id);
      if (index < 0) return previous;
      const current = previous.dms[index];
      if (Number(current.updated_at || 0) >= timestamp && current.last_message === preview && (!incoming || activeDMID === event.target_id)) return previous;
      const dms = previous.dms.slice();
      dms[index] = { ...current, last_message: preview, updated_at: timestamp, unread_count: incoming && activeDMID !== event.target_id ? (current.unread_count || 0) + 1 : current.unread_count };
      dms.sort((left, right) => Number(right.updated_at || 0) - Number(left.updated_at || 0));
      return { ...previous, dms };
    });
  }), [activeDMID, me?.id]);
  useEffect(() => {
    if (!token) {
      oauthRevision.current += 1; resolvedOAuthCodes.current.clear();
      setPendingOAuthDeviceRequests([]); setActiveOAuthDeviceRequest(null);
      return;
    }
    const revision = ++oauthRevision.current;
    let active = true;
    let busy = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async () => {
      if (!active || busy || AppState.currentState !== 'active' || (Platform.OS === 'web' && document.visibilityState === 'hidden')) return;
      busy = true;
      try {
        const response = await api.get<{ requests?: OAuthDeviceRequest[] }>('/api/oauth2/device/pending', token);
        if (!active || revision !== oauthRevision.current) return;
        const now = Date.now();
        const requests = (response.requests || []).map(request => ({ ...request, id: request.user_code })).filter(request => request.expires_at > now && !resolvedOAuthCodes.current.has(request.user_code));
        setPendingOAuthDeviceRequests(previous => sameOAuthRequests(previous, requests) ? previous : requests);
        setActiveOAuthDeviceRequest(previous => {
          if (!previous) return requests[0] || null;
          const current = requests.find(request => request.id === previous.id);
          if (!current) return requests[0] || null;
          return sameOAuthRequests([previous], [current]) ? previous : current;
        });
      } catch (cause) {
        if (active && revision === oauthRevision.current && cause instanceof ApiError && cause.status === 401) {
          setPendingOAuthDeviceRequests([]); setActiveOAuthDeviceRequest(null);
        }
      } finally {
        busy = false;
        // OAuth approval is a background notification. Polling every six
        // seconds made every signed-in beta tab issue another API/DB read even
        // when no approval was pending. Keep the prompt responsive while
        // reducing the idle request rate.
        const foreground = AppState.currentState === 'active' && (Platform.OS !== 'web' || document.visibilityState === 'visible');
        if (active && revision === oauthRevision.current && foreground) timer = setTimeout(() => { void poll(); }, 15000);
      }
    };
    void poll();
    const appStateSubscription = AppState.addEventListener('change', state => {
      if (state === 'active' && active && revision === oauthRevision.current) {
        if (timer) clearTimeout(timer);
        timer = null;
        void poll();
      }
    });
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible' || !active || revision !== oauthRevision.current) return;
      if (timer) clearTimeout(timer);
      timer = null;
      void poll();
    };
    if (Platform.OS === 'web') document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      appStateSubscription.remove();
      if (Platform.OS === 'web') document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [token]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') reconnectRealtimeIfNeeded();
    });
    return () => subscription.remove();
  }, []);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useApp() {
  const value = useContext(StoreContext);
  if (!value) throw new Error('useApp must be used inside AppProvider');
  return value;
}
