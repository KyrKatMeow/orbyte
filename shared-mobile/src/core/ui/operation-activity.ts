import { Alert } from 'react-native';

export type ActivityDirection = 'neutral' | 'outgoing' | 'incoming';
export type ActivityPhase = 'working' | 'success' | 'error' | 'info';
export type OperationActivity = {
  id: number;
  text: string;
  symbol: string;
  direction: ActivityDirection;
  phase: ActivityPhase;
};

// Keep operation state for request coordination. The animated cutout overlay
// was retired; errors and progress are shown by the screen that owns the action.
let activity: OperationActivity | null = null;
let nextID = 0;
let lastNetworkFailure = 0;
let lastNetworkSuccess = 0;
const networkListeners = new Set<() => void>();

export function subscribeNetworkStatus(listener: () => void) {
  networkListeners.add(listener);
  return () => { networkListeners.delete(listener); };
}
export function getNetworkStatus() { return { lastFailure: lastNetworkFailure, lastSuccess: lastNetworkSuccess }; }
function notifyNetworkStatus() { for (const listener of networkListeners) listener(); }

export function getOperationActivity() { return activity; }

export function beginOperationActivity(text: string, symbol = 'arrow.triangle.2.circlepath') {
  const continuing = activity?.phase === 'working' ? activity : null;
  const direction: ActivityDirection = /send|upload/i.test(text) ? 'outgoing' : 'neutral';
  activity = { id: continuing?.id ?? ++nextID, text, symbol, direction, phase: 'working' };
}

export function finishOperationActivity(text: string, symbol = 'checkmark') {
  const direction: ActivityDirection = /message from|new message/i.test(text) ? 'incoming' : /sent/i.test(text) ? 'outgoing' : activity?.direction ?? 'neutral';
  const phase: ActivityPhase = /failed|not sent|error/i.test(text) || symbol === 'exclamationmark' ? 'error' : /welcome|saved|sent|complete|connected|done/i.test(text) || symbol === 'checkmark' ? 'success' : 'info';
  activity = { id: activity?.id ?? ++nextID, text, symbol, direction, phase };
}

// Keep permission notices visible after retiring the animated cutout UI.
// API request errors are rendered by their screen and should not call this.
export function showOperationNotice(text: string, phase: 'error' | 'info' = 'error', _symbol?: string) {
  Alert.alert(phase === 'info' ? 'Orbyte' : 'Something went wrong', text);
}

export function noteNetworkFailure() { lastNetworkFailure = Date.now(); notifyNetworkStatus(); }
export function noteNetworkRecovery() { lastNetworkSuccess = Date.now(); if (lastNetworkFailure) { lastNetworkFailure = 0; notifyNetworkStatus(); } }
export function isReconnecting() { return lastNetworkFailure > 0 && Date.now() - lastNetworkFailure < 90_000; }
export function clearOperationActivity() { activity = null; }
