import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Header, InlineError, PrimaryButton, ScreenFrame, SectionTitle, Surface, mobileTheme } from '../components/AppChrome';
import { getUpdateRemindersEnabled, setUpdateRemindersEnabled } from '../core/update-reminders';

type Release = { version: string; buildVersion: string; localizedDescription?: string; downloadURL?: string; date?: string };
type AltStoreApp = { bundleIdentifier: string; versions: Release[] };
type AltStoreSource = { apps: AltStoreApp[] };

const SOURCE_URL = 'https://as.orbyte.fun/source.json';
const IOS_BUNDLE_ID = 'com.kyrri.orbyte';
const REMINDER_ID = 'orbyte.update-reminder';
const installedVersion = Constants.expoConfig?.version || '1.0';
const installedBuild = Platform.OS === 'ios'
  ? Constants.expoConfig?.ios?.buildNumber || 'Not set'
  : Platform.OS === 'android'
    ? String(Constants.expoConfig?.android?.versionCode || 'Not set')
    : 'Web';

export default function AppUpdatesRoute() {
  const [release, setRelease] = useState<Release | null>(null);
  const [remindersEnabled, setRemindersEnabled] = useState(false);
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const checkingRef = useRef(false);
  const remindersEnabledRef = useRef(false);

  const checkForUpdates = useCallback(async () => {
    if (checkingRef.current) return;
    checkingRef.current = true;
    setChecking(true); setError(null); setStatus('');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch(SOURCE_URL, { headers: { Accept: 'application/json' }, cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error(`The release feed returned ${response.status}.`);
      const source = await response.json() as AltStoreSource;
      const app = source.apps?.find(item => item.bundleIdentifier === IOS_BUNDLE_ID);
      const latest = app?.versions?.[0];
      if (!latest?.version || !latest.buildVersion) throw new Error('The release feed has no Orbyte version.');
      if (isNewer(latest.version, latest.buildVersion, installedVersion, installedBuild)) {
        setRelease(latest);
        setStatus(`Version ${latest.version} (build ${latest.buildVersion}) is available in AltStore.`);
        if (remindersEnabledRef.current && Platform.OS !== 'web') await scheduleReminder(latest);
      } else {
        setRelease(null);
        setStatus('You’re up to date.');
        if (Platform.OS !== 'web') await Notifications.cancelScheduledNotificationAsync(REMINDER_ID);
      }
    } catch (cause) {
      setError(cause instanceof Error && cause.name === 'AbortError'
        ? 'The release feed took too long to respond. Try again when you’re online.'
        : cause instanceof Error ? cause.message : 'Couldn’t check for updates. Try again when you’re online.');
    } finally { clearTimeout(timeout); checkingRef.current = false; setChecking(false); }
  }, []);

  useEffect(() => {
    let active = true;
    void getUpdateRemindersEnabled().then(value => {
      if (!active) return;
      remindersEnabledRef.current = value;
      setRemindersEnabled(value);
      void checkForUpdates();
    });
    return () => { active = false; };
  }, [checkForUpdates]);

  async function toggleReminders(enabled: boolean) {
    remindersEnabledRef.current = enabled;
    setRemindersEnabled(enabled); setError(null); setStatus('');
    try {
      await setUpdateRemindersEnabled(enabled);
      if (Platform.OS === 'web') {
        setStatus(enabled ? 'Install Orbyte on iPhone or Android to schedule local reminders.' : 'Update reminders are off.');
        return;
      }
      if (!enabled) {
        await Notifications.cancelScheduledNotificationAsync(REMINDER_ID);
        setStatus('Update reminders are off.');
        return;
      }
      const permission = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true } });
      if (!permission.granted) {
        remindersEnabledRef.current = false;
        setRemindersEnabled(false);
        await setUpdateRemindersEnabled(false);
        setError('Allow notifications in system Settings to receive update reminders.');
        return;
      }
      if (release) await scheduleReminder(release);
      else setStatus('We’ll remind you when a new release is available.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update notification settings.');
    }
  }

  async function scheduleReminder(latest: Release) {
    if (Platform.OS === 'web') return;
    const permissions = await Notifications.getPermissionsAsync();
    if (!permissions.granted) {
      setError('Allow notifications in system Settings to receive update reminders.');
      return;
    }
    await Notifications.scheduleNotificationAsync({
      identifier: REMINDER_ID,
      content: {
        title: 'Orbyte update available',
        body: `Version ${latest.version} (build ${latest.buildVersion}) is ready in AltStore.`,
        sound: true,
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 24 * 60 * 60 },
    });
    setStatus('We’ll remind you tomorrow to update in AltStore.');
  }

  return <ScreenFrame>
    <Header title="App updates" subtitle="Version details and release reminders" onBack/>
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <SectionTitle>Installed version</SectionTitle>
      <Surface contentStyle={styles.card}>
        <InfoRow label="Version" value={installedVersion}/>
        <InfoRow label="Build" value={installedBuild}/>
        <PrimaryButton title={checking ? 'Checking…' : 'Check for updates'} onPress={() => void checkForUpdates()} disabled={checking}/>
      </Surface>

      <SectionTitle>Update reminders</SectionTitle>
      <Surface contentStyle={styles.card}>
        <View style={styles.settingRow}>
          <View style={styles.settingCopy}><Text style={styles.title}>Remind me when an update is available</Text><Text style={styles.detail}>Orbyte checks the AltStore feed when you open this screen.</Text></View>
          <Switch accessibilityLabel="Remind me when an update is available" value={remindersEnabled} onValueChange={value => void toggleReminders(value)} disabled={Platform.OS === 'web'}/>
        </View>
        {Platform.OS === 'web'
          ? <Text style={styles.detail}>Scheduled reminders are available in the installed iPhone and Android apps.</Text>
          : <Text style={styles.detail}>Reminders are scheduled locally on this device. Updates are installed from AltStore.</Text>}
        {release ? <Pressable accessibilityRole="button" onPress={() => void scheduleReminder(release)} style={styles.remindButton}><Text style={styles.remindText}>Remind me tomorrow</Text></Pressable> : null}
      </Surface>

      {release ? <>
        <SectionTitle>Latest release</SectionTitle>
        <Surface contentStyle={styles.card}>
          <Text style={styles.releaseTitle}>Orbyte {release.version} · build {release.buildVersion}</Text>
          {release.date ? <Text style={styles.detail}>{new Date(release.date).toLocaleDateString()}</Text> : null}
          <Text style={styles.detail}>{release.localizedDescription || 'A new version of Orbyte is ready.'}</Text>
          {release.downloadURL ? <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(release.downloadURL!)} style={styles.linkButton}><Text style={styles.linkText}>Open update in AltStore</Text><Text style={styles.linkArrow}>↗</Text></Pressable> : null}
        </Surface>
      </> : null}

      {status ? <Text accessibilityRole="status" style={styles.status}>{status}</Text> : null}
      {error ? <InlineError message={error} retry={() => void checkForUpdates()}/> : null}
      <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(SOURCE_URL)} style={styles.sourceLink}><Text style={styles.sourceLinkText}>View AltStore source</Text></Pressable>
    </ScrollView>
  </ScreenFrame>;
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return <View style={styles.infoRow}><Text style={styles.detail}>{label}</Text><Text style={styles.infoValue}>{value}</Text></View>;
}

function compareVersions(left: string, right: string) {
  const a = left.split(/[.+-]/).map(part => Number(part) || 0);
  const b = right.split(/[.+-]/).map(part => Number(part) || 0);
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const difference = (a[index] || 0) - (b[index] || 0);
    if (difference) return difference;
  }
  return 0;
}

function isNewer(releaseVersion: string, releaseBuild: string, version: string, build: string) {
  const versionOrder = compareVersions(releaseVersion, version);
  return versionOrder > 0 || (versionOrder === 0 && (Number(releaseBuild) || 0) > (Number(build) || 0));
}

const styles = StyleSheet.create({
  content: { paddingBottom: 42, gap: 8 },
  card: { gap: 12 },
  infoRow: { minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  infoValue: { color: mobileTheme.text, fontSize: 13, fontWeight: '700' },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  settingCopy: { flex: 1, gap: 4 },
  title: { color: mobileTheme.text, fontSize: 14, fontWeight: '700' },
  detail: { color: mobileTheme.muted, fontSize: 12, lineHeight: 18 },
  releaseTitle: { color: mobileTheme.text, fontSize: 17, fontWeight: '800' },
  remindButton: { minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: mobileTheme.raised },
  remindText: { color: mobileTheme.accent, fontSize: 13, fontWeight: '700' },
  linkButton: { minHeight: 42, paddingHorizontal: 12, borderRadius: 9, backgroundColor: mobileTheme.raised, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  linkText: { color: mobileTheme.accent, fontSize: 13, fontWeight: '700' },
  linkArrow: { color: mobileTheme.muted, fontSize: 17 },
  status: { color: mobileTheme.success, fontSize: 12, lineHeight: 18, paddingHorizontal: 5 },
  sourceLink: { alignItems: 'center', paddingVertical: 10 },
  sourceLinkText: { color: mobileTheme.muted, fontSize: 12, textDecorationLine: 'underline' },
});
