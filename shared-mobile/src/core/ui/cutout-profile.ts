import Constants from 'expo-constants';
import { Platform } from 'react-native';

export type CutoutProfile = { kind: 'dynamic-island' | 'notch' | 'camera' | 'none'; width: number; height: number; label: string; top: number };

/** Estimate the hardware cutout using the reported iPhone model first, then safe-area geometry. */
export function getCutoutProfile(safeTop: number): CutoutProfile {
  const model = Constants.platform?.ios?.model || '';
  if (Platform.OS === 'ios') {
    const normalized = model.toLowerCase();
    const isNotch = /iphone (x|11|12|13|14(?! pro)|16e)/.test(normalized);
    const isIsland = /iphone (14 pro|15|16(?!e)|17|18)/.test(normalized);
    const kind = isIsland ? 'dynamic-island' : isNotch ? 'notch' : safeTop >= 56 ? 'dynamic-island' : safeTop >= 45 ? 'notch' : 'none';
    const width = kind === 'dynamic-island' ? 126 : kind === 'notch' ? 204 : 146;
    const height = kind === 'notch' ? 42 : kind === 'dynamic-island' ? 37 : 32;
    const label = kind === 'dynamic-island' ? 'Dynamic Island' : kind === 'notch' ? 'Notch' : 'No cutout detected';
    return { kind, width, height, label, top: kind === 'none' ? 6 : clamp(safeTop - height - 11, 3, 11) };
  }
  if (Platform.OS === 'android') {
    const kind = safeTop >= 28 ? 'camera' : 'none';
    return { kind, width: safeTop >= 40 ? 172 : 142, height: 30, label: kind === 'camera' ? 'Camera cutout' : 'Screen top', top: clamp(safeTop - 27, 3, 12) };
  }
  return { kind: 'none', width: 146, height: 32, label: 'Screen top', top: 6 };
}

function clamp(value: number, min: number, max: number) { return Math.max(min, Math.min(max, value)); }
