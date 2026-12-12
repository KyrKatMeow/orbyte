import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { Header, InlineError, mobileTheme, PrimaryButton, ScreenFrame, SectionTitle, Surface } from '../components/AppChrome';
import { api } from '../core/api/client';
import { useApp } from '../core/state/app-context';

type CodeResponse = { code: string; expires_at: number };
type StatusResponse = { status: string; expires_at?: number | null };

export default function ConnectByteRoute() {
  const { token } = useApp();
  const [pairing, setPairing] = useState<CodeResponse | null>(null);
  const [status, setStatus] = useState('Generate a one-time code to connect Byte.');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const pollGeneration = useRef(0);

  const refreshStatus = useCallback(async (pairingCode: CodeResponse) => {
    if (!token) return;
    const generation = pollGeneration.current;
    try {
      const result = await api.get<StatusResponse>('/api/byte/code/status', token);
      if (generation !== pollGeneration.current) return;
      if (result.status === 'connected') {
        setStatus('Byte connected successfully.'); setPairing(null); setSecondsLeft(0); return;
      }
      if (['expired', 'revoked', 'replaced'].includes(result.status) || Date.now() >= pairingCode.expires_at) {
        setStatus('This code is no longer active. Generate a new one to connect Byte.'); setPairing(null); setSecondsLeft(0); return;
      }
      setStatus(result.status === 'connecting' ? 'Byte is finishing the connection…' : 'Waiting for Byte to enter this code…');
    } catch (cause) {
      if (generation === pollGeneration.current) setError(cause instanceof Error ? cause.message : 'Could not check the pairing status.');
    }
  }, [token]);

  useEffect(() => {
    if (!pairing) return;
    pollGeneration.current += 1;
    const generation = pollGeneration.current;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async () => {
      if (!active || generation !== pollGeneration.current) return;
      await refreshStatus(pairing);
      if (active && generation === pollGeneration.current && pairing) timer = setTimeout(poll, 3000);
    };
    void poll();
    const countdown = setInterval(() => setSecondsLeft(Math.max(0, Math.ceil((pairing.expires_at - Date.now()) / 1000))), 1000);
    return () => { active = false; if (timer) clearTimeout(timer); clearInterval(countdown); pollGeneration.current += 1; };
  }, [pairing, refreshStatus]);

  async function generateCode() {
    if (!token || busy) return;
    setBusy(true); setError(null);
    try {
      const result = await api.post<CodeResponse>('/api/byte/code/get', {}, token);
      pollGeneration.current += 1;
      setPairing(result); setSecondsLeft(Math.max(0, Math.ceil((result.expires_at - Date.now()) / 1000)));
      setStatus('Waiting for Byte to enter this code…');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not create a connection code.'); }
    finally { setBusy(false); }
  }

  async function cancelCode() {
    if (!token || busy) return;
    setBusy(true); setError(null);
    try {
      await api.post('/api/byte/code/revoke', {}, token);
      pollGeneration.current += 1; setPairing(null); setSecondsLeft(0); setStatus('Connection code cancelled.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not cancel this code.'); }
    finally { setBusy(false); }
  }

  return <ScreenFrame>
    <Header title="Connect Byte" onBack />
    <ScrollView contentContainerStyle={styles.content}>
      {error ? <InlineError message={error} retry={() => { setError(null); if (pairing) void refreshStatus(pairing); }} /> : null}
      <SectionTitle>One-time code</SectionTitle>
      <Surface contentStyle={styles.card}>
        <Text style={styles.heading}>Connect Byte</Text>
        <Text style={styles.detail}>Generate a code here, then enter it in Byte. Orbyte securely pairs the apps without sending your password or session to Byte.</Text>
        <View accessibilityLabel={pairing ? `Connection code ${pairing.code}` : 'No connection code'} style={styles.codeBox}><Text selectable style={styles.code}>{pairing?.code || '────────'}</Text></View>
        {pairing ? <Text style={styles.expiry}>Expires in {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}</Text> : null}
        <Text style={[styles.status, status.startsWith('Byte connected') && styles.success]}>{status}</Text>
        <PrimaryButton title={busy ? 'Working…' : pairing ? 'Create a new code' : 'Generate code'} disabled={busy} onPress={() => void generateCode()} />
        {pairing ? <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={() => void Share.share({ message: pairing.code })} style={styles.secondaryButton}><Text style={styles.secondaryText}>Share code</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void cancelCode()} style={styles.secondaryButton}><Text style={styles.danger}>Cancel code</Text></Pressable>
        </View> : null}
      </Surface>
      <Text style={styles.footnote}>Codes expire after 10 minutes and can connect one Byte app. Keep the code private until Byte confirms the connection.</Text>
    </ScrollView>
  </ScreenFrame>;
}

const styles = StyleSheet.create({ content: { paddingHorizontal: 16, paddingBottom: 112 }, card: { gap: 12, paddingVertical: 16 }, heading: { color: mobileTheme.text, fontSize: 18, fontWeight: '800' }, detail: { color: mobileTheme.secondary, fontSize: 13, lineHeight: 19 }, codeBox: { minHeight: 78, justifyContent: 'center', alignItems: 'center', borderRadius: 12, backgroundColor: mobileTheme.background }, code: { color: mobileTheme.text, fontFamily: 'monospace', fontSize: 27, fontWeight: '800', letterSpacing: 2 }, expiry: { color: mobileTheme.muted, textAlign: 'center', fontSize: 12, fontVariant: ['tabular-nums'] }, status: { color: mobileTheme.secondary, fontSize: 12, textAlign: 'center' }, success: { color: mobileTheme.success }, actions: { flexDirection: 'row', gap: 10 }, secondaryButton: { flex: 1, minHeight: 42, borderRadius: 8, backgroundColor: mobileTheme.raised, justifyContent: 'center', alignItems: 'center' }, secondaryText: { color: mobileTheme.accent, fontWeight: '700' }, danger: { color: mobileTheme.danger, fontWeight: '700' }, footnote: { paddingHorizontal: 6, paddingTop: 10, color: mobileTheme.muted, fontSize: 12, lineHeight: 18 } });
