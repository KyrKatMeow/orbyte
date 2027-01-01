import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Alert, AppState, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { mobileTheme, Header, InlineError, NativeRow, ScreenFrame, SectionTitle, Surface} from '../components/AppChrome';
import ProfileSymbol from '../components/ProfileSymbol';
import { api } from '../core/api/client';
import { useApp } from '../core/state/app-context';
import { isVerboseBootEnabled, setVerboseBoot } from '../core/diagnostics/boot-log';
import { getStartMuted, setStartMuted } from '../core/calls/preferences';
import { setMobileLayout, useMobileLayout } from '../core/preferences/mobile-layout';
import { appThemeOptions, setAppTheme, useAppTheme } from '../core/preferences/app-theme';

type PushDevice = { id: string; platform: string; device_name?: string; notifications_enabled?: boolean | number };
type PushStatus = { server_fcm_configured?: boolean; web_configured?: boolean; web_device_count?: number; android_device_count?: number; devices?: PushDevice[] };
type PushPairing = { id: string; code: string; expires_at: number; status?: string };
type PushPairingStatus = { id: string; status: 'pending' | 'connected' | 'expired' | 'cancelled' | 'failed'; expires_at: number; connected_at?: number | null };
type RequestSettings = { requests?: unknown[]; dm_privacy_mode?: 'smart' | 'all_requests' };
type TestResult = { sent?: number; failed?: number };

const languages = [['en', 'English'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['uk', 'Українська'], ['ru', 'Русский'], ['ja', '日本語']] as const;
const notificationLevels = [['mentions', 'Mentions'], ['all', 'All messages'], ['mute', 'Mute']] as const;

export default function Settings() {
  const { token, bootstrap, me, logout } = useApp();
  const mobileLayout = useMobileLayout();
  const appTheme = useAppTheme();
  const [preferences, setPreferences] = useState<Record<string, unknown>>({});
  const [serverLevels, setServerLevels] = useState<Record<string, string>>({});
  const [dmPrivacy, setDmPrivacy] = useState<'smart' | 'all_requests'>('smart');
  const [push, setPush] = useState<PushStatus | null>(null);
  const [pairing, setPairing] = useState<PushPairing | null>(null);
  const [pairingStatus, setPairingStatus] = useState<PushPairingStatus['status']>('pending');
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [verboseBoot, setVerboseBootState] = useState(() => isVerboseBootEnabled());
  const [startCallsMuted, setStartCallsMuted] = useState(false);

  useEffect(() => { let active = true; void getStartMuted().then(value => { if (active) setStartCallsMuted(value); }); return () => { active = false; }; }, []);

  useEffect(() => {
    if (!pairing || pairingStatus !== 'pending' || !token) return;
    let active = true, timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async () => {
      if (!active || AppState.currentState !== 'active') return;
      try {
        const result = await api.get<PushPairingStatus>(`/api/push/pair/${encodeURIComponent(pairing.id)}`, token);
        if (!active) return;
        setPairingStatus(result.status);
        if (result.status === 'connected') {
          setStatus('This browser is connected. Notifications are ready.');
          setPush(await api.get<PushStatus>('/api/push/status', token));
        } else if (result.status === 'expired' || result.status === 'cancelled' || result.status === 'failed') {
          setStatus(result.status === 'expired' ? 'The code expired. Create a new one to connect.' : 'The connection was cancelled.');
        }
      } catch { /* A transient status request should not discard a live code. */ }
      finally { if (active && pairingStatus === 'pending') timer = setTimeout(() => { void poll(); }, 15000); }
    };
    void poll();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active' && active && pairingStatus === 'pending') { if (timer) clearTimeout(timer); void poll(); } });
    return () => { active = false; if (timer) clearTimeout(timer); subscription.remove(); };
  }, [pairing, pairingStatus, token]);

  useEffect(() => {
    if (!pairing || pairingStatus !== 'pending') return;
    const update = () => setSecondsLeft(Math.max(0, Math.ceil((pairing.expires_at - Date.now()) / 1000)));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [pairing, pairingStatus]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    void (async () => {
      setLoading(true); setError(null);
      try {
        const [account, pushStatus, requestSettings] = await Promise.all([
          api.get<{ settings?: Record<string, unknown> }>('/api/account/settings', token),
          api.get<PushStatus>('/api/push/status', token),
          api.get<RequestSettings>('/api/message-requests', token),
        ]);
        if (!active) return;
        setPreferences(account.settings || {}); setPush(pushStatus);
        setDmPrivacy(requestSettings.dm_privacy_mode || 'smart');
        setServerLevels(Object.fromEntries((bootstrap?.servers || []).map(server => [server.id, server.notification_level || 'mentions'])));
      } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : 'Could not load settings.'); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [token, bootstrap?.servers]);

  async function savePreference(key: string, value: unknown) {
    if (!token || busy) return;
    const next = { ...preferences, [key]: value };
    setBusy(true); setError(null); setStatus('');
    try {
      const result = await api.patch<{ settings?: Record<string, unknown> }>('/api/account/settings', { settings: { [key]: value } }, token);
      setPreferences(result.settings || next); setStatus('Setting saved to your account.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save this setting.'); }
    finally { setBusy(false); }
  }

  async function updateDMPrivacy(mode: 'smart' | 'all_requests') {
    if (!token || busy) return;
    setBusy(true); setError(null); setStatus('');
    try {
      const result = await api.patch<{ dm_privacy_mode: 'smart' | 'all_requests' }>('/api/account/message-request-settings', { mode }, token);
      setDmPrivacy(result.dm_privacy_mode); setStatus('Message privacy updated.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update message privacy.'); }
    finally { setBusy(false); }
  }

  async function updateServer(serverID: string, level: string) {
    if (!token || busy) return;
    setBusy(true); setError(null); setStatus('');
    try {
      await api.patch(`/api/servers/${encodeURIComponent(serverID)}/notifications`, { level }, token);
      setServerLevels(previous => ({ ...previous, [serverID]: level })); setStatus('Server notifications updated.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update server notifications.'); }
    finally { setBusy(false); }
  }

  async function refreshPush() {
    if (!token || busy) return;
    setBusy(true); setError(null);
    try { setPush(await api.get<PushStatus>('/api/push/status', token)); setStatus('Notification status refreshed.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not refresh notification status.'); }
    finally { setBusy(false); }
  }

  async function createPairing() {
    if (!token || busy) return;
    setBusy(true); setError(null); setStatus('');
    try {
      const result = await api.post<PushPairing>('/api/push/pair', {}, token);
      setPairing(result); setPairingStatus('pending');
      setStatus('Code created. Enter it in the Orbyte Notifications helper to connect this browser.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not create a connection code.'); }
    finally { setBusy(false); }
  }

  async function cancelPairing() {
    if (!token || !pairing || busy) return;
    setBusy(true); setError(null);
    try {
      await api.delete(`/api/push/pair/${encodeURIComponent(pairing.id)}`, token);
      setPairingStatus('cancelled'); setPairing(null); setStatus('Connection code cancelled.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not cancel this code.'); }
    finally { setBusy(false); }
  }

  async function copyPairingCode() {
    if (!pairing) return;
    try { await Clipboard.setStringAsync(pairing.code); setStatus('Code copied. Enter it at push.orbyte.fun.'); }
    catch { setError('Could not copy the code. You can enter it manually.'); }
  }

  async function sendTest() {
    if (!token || busy) return;
    setBusy(true); setError(null); setStatus('');
    try {
      const result = await api.post<TestResult>('/api/push/test', {}, token);
      setStatus(`Test sent to ${result.sent || 0} device${result.sent === 1 ? '' : 's'}${result.failed ? `; ${result.failed} failed` : ''}.`);
      setPush(await api.get<PushStatus>('/api/push/status', token));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Test notification failed.'); }
    finally { setBusy(false); }
  }

  const devices = push?.devices || [];
  return <ScreenFrame>
    <Header title="Settings" onBack />
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {error ? <InlineError message={error} retry={() => void refreshPush()} /> : null}
      {status ? <Text accessibilityLiveRegion="polite" style={styles.status}>{status}</Text> : null}

      <SectionTitle>Notifications</SectionTitle>
      <Surface contentStyle={styles.group}>
        <View style={styles.summaryRow}><ProfileSymbol name="bell.badge" tint="#7d8cff"/><View style={styles.flex}><Text style={styles.rowTitle}>Push delivery</Text><Text style={styles.muted}>{loading ? 'Checking registered devices…' : `${devices.length} registered device${devices.length === 1 ? '' : 's'} · ${push?.server_fcm_configured ? 'service available' : 'service unavailable'}`}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Refresh push status" disabled={busy || loading} onPress={() => void refreshPush()}><Text style={styles.action}>{busy ? '…' : '↻'}</Text></Pressable></View>
        {devices.map(device => <View key={device.id} style={styles.device}><Text style={styles.deviceName}>{device.device_name || device.platform}</Text><Text style={styles.muted}>{device.platform.toUpperCase()} · {device.notifications_enabled === false || device.notifications_enabled === 0 ? 'Disabled' : 'Enabled'}</Text></View>)}
        {!devices.length && !loading ? <Text style={styles.muted}>No devices have registered for push notifications yet.</Text> : null}
        {push?.web_configured === false ? <Text style={styles.warning}>The web push helper is not fully configured right now.</Text> : null}
        {pairing ? <View style={styles.pairCard}>
          {pairingStatus === 'pending' ? <>
            <Text style={styles.rowTitle}>Enter this code in the helper</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Copy pairing code ${pairing.code}`} onPress={() => void copyPairingCode()} style={styles.codeBox}><Text style={styles.code}>{pairing.code}</Text><Text style={styles.codeHint}>Tap to copy · expires in {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}</Text></Pressable>
            <Text style={styles.muted}>Open push.orbyte.fun in Safari or Chrome, install Orbyte Notifications as a PWA, then enter this code and tap Connect.</Text>
            <View style={styles.actionRow}><ActionButton title="Open helper" onPress={() => void Linking.openURL('https://push.orbyte.fun/')}/><ActionButton title="Cancel code" disabled={busy} onPress={() => void cancelPairing()}/></View>
          </> : <View style={styles.summaryRow}><ProfileSymbol name={pairingStatus === 'connected' ? 'checkmark.circle.fill' : 'clock'} tint={pairingStatus === 'connected' ? '#58c98c' : '#a8a8b2'}/><Text style={styles.rowTitle}>{pairingStatus === 'connected' ? 'Browser connected' : 'Pairing ended'}</Text><Pressable accessibilityRole="button" onPress={() => setPairing(null)}><Text style={styles.action}>×</Text></Pressable></View>}
        </View> : null}
        <Text style={styles.muted}>Connect another browser or device with a short-lived code. Your Orbyte password and session never leave this app. On iPhone, open the helper in Safari, choose Share → Add to Home Screen, then open the installed helper before connecting.</Text>
        <View style={styles.actionRow}><ActionButton title={pairingStatus === 'connected' ? 'Connect another browser' : 'Connect browser'} disabled={busy || push?.web_configured === false || Boolean(pairing && pairingStatus === 'pending')} onPress={() => void createPairing()}/><ActionButton title={busy ? 'Sending…' : 'Send test'} disabled={busy || !devices.length} onPress={() => void sendTest()}/></View>
      </Surface>

      <SectionTitle>Message privacy</SectionTitle>
      <Surface contentStyle={styles.group}>
        <Text style={styles.rowTitle}>Message requests</Text>
        <Text style={styles.muted}>Choose whether messages from people you share a server with can go directly to your inbox.</Text>
        <Choice label="Smart" detail="Friends and people from smaller shared servers can message directly." selected={dmPrivacy === 'smart'} disabled={busy} onPress={() => void updateDMPrivacy('smart')}/>
        <Choice label="Send to Requests" detail="Send all new non-friend messages to Message Requests." selected={dmPrivacy === 'all_requests'} disabled={busy} onPress={() => void updateDMPrivacy('all_requests')}/>
      </Surface>

      <SectionTitle>Email</SectionTitle>
      <Surface contentStyle={styles.group}>
        <Text style={styles.rowTitle}>Your Orbyte address</Text>
        <Text style={styles.muted}>Create a unique @orbyte.fun address and manage your inbox in Email.</Text>
        <ActionButton title="Create email or open inbox" onPress={() => router.push('/(main)/email')} />
        <Text style={styles.warning}>Official emails are only kyrri@orbyte.fun and noreply@orbyte.fun. All other Orbyte addresses are user-created.</Text>
      </Surface>

      <SectionTitle>Server notifications</SectionTitle>
      <Surface contentStyle={styles.group}>
        {(bootstrap?.servers || []).map(server => <View key={server.id} style={styles.server}>
          <Text numberOfLines={1} style={styles.rowTitle}>{server.name}</Text>
          <View style={styles.choices}>{notificationLevels.map(([value, label]) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: serverLevels[server.id] === value, disabled: busy }} disabled={busy} style={[styles.choice, serverLevels[server.id] === value && styles.choiceSelected]} onPress={() => void updateServer(server.id, value)}><Text style={[styles.choiceText, serverLevels[server.id] === value && styles.choiceTextSelected]}>{label}</Text></Pressable>)}</View>
        </View>)}
        {!bootstrap?.servers.length ? <Text style={styles.muted}>Join a server to manage its notification level here.</Text> : null}
      </Surface>

      <SectionTitle>Voice & audio</SectionTitle>
      <Surface contentStyle={styles.group}>
        <View style={styles.summaryRow}>
          <ProfileSymbol name="mic.slash" tint="#7d8cff" />
          <View style={styles.flex}><Text style={styles.rowTitle}>Start calls muted</Text><Text style={styles.muted}>Join voice calls with your microphone muted. You can unmute at any time.</Text></View>
          <Switch accessibilityLabel="Start calls muted" value={startCallsMuted} onValueChange={value => { setStartCallsMuted(value); void setStartMuted(value).catch(() => setStatus('Could not save your voice preference on this device.')); }} />
        </View>
      </Surface>

      <SectionTitle>Appearance</SectionTitle>
      <Surface contentStyle={styles.group}>
        <Text style={styles.rowTitle}>Mobile layout</Text>
        <Text style={styles.muted}>Choose how Servers and Messages are arranged on a phone. iPad keeps its three-column workspace.</Text>
        <Choice label="Standard" detail="Server rail on the left; Friends in the bottom bar." selected={mobileLayout === 'standard'} disabled={false} onPress={() => void setMobileLayout('standard').catch(() => setStatus('Could not save your layout preference on this device.'))}/>
        <Choice label="Horizontal" detail="Servers and Messages get dedicated tabs, with a server dock below the channel list." selected={mobileLayout === 'horizontal'} disabled={false} onPress={() => void setMobileLayout('horizontal').catch(() => setStatus('Could not save your layout preference on this device.'))}/>
        <Text style={[styles.rowTitle, { marginTop: 10 }]}>App background & accent</Text>
        <Text style={styles.muted}>Choose the same Orbyte theme used by the iOS app. Your choice is saved on this device.</Text>
        {appThemeOptions.map(([value, label]) => <Choice key={value} label={label} detail={appTheme === value ? 'Selected' : undefined} selected={appTheme === value} disabled={false} onPress={() => void setAppTheme(value).catch(() => setStatus('Could not save the theme on this device.'))}/>) }
      </Surface>

      <SectionTitle>Language</SectionTitle>
      <Surface contentStyle={styles.group}>
        {languages.map(([key, name]) => <Choice key={key} label={name} detail={preferences.language === key ? 'Selected' : undefined} selected={preferences.language === key} disabled={busy} onPress={() => void savePreference('language', key)} />)}
      </Surface>

      <SectionTitle>Account</SectionTitle>
      <Surface contentStyle={styles.group}>
        <NativeRow title="Switch accounts" subtitle="Manage accounts saved on this device" symbol="person.2" onPress={() => router.push('/accounts')} />
        <NativeRow title="Plus, Diamonds & Gifts" subtitle="Membership, rewards, and gift codes" symbol="sparkles" onPress={() => router.push('/plus')} />
        <NativeRow title="Creator Program" subtitle="Creator tools and program status" symbol="video.badge.waveform.fill" onPress={() => router.push('/creator')} />
        <NativeRow title="Leaderboards" subtitle="See community rankings" symbol="trophy.fill" onPress={() => router.push('/leaderboards')} />
        <NativeRow title="Developer Bots" subtitle="Create bots and manage their commands" symbol="curlybraces" onPress={() => router.push('/developer-bots')} />
        <NativeRow title="Apps & Bots" subtitle="Manage apps connected to your account" symbol="app.badge" onPress={() => router.push('/account-bots')} />
        <NativeRow title="Help & Support" subtitle="Your requests and replies from the Orbyte team" symbol="?" onPress={() => router.push('/support')} />
        <NativeRow title="Orbyte Wrapped 2026" subtitle="Your year in messages, servers, and friends" symbol="✦" onPress={() => router.push('/wrapped')} />
        <NativeRow title="Connect Byte" subtitle="Pair Byte with a short-lived one-time code" symbol="↔" onPress={() => router.push('/connect-byte')} />
        <NativeRow title="Approve an app" subtitle="Review the app and permissions before connecting" symbol="⌁" onPress={() => router.push('/approve-app')} />
        <NativeRow title="Account security" subtitle="Password, two-factor authentication, and sessions" symbol="⌑" onPress={() => router.push('/security')} />
        <NativeRow title="Edit profile" subtitle="Avatar, banner, display name, and bio" symbol="◉" onPress={() => router.push('/profile/edit')} />
        <NativeRow title="Account standing" subtitle="Review restrictions, violations, and appeals" symbol="⛨" onPress={() => router.push('/standing')} />
        <NativeRow title="Blocked users" subtitle="Review and unblock people" symbol="⊘" onPress={() => router.push('/blocked-users')} />
      </Surface>

      <SectionTitle>Community & saved items</SectionTitle>
      <Surface contentStyle={styles.group}>
        <NativeRow title="Saved Messages & Reminders" subtitle="Your saved messages and follow-ups" symbol="bookmark" onPress={() => router.push('/saved')} />
        <NativeRow title="Surveys & Feedback" subtitle="Share feedback with the Orbyte team" symbol="list.clipboard" onPress={() => router.push('/surveys')} />
        <NativeRow title="Location sharing" subtitle="Choose when friends can see your location" symbol="location" onPress={() => router.push('/location-sharing')} />
      </Surface>

      {['owner', 'admin', 'moderator'].includes(me?.role?.toLowerCase() || '') ? <>
        <SectionTitle>Staff</SectionTitle>
        <Surface contentStyle={styles.group}>
          <NativeRow title="Admin panel" subtitle="Review and manage Orbyte operations" symbol="shield.lefthalf.filled" onPress={() => router.push('/admin')} />
        </Surface>
      </> : null}

      <SectionTitle>App</SectionTitle>
      <Surface contentStyle={styles.group}>
        <NativeRow title="App updates" subtitle="Check the release feed and set reminders" symbol="arrow.down.app" onPress={() => router.push('/updates')} />
      </Surface>

      <SectionTitle>Developer & debugging</SectionTitle>
      <Surface contentStyle={styles.group}>
        <View style={styles.summaryRow}>
          <ProfileSymbol name="terminal" tint="#7d8cff" />
          <View style={styles.flex}><Text style={styles.rowTitle}>Verbose boot</Text><Text style={styles.muted}>Keep a local startup log to help diagnose loading problems.</Text></View>
          <Switch accessibilityLabel="Verbose boot" value={verboseBoot} onValueChange={value => { setVerboseBootState(value); void setVerboseBoot(value); }} />
        </View>
        <NativeRow title="View latest boot log" subtitle="Recent startup steps and network status codes" symbol="▤" onPress={() => router.push('/boot-log')} />
      </Surface>

      <SectionTitle>Sign out</SectionTitle>
      <Surface contentStyle={styles.group}>
        <NativeRow title="Log out" subtitle="Sign out of Orbyte on this device" symbol="rectangle.portrait.and.arrow.right" onPress={() => Alert.alert('Log out of Orbyte?', 'You can sign back in with your account details.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Log Out', style: 'destructive', onPress: () => void logout() },
        ])} />
      </Surface>
    </ScrollView>
  </ScreenFrame>;
}

function Choice({ label, detail, selected, disabled, onPress }: { label: string; detail?: string; selected: boolean; disabled: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="radio" accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress} style={styles.choiceRow}>
    <View style={[styles.radio, selected && styles.radioSelected]}>{selected ? <View style={styles.radioDot}/> : null}</View>
    <View style={styles.flex}><Text style={styles.rowTitle}>{label}</Text>{detail ? <Text style={styles.muted}>{detail}</Text> : null}</View>
  </Pressable>;
}

function ActionButton({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.actionButton, disabled && styles.disabled]}><Text style={styles.actionButtonText}>{title}</Text></Pressable>;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingBottom: 120, gap: 5 }, group: { paddingHorizontal: 15, paddingVertical: 8, gap: 9 }, flex: { flex: 1, minWidth: 0 },
  status: { color: '#80d9a4', fontSize: 12, paddingHorizontal: 6, paddingTop: 4 }, rowTitle: { color: mobileTheme.text, fontSize: 14, fontWeight: '600' }, muted: { color: mobileTheme.muted, fontSize: 12, lineHeight: 17 }, warning: { color: '#f0bd62', fontSize: 12 }, action: { color: '#9ea7ff', fontSize: 21, fontWeight: '700', paddingHorizontal: 8 },
  pairCard: { backgroundColor: '#20212b', borderRadius: 16, padding: 13, gap: 9, marginVertical: 4 }, codeBox: { alignItems: 'center', borderRadius: 14, backgroundColor: '#15161d', paddingVertical: 12, gap: 4 }, code: { color: '#fff', fontSize: 31, letterSpacing: 8, fontWeight: '800', fontVariant: ['tabular-nums'] }, codeHint: { color: '#a5a6b3', fontSize: 11 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 48 }, device: { paddingVertical: 7, paddingLeft: 35, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: mobileTheme.raised }, deviceName: { color: '#e5e5eb', fontSize: 13, fontWeight: '600' }, actionRow: { flexDirection: 'row', gap: 8, paddingTop: 2 }, actionButton: { paddingHorizontal: 13, paddingVertical: 9, borderRadius: 12, backgroundColor: mobileTheme.raised }, actionButtonText: { color: '#d5d8ff', fontSize: 12, fontWeight: '700' }, disabled: { opacity: 0.5 },
  choiceRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 5 }, radio: { width: 19, height: 19, borderRadius: 10, borderWidth: 1.5, borderColor: '#777782', alignItems: 'center', justifyContent: 'center' }, radioSelected: { borderColor: '#7584ff' }, radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#7584ff' }, server: { paddingVertical: 9, gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: mobileTheme.raised }, choices: { flexDirection: 'row', gap: 7 }, choice: { paddingVertical: 7, paddingHorizontal: 10, borderRadius: 11, backgroundColor: mobileTheme.raised }, choiceSelected: { backgroundColor: '#4b58bc' }, choiceText: { color: '#c8c8cf', fontSize: 11, fontWeight: '600' }, choiceTextSelected: { color: '#fff' },
});
