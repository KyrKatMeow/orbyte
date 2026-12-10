import { useCallback, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Header, InlineError, PrimaryButton, ScreenFrame, SectionTitle, Surface, mobileTheme } from '../../components/AppChrome';
import { api } from '../../core/api/client';
import { useApp } from '../../core/state/app-context';

type Webhook = { id: string; name: string; avatar_url?: string; token_hint?: string; enabled?: boolean; created_at?: number; last_used_at?: number | null };
type WebhookList = { webhooks?: Webhook[] };
type WebhookSecret = { url: string; webhook?: Webhook };

export default function ChannelWebhooksRoute() {
  const { id: rawID, title: rawTitle } = useLocalSearchParams<{ id: string; title?: string }>();
  const id = String(rawID || '');
  const title = String(rawTitle || 'channel');
  const { token } = useApp();
  const [items, setItems] = useState<Webhook[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<Webhook | null>(null);
  const [name, setName] = useState('Webhook');
  const [avatarURL, setAvatarURL] = useState('');
  const [secret, setSecret] = useState<WebhookSecret | null>(null);

  const base = `/api/channels/${encodeURIComponent(id)}/webhooks`;
  const load = useCallback(async () => {
    if (!token || !id) return;
    setError(null);
    try { const result = await api.get<WebhookList>(base, token); setItems(result.webhooks || []); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load webhooks.'); }
    finally { setLoading(false); }
  }, [base, id, token]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function create() {
    if (!token || busy || !name.trim()) return;
    setBusy(true); setError(null); setNotice('');
    try {
      const result = await api.post<WebhookSecret>(base, { name: name.trim(), avatar_url: avatarURL.trim() }, token);
      setSecret(result); setName('Webhook'); setAvatarURL(''); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not create webhook.'); }
    finally { setBusy(false); }
  }

  async function update(webhook: Webhook, updates: Partial<Pick<Webhook, 'name' | 'avatar_url' | 'enabled'>>) {
    if (!token || busy) return;
    setBusy(true); setError(null); setNotice('');
    try { await api.patch(`${base}/${encodeURIComponent(webhook.id)}`, { name: updates.name ?? webhook.name, avatar_url: updates.avatar_url ?? webhook.avatar_url ?? '', ...(updates.enabled === undefined ? {} : { enabled: updates.enabled }) }, token); setEditing(null); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update webhook.'); }
    finally { setBusy(false); }
  }

  async function test(webhook: Webhook) {
    if (!token || busy) return;
    setBusy(true); setError(null); setNotice('');
    try { await api.post(`${base}/${encodeURIComponent(webhook.id)}/test`, {}, token); setNotice(`Test message sent to #${title}.`); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not send a test message.'); }
    finally { setBusy(false); }
  }

  async function rotate(webhook: Webhook) {
    if (!token || busy) return;
    setBusy(true); setError(null);
    try { setSecret(await api.post<WebhookSecret>(`${base}/${encodeURIComponent(webhook.id)}/reset-token`, {}, token)); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not rotate webhook URL.'); }
    finally { setBusy(false); }
  }

  function confirmDelete(webhook: Webhook) {
    Alert.alert('Delete webhook?', `Integrations using “${webhook.name}” will stop working.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { void (async () => { if (!token) return; setBusy(true); setError(null); try { await api.delete(`${base}/${encodeURIComponent(webhook.id)}`, token); await load(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not delete webhook.'); } finally { setBusy(false); } })(); } },
    ]);
  }

  function actions(webhook: Webhook) {
    Alert.alert(webhook.name, 'Manage this channel integration.', [
      { text: 'Edit', onPress: () => { setEditing(webhook); setName(webhook.name); setAvatarURL(webhook.avatar_url || ''); } },
      { text: webhook.enabled === false ? 'Enable' : 'Disable', onPress: () => void update(webhook, { enabled: webhook.enabled === false }) },
      { text: 'Send test message', onPress: () => void test(webhook) },
      { text: 'Rotate URL', style: 'destructive', onPress: () => Alert.alert('Rotate webhook URL?', 'The old URL will stop working immediately.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Rotate', style: 'destructive', onPress: () => void rotate(webhook) }]) },
      { text: 'Delete', style: 'destructive', onPress: () => confirmDelete(webhook) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  return <ScreenFrame><Header title="Webhooks" subtitle={`Connected to #${title}`} onBack action={() => void load()} actionLabel="↻"/>
    <ScrollView contentContainerStyle={styles.content}>
      {error ? <InlineError message={error} retry={() => void load()}/> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      <SectionTitle>Create</SectionTitle>
      <Surface contentStyle={styles.create}>
        <TextInput value={name} onChangeText={value => setName(value.slice(0, 80))} placeholder="Webhook name" placeholderTextColor={mobileTheme.muted} style={styles.input}/>
        <TextInput value={avatarURL} onChangeText={value => setAvatarURL(value.slice(0, 1200))} placeholder="Avatar URL (optional)" placeholderTextColor={mobileTheme.muted} autoCapitalize="none" autoCorrect={false} keyboardType="url" style={styles.input}/>
        <PrimaryButton title={busy ? 'Working…' : '＋  Create Webhook'} disabled={busy || !name.trim()} onPress={() => void create()}/>
        <Text style={styles.muted}>Webhook URLs can post messages into #{title}. Treat the URL like a password and share it only with trusted services.</Text>
      </Surface>
      <SectionTitle trailing={loading ? 'Loading…' : `${items.length}`}>Channel Webhooks</SectionTitle>
      {!loading && !items.length && !error ? <Surface contentStyle={styles.empty}><Text style={styles.emptyIcon}>⌘</Text><Text style={styles.title}>No webhooks yet</Text><Text style={styles.muted}>Create one to connect an external service to this channel.</Text></Surface> : null}
      {items.map((webhook, index) => <Surface key={webhook.id} contentStyle={styles.webhook}>
        <View style={styles.hookAvatar}><Text style={styles.hookGlyph}>{(webhook.name || 'W').slice(0, 1).toUpperCase()}</Text></View>
        <View style={styles.hookDetails}><Text style={styles.title}>{webhook.name}{webhook.enabled === false ? ' · Disabled' : ''}</Text><Text numberOfLines={1} style={styles.muted}>ID {webhook.id} · token …{webhook.token_hint || '—'}</Text><Text style={styles.muted}>{webhook.last_used_at ? `Last used ${relativeDate(webhook.last_used_at)}` : 'Never used'}</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Actions for ${webhook.name}`} onPress={() => actions(webhook)} style={styles.more}><Text style={styles.moreText}>•••</Text></Pressable>
        {index < items.length - 1 ? <View style={styles.divider}/> : null}
      </Surface>)}
    </ScrollView>
    <Modal visible={editing !== null} transparent animationType="fade" onRequestClose={() => setEditing(null)}><View style={styles.scrim}><View style={styles.dialog}><View style={styles.dialogHead}><Text style={styles.dialogTitle}>Edit Webhook</Text><Pressable accessibilityLabel="Close" onPress={() => setEditing(null)}><Text style={styles.close}>×</Text></Pressable></View><TextInput value={name} onChangeText={setName} placeholder="Webhook name" placeholderTextColor={mobileTheme.muted} style={styles.input}/><TextInput value={avatarURL} onChangeText={setAvatarURL} placeholder="Avatar URL (optional)" placeholderTextColor={mobileTheme.muted} autoCapitalize="none" style={styles.input}/><PrimaryButton title={busy ? 'Saving…' : 'Save changes'} disabled={busy || !name.trim() || !editing} onPress={() => editing && void update(editing, { name: name.trim(), avatar_url: avatarURL.trim() })}/></View></View></Modal>
    <Modal visible={secret !== null} transparent animationType="fade" onRequestClose={() => setSecret(null)}><View style={styles.scrim}><View style={styles.dialog}><View style={styles.dialogHead}><Text style={styles.dialogTitle}>Webhook URL</Text><Pressable accessibilityLabel="Close" onPress={() => setSecret(null)}><Text style={styles.close}>×</Text></Pressable></View><Text style={styles.muted}>This URL is shown only once. Anyone with it can post to #{title}.</Text><Text selectable style={styles.secret}>{secret?.url}</Text><PrimaryButton title="Copy URL" onPress={() => { if (secret) void Clipboard.setStringAsync(secret.url); setNotice('Webhook URL copied.'); setSecret(null); }}/><PrimaryButton title="Done" secondary onPress={() => setSecret(null)}/></View></View></Modal>
  </ScreenFrame>;
}

function relativeDate(value: number) { const date = new Date(value > 10_000_000_000 ? value : value * 1000); return Number.isNaN(date.getTime()) ? 'Recently' : date.toLocaleString(); }

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 36, gap: 5 }, create: { gap: 10 }, input: { minHeight: 45, borderWidth: 1, borderColor: mobileTheme.border, backgroundColor: mobileTheme.background, borderRadius: 12, paddingHorizontal: 12, color: mobileTheme.text }, muted: { color: mobileTheme.muted, fontSize: 12, lineHeight: 17 }, notice: { color: mobileTheme.success, paddingHorizontal: 4, paddingVertical: 6, fontSize: 13 },
  empty: { alignItems: 'center', padding: 24, gap: 8 }, emptyIcon: { color: mobileTheme.accent, fontSize: 26 }, title: { color: mobileTheme.text, fontSize: 14, fontWeight: '700' },
  webhook: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 78 }, hookAvatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: `${mobileTheme.accent}30` }, hookGlyph: { color: mobileTheme.accent, fontWeight: '800', fontSize: 18 }, hookDetails: { flex: 1, minWidth: 0, gap: 2 }, more: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: mobileTheme.raised }, moreText: { color: mobileTheme.secondary, fontSize: 14, fontWeight: '800', letterSpacing: 1 }, divider: { position: 'absolute', bottom: 0, left: 54, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: mobileTheme.border },
  scrim: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: '#000a' }, dialog: { width: '100%', maxWidth: 520, alignSelf: 'center', gap: 12, padding: 18, borderRadius: 20, borderWidth: 1, borderColor: mobileTheme.border, backgroundColor: mobileTheme.surface }, dialogHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, dialogTitle: { color: mobileTheme.text, fontSize: 18, fontWeight: '800' }, close: { color: mobileTheme.secondary, fontSize: 25 }, secret: { color: mobileTheme.text, padding: 12, borderRadius: 12, backgroundColor: mobileTheme.background, fontSize: 12 },
});
