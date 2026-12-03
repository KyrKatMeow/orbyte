/* eslint-disable react-hooks/set-state-in-effect */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../api/client';
import { clearSession, forgetAccount as forgetStoredAccount, getDeviceID, readAccountToken, readSavedAccounts, SavedAccount, saveAccount, readSession, writeSession } from '../auth/session';
import { beginOperationActivity, finishOperationActivity } from '../ui/operation-activity';
import { appendBootLog, initializeBootLog } from '../diagnostics/boot-log';

export type User = {
  id: string; username: string; display_name?: string; avatar_url?: string | null;
  banner_url?: string | null; banner_color_1?: string | null; banner_color_2?: string | null;
  profile_gradient_angle?: number; profile_theme_enabled?: boolean; username_migrated?: boolean; previous_username_tag?: string | null;
  bio?: string | null; about?: string | null; status_text?: string | null; online?: boolean; presence_status?: string;
  last_seen_at?: number | null; badges?: string[]; role?: string;
  friendship_id?: string;
};
export type Server = { id: string; name: string; icon_url?: string | null; banner_url?: string | null; description?: string | null; member_count?: number; unread_count?: number; owner_id?: string; notification_level?: string };
export type Channel = { id: string; server_id: string; name: string; type?: string; category_id?: string | null; has_unread?: boolean; mention_count?: number };
export type DM = { id: string; display_name?: string; username?: string; avatar_url?: string; unread_count?: number; updated_at?: number; last_message?: string; is_saved_messages?: boolean };
export type MessageRequest = { id: string; user?: User; display_name?: string; username?: string; avatar_url?: string; last_message?: string; created_at?: number };
export type Message = { id: string; content: string; created_at?: number; edited_at?: number; user?: User; user_id?: string; reply_to_id?: string; attachments?: Attachment[]; reactions?: { emoji: string; count: number; me?: boolean }[] };
export type Attachment = { id?: string; url: string; name?: string; content_type?: string; size?: number; width?: number; height?: number };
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
  pendingAuth: PendingAuth | null; captcha: CaptchaState | null; mfa: any | null; error: string | null;
  restore: () => Promise<void>; beginAuth: (input: PendingAuth) => Promise<void>;
  answerCaptcha: (choice: string) => Promise<void>; refreshCaptcha: () => Promise<void>; cancelAuth: () => void; verifyMfa: (code: string) => Promise<void>;
  refresh: () => Promise<void>; logout: () => Promise<void>;
  addAccount: () => Promise<void>; switchAccount: (id: string) => Promise<void>; forgetAccount: (id: string) => Promise<void>;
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
  const [pendingAuth, setPendingAuth] = useState<PendingAuth | null>(null);
  const [captcha, setCaptcha] = useState<CaptchaState | null>(null);
  const [mfa, setMfa] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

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
  const value = useMemo<Store>(() => ({ ready, token, me, bootstrap, savedAccounts, messageRequests, pendingAuth, captcha, mfa, error,
    restore, beginAuth, answerCaptcha, refreshCaptcha, cancelAuth, verifyMfa, refresh, logout,
    addAccount, switchAccount, forgetAccount,
    reportError: (err) => setError(errorText(err)), clearError: () => setError(null),
  }), [ready, token, me, bootstrap, savedAccounts, messageRequests, pendingAuth, captcha, mfa, error, restore, beginAuth, answerCaptcha, refreshCaptcha, cancelAuth, verifyMfa, refresh, logout, addAccount, switchAccount, forgetAccount]);
  useEffect(() => { void restore(); }, [restore]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useApp() {
  const value = useContext(StoreContext);
  if (!value) throw new Error('useApp must be used inside AppProvider');
  return value;
}
