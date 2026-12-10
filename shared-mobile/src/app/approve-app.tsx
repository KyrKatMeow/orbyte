import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Header, InlineError, mobileTheme, PrimaryButton, ScreenFrame, SectionTitle, Surface } from '../components/AppChrome';
import { api, ApiError } from '../core/api/client';
import { useApp } from '../core/state/app-context';

type OAuthPreview = { app: { id: string; name: string; description?: string | null }; permissions: { scope: string; label: string; description: string; risk: string }[] };

export default function ApproveAppRoute() {
  const { token } = useApp();
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<OAuthPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  function updateCode(value: string) {
    const raw = value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    setCode(raw.match(/.{1,4}/g)?.join('-') || '');
  }

  async function review() {
    const raw = code.replace(/-/g, '');
    if (raw.length !== 12 || busy) return;
    setBusy(true); setError(null); setNotice('');
    try { setPreview(await api.get<OAuthPreview>(`/api/oauth2/device/preview?user_code=${encodeURIComponent(raw)}`)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not check this code.'); }
    finally { setBusy(false); }
  }

  async function decide(approve: boolean) {
    const raw = code.replace(/-/g, '');
    if (!token || !preview || busy) return;
    setBusy(true); setError(null);
    try {
      const response = await api.post<{ status: string }>('/api/oauth2/device/authorize', { user_code: raw, approve }, token);
      setNotice(response.status === 'approved' ? `Connected ${preview.app.name}. The app can finish signing in.` : 'Request denied. The app was not connected.');
      setPreview(null);
    } catch (cause) {
      if (cause instanceof ApiError && [400, 409, 410].includes(cause.status)) {
        setNotice('This request expired or was already handled. Start a new request in the app.'); setPreview(null);
      } else setError(cause instanceof Error ? cause.message : 'Could not respond to this request.');
    } finally { setBusy(false); }
  }

  return <ScreenFrame>
    <Header title="Approve an app" onBack />
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {error ? <InlineError message={error} /> : null}
      {notice ? <Surface contentStyle={styles.notice}><Text style={styles.noticeText}>{notice}</Text></Surface> : null}
      <SectionTitle>Connect Byte</SectionTitle>
      <Surface contentStyle={styles.card}>
        <Text style={styles.detail}>Enter the one-time code shown in Byte. Orbyte will show you the app and the access it is requesting before you approve.</Text>
        <TextInput accessibilityLabel="One-time app code" value={code} onChangeText={updateCode} autoCapitalize="characters" autoCorrect={false} maxLength={14} placeholder="ABCD-EFGH-JKLM" placeholderTextColor={mobileTheme.muted} style={styles.codeInput} />
        <PrimaryButton title={busy ? 'Checking…' : 'Review connection'} disabled={busy || code.replace(/-/g, '').length !== 12} onPress={() => void review()} />
      </Surface>
      {preview ? <Surface contentStyle={styles.preview}>
        <Text style={styles.appName}>{preview.app.name}</Text>
        {preview.app.description ? <Text style={styles.detail}>{preview.app.description}</Text> : null}
        <Text style={styles.permissionsTitle}>Requested access</Text>
        {preview.permissions.map(permission => <View key={permission.scope} style={styles.permission}>
          <Text style={styles.permissionName}>{permission.label}</Text>
          <Text style={styles.detail}>{permission.description}</Text>
          {permission.risk && permission.risk !== 'low' ? <Text style={styles.risk}>{permission.risk.toUpperCase()} RISK</Text> : null}
        </View>)}
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void decide(false)} style={[styles.actionButton, styles.deny]}><Text style={styles.actionText}>Deny</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void decide(true)} style={[styles.actionButton, styles.approve]}><Text style={styles.actionText}>Approve</Text></Pressable>
        </View>
      </Surface> : null}
    </ScrollView>
  </ScreenFrame>;
}

const styles = StyleSheet.create({ content: { paddingHorizontal: 16, paddingBottom: 112, gap: 5 }, card: { gap: 12, paddingVertical: 15 }, detail: { color: mobileTheme.secondary, fontSize: 13, lineHeight: 19 }, codeInput: { minHeight: 52, borderRadius: 8, backgroundColor: mobileTheme.background, color: mobileTheme.text, borderWidth: 1, borderColor: mobileTheme.border, paddingHorizontal: 14, fontFamily: 'monospace', fontSize: 17, fontWeight: '700', letterSpacing: 1 }, notice: { marginTop: 8 }, noticeText: { color: mobileTheme.success, fontSize: 13, lineHeight: 19 }, preview: { gap: 12, paddingVertical: 15 }, appName: { color: mobileTheme.text, fontSize: 19, fontWeight: '800' }, permissionsTitle: { color: mobileTheme.secondary, fontSize: 13, fontWeight: '800', marginTop: 4 }, permission: { gap: 3, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: mobileTheme.border, paddingTop: 10 }, permissionName: { color: mobileTheme.text, fontWeight: '700', fontSize: 14 }, risk: { color: '#f0bd62', fontSize: 10, fontWeight: '800', letterSpacing: 0.6 }, actions: { flexDirection: 'row', gap: 10, marginTop: 4 }, actionButton: { flex: 1, minHeight: 46, justifyContent: 'center', alignItems: 'center', borderRadius: 8 }, deny: { backgroundColor: mobileTheme.raised }, approve: { backgroundColor: mobileTheme.accent }, actionText: { color: '#fff', fontSize: 14, fontWeight: '700' } });
