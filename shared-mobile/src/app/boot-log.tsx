import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { mobileTheme, Header, ScreenFrame, Surface} from '../components/AppChrome';
import { clearBootLog, getBootLog, subscribeBootLog } from '../core/diagnostics/boot-log';

export default function BootLogScreen() {
  const [entries, setEntries] = useState(getBootLog());
  const [status, setStatus] = useState('');
  useEffect(() => subscribeBootLog(() => setEntries(getBootLog())), []);
  const exportLog = async () => {
    try {
      await Clipboard.setStringAsync(entries.map(entry => `${new Date(entry.at).toLocaleTimeString()} [${entry.level}] ${entry.message}`).join('\n'));
      setStatus('Log copied to clipboard.');
    } catch { setStatus('Could not copy the log.'); }
  };
  return <ScreenFrame>
    <Header title="Startup log" onBack action={exportLog} actionLabel="Copy" />
    <View style={styles.toolbar}>
      <Text style={styles.note}>Stored on this device. Session tokens and message contents are never included.</Text>
      <Pressable accessibilityRole="button" onPress={() => { clearBootLog(); setStatus('Log cleared.'); }}><Text style={styles.clear}>Clear</Text></Pressable>
    </View>
    {status ? <Text style={styles.status}>{status}</Text> : null}
    <ScrollView contentContainerStyle={styles.content}>
      <Surface contentStyle={styles.panel}>
        {entries.length ? entries.map((entry, index) => <View key={`${entry.at}-${index}`} style={styles.line}>
          <Text style={styles.time}>{new Date(entry.at).toLocaleTimeString()}</Text>
          <Text style={[styles.level, entry.level === 'ERROR' && styles.error, entry.level === 'WARN' && styles.warn]}>{entry.level}</Text>
          <Text selectable style={styles.message}>{entry.message}</Text>
        </View>) : <Text style={styles.empty}>No startup entries yet. Turn on Verbose boot in Settings, then restart or reload Orbyte.</Text>}
      </Surface>
    </ScrollView>
  </ScreenFrame>;
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  note: { color: mobileTheme.muted, fontSize: 11, lineHeight: 16, flex: 1 }, clear: { color: '#aab2ff', fontSize: 12, fontWeight: '700', padding: 6 },
  status: { color: '#80d9a4', fontSize: 12, paddingHorizontal: 18, paddingBottom: 8 }, content: { padding: 14, paddingBottom: 120 },
  panel: { padding: 12, gap: 0 }, line: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#34343d' },
  time: { color: '#80808b', fontSize: 10, fontVariant: ['tabular-nums'], width: 68, paddingTop: 1 }, level: { color: '#8fa4ff', fontSize: 10, fontWeight: '800', width: 36 }, warn: { color: '#efbd62' }, error: { color: '#ff777d' },
  message: { color: '#e2e2e8', flex: 1, fontSize: 11, lineHeight: 16 }, empty: { color: mobileTheme.muted, fontSize: 13, lineHeight: 19, padding: 12 },
});
