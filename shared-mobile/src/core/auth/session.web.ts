const SESSION_KEY = 'orbyte.auth.session';
const ACCOUNTS_KEY = 'orbyte.auth.accounts.index';
const ACCOUNT_TOKEN_PREFIX = 'orbyte.auth.account.';
const DEVICE_KEY = 'orbyte.device.installation-id';

function createDeviceID(): string {
  const nativeID = globalThis.crypto?.randomUUID?.();
  if (nativeID) return nativeID;
  const bytes = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.map(value => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

let deviceID: string | null = null;
export async function getDeviceID(): Promise<string> {
  if (deviceID) return deviceID;
  const existing = storage()?.getItem(DEVICE_KEY);
  if (existing) return (deviceID = existing);
  deviceID = createDeviceID();
  storage()?.setItem(DEVICE_KEY, deviceID);
  return deviceID;
}

export type AuthSession = { token: string; userId?: string; issuedAt: number };
export type SavedAccount = { id: string; username: string; displayName: string; avatarURL?: string | null };

function storage(): Storage | null {
  return typeof window === 'undefined' ? null : window.localStorage;
}

export async function readSession(): Promise<AuthSession | null> {
  const value = storage()?.getItem(SESSION_KEY);
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as AuthSession;
    return parsed && typeof parsed.token === 'string' ? parsed : null;
  } catch {
    storage()?.removeItem(SESSION_KEY);
    return null;
  }
}

export async function writeSession(token: string, userId?: string): Promise<void> {
  storage()?.setItem(SESSION_KEY, JSON.stringify({ token, userId, issuedAt: Date.now() } satisfies AuthSession));
}

export async function clearSession(): Promise<void> { storage()?.removeItem(SESSION_KEY); }

export async function readSavedAccounts(): Promise<SavedAccount[]> {
  const value = storage()?.getItem(ACCOUNTS_KEY);
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as SavedAccount[];
    return Array.isArray(parsed) ? parsed.filter(account => account && typeof account.id === 'string') : [];
  } catch {
    storage()?.removeItem(ACCOUNTS_KEY);
    return [];
  }
}

export async function saveAccount(account: SavedAccount, token: string): Promise<SavedAccount[]> {
  storage()?.setItem(`${ACCOUNT_TOKEN_PREFIX}${account.id}`, token);
  const accounts = await readSavedAccounts();
  const next = [account, ...accounts.filter(item => item.id !== account.id)];
  storage()?.setItem(ACCOUNTS_KEY, JSON.stringify(next));
  return next;
}

export async function readAccountToken(id: string): Promise<string | null> {
  return storage()?.getItem(`${ACCOUNT_TOKEN_PREFIX}${id}`) ?? null;
}

export async function forgetAccount(id: string): Promise<SavedAccount[]> {
  storage()?.removeItem(`${ACCOUNT_TOKEN_PREFIX}${id}`);
  const next = (await readSavedAccounts()).filter(account => account.id !== id);
  storage()?.setItem(ACCOUNTS_KEY, JSON.stringify(next));
  return next;
}
