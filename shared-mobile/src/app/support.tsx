import { useCallback, useEffect, useState } from 'react';
import { router } from 'expo-router';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { EmptyState, Header, InlineError, PrimaryButton, ScreenFrame, SegmentedControl, mobileTheme } from '../components/AppChrome';
import { api } from '../core/api/client';
import { useApp } from '../core/state/app-context';

type SupportRequest = { id: string; subject: string; category: string; status: string; preview?: string; updated_at?: number; requester_display_name?: string };
type SupportMessage = { id: string; message: string; author_id?: string; author_display_name?: string; author_username?: string; is_staff?: boolean; created_at?: number };
type Scope = 'mine' | 'queue';
const categories = ['account', 'technical', 'billing', 'safety', 'other'];

export default function SupportRoute() {
  const { token, me } = useApp();
  const [scope, setScope] = useState<Scope>('mine');
  const [staff, setStaff] = useState(false);
  const [requests, setRequests] = useState<SupportRequest[]>([]);
  const [selected, setSelected] = useState<SupportRequest | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [creating, setCreating] = useState(false);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('account');
  const [message, setMessage] = useState('');
  const [reply, setReply] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError(null);
    try {
      const session = await api.get<{ support_active?: boolean }>('/api/support/session', token).catch(() => ({ support_active: false }));
      setStaff(Boolean(session.support_active));
      const result = await api.get<{ requests: SupportRequest[] }>(`/api/support/requests?scope=${scope}`, token);
      setRequests(result.requests || []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Support requests could not load.'); }
    finally { setLoading(false); }
  }, [scope, token]);
  useEffect(() => { void Promise.resolve().then(loadList); }, [loadList]);

  const openRequest = async (item: SupportRequest) => {
    if (!token) return;
    setSelected(item); setMessages([]); setLoading(true); setError(null);
    try {
      const result = await api.get<{ request: SupportRequest; messages: SupportMessage[] }>(`/api/support/requests/${encodeURIComponent(item.id)}`, token);
      setSelected(result.request); setMessages(result.messages || []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Request could not load.'); }
    finally { setLoading(false); }
  };
  const createRequest = async () => {
    if (!token || busy || subject.trim().length < 3 || !message.trim()) return;
    setBusy(true); setError(null);
    try {
      const result = await api.post<{ request: SupportRequest }>('/api/support/requests', { subject: subject.trim(), category, message: message.trim().slice(0, 4000) }, token);
      setCreating(false); setSubject(''); setMessage(''); await loadList(); await openRequest(result.request);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Request could not be sent.'); }
    finally { setBusy(false); }
  };
  const sendReply = async () => {
    if (!token || !selected || !reply.trim() || busy) return;
    setBusy(true); setError(null);
    try { await api.post(`/api/support/requests/${encodeURIComponent(selected.id)}/messages`, { message: reply.trim() }, token); setReply(''); await openRequest(selected); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Reply could not be sent.'); }
    finally { setBusy(false); }
  };
  const updateStatus = async (status: string) => {
    if (!token || !selected) return;
    setBusy(true); setError(null);
    try { await api.patch(`/api/support/requests/${encodeURIComponent(selected.id)}`, { status }, token); await openRequest(selected); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Status could not be updated.'); }
    finally { setBusy(false); }
  };
  return <ScreenFrame padded={false}><Header title={selected?.subject || (creating ? 'New Request' : 'Help & Support')} onBack action={!selected && !creating && scope === 'mine' ? () => setCreating(true) : undefined} actionLabel="New Request"/>
    {(creating || selected) ? <Pressable onPress={() => { setCreating(false); setSelected(null); setError(null); void loadList(); }} style={styles.back}><Text style={styles.link}>‹ My requests</Text></Pressable> : null}
    {error ? <View style={styles.inset}><InlineError message={error} retry={() => selected ? void openRequest(selected) : void loadList()}/></View> : null}
    {creating ? <ScrollView contentContainerStyle={styles.form}><Text style={styles.heading}>Tell us what happened</Text><TextInput placeholder="Subject" placeholderTextColor={mobileTheme.muted} value={subject} onChangeText={setSubject} style={styles.input}/><View style={styles.categories}>{categories.map(item => <Pressable key={item} onPress={() => setCategory(item)} style={[styles.chip, category === item && styles.chipSelected]}><Text style={styles.chipText}>{item}</Text></Pressable>)}</View><TextInput multiline placeholder="Describe what you need help with" placeholderTextColor={mobileTheme.muted} value={message} onChangeText={setMessage} maxLength={4000} style={[styles.input, styles.multiline]}/><Text style={styles.meta}>{message.length}/4000 characters · Replies will appear here.</Text><PrimaryButton title={busy ? 'Sending…' : 'Send request'} onPress={() => void createRequest()} disabled={busy || subject.trim().length < 3 || !message.trim()}/></ScrollView>
    : selected ? <><View style={styles.inset}><Text style={styles.meta}>{selected.category} · {selected.status.replace('_', ' ')}</Text>{staff ? <View style={styles.categories}>{['open', 'in_progress', 'resolved', 'closed'].map(item => <Pressable key={item} disabled={busy} onPress={() => void updateStatus(item)} style={[styles.chip, selected.status === item && styles.chipSelected]}><Text style={styles.chipText}>{item.replace('_', ' ')}</Text></Pressable>)}</View> : null}</View><FlatList data={messages} keyExtractor={item => item.id} contentContainerStyle={styles.messages} onRefresh={() => void openRequest(selected)} refreshing={loading && messages.length > 0} ListEmptyComponent={!loading && !error ? <EmptyState symbol="✉" title="No messages yet" detail="Your support conversation will appear here."/> : undefined} renderItem={({ item }) => <View style={[styles.bubble, item.author_id === me?.id && styles.ownBubble]}><Text style={styles.author}>{item.author_display_name || item.author_username || 'Orbyte Support'}{item.is_staff ? ' · STAFF' : ''}</Text><Text style={styles.body}>{item.message}</Text></View>}/>{selected.status !== 'closed' ? <View style={styles.composer}><TextInput multiline placeholder="Write a reply…" placeholderTextColor={mobileTheme.muted} value={reply} onChangeText={setReply} style={[styles.input, styles.replyInput]}/><Pressable disabled={!reply.trim() || busy} onPress={() => void sendReply()} style={[styles.send, (!reply.trim() || busy) && styles.disabled]}><Text style={styles.sendText}>➤</Text></Pressable></View> : <Text style={styles.closed}>This request is closed.</Text>}</>
    : <><Pressable onPress={() => router.push('/support-articles')} style={styles.request}><View style={styles.requestTop}><Text style={styles.requestTitle}>Help Articles</Text><Text style={styles.link}>›</Text></View><Text style={styles.meta}>Search guides and common answers</Text></Pressable><Pressable onPress={() => router.push('/guest-support')} style={styles.request}><View style={styles.requestTop}><Text style={styles.requestTitle}>Guest Support</Text><Text style={styles.link}>›</Text></View><Text style={styles.meta}>Open a request with its private receipt key</Text></Pressable>{staff ? <View style={styles.inset}><SegmentedControl value={scope} options={[{ value: 'mine', label: 'My requests' }, { value: 'queue', label: 'Staff queue' }]} onChange={setScope}/></View> : null}{loading && !requests.length ? <Text style={styles.loading}>Loading support requests…</Text> : null}{!loading && !error && !requests.length ? <EmptyState symbol="?" title={scope === 'queue' ? 'Queue is clear' : 'No support requests'} detail={scope === 'queue' ? 'No requests are waiting for staff.' : 'Create a request and the Orbyte team will reply here.'}/> : null}<FlatList data={requests} keyExtractor={item => item.id} onRefresh={() => void loadList()} refreshing={loading && requests.length > 0} renderItem={({ item }) => <Pressable onPress={() => void openRequest(item)} style={styles.request}><View style={styles.requestTop}><Text numberOfLines={1} style={styles.requestTitle}>{item.subject}</Text><Text style={styles.status}>{item.status.replace('_', ' ')}</Text></View><Text numberOfLines={2} style={styles.meta}>{item.preview || `${item.category} request`}</Text>{scope === 'queue' && item.requester_display_name ? <Text style={styles.meta}>From {item.requester_display_name}</Text> : null}</Pressable>}/></>}
  </ScreenFrame>;
}

const styles = StyleSheet.create({ inset: { padding: 14 }, back: { paddingHorizontal: 14, paddingTop: 8 }, link: { color: mobileTheme.accent, fontWeight: '700' }, form: { padding: 16, gap: 12 }, heading: { color: mobileTheme.text, fontSize: 20, fontWeight: '700' }, input: { minHeight: 46, padding: 12, borderRadius: 12, backgroundColor: mobileTheme.surface, color: mobileTheme.text }, multiline: { minHeight: 150, textAlignVertical: 'top' }, meta: { color: mobileTheme.muted, fontSize: 12 }, categories: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }, chip: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, backgroundColor: mobileTheme.surface }, chipSelected: { backgroundColor: mobileTheme.accent }, chipText: { color: mobileTheme.text, fontSize: 12, textTransform: 'capitalize' }, loading: { color: mobileTheme.muted, padding: 16 }, request: { marginHorizontal: 13, marginVertical: 4, padding: 14, gap: 8, borderRadius: 14, backgroundColor: mobileTheme.surface }, requestTop: { flexDirection: 'row', alignItems: 'center', gap: 8 }, requestTitle: { flex: 1, color: mobileTheme.text, fontSize: 14, fontWeight: '700' }, status: { color: mobileTheme.accent, fontSize: 12, textTransform: 'capitalize' }, messages: { padding: 14, gap: 10 }, bubble: { alignSelf: 'flex-start', maxWidth: '85%', padding: 12, gap: 5, borderRadius: 15, backgroundColor: mobileTheme.surface }, ownBubble: { alignSelf: 'flex-end', backgroundColor: mobileTheme.raised }, author: { color: mobileTheme.text, fontSize: 12, fontWeight: '700' }, body: { color: mobileTheme.secondary, fontSize: 14, lineHeight: 20 }, composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10, borderTopColor: mobileTheme.border, borderTopWidth: 1 }, replyInput: { flex: 1, maxHeight: 130 }, send: { width: 43, height: 43, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: mobileTheme.accent }, disabled: { opacity: 0.4 }, sendText: { color: '#fff', fontSize: 18 }, closed: { padding: 15, color: mobileTheme.muted, textAlign: 'center' } });
