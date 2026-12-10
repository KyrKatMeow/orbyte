import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { EmptyState, Header, InlineError, PrimaryButton, ScreenFrame, mobileTheme } from '../components/AppChrome';
import { api, apiRequest } from '../core/api/client';
import { forgetGuestReceipt, listGuestReceipts, saveGuestReceipt, type GuestReceipt } from '../core/support/guest-receipts';

type Request = { id: string; username: string; subject: string; category: string; status: string };
type Message = { id: string; message: string; author_display_name?: string; author_username?: string; is_staff?: boolean | number };
type Challenge = { challenge_id: string; prompt: string; choices: { value: string; accessibility_label?: string }[] };
type ViewMode = 'list' | 'open' | 'new' | 'challenge' | 'receipt' | 'detail';
const categories = ['account', 'technical', 'billing', 'safety', 'other'];

export default function GuestSupportRoute() {
  const [mode, setMode] = useState<ViewMode>('list');
  const [receipts, setReceipts] = useState<GuestReceipt[]>([]);
  const [receipt, setReceipt] = useState<GuestReceipt | null>(null);
  const [request, setRequest] = useState<Request | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [username, setUsername] = useState('');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('account');
  const [message, setMessage] = useState('');
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [existingID, setExistingID] = useState('');
  const [existingKey, setExistingKey] = useState('');
  const [reply, setReply] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSaved = useCallback(async () => {
    try { setReceipts(await listGuestReceipts()); }
    catch { setError('Saved receipt keys could not be loaded on this device.'); }
  }, []);
  useEffect(() => { void Promise.resolve().then(loadSaved); }, [loadSaved]);

  const openRequest = async (item: GuestReceipt) => {
    setBusy(true); setError(null);
    try {
      const result = await apiRequest<{ request: Request; messages: Message[] }>(`/api/support/guest-requests/${encodeURIComponent(item.id)}`, { headers: { 'X-Orbyte-Support-Access': item.key } });
      setReceipt(item); setRequest(result.request); setMessages(result.messages || []); setMode('detail');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not open this request.'); }
    finally { setBusy(false); }
  };

  const addExisting = async () => {
    const item = { id: existingID.trim(), key: existingKey.trim() };
    if (!item.id || item.key.length < 32 || busy) return;
    setBusy(true); setError(null);
    try {
      const result = await apiRequest<{ request: Request; messages: Message[] }>(`/api/support/guest-requests/${encodeURIComponent(item.id)}`, { headers: { 'X-Orbyte-Support-Access': item.key } });
      await saveGuestReceipt(item);
      await loadSaved();
      setReceipt(item); setRequest(result.request); setMessages(result.messages || []); setExistingID(''); setExistingKey(''); setMode('detail');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Request ID or receipt key was not accepted.'); }
    finally { setBusy(false); }
  };

  const getChallenge = async () => {
    if (busy) return;
    setBusy(true); setError(null);
    try { setChallenge(await api.get<Challenge>('/api/captcha/challenge?action=support_request')); setMode('challenge'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load the human check.'); }
    finally { setBusy(false); }
  };

  const createRequest = async (choice: string) => {
    if (!challenge || busy) return;
    setBusy(true); setError(null);
    try {
      const verification = await api.post<{ token: string }>('/api/captcha/verify', { challenge_id: challenge.challenge_id, choice });
      const result = await api.post<{ request: Request; access_key: string }>('/api/support/guest-requests', {
        username: username.trim(), subject: subject.trim(), category, message: message.trim(), captcha_token: verification.token,
      });
      const item = { id: result.request.id, key: result.access_key };
      setReceipt(item); setRequest(result.request); setChallenge(null); setMode('receipt');
      try { await saveGuestReceipt(item); await loadSaved(); }
      catch { setError('Request created, but its receipt key could not be saved. Copy it before leaving this screen.'); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Request could not be sent.'); setChallenge(null); setMode('new'); }
    finally { setBusy(false); }
  };

  const sendReply = async () => {
    if (!receipt || !reply.trim() || busy) return;
    setBusy(true); setError(null);
    try {
      await apiRequest(`/api/support/guest-requests/${encodeURIComponent(receipt.id)}/messages`, { method: 'POST', headers: { 'X-Orbyte-Support-Access': receipt.key }, body: { message: reply.trim() } });
      setReply(''); await openRequest(receipt);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Reply could not be sent.'); }
    finally { setBusy(false); }
  };

  const goList = () => { setMode('list'); setError(null); setChallenge(null); void loadSaved(); };
  const pageTitle = mode === 'new' ? 'New Guest Request' : mode === 'open' ? 'Open Guest Request' : mode === 'challenge' ? 'Verification' : mode === 'receipt' ? 'Request Created' : mode === 'detail' ? request?.subject || 'Guest Request' : 'Guest Support';
  return <ScreenFrame padded={false}><Header title={pageTitle} onBack/>
    {mode !== 'list' ? <Pressable onPress={goList} style={styles.back}><Text style={styles.link}>‹ Guest support</Text></Pressable> : null}
    {error ? <View style={styles.error}><InlineError message={error}/></View> : null}
    {mode === 'list' ? <ScrollView contentContainerStyle={styles.content}>
      <Pressable onPress={() => { setMode('new'); setError(null); }} style={styles.card}><Text style={styles.cardTitle}>Create a guest request  ›</Text><Text style={styles.muted}>Ask for help without signing in.</Text></Pressable>
      <Pressable onPress={() => { setMode('open'); setError(null); }} style={styles.card}><Text style={styles.cardTitle}>Open with a receipt key  ›</Text><Text style={styles.muted}>Use the private key from another device.</Text></Pressable>
      <Text style={styles.note}>Guest requests are not linked to a verified account. Keep the receipt key private; it is required to read replies.</Text>
      <Text style={styles.section}>Saved requests</Text>
      {receipts.length ? receipts.map(item => <View key={item.id} style={styles.card}><Pressable onPress={() => void openRequest(item)}><Text style={styles.cardTitle}>Support request  ›</Text><Text selectable style={styles.muted}>{item.id}</Text></Pressable><Pressable onPress={() => { void forgetGuestReceipt(item.id).then(loadSaved).catch(() => setError('Could not forget this key.')); }}><Text style={styles.forget}>Forget from this device</Text></Pressable></View>) : <EmptyState symbol="⌁" title="No saved guest requests" detail="Create one or enter a receipt key from another device."/>}
    </ScrollView> : null}
    {mode === 'open' ? <ScrollView contentContainerStyle={styles.content}><Text style={styles.section}>Request access</Text><TextInput placeholder="Request ID" placeholderTextColor={mobileTheme.muted} autoCapitalize="none" autoCorrect={false} value={existingID} onChangeText={setExistingID} style={styles.input}/><TextInput placeholder="Receipt key" placeholderTextColor={mobileTheme.muted} autoCapitalize="none" autoCorrect={false} secureTextEntry value={existingKey} onChangeText={setExistingKey} style={styles.input}/><PrimaryButton title={busy ? 'Checking…' : 'Open request'} onPress={() => void addExisting()} disabled={busy || !existingID.trim() || existingKey.trim().length < 32}/></ScrollView> : null}
    {mode === 'new' ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}><Text style={styles.section}>Account</Text><TextInput placeholder="Username for the account you need help with" placeholderTextColor={mobileTheme.muted} autoCapitalize="none" autoCorrect={false} value={username} onChangeText={setUsername} style={styles.input}/><Text style={styles.note}>This username is an unverified claim, used only to help support staff identify the account.</Text><Text style={styles.section}>Request</Text><TextInput placeholder="Subject" placeholderTextColor={mobileTheme.muted} value={subject} onChangeText={setSubject} maxLength={120} style={styles.input}/><View style={styles.categories}>{categories.map(item => <Pressable key={item} onPress={() => setCategory(item)} style={[styles.chip, category === item && styles.selected]}><Text style={styles.chipText}>{item}</Text></Pressable>)}</View><TextInput multiline placeholder="Describe the issue" placeholderTextColor={mobileTheme.muted} value={message} onChangeText={setMessage} maxLength={4000} style={[styles.input, styles.multiline]}/><PrimaryButton title={busy ? 'Preparing…' : 'Continue to human check'} onPress={() => void getChallenge()} disabled={busy || username.trim().length < 2 || subject.trim().length < 3 || !message.trim()}/><Text style={styles.note}>A one-use human check and rate limit protect guest support intake.</Text></ScrollView> : null}
    {mode === 'challenge' && challenge ? <View style={styles.content}><Text style={styles.section}>Confirm you’re human</Text><Text style={styles.muted}>{challenge.prompt}</Text><View style={styles.choices}>{challenge.choices.map(choice => <Pressable key={choice.value} accessibilityRole="button" accessibilityLabel={choice.accessibility_label || choice.value} disabled={busy} onPress={() => void createRequest(choice.value)} style={styles.choice}><Text style={styles.glyph}>{choice.value}</Text></Pressable>)}</View><PrimaryButton title="Get a new check" onPress={() => void getChallenge()} disabled={busy} secondary/></View> : null}
    {mode === 'receipt' && receipt ? <ScrollView contentContainerStyle={styles.content}><Text style={styles.success}>✓ Request created</Text><Text style={styles.muted}>Save this private receipt key. You need it to open the request from another device.</Text><Text style={styles.label}>REQUEST ID</Text><Text selectable style={styles.monospace}>{receipt.id}</Text><Text style={styles.label}>RECEIPT KEY</Text><Pressable onPress={() => setShowKey(value => !value)} style={styles.card}><Text selectable={showKey} style={styles.monospace}>{showKey ? receipt.key : '••••••••••••••••••••••••••••••••'}</Text><Text style={styles.link}>{showKey ? 'Hide' : 'Show'} key</Text></Pressable><PrimaryButton title="Copy ID and receipt key" onPress={() => { void Clipboard.setStringAsync(`Orbyte support request ID: ${receipt.id}\nReceipt key: ${receipt.key}`).catch(() => setError('Could not copy the receipt key. Select and save it above.')); }}/><PrimaryButton title="Open request conversation" onPress={() => void openRequest(receipt)}/><PrimaryButton title="Done" secondary onPress={goList}/></ScrollView> : null}
    {mode === 'detail' && request && receipt ? <><View style={styles.detailHead}><Text style={styles.muted}>{request.category} · {request.status.replace('_', ' ')}</Text><Text style={styles.note}>Request for {request.username}</Text></View><FlatList data={messages} keyExtractor={item => item.id} contentContainerStyle={styles.messages} onRefresh={() => void openRequest(receipt)} refreshing={busy && messages.length > 0} renderItem={({ item }) => <View style={[styles.bubble, !item.is_staff && styles.ownBubble]}><Text style={styles.author}>{item.author_display_name || item.author_username || 'Support'}{item.is_staff ? ' · STAFF' : ''}</Text><Text style={styles.body}>{item.message}</Text></View>}/>{request.status === 'closed' ? <Text style={styles.note}>This request is closed.</Text> : <View style={styles.composer}><TextInput multiline placeholder="Write a reply…" placeholderTextColor={mobileTheme.muted} value={reply} onChangeText={setReply} maxLength={4000} style={[styles.input, styles.replyInput]}/><Pressable accessibilityRole="button" accessibilityLabel="Send reply" disabled={!reply.trim() || busy} onPress={() => void sendReply()} style={[styles.send, (!reply.trim() || busy) && styles.disabled]}><Text style={styles.sendText}>➤</Text></Pressable></View>}</> : null}
  </ScreenFrame>;
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 36 }, back: { paddingHorizontal: 16, paddingTop: 10 }, link: { color: mobileTheme.accent, fontWeight: '700' }, error: { paddingHorizontal: 14 }, card: { padding: 15, borderRadius: 15, backgroundColor: mobileTheme.surface, gap: 6 }, cardTitle: { color: mobileTheme.text, fontSize: 15, fontWeight: '700' }, muted: { color: mobileTheme.muted, fontSize: 13, lineHeight: 19 }, note: { color: mobileTheme.muted, fontSize: 12, lineHeight: 18 }, section: { color: mobileTheme.text, fontSize: 18, fontWeight: '700', marginTop: 8 }, forget: { color: mobileTheme.danger, fontSize: 12, paddingTop: 7 }, input: { minHeight: 46, backgroundColor: mobileTheme.surface, color: mobileTheme.text, padding: 12, borderRadius: 11 }, multiline: { minHeight: 140, textAlignVertical: 'top' }, categories: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, chip: { paddingHorizontal: 11, paddingVertical: 8, backgroundColor: mobileTheme.surface, borderRadius: 10 }, selected: { backgroundColor: mobileTheme.accent }, chipText: { color: mobileTheme.text, textTransform: 'capitalize', fontSize: 12 }, choices: { flexDirection: 'row', gap: 10, marginVertical: 16 }, choice: { flex: 1, height: 75, backgroundColor: mobileTheme.surface, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }, glyph: { fontSize: 33 }, success: { color: mobileTheme.success, fontSize: 23, fontWeight: '700' }, label: { color: mobileTheme.muted, fontSize: 11, fontWeight: '700', marginTop: 12 }, monospace: { color: mobileTheme.text, fontSize: 13, fontFamily: 'monospace' }, detailHead: { padding: 15 }, messages: { padding: 14, gap: 10 }, bubble: { alignSelf: 'flex-start', maxWidth: '85%', padding: 12, gap: 5, borderRadius: 15, backgroundColor: mobileTheme.surface }, ownBubble: { alignSelf: 'flex-end', backgroundColor: mobileTheme.raised }, author: { color: mobileTheme.text, fontSize: 12, fontWeight: '700' }, body: { color: mobileTheme.secondary, fontSize: 14, lineHeight: 20 }, composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10, borderTopColor: mobileTheme.border, borderTopWidth: 1 }, replyInput: { flex: 1, maxHeight: 130 }, send: { width: 43, height: 43, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: mobileTheme.accent }, disabled: { opacity: 0.4 }, sendText: { color: '#fff', fontSize: 18 },
});
