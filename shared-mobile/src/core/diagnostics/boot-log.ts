import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const ENABLED_KEY = 'orbyte.native.verboseBoot';
const LOG_KEY = 'orbyte.startup.log.v1';
const MAX_LINES = 250;
type Entry = { at: number; level: 'INFO' | 'WARN' | 'ERROR'; message: string };
let enabled = false;
let entries: Entry[] = [];
let initialized = false;
const listeners = new Set<() => void>();

async function get(key: string): Promise<string | null> {
  if (Platform.OS === 'web') return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  return SecureStore.getItemAsync(key);
}
async function set(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') { if (typeof localStorage !== 'undefined') localStorage.setItem(key, value); return; }
  await SecureStore.setItemAsync(key, value);
}
function notify() { for (const listener of listeners) listener(); }

export async function initializeBootLog(): Promise<boolean> {
  if (initialized) return enabled;
  try {
    enabled = (await get(ENABLED_KEY)) === 'true';
    const saved = await get(LOG_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) entries = parsed.filter((entry): entry is Entry => entry && typeof entry.at === 'number' && typeof entry.message === 'string').slice(-MAX_LINES);
    }
  } catch { /* Diagnostics should never block app startup. */ }
  initialized = true;
  notify();
  return enabled;
}

export async function setVerboseBoot(value: boolean): Promise<void> {
  enabled = value;
  initialized = true;
  try { await set(ENABLED_KEY, String(value)); } catch { /* A storage restriction should not block the setting UI. */ }
  if (value) appendBootLog('Verbose startup logging enabled');
  notify();
}

export function isVerboseBootEnabled(): boolean { return enabled; }
export function getBootLog(): Entry[] { return [...entries]; }
export function subscribeBootLog(listener: () => void): () => void { listeners.add(listener); return () => listeners.delete(listener); }

export function appendBootLog(message: string, level: Entry['level'] = 'INFO'): void {
  if (!enabled) return;
  entries = [...entries, { at: Date.now(), level, message: message.replace(/[\r\n]+/g, ' ').slice(0, 500) }].slice(-MAX_LINES);
  notify();
  void set(LOG_KEY, JSON.stringify(entries)).catch(() => undefined);
}

export function clearBootLog(): void {
  entries = [];
  appendBootLog('Startup log cleared from Developer & Debugging');
  notify();
}
