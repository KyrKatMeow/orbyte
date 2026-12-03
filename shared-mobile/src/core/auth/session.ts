import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const SESSION_KEY = 'orbyte.auth.session';
const ACCOUNTS_KEY = 'orbyte.auth.accounts.index';
const ACCOUNT_TOKEN_PREFIX = 'orbyte.auth.account.';
const DEVICE_KEY = 'orbyte.device.installation-id';

let deviceIDPromise: Promise<string> | null = null;

function createDeviceID(): string {
  const nativeID = globalThis.crypto?.randomUUID?.();
  if (nativeID) return nativeID;
  const bytes = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.map(value => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** A stable, per-installation identifier used by sign-in and security APIs. */
export async function getDeviceID(): Promise<string> {
  if (!deviceIDPromise) {
    deviceIDPromise = (async () => {
      try {
        const existing = await getItem(DEVICE_KEY);
        if (existing) return existing;
        const created = createDeviceID();
        await setItem(DEVICE_KEY, created);
        return created;
      } catch {
        // Sign-in should remain available if secure storage is temporarily unavailable.
        return createDeviceID();
      }
    })();
  }
  return deviceIDPromise;
}

/** SecureStore is native-only. The web client uses the browser's origin-scoped storage. */
async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(key);
  }
  return SecureStore.getItemAsync(key);
}

async function setItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.localStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function deleteItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.localStorage.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export type AuthSession = {
  token: string;
  userId?: string;
  issuedAt: number;
};

export type SavedAccount = {
  id: string;
  username: string;
  displayName: string;
  avatarURL?: string | null;
};

export async function readSession(): Promise<AuthSession | null> {
  const value = await getItem(SESSION_KEY);
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as AuthSession;
    return parsed && typeof parsed.token === 'string' ? parsed : null;
  } catch {
    await deleteItem(SESSION_KEY);
    return null;
  }
}

export async function writeSession(token: string, userId?: string): Promise<void> {
  await setItem(SESSION_KEY, JSON.stringify({ token, userId, issuedAt: Date.now() } satisfies AuthSession));
}

export async function clearSession(): Promise<void> {
  await deleteItem(SESSION_KEY);
}

export async function readSavedAccounts(): Promise<SavedAccount[]> {
  const value = await getItem(ACCOUNTS_KEY);
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as SavedAccount[];
    return Array.isArray(parsed) ? parsed.filter(account => account && typeof account.id === 'string') : [];
  } catch {
    await deleteItem(ACCOUNTS_KEY);
    return [];
  }
}

export async function saveAccount(account: SavedAccount, token: string): Promise<SavedAccount[]> {
  await setItem(`${ACCOUNT_TOKEN_PREFIX}${account.id}`, token);
  const accounts = await readSavedAccounts();
  const next = [account, ...accounts.filter(item => item.id !== account.id)];
  await setItem(ACCOUNTS_KEY, JSON.stringify(next));
  return next;
}

export async function readAccountToken(id: string): Promise<string | null> {
  return getItem(`${ACCOUNT_TOKEN_PREFIX}${id}`);
}

export async function forgetAccount(id: string): Promise<SavedAccount[]> {
  await deleteItem(`${ACCOUNT_TOKEN_PREFIX}${id}`);
  const next = (await readSavedAccounts()).filter(account => account.id !== id);
  await setItem(ACCOUNTS_KEY, JSON.stringify(next));
  return next;
}
