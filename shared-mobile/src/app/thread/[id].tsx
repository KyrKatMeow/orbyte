import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Avatar, Header, InlineError, ScreenFrame, Surface, mobileTheme } from '../../components/AppChrome';
import { api } from '../../core/api/client';
import { useApp } from '../../core/state/app-context';

type Thread = { id: string; name: string; parent_content?: string; parent_display_name?: string; parent_username?: string };
type Reply = { id: string; content: string; created_at: number; user_id: string; username: string; display_name?: string; avatar_url?: string };

export default function ThreadRoute() {
  const { id, parentId } = useLocalSearchParams<{ id: string; parentId?: string; channelId?: string }>();
  const { token } = useApp();
  const [thread, setThread] = useState<Thread | null>(null);
  const [replies, setReplies] = useState<Reply[]>([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError(null);
    try {
      const current = id === 'new' && parentId ? await api.post<{ thread: Thread }>(`/api/messages/${encodeURIComponent(parentId)}/threads`, {}, token) : await api.get<{ thread: Thread }>(`/api/threads/${encodeURIComponent(String(id))}`, token);
      setThread(current.thread);
      const result = await api.get<{ messages: Reply[] }>(`/api/threads/${encodeURIComponent(current.thread.id)}/messages`, token);
      setReplies(result.messages || []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Thread could not load.'); }
    finally { setLoading(false); }
  }, [id, parentId, token]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  async function send() {
    if (!token || !thread || !text.trim() || sending) return;
    setSending(true); setError(null);
    try { const result = await api.post<{ message: Reply }>(`/api/threads/${encodeURIComponent(thread.id)}/messages`, { content: text.trim() }, token); setReplies(items => [...items, result.message]); setText(''); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Reply could not be sent.'); }
    finally { setSending(false); }
  }
  return <ScreenFrame padded={false}><KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <Header title={thread?.name || 'Thread'} onBack/>
    {thread ? <Surface style={styles.parent} contentStyle={styles.parentContent}><Text style={styles.parentLabel}>Original message · {thread.parent_display_name || thread.parent_username || 'Member'}</Text><Text style={styles.parentText}>{thread.parent_content || 'Thread'}</Text></Surface> : null}
    {error ? <View style={styles.error}><InlineError message={error} retry={() => void load()}/></View> : null}
    {loading ? <ActivityIndicator color={mobileTheme.accent} style={styles.loading}/> : null}
    <FlatList data={replies} keyExtractor={item => item.id} contentContainerStyle={styles.list} renderItem={({ item }) => <View style={styles.reply}><Avatar name={item.display_name || item.username} uri={item.avatar_url} size={34}/><View style={styles.replyCopy}><Text style={styles.author}>{item.display_name || item.username}</Text><Text style={styles.content}>{item.content}</Text></View></View>}/>
    <View style={styles.composer}><TextInput multiline placeholder="Reply to thread" placeholderTextColor={mobileTheme.muted} value={text} onChangeText={setText} style={styles.input}/><Pressable disabled={!text.trim() || sending || !thread} onPress={() => void send()} style={[styles.send, (!text.trim() || sending || !thread) && styles.disabled]}><Text style={styles.sendText}>➤</Text></Pressable></View>
  </KeyboardAvoidingView></ScreenFrame>;
}
const styles = StyleSheet.create({ root: { flex: 1 }, parent: { marginHorizontal: 12 }, parentContent: { gap: 6 }, parentLabel: { color: mobileTheme.muted, fontSize: 12, fontWeight: '700' }, parentText: { color: mobileTheme.text, fontSize: 14 }, error: { paddingHorizontal: 12 }, loading: { padding: 18 }, list: { paddingHorizontal: 14, paddingVertical: 12 }, reply: { flexDirection: 'row', gap: 9, paddingVertical: 9 }, replyCopy: { flex: 1, gap: 3 }, author: { color: mobileTheme.text, fontWeight: '700', fontSize: 13 }, content: { color: mobileTheme.secondary, fontSize: 14, lineHeight: 20 }, composer: { flexDirection: 'row', gap: 8, padding: 10, borderTopColor: mobileTheme.border, borderTopWidth: 1 }, input: { flex: 1, minHeight: 42, maxHeight: 130, padding: 10, borderRadius: 12, color: mobileTheme.text, backgroundColor: mobileTheme.surface }, send: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: mobileTheme.accent }, disabled: { opacity: 0.4 }, sendText: { color: '#fff', fontSize: 18 } });
