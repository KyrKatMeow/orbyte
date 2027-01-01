import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { api } from '../../core/api/client';
import { useApp } from '../../core/state/app-context';
import { mobileTheme, Header, InlineError, ScreenFrame, SectionTitle, Surface } from '../../components/AppChrome';

type MailRow = { id: string; sender_address: string; recipient_address: string; subject: string; preview?: string; created_at: number; read_at?: number | null };
type Mailbox = { alias: string | null; inbox: MailRow[]; sent: MailRow[]; inbound_configured?: boolean };
type MailDetail = MailRow & { body: string };

export default function EmailScreen() {
  const { token } = useApp();
  const [mailbox, setMailbox] = useState<Mailbox | null>(null);
  const [tab, setTab] = useState<'inbox' | 'sent'>('inbox');
  const [mode, setMode] = useState<'list' | 'alias' | 'compose' | 'detail'>('list');
  const [selected, setSelected] = useState<MailDetail | null>(null);
  const [address, setAddress] = useState('');
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(true);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError('');
    try { setMailbox(await api.get<Mailbox>('/api/mailbox', token)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load your inbox.'); }
    finally { setLoading(false); }
  }, [token]);
  useEffect(() => {
    const timer = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function createAlias() {
    if (!token || busy) return;
    setBusy(true); setError('');
    try { await api.post('/api/mailbox/alias', { address: address.trim() }, token); setMode('list'); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not create this address.'); }
    finally { setBusy(false); }
  }
  async function send() {
    if (!token || busy) return;
    setBusy(true); setError('');
    try { await api.post('/api/mailbox/messages', { to: to.trim(), subject: subject.trim(), body: body.trim() }, token); setTo(''); setSubject(''); setBody(''); setMode('list'); setTab('sent'); await load(); Alert.alert('Email sent', 'Your message was sent.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not send this email.'); }
    finally { setBusy(false); }
  }
  async function openMessage(id: string) {
    if (!token || busy) return;
    setBusy(true);setError('');
    try { const result=await api.get<{ message: MailDetail }>(`/api/mailbox/messages/${encodeURIComponent(id)}`,token);setSelected(result.message);setMode('detail'); }
    catch(cause){setError(cause instanceof Error?cause.message:'Could not open this email.');}
    finally{setBusy(false);}
  }

  return <ScreenFrame>
    <Header title={mode === 'compose' ? 'New email' : mode === 'alias' ? 'Create email' : mode === 'detail' ? 'Email' : 'Email'} onBack={mode === 'list'} action={mode !== 'list' ? () => setMode('list') : undefined} actionLabel={mode !== 'list' ? 'Done' : undefined}/>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {notice && mode === 'list' ? <Surface contentStyle={styles.notice}><View style={styles.noticeTop}><Text style={styles.title}>Introducing Orbyte email</Text><Pressable accessibilityRole="button" accessibilityLabel="Dismiss email introduction" onPress={() => setNotice(false)}><Text style={styles.dismiss}>×</Text></Pressable></View><Text style={styles.copy}>Official emails are only kyrri@orbyte.fun and noreply@orbyte.fun. All other addresses are created by Orbyte users.</Text></Surface> : null}
      {error ? <InlineError message={error} retry={() => void load()}/> : null}
      {mode === 'detail' && selected ? <Surface contentStyle={styles.form}><Text style={styles.title}>{selected.subject}</Text><Text style={styles.copy}>From {selected.sender_address}</Text><Text style={styles.copy}>To {selected.recipient_address}</Text><View style={styles.divider}/><Text selectable style={styles.messageBody}>{selected.body}</Text></Surface> : mode === 'alias' ? <>
        <SectionTitle>Choose your address</SectionTitle><Surface contentStyle={styles.form}><Text style={styles.copy}>Use 2–64 letters, numbers, dots, underscores or hyphens. Addresses are unique and official Orbyte names are reserved.</Text><View style={styles.addressRow}><TextInput style={styles.input} value={address} onChangeText={value => setAddress(value.toLowerCase())} placeholder="yourname" autoCapitalize="none" autoCorrect={false} maxLength={64}/><Text style={styles.domain}>@orbyte.fun</Text></View><Pressable accessibilityRole="button" disabled={busy || address.trim().length < 2} style={[styles.button, (busy || address.trim().length < 2) && styles.disabled]} onPress={() => void createAlias()}><Text style={styles.buttonText}>{busy ? 'Creating…' : 'Create address'}</Text></Pressable></Surface>
      </> : mode === 'compose' ? <>
        <SectionTitle>Compose</SectionTitle><Surface contentStyle={styles.form}><Text style={styles.copy}>From {mailbox?.alias || 'your Orbyte address'}</Text><TextInput style={styles.input} value={to} onChangeText={setTo} placeholder="To" autoCapitalize="none" autoCorrect={false} keyboardType="email-address"/><TextInput style={styles.input} value={subject} onChangeText={setSubject} placeholder="Subject" maxLength={180}/><TextInput style={[styles.input, styles.bodyInput]} value={body} onChangeText={setBody} placeholder="Write your email" multiline textAlignVertical="top" maxLength={12000}/><Text style={styles.copy}>Official emails are only kyrri@orbyte.fun and noreply@orbyte.fun. Other Orbyte addresses are user-created.</Text><Pressable accessibilityRole="button" disabled={busy || !to.trim() || !subject.trim() || !body.trim()} style={[styles.button, (busy || !to.trim() || !subject.trim() || !body.trim()) && styles.disabled]} onPress={() => void send()}><Text style={styles.buttonText}>{busy ? 'Sending…' : 'Send email'}</Text></Pressable></Surface>
      </> : mailbox?.alias ? <>
        <Text style={styles.address}>{mailbox.alias}</Text>
        <View style={styles.segment}><Pressable onPress={() => setTab('inbox')} style={[styles.segmentItem, tab === 'inbox' && styles.segmentSelected]}><Text style={[styles.segmentText, tab === 'inbox' && styles.segmentTextSelected]}>Inbox</Text></Pressable><Pressable onPress={() => setTab('sent')} style={[styles.segmentItem, tab === 'sent' && styles.segmentSelected]}><Text style={[styles.segmentText, tab === 'sent' && styles.segmentTextSelected]}>Sent</Text></Pressable></View>
        {loading ? <Text style={styles.copy}>Loading email…</Text> : (mailbox[tab] || []).length ? <Surface contentStyle={styles.mailList}>{mailbox[tab].map(item => <Pressable key={item.id} accessibilityRole="button" onPress={() => void openMessage(item.id)} style={styles.mailRow}><View style={styles.mailCopy}><Text style={styles.sender} numberOfLines={1}>{tab === 'sent' ? item.recipient_address : item.sender_address}</Text><Text style={styles.subject} numberOfLines={1}>{item.subject}</Text><Text style={styles.preview} numberOfLines={2}>{item.preview || ''}</Text></View><Text style={styles.date}>{new Date(item.created_at).toLocaleDateString()}</Text></Pressable>)}</Surface> : <Surface contentStyle={styles.empty}><Text style={styles.title}>{tab === 'inbox' ? 'Your inbox is empty' : 'No sent email'}</Text><Text style={styles.copy}>Messages sent to your Orbyte address appear here.</Text></Surface>}
        {mailbox.inbound_configured === false ? <Text style={styles.copy}>External incoming mail setup is pending. Orbyte-to-Orbyte email works now.</Text> : null}
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => setMode('compose')}><Text style={styles.buttonText}>Compose email</Text></Pressable>
      </> : <Surface contentStyle={styles.empty}><Text style={styles.title}>Create your address</Text><Text style={styles.copy}>Choose a unique @orbyte.fun address to use Orbyte email.</Text><Pressable accessibilityRole="button" style={styles.button} onPress={() => setMode('alias')}><Text style={styles.buttonText}>Create email address</Text></Pressable></Surface>}
    </ScrollView>
  </ScreenFrame>;
}

const styles = StyleSheet.create({
  content: { padding: 18, gap: 16, paddingBottom: 36 }, notice: { padding: 16, gap: 8, backgroundColor: '#252747' }, noticeTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, title: { color: mobileTheme.text, fontSize: 17, fontWeight: '700' }, dismiss: { color: mobileTheme.muted, fontSize: 24, paddingHorizontal: 6 }, copy: { color: mobileTheme.muted, lineHeight: 20 }, form: { padding: 16, gap: 12 }, input: { color: mobileTheme.text, minHeight: 48, borderWidth: 1, borderColor: mobileTheme.border, borderRadius: 13, paddingHorizontal: 14, backgroundColor: mobileTheme.surface, fontSize: 16 }, addressRow: { flexDirection: 'row', alignItems: 'center', gap: 8 }, domain: { color: mobileTheme.muted, fontSize: 15 }, bodyInput: { minHeight: 180, paddingTop: 14 }, messageBody: { color: mobileTheme.text, lineHeight: 22, minHeight: 120 }, divider: { height: StyleSheet.hairlineWidth, backgroundColor: mobileTheme.border, marginVertical: 8 }, button: { minHeight: 48, borderRadius: 14, backgroundColor: mobileTheme.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 }, disabled: { opacity: 0.5 }, buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' }, address: { color: mobileTheme.text, fontSize: 18, fontWeight: '700', paddingHorizontal: 4 }, segment: { flexDirection: 'row', padding: 3, borderRadius: 13, backgroundColor: mobileTheme.surface }, segmentItem: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 11 }, segmentSelected: { backgroundColor: mobileTheme.accent }, segmentText: { color: mobileTheme.muted, fontWeight: '600' }, segmentTextSelected: { color: '#fff' }, mailList: { paddingVertical: 2 }, mailRow: { minHeight: 78, flexDirection: 'row', gap: 12, padding: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: mobileTheme.border }, mailCopy: { flex: 1 }, sender: { color: mobileTheme.text, fontWeight: '700' }, subject: { color: mobileTheme.text, marginTop: 4 }, preview: { color: mobileTheme.muted, marginTop: 3 }, date: { color: mobileTheme.muted, fontSize: 11 }, empty: { padding: 20, gap: 10 },
});
