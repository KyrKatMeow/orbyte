import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const START_MUTED_KEY = 'orbyte.calls.startMuted';

export async function getStartMuted(): Promise<boolean> {
  try {
    const value = Platform.OS === 'web'
      ? (typeof localStorage === 'undefined' ? null : localStorage.getItem(START_MUTED_KEY))
      : await SecureStore.getItemAsync(START_MUTED_KEY);
    return value === 'true';
  } catch { return false; }
}

export async function setStartMuted(value: boolean): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') localStorage.setItem(START_MUTED_KEY, String(value));
    return;
  }
  await SecureStore.setItemAsync(START_MUTED_KEY, String(value));
}
