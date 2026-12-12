import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const KEY = 'orbyte.native.updateReminders.enabled';

export async function getUpdateRemindersEnabled() {
  try {
    const value = Platform.OS === 'web'
      ? (typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY))
      : await SecureStore.getItemAsync(KEY);
    return value === 'true';
  } catch {
    return false;
  }
}

export async function setUpdateRemindersEnabled(enabled: boolean) {
  const value = String(enabled);
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, value);
    return;
  }
  await SecureStore.setItemAsync(KEY, value);
}
