import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { mobileTheme, Header, InlineError, NativeRow, PrimaryButton, ScreenFrame, SectionTitle, Surface} from '../components/AppChrome';
import { api } from '../core/api/client';
import { useApp } from '../core/state/app-context';

type SecurityState = { email_enabled: boolean; email_verified: boolean; masked_email: string; backup_codes_remaining: number };
type Session = { id: string; current: boolean; device_name: string; created_at: number; expires_at: number };

export default function SecuritySettings() {
  const { token } = useApp();
  const [security, setSecurity] = useState<SecurityState | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      const [factor, active] = await Promise.all([
        api.get<SecurityState>('/api/account/2fa', token),
        api.get<{ sessions: Session[] }>('/api/account/sessions', token),
      ]);
      setSecurity(factor);
      setSessions(active.sessions || []);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load account security.'); }
  }, [token]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function toggleTwoFactor() {
    if (!token || !security || busy) return;
    if (!password) { setError('Enter your current password to change two-factor authentication.'); return; }
    setBusy(true); setError(null);
    try {
      const result = await api.post<{ backup_codes?: string[] }>(`/api/account/2fa/email/${security.email_enabled ? 'disable' : 'enable'}`, { password }, token);
      setPassword('');
      if (result.backup_codes?.length) Alert.alert('Save your recovery codes', result.backup_codes.join('\n'), [{ text: 'Done' }]);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not update two-factor authentication.'); }
    finally { setBusy(false); }
  }

  async function regenerateCodes() {
    if (!token || busy) return;
    if (!password) { setError('Enter your current password to replace the recovery codes.'); return; }
    setBusy(true); setError(null);
    try {
      const result = await api.post<{ backup_codes: string[] }>('/api/account/2fa/backup-codes/regenerate', { password }, token);
      setPassword('');
      Alert.alert('New recovery codes', `${result.backup_codes.join('\n')}\n\nYour previous codes have been invalidated.`, [{ text: 'Done' }]);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not regenerate recovery codes.'); }
    finally { setBusy(false); }
  }

  async function revokeSession(id: string) {
    if (!token || busy) return;
    setBusy(true); setError(null);
    try { await api.delete(`/api/account/sessions/${encodeURIComponent(id)}`, token); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not revoke that session.'); }
    finally { setBusy(false); }
  }

  async function revokeOthers() {
    if (!token || busy) return;
    setBusy(true); setError(null);
    try { await api.post('/api/account/sessions/logout-others', {}, token); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not revoke other sessions.'); }
    finally { setBusy(false); }
  }

  return <ScreenFrame><Header title="Account Security" onBack/><ScrollView contentContainerStyle={styles.content}>
    {error ? <InlineError message={error} retry={() => void load()}/> : null}
    <SectionTitle>Two-factor authentication</SectionTitle>
    <Surface contentStyle={styles.card}>
      <Text style={styles.copy}>{security?.email_verified ? `Email verification codes will be sent to ${security.masked_email}.` : 'Verify an email address on your account before enabling email verification.'}</Text>
      <Text style={[styles.state, { color: security?.email_enabled ? '#70d69a' : mobileTheme.muted }]}>{security?.email_enabled ? 'Email two-factor authentication is on' : 'Email two-factor authentication is off'}</Text>
      <TextInput value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" placeholder="Current password" placeholderTextColor={mobileTheme.muted} style={styles.input}/>
      <PrimaryButton title={busy ? 'Working…' : security?.email_enabled ? 'Disable email 2FA' : 'Enable email 2FA'} disabled={busy || !security?.email_verified} onPress={() => void toggleTwoFactor()}/>
      {security?.email_enabled ? <><Text style={styles.copy}>Unused recovery codes: {security.backup_codes_remaining}</Text><PrimaryButton title="Regenerate recovery codes" disabled={busy} onPress={() => void regenerateCodes()}/></> : null}
    </Surface>
    <SectionTitle trailing={`${sessions.length}`}>Active sessions</SectionTitle>
    <Text style={styles.copy}>Revoke a device you no longer use. This session is protected from remote revocation.</Text>
    {sessions.length ? <Surface contentStyle={{ paddingVertical: 2 }}>{sessions.map(session => <NativeRow key={session.id} title={session.device_name || 'Orbyte session'} subtitle={`${session.current ? 'This device' : 'Signed in'} · expires ${new Date(session.expires_at).toLocaleDateString()}`} symbol={session.current ? '●' : '▣'} trailing={session.current ? <Text style={styles.current}>Current</Text> : <Text onPress={() => Alert.alert('Sign out this device?', session.device_name, [{ text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: () => void revokeSession(session.id) }])} style={styles.revoke}>Revoke</Text>}/>)}</Surface> : <Text style={styles.copy}>No active sessions found.</Text>}
    {sessions.filter(s => !s.current).length ? <View style={styles.action}><PrimaryButton title="Sign out all other devices" disabled={busy} onPress={() => Alert.alert('Sign out other devices?', 'They will need to sign in again.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Sign Out', style: 'destructive', onPress: () => void revokeOthers() }])}/></View> : null}
  </ScrollView></ScreenFrame>;
}

const styles = StyleSheet.create({ content: { paddingBottom: 120, gap: 8 }, card: { gap: 12 }, copy: { color: mobileTheme.muted, fontSize: 13, lineHeight: 19 }, state: { fontSize: 14, fontWeight: '700' }, input: { minHeight: 50, borderRadius: 15, paddingHorizontal: 15, borderWidth: 1, borderColor: '#38383f', backgroundColor: mobileTheme.surface, color: '#fff' }, current: { color: '#78d89e', fontWeight: '700', fontSize: 12 }, revoke: { color: '#ff777e', fontWeight: '700', padding: 8 }, action: { marginTop: 8 } });
