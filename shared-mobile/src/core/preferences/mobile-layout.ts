import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export type MobileLayout = 'standard' | 'horizontal';
const KEY = 'orbyte.native.mobileLayout';
let current: MobileLayout = 'standard';
const listeners = new Set<(layout: MobileLayout) => void>();

export async function loadMobileLayout(): Promise<MobileLayout> {
  try {
    const stored = Platform.OS === 'web'
      ? (typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY))
      : await SecureStore.getItemAsync(KEY);
    if (stored === 'horizontal' || stored === 'standard') current = stored;
  } catch { /* The default layout remains available if local storage is unavailable. */ }
  return current;
}

export async function setMobileLayout(layout: MobileLayout): Promise<void> {
  current = layout;
  for (const listener of listeners) listener(layout);
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, layout);
  } else {
    await SecureStore.setItemAsync(KEY, layout);
  }
}

export function useMobileLayout(): MobileLayout {
  const [layout, setLayout] = useState<MobileLayout>(current);
  useEffect(() => {
    let active = true;
    const listener = (next: MobileLayout) => setLayout(next);
    listeners.add(listener);
    void loadMobileLayout().then(next => { if (active) setLayout(next); });
    return () => { active = false; listeners.delete(listener); };
  }, []);
  return layout;
}
