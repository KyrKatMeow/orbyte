import { useEffect, useState } from 'react';
import { Platform, useColorScheme } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export const appThemeOptions = [
  ['system', 'System'], ['discord', 'Discord'], ['midnight', 'Midnight'], ['oled', 'OLED'],
  ['light', 'Light'], ['rose', 'Rose'], ['arch', 'Arch'], ['vice', 'Vice City'],
  ['aurora', 'Aurora'], ['sunset', 'Sunset'], ['forest', 'Forest'], ['ocean', 'Ocean'], ['lavender', 'Lavender'], ['year2027', '2027'],
] as const;
export type AppThemeName = typeof appThemeOptions[number][0];
export type AppPalette = { background: string; sidebar: string; surface: string; raised: string; border: string; text: string; secondary: string; muted: string; accent: string; danger: string; success: string };

const KEY = 'orbyte.native.theme';
let current: AppThemeName = 'system';
const listeners = new Set<(theme: AppThemeName) => void>();
let loadPromise: Promise<AppThemeName> | null = null;

const darkBase: AppPalette = { background: '#1b1c23', sidebar: '#17181f', surface: '#22232c', raised: '#292a34', border: '#ffffff17', text: '#f3f4fa', secondary: '#b5b8c5', muted: '#9094a3', accent: '#6877ff', danger: '#ed626e', success: '#54c88c' };
const lightBase: AppPalette = { background: '#f2f3f7', sidebar: '#e8eaf1', surface: '#ffffff', raised: '#e7e9ef', border: '#252a371c', text: '#20212a', secondary: '#4e5260', muted: '#747988', accent: '#5865f2', danger: '#c83e4b', success: '#218653' };
const themes: Partial<Record<AppThemeName, Partial<AppPalette>>> = {
  discord: { background: '#313338', sidebar: '#2b2d31', surface: '#383a40', raised: '#404249', accent: '#5865f2' },
  midnight: { background: '#191629', sidebar: '#151323', surface: '#211e35', raised: '#2b2743', accent: '#7c5cff' },
  oled: { background: '#000000', sidebar: '#000000', surface: '#101014', raised: '#1b1b22', border: '#ffffff20', accent: '#4e65f6' },
  light: lightBase,
  rose: { background: '#24151f', sidebar: '#1d1119', surface: '#301b29', raised: '#402235', accent: '#d85ca7' },
  arch: { background: '#132326', sidebar: '#0f1c1e', surface: '#1b2f32', raised: '#244044', accent: '#58d6e8' },
  vice: { background: '#17102f', sidebar: '#120c25', surface: '#21163e', raised: '#30204e', accent: '#ff5c9d' },
  aurora: { background: '#102522', sidebar: '#0b1c19', surface: '#17342f', raised: '#20443d', accent: '#55d8c7' },
  sunset: { background: '#2a1925', sidebar: '#21131d', surface: '#38202f', raised: '#49283b', accent: '#ff8b72' },
  forest: { background: '#14251d', sidebar: '#101d17', surface: '#1c3327', raised: '#274333', accent: '#78d69b' },
  ocean: { background: '#12202d', sidebar: '#0e1924', surface: '#192d3d', raised: '#223b50', accent: '#65b7f3' },
  lavender: { background: '#211b31', sidebar: '#191426', surface: '#2b2340', raised: '#392d52', accent: '#b39aff' },
  year2027: { background: '#18223a', sidebar: '#11182c', surface: '#202e4c', raised: '#2a3a5e', border: '#a8a0ff35', accent: '#8e8aff' },
};

export function getAppPalette(theme: AppThemeName = current, systemScheme?: 'light' | 'dark' | null): AppPalette {
  const base = theme === 'system' && systemScheme === 'light' ? lightBase : darkBase;
  return { ...base, ...themes[theme] };
}

export async function loadAppTheme(): Promise<AppThemeName> {
  if (!loadPromise) loadPromise = (async () => {
    try {
      const stored = Platform.OS === 'web' ? (typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY)) : await SecureStore.getItemAsync(KEY);
      if (appThemeOptions.some(([value]) => value === stored)) current = stored as AppThemeName;
    } catch { /* Keep the system palette when preferences are unavailable. */ }
    return current;
  })();
  return loadPromise;
}

export async function setAppTheme(theme: AppThemeName): Promise<void> {
  current = theme;
  listeners.forEach(listener => listener(theme));
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, theme);
  } else await SecureStore.setItemAsync(KEY, theme);
}

export function useAppTheme(): AppThemeName {
  const [theme, setTheme] = useState<AppThemeName>(current);
  useEffect(() => {
    let active = true;
    const listener = (next: AppThemeName) => setTheme(next);
    listeners.add(listener);
    void loadAppTheme().then(next => { if (active) setTheme(next); });
    return () => { active = false; listeners.delete(listener); };
  }, []);
  return theme;
}

export function useAppPalette(): AppPalette {
  const theme = useAppTheme();
  const systemScheme = useColorScheme();
  return getAppPalette(theme, systemScheme);
}
