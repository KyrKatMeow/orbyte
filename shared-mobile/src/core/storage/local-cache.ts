import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Bootstrap, Message } from '../state/app-context';

const CACHE_VERSION = 1;
const shellKey = (userID: string) => `orbyte:v${CACHE_VERSION}:shell:${encodeURIComponent(userID)}`;
const conversationKey = (userID: string, kind: 'channel' | 'dm', id: string) =>
  `orbyte:v${CACHE_VERSION}:messages:${encodeURIComponent(userID)}:${kind}:${encodeURIComponent(id)}`;

export async function readShellCache(userID: string): Promise<Bootstrap | null> {
  try {
    const raw = await AsyncStorage.getItem(shellKey(userID));
    if (!raw) return null;
    const value = JSON.parse(raw) as { savedAt?: number; bootstrap?: Bootstrap };
    return value.bootstrap?.me?.id === userID ? value.bootstrap : null;
  } catch { return null; }
}

export async function saveShellCache(userID: string, bootstrap: Bootstrap): Promise<void> {
  if (!userID || bootstrap.me?.id !== userID) return;
  try { await AsyncStorage.setItem(shellKey(userID), JSON.stringify({ savedAt: Date.now(), bootstrap })); } catch { /* Local cache is an optimization, never a startup dependency. */ }
}

export async function readConversationCache(userID: string, kind: 'channel' | 'dm', id: string): Promise<{ messages: Message[]; hasMore: boolean } | null> {
  try {
    const raw = await AsyncStorage.getItem(conversationKey(userID, kind, id));
    if (!raw) return null;
    const value = JSON.parse(raw) as { messages?: Message[]; hasMore?: boolean };
    if (!Array.isArray(value.messages)) return null;
    return { messages: value.messages, hasMore: value.hasMore !== false };
  } catch { return null; }
}

export async function saveConversationCache(userID: string, kind: 'channel' | 'dm', id: string, messages: Message[], hasMore: boolean): Promise<void> {
  if (!userID || !id || !messages.length) return;
  // Keep the most recent page bounded so stale cache never grows without limit.
  try { await AsyncStorage.setItem(conversationKey(userID, kind, id), JSON.stringify({ savedAt: Date.now(), messages: messages.slice(-48), hasMore })); } catch { /* Keep network use working if storage is full or unavailable. */ }
}

export async function clearAccountCache(userID: string): Promise<void> {
  if (!userID) return;
  try {
    const prefix = `orbyte:v${CACHE_VERSION}:`;
    const keys = await AsyncStorage.getAllKeys();
    const accountPart = `:${encodeURIComponent(userID)}:`;
    await AsyncStorage.multiRemove(keys.filter(key => key === shellKey(userID) || (key.startsWith(`${prefix}messages:`) && key.includes(accountPart))));
  } catch { /* Clearing a best-effort local cache must not block logout. */ }
}
