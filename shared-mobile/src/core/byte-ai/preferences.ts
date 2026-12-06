import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const ENABLED_KEY = 'orbyte.byteAI.workerEnabled';
const ACCOUNT_KEY = 'orbyte.byteAI.workerAccountID';
const DEVICE_KEY = 'orbyte.byteAI.workerDeviceID';
export type ByteAIWorkerPreference = { enabled: boolean; accountID: string | null };
type Listener = (preference: ByteAIWorkerPreference) => void;
const listeners = new Set<Listener>();
let current: ByteAIWorkerPreference = { enabled: false, accountID: null };

async function getValue(key: string) {
  try {
    return Platform.OS === 'web'
      ? (typeof localStorage === 'undefined' ? null : localStorage.getItem(key))
      : await SecureStore.getItemAsync(key);
  } catch { return null; }
}

async function setValue(key: string, value: string) {
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

export async function getByteAIWorkerPreference(): Promise<ByteAIWorkerPreference> {
  const [enabled, accountID] = await Promise.all([getValue(ENABLED_KEY), getValue(ACCOUNT_KEY)]);
  current = { enabled: enabled === 'true', accountID };
  return current;
}

export async function setByteAIWorkerPreference(accountID: string, enabled: boolean) {
  await Promise.all([setValue(ENABLED_KEY, String(enabled)), setValue(ACCOUNT_KEY, accountID)]);
  current = { enabled, accountID };
  listeners.forEach(listener => listener(current));
}

export function subscribeByteAIWorkerPreference(listener: Listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export async function getByteAIWorkerDeviceID() {
  let value = await getValue(DEVICE_KEY);
  if (!value) {
    value = `ios-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
    await setValue(DEVICE_KEY, value);
  }
  return value;
}
