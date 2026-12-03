import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AppProvider, useApp } from '../core/state/app-context';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BetaExperience } from '../components/BetaExperience';
import { getBootLog, isVerboseBootEnabled, subscribeBootLog } from '../core/diagnostics/boot-log';
import { useEffect, useRef, useState, type ElementRef } from 'react';

export default function RootLayout() {
  return (
    <SafeAreaProvider style={{ flex: 1 }}>
      <AppProvider>
        <StatusBar style="light" />
        <View style={{ flex: 1, backgroundColor: '#000000' }}>
          <BetaExperience />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#000000' }, animation: Platform.OS === 'ios' ? 'slide_from_right' : 'fade_from_bottom' }} />
          <StartupLogOverlay />
        </View>
      </AppProvider>
    </SafeAreaProvider>
  );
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
