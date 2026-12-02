import * as SecureStore from 'expo-secure-store';

const SESSION_KEY = 'orbyte.auth.session';
const ACCOUNTS_KEY = 'orbyte.auth.accounts.index';
const ACCOUNT_TOKEN_PREFIX = 'orbyte.auth.account.';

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
  const value = await SecureStore.getItemAsync(SESSION_KEY);
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as AuthSession;
    return parsed && typeof parsed.token === 'string' ? parsed : null;
  } catch {
    await SecureStore.deleteItemAsync(SESSION_KEY);
    return null;
  }
}

export async function writeSession(token: string, userId?: string): Promise<void> {
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify({ token, userId, issuedAt: Date.now() } satisfies AuthSession));
}

export async function clearSession(): Promise<void> {
  await SecureStore.deleteItemAsync(SESSION_KEY);
}

export async function readSavedAccounts(): Promise<SavedAccount[]> {
  const value = await SecureStore.getItemAsync(ACCOUNTS_KEY);
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as SavedAccount[];
    return Array.isArray(parsed) ? parsed.filter(account => account && typeof account.id === 'string') : [];
  } catch {
    await SecureStore.deleteItemAsync(ACCOUNTS_KEY);
    return [];
  }
}

export async function saveAccount(account: SavedAccount, token: string): Promise<SavedAccount[]> {
  await SecureStore.setItemAsync(`${ACCOUNT_TOKEN_PREFIX}${account.id}`, token);
  const accounts = await readSavedAccounts();
  const next = [account, ...accounts.filter(item => item.id !== account.id)];
  await SecureStore.setItemAsync(ACCOUNTS_KEY, JSON.stringify(next));
  return next;
}

export async function readAccountToken(id: string): Promise<string | null> {
  return SecureStore.getItemAsync(`${ACCOUNT_TOKEN_PREFIX}${id}`);
}

export async function forgetAccount(id: string): Promise<SavedAccount[]> {
  await SecureStore.deleteItemAsync(`${ACCOUNT_TOKEN_PREFIX}${id}`);
  const next = (await readSavedAccounts()).filter(account => account.id !== id);
  await SecureStore.setItemAsync(ACCOUNTS_KEY, JSON.stringify(next));
  return next;
}
