import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useColorScheme } from 'react-native';
import { AppProvider, OAuthDeviceRequest, useApp } from '../core/state/app-context';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BetaExperience } from '../components/BetaExperience';
import { mobileTheme } from '../components/AppChrome';
import { getBootLog, isVerboseBootEnabled, subscribeBootLog } from '../core/diagnostics/boot-log';
import { useEffect, useRef, useState, type ElementRef } from 'react';
import { CallProvider } from '../core/calls/CallProvider';
import { WebKeyboardShortcuts } from '../components/WebKeyboardShortcuts';
import { ByteAIWorkerHost } from '../core/byte-ai/ByteAIWorkerHost';
import { useAppPalette, useAppTheme } from '../core/preferences/app-theme';
import { getNetworkStatus, subscribeNetworkStatus } from '../core/ui/operation-activity';

export default function RootLayout() {
  const palette = useAppPalette();
  const theme = useAppTheme();
  const systemScheme = useColorScheme();
  return (
    <SafeAreaProvider style={[{ flex: 1 }, Platform.OS === 'web' && ({ height: '100dvh', minHeight: 0 } as never)]}>
      <AppProvider>
       <CallProvider>
        <StatusBar style={theme === 'light' || (theme === 'system' && systemScheme === 'light') ? 'dark' : 'light'} />
        <View style={{ flex: 1, backgroundColor: palette.background }}>
          <BetaExperience />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.background }, animation: Platform.OS === 'ios' ? 'slide_from_right' : 'fade_from_bottom' }} />
          <NetworkReconnectBanner />
          {Platform.OS === 'web' ? <WebKeyboardShortcuts /> : null}
          <OAuthDeviceApprovalPrompt />
          <StartupLogOverlay />
          <ByteAIWorkerHost />
        </View>
       </CallProvider>
      </AppProvider>
    </SafeAreaProvider>
  );
}

function NetworkReconnectBanner() {
  const [status, setStatus] = useState(getNetworkStatus());
  useEffect(() => subscribeNetworkStatus(() => setStatus(getNetworkStatus())), []);
  if (!status.lastFailure) return null;
  const last = status.lastSuccess ? new Date(status.lastSuccess).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'not yet';
  return <View pointerEvents="none" accessibilityRole="alert" style={networkStyles.wrap}>
    <View style={networkStyles.pill}><ActivityIndicator size="small" color="#c8d2ff"/><Text style={networkStyles.text}>Reconnecting · Last response {last}</Text></View>
  </View>;
}

const networkStyles = StyleSheet.create({
  wrap: { position: 'absolute', top: Platform.OS === 'ios' ? 8 : 8, left: 0, right: 0, alignItems: 'center', zIndex: 80 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, backgroundColor: 'rgba(27,31,44,0.94)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(210,220,255,0.28)' },
  text: { color: '#edf0ff', fontSize: 12, fontWeight: '600' },
});

function OAuthDeviceApprovalPrompt() {
  const { activeOAuthDeviceRequest, pendingOAuthDeviceRequests, answerOAuthDeviceRequest, dismissExpiredOAuthDeviceRequest } = useApp();
  const [response, setResponse] = useState({ requestID: '', busy: false, error: '' });
  useEffect(() => {
    if (!activeOAuthDeviceRequest) return;
    const timer = setTimeout(() => dismissExpiredOAuthDeviceRequest(activeOAuthDeviceRequest), Math.max(0, activeOAuthDeviceRequest.expires_at - Date.now()));
    return () => clearTimeout(timer);
  }, [activeOAuthDeviceRequest, dismissExpiredOAuthDeviceRequest]);

  async function answer(approve: boolean, request: OAuthDeviceRequest) {
    if (response.busy) return;
    setResponse({ requestID: request.id, busy: true, error: '' });
    const result = await answerOAuthDeviceRequest(request, approve);
    if (result.status === 'failed') { setResponse({ requestID: request.id, busy: false, error: result.message || 'Could not respond to this request.' }); return; }
    setResponse({ requestID: '', busy: false, error: '' });
  }

  const request = activeOAuthDeviceRequest;
  const busy = Boolean(request && response.requestID === request.id && response.busy);
  const error = request && response.requestID === request.id ? response.error : '';
  return <Modal key={request?.id || 'none'} visible={Boolean(request)} transparent animationType="fade" onRequestClose={() => undefined}>
    {request ? <View style={approvalStyles.scrim}><View style={approvalStyles.card}>
      <View style={approvalStyles.icon}><Text style={approvalStyles.iconText}>↔</Text></View>
      <Text style={approvalStyles.title}>Connect Byte?</Text>
      <Text style={approvalStyles.detail}>Byte is requesting access to your Orbyte account.</Text>
      <ScrollView style={approvalStyles.permissionCard} contentContainerStyle={approvalStyles.permissionContent}>
        <Text style={approvalStyles.appName}>{request.app.name}</Text>
        {request.app.description ? <Text style={approvalStyles.detail}>{request.app.description}</Text> : null}
        {request.permissions.map(permission => <View key={permission.scope} style={approvalStyles.permission}>
          <Text style={approvalStyles.permissionTitle}>{permission.label}</Text>
          <Text style={approvalStyles.detail}>{permission.description}</Text>
        </View>)}
      </ScrollView>
      <Text style={approvalStyles.note}>Only approve this if you started connecting Byte. This request expires in five minutes.</Text>
      {pendingOAuthDeviceRequests.length > 1 ? <Text style={approvalStyles.note}>{pendingOAuthDeviceRequests.length - 1} other app request{pendingOAuthDeviceRequests.length === 2 ? '' : 's'} waiting.</Text> : null}
      {error ? <Text accessibilityRole="alert" style={approvalStyles.error}>{error}</Text> : null}
      <View style={approvalStyles.actions}>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void answer(false, request)} style={[approvalStyles.button, approvalStyles.deny, busy && approvalStyles.disabled]}><Text style={approvalStyles.buttonText}>{busy ? 'Working…' : 'Deny'}</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void answer(true, request)} style={[approvalStyles.button, approvalStyles.approve, busy && approvalStyles.disabled]}><Text style={approvalStyles.buttonText}>{busy ? 'Working…' : 'Approve'}</Text></Pressable>
      </View>
    </View></View> : null}
  </Modal>;
}

function StartupLogOverlay() {
  const { ready } = useApp();
  const [revision, setRevision] = useState(0);
  const logRef = useRef<ElementRef<typeof ScrollView>>(null);
  useEffect(() => subscribeBootLog(() => setRevision(value => value + 1)), []);
  const entries = getBootLog();
  if (ready || !isVerboseBootEnabled()) return null;
  return <View style={styles.overlay} pointerEvents="none">
    <View style={styles.card}>
      <View style={styles.heading}><ActivityIndicator color="#8fa4ff"/><Text style={styles.title}>ORBYTE STARTUP</Text><Text style={styles.live}>LIVE</Text></View>
      <ScrollView ref={logRef} onContentSizeChange={() => logRef.current?.scrollToEnd({ animated: true })} key={revision} style={styles.log} contentContainerStyle={{ gap: 7 }}>
        {entries.map((entry, index) => <Text key={`${entry.at}-${index}`} style={[styles.line, entry.level === 'ERROR' && styles.error, entry.level === 'WARN' && styles.warn]}>{new Date(entry.at).toLocaleTimeString()}  {entry.level}  {entry.message}</Text>)}
      </ScrollView>
      <Text style={styles.foot}>Verbose boot is on · disable it in Settings to hide this view</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', padding: 14, zIndex: 50, backgroundColor: 'rgba(0,0,0,0.64)' },
  card: { width: '100%', maxHeight: '68%', alignSelf: 'center', backgroundColor: '#11131b', borderColor: '#343847', borderWidth: 1, borderRadius: 18, padding: 14, gap: 10 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 10 }, title: { color: '#f1f2f7', fontSize: 12, fontWeight: '800', letterSpacing: 1 }, live: { color: '#85d6a5', fontSize: 9, fontWeight: '800', marginLeft: 'auto' },
  log: { minHeight: 55, maxHeight: 200 }, line: { color: '#b8c0d4', fontSize: 10, lineHeight: 15, fontVariant: ['tabular-nums'] }, warn: { color: '#edc36a' }, error: { color: '#ff858a' },
  foot: { color: '#828695', fontSize: 10 },
});

const approvalStyles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 22, backgroundColor: '#000a' },
  card: { width: '100%', maxWidth: 480, maxHeight: '90%', padding: 22, borderRadius: 12, backgroundColor: mobileTheme.surface, borderWidth: 1, borderColor: mobileTheme.border, gap: 12 },
  icon: { width: 52, height: 52, borderRadius: 12, backgroundColor: `${mobileTheme.accent}25`, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  iconText: { color: mobileTheme.accent, fontSize: 26, fontWeight: '700' },
  title: { color: mobileTheme.text, fontSize: 21, fontWeight: '800', textAlign: 'center' },
  detail: { color: mobileTheme.secondary, fontSize: 13, lineHeight: 19 },
  permissionCard: { maxHeight: 300, borderRadius: 8, backgroundColor: mobileTheme.raised }, permissionContent: { gap: 8, padding: 14 },
  appName: { color: mobileTheme.text, fontSize: 15, fontWeight: '800' },
  permission: { gap: 2, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: mobileTheme.border },
  permissionTitle: { color: mobileTheme.text, fontSize: 13, fontWeight: '700' },
  note: { color: mobileTheme.muted, fontSize: 11, lineHeight: 16, textAlign: 'center' },
  error: { color: mobileTheme.danger, fontSize: 12, lineHeight: 18 },
  actions: { flexDirection: 'row', gap: 10, paddingTop: 4 },
  button: { flex: 1, minHeight: 46, justifyContent: 'center', alignItems: 'center', borderRadius: 8 },
  deny: { backgroundColor: mobileTheme.raised }, approve: { backgroundColor: mobileTheme.accent },
  buttonText: { color: '#fff', fontSize: 14, fontWeight: '700' }, disabled: { opacity: 0.55 },
});
