import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const INDEX_KEY = 'orbyte.support.guest.index';
const receiptKey = (id: string) => `orbyte.support.guest.${id}`;

async function read(key: string): Promise<string | null> {
  if (Platform.OS === 'web') return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  return SecureStore.getItemAsync(key);
}
async function write(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') { if (typeof localStorage !== 'undefined') localStorage.setItem(key, value); return; }
  await SecureStore.setItemAsync(key, value);
}
async function remove(key: string): Promise<void> {
  if (Platform.OS === 'web') { if (typeof localStorage !== 'undefined') localStorage.removeItem(key); return; }
  await SecureStore.deleteItemAsync(key);
}

export type GuestReceipt = { id: string; key: string };

async function savedIDs(): Promise<string[]> {
  try {
    const parsed: unknown = JSON.parse((await read(INDEX_KEY)) || '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string' && /^supguest_[\w-]+$/.test(id)) : [];
  } catch { return []; }
}

export async function listGuestReceipts(): Promise<GuestReceipt[]> {
  const ids = await savedIDs();
  const items = await Promise.all(ids.map(async id => ({ id, key: await read(receiptKey(id)) })));
  return items.filter((item): item is GuestReceipt => Boolean(item.key));
}

export async function saveGuestReceipt(receipt: GuestReceipt): Promise<void> {
  await write(receiptKey(receipt.id), receipt.key);
  const ids = await savedIDs();
  if (!ids.includes(receipt.id)) await write(INDEX_KEY, JSON.stringify([...ids, receipt.id]));
}

export async function forgetGuestReceipt(id: string): Promise<void> {
  await remove(receiptKey(id));
  await write(INDEX_KEY, JSON.stringify((await savedIDs()).filter(saved => saved !== id)));
}
