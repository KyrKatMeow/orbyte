import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Avatar, EmptyState, Header, InlineError, PrimaryButton, ScreenFrame, Surface, mobileTheme } from '../../../components/AppChrome';
import { api } from '../../../core/api/client';
import { useApp } from '../../../core/state/app-context';

type ForumPost = { id: string; title: string; content: string; locked?: boolean; user_id?: string; author_id?: string; display_name?: string; username?: string; avatar_url?: string; reply_count?: number; updated_at?: number };
type ForumReply = { id: string; content: string; display_name?: string; username?: string; avatar_url?: string; created_at?: number };
type CalendarEvent = { id: string; title: string; description?: string; starts_at: number; ends_at?: number | null; creator_id?: string; display_name?: string; username?: string; avatar_url?: string };

export default function SpecialChannelRoute() {
  const { kind, id, title } = useLocalSearchParams<{ kind: string; id: string; title?: string }>();
  if (kind === 'forum') return <ForumChannel id={String(id)} title={String(title || 'Forum')}/>;
  return <CalendarChannel id={String(id)} title={String(title || 'Calendar')}/>;
}

function ForumChannel({ id, title }: { id: string; title: string }) {
  const { token, me } = useApp();
  const [posts, setPosts] = useState<ForumPost[]>([]);
  const [selected, setSelected] = useState<ForumPost | null>(null);
  const [replies, setReplies] = useState<ForumReply[]>([]);
  const [canPost, setCanPost] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [creating, setCreating] = useState(false);
  const [postTitle, setPostTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [reply, setReply] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError(null);
    try {
      const [postsResult, permissions] = await Promise.all([
        api.get<{ posts: ForumPost[] }>(`/api/channels/${encodeURIComponent(id)}/forum-posts`, token),
        api.get<{ access?: { send_messages?: boolean; manage_channels?: boolean } }>(`/api/channels/${encodeURIComponent(id)}/permissions`, token),
      ]);
      setPosts(postsResult.posts || []);
      setCanPost(Boolean(permissions.access?.send_messages));
      setCanManage(Boolean(permissions.access?.manage_channels));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Forum could not load.'); }
    finally { setLoading(false); }
  }, [id, token]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  const openPost = async (post: ForumPost) => {
    if (!token) return;
    setSelected(post); setReplies([]); setLoading(true); setError(null);
    try { const result = await api.get<{ post: ForumPost; messages: ForumReply[] }>(`/api/forum-posts/${encodeURIComponent(post.id)}/messages`, token); setSelected(result.post); setReplies(result.messages || []); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Replies could not load.'); }
    finally { setLoading(false); }
  };
  const createPost = async () => {
    if (!token || !postTitle.trim() || !postContent.trim() || busy) return;
    setBusy(true); setError(null);
    try { await api.post(`/api/channels/${encodeURIComponent(id)}/forum-posts`, { title: postTitle.trim(), content: postContent.trim() }, token); setCreating(false); setPostTitle(''); setPostContent(''); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Post could not be created.'); }
    finally { setBusy(false); }
  };
  const sendReply = async () => {
    if (!token || !selected || !reply.trim() || busy) return;
    setBusy(true); setError(null);
    try { await api.post(`/api/forum-posts/${encodeURIComponent(selected.id)}/messages`, { content: reply.trim() }, token); setReply(''); await openPost(selected); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Reply could not be sent.'); }
    finally { setBusy(false); }
  };
  const deletePost = () => {
    if (!selected || !token) return;
    Alert.alert('Delete this discussion?', 'The post and its replies will be removed for everyone.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => void (async () => { try { await api.delete(`/api/forum-posts/${encodeURIComponent(selected.id)}`, token); setSelected(null); await load(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not delete post.'); } })() }]);
  };
  return <ScreenFrame padded={false}><Header title={selected?.title || (creating ? 'New discussion' : title)} onBack action={selected ? (selected.user_id === me?.id || selected.author_id === me?.id || canManage ? deletePost : undefined) : canPost ? () => setCreating(true) : undefined} actionLabel={selected ? 'Delete' : 'New Post'}/>
    {selected || creating ? <Pressable onPress={() => { setSelected(null); setCreating(false); setError(null); }} style={styles.back}><Text style={styles.link}>‹ Forum</Text></Pressable> : null}
    {error ? <View style={styles.inset}><InlineError message={error} retry={() => selected ? void openPost(selected) : void load()}/></View> : null}
    {creating ? <ScrollView contentContainerStyle={styles.form}><Text style={styles.heading}>Start a discussion</Text><TextInput placeholder="Title" placeholderTextColor={mobileTheme.muted} value={postTitle} onChangeText={setPostTitle} style={styles.input}/><TextInput multiline placeholder="What would you like to discuss?" placeholderTextColor={mobileTheme.muted} value={postContent} onChangeText={setPostContent} style={[styles.input, styles.multiline]}/><PrimaryButton title={busy ? 'Posting…' : 'Post'} onPress={() => void createPost()} disabled={busy || !postTitle.trim() || !postContent.trim()}/></ScrollView>
    : selected ? <><ScrollView style={styles.flex} contentContainerStyle={styles.list}><Surface contentStyle={styles.postDetail}><Text style={styles.heading}>{selected.title}</Text><Text style={styles.body}>{selected.content}</Text><Text style={styles.meta}>{selected.display_name || selected.username || 'Member'}{selected.locked ? ' · Locked' : ''}</Text></Surface><Text style={styles.section}>Replies · {replies.length}</Text>{loading ? <Text style={styles.meta}>Loading replies…</Text> : replies.length ? replies.map(item => <View key={item.id} style={styles.reply}><Avatar name={item.display_name || item.username || 'Member'} uri={item.avatar_url} size={34}/><View style={styles.flex}><Text style={styles.author}>{item.display_name || item.username || 'Member'}</Text><Text style={styles.body}>{item.content}</Text></View></View>) : <Text style={styles.meta}>No replies yet.</Text>}</ScrollView>{canPost && !selected.locked ? <View style={styles.composer}><TextInput multiline placeholder="Reply to this post…" placeholderTextColor={mobileTheme.muted} value={reply} onChangeText={setReply} style={[styles.input, styles.flex]}/><Pressable disabled={!reply.trim() || busy} onPress={() => void sendReply()} style={[styles.send, (!reply.trim() || busy) && styles.disabled]}><Text style={styles.sendText}>➤</Text></Pressable></View> : null}</>
    : <><View style={styles.inset}><Text style={styles.heading}>Forum</Text><Text style={styles.meta}>Start focused discussions and reply in post threads.</Text></View>{loading ? <Text style={styles.loading}>Loading discussions…</Text> : null}{!loading && !error && !posts.length ? <EmptyState symbol="▤" title="No discussions yet" detail="Start the first discussion in this forum."/> : null}<FlatList data={posts} keyExtractor={item => item.id} onRefresh={() => void load()} refreshing={loading && posts.length > 0} renderItem={({ item }) => <Pressable onPress={() => void openPost(item)} style={styles.postRow}><Text style={styles.author}>{item.title}{item.locked ? '  🔒' : ''}</Text><Text numberOfLines={3} style={styles.body}>{item.content}</Text><Text style={styles.meta}>{item.display_name || item.username || 'Member'} · {item.reply_count || 0} replies</Text></Pressable>}/></>}
  </ScreenFrame>;
}

function CalendarChannel({ id, title }: { id: string; title: string }) {
  const { token, me } = useApp();
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selectedDay, setSelectedDay] = useState(() => new Date().getDate());
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [canCreate, setCanCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [eventTitle, setEventTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dateTime, setDateTime] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError(null);
    try {
      const from = new Date(month.getFullYear(), month.getMonth() - 1, 1).getTime();
      const to = new Date(month.getFullYear(), month.getMonth() + 2, 1).getTime();
      const result = await api.get<{ events: CalendarEvent[]; can_create?: boolean }>(`/api/channels/${encodeURIComponent(id)}/calendar-events?from=${from}&to=${to}`, token);
      setEvents(result.events || []); setCanCreate(Boolean(result.can_create));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Calendar could not load.'); }
    finally { setLoading(false); }
  }, [id, month, token]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  const days = useMemo(() => Array.from({ length: 42 }, (_, index) => new Date(month.getFullYear(), month.getMonth(), index - month.getDay() + 1)), [month]);
  const selectedEvents = events.filter(event => { const date = new Date(event.starts_at); return date.getFullYear() === month.getFullYear() && date.getMonth() === month.getMonth() && date.getDate() === selectedDay; }).sort((a, b) => a.starts_at - b.starts_at);
  const moveMonth = (step: number) => { setMonth(current => new Date(current.getFullYear(), current.getMonth() + step, 1)); setSelectedDay(1); };
  const createEvent = async () => {
    if (!token || !eventTitle.trim() || busy) return;
    const parts = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(dateTime.trim());
    const when = parts ? new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]), Number(parts[4]), Number(parts[5])) : null;
    if (!parts || !when || when.getFullYear() !== Number(parts[1]) || when.getMonth() !== Number(parts[2]) - 1 || when.getDate() !== Number(parts[3]) || when.getHours() !== Number(parts[4]) || when.getMinutes() !== Number(parts[5])) { setError('Enter a valid date and time, for example 2026-12-10 18:30.'); return; }
    setBusy(true); setError(null);
    try { await api.post(`/api/channels/${encodeURIComponent(id)}/calendar-events`, { title: eventTitle.trim(), description: description.trim(), starts_at: when.getTime(), ends_at: null }, token); setCreating(false); setEventTitle(''); setDescription(''); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Event could not be created.'); }
    finally { setBusy(false); }
  };
  const deleteEvent = (event: CalendarEvent) => {
    if (!token) return;
    Alert.alert('Delete event?', event.title, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => void (async () => { try { await api.delete(`/api/calendar-events/${encodeURIComponent(event.id)}`, token); await load(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not delete event.'); } })() }]);
  };
  return <ScreenFrame padded={false}><Header title={title} onBack action={canCreate ? () => { setCreating(true); setDateTime(`${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}-${String(selectedDay).padStart(2, '0')} 18:00`); } : undefined} actionLabel="New Event"/>
    {error ? <View style={styles.inset}><InlineError message={error} retry={() => void load()}/></View> : null}
    {creating ? <ScrollView contentContainerStyle={styles.form}><Text style={styles.heading}>Create event</Text><TextInput placeholder="Event title" placeholderTextColor={mobileTheme.muted} value={eventTitle} onChangeText={setEventTitle} style={styles.input}/><TextInput placeholder="YYYY-MM-DD HH:MM" placeholderTextColor={mobileTheme.muted} value={dateTime} onChangeText={setDateTime} style={styles.input}/><TextInput multiline placeholder="Description" placeholderTextColor={mobileTheme.muted} value={description} onChangeText={setDescription} style={[styles.input, styles.multiline]}/><PrimaryButton title={busy ? 'Saving…' : 'Create Event'} onPress={() => void createEvent()} disabled={busy || !eventTitle.trim()}/><Pressable onPress={() => setCreating(false)}><Text style={styles.link}>Cancel</Text></Pressable></ScrollView>
    : <ScrollView contentContainerStyle={styles.list}><View style={styles.monthNav}><Pressable onPress={() => moveMonth(-1)}><Text style={styles.arrow}>‹</Text></Pressable><Text style={styles.heading}>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text><Pressable onPress={() => moveMonth(1)}><Text style={styles.arrow}>›</Text></Pressable></View><View style={styles.days}>{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, index) => <Text key={index} style={styles.weekday}>{day}</Text>)}{days.map((day, index) => { const inMonth = day.getMonth() === month.getMonth(); const hasEvent = events.some(event => { const date = new Date(event.starts_at); return date.toDateString() === day.toDateString(); }); return <Pressable key={index} onPress={() => { if (inMonth) setSelectedDay(day.getDate()); }} style={[styles.day, inMonth && selectedDay === day.getDate() && styles.selectedDay]}><Text style={[styles.dayText, !inMonth && styles.outside]}>{day.getDate()}</Text>{hasEvent ? <View style={styles.eventDot}/> : null}</Pressable>; })}</View><Text style={styles.section}>{new Date(month.getFullYear(), month.getMonth(), selectedDay).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</Text>{loading ? <Text style={styles.meta}>Loading events…</Text> : selectedEvents.length ? selectedEvents.map(event => <Pressable key={event.id} onLongPress={() => { if (event.creator_id === me?.id) deleteEvent(event); }} style={styles.postRow}><Text style={styles.author}>{event.title}</Text><Text style={styles.meta}>{new Date(event.starts_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} · {event.display_name || event.username || 'Member'}</Text>{event.description ? <Text style={styles.body}>{event.description}</Text> : null}</Pressable>) : <Text style={styles.meta}>No events scheduled.</Text>}</ScrollView>}
  </ScreenFrame>;
}

const styles = StyleSheet.create({ flex: { flex: 1 }, inset: { padding: 14 }, back: { paddingHorizontal: 14, paddingVertical: 8 }, link: { color: mobileTheme.accent, fontWeight: '700' }, form: { padding: 16, gap: 12 }, list: { padding: 14, gap: 12 }, heading: { color: mobileTheme.text, fontSize: 21, fontWeight: '700' }, section: { color: mobileTheme.text, fontSize: 16, fontWeight: '700', marginTop: 12 }, body: { color: mobileTheme.secondary, fontSize: 14, lineHeight: 20 }, author: { color: mobileTheme.text, fontSize: 14, fontWeight: '700' }, meta: { color: mobileTheme.muted, fontSize: 12 }, input: { minHeight: 46, padding: 12, borderRadius: 12, backgroundColor: mobileTheme.surface, color: mobileTheme.text }, multiline: { minHeight: 110, textAlignVertical: 'top' }, loading: { color: mobileTheme.muted, padding: 14 }, postRow: { gap: 6, padding: 13, borderRadius: 12, backgroundColor: mobileTheme.surface, marginHorizontal: 12, marginVertical: 4 }, postDetail: { gap: 10 }, reply: { flexDirection: 'row', gap: 10, paddingVertical: 9 }, composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10, borderTopWidth: 1, borderTopColor: mobileTheme.border }, send: { width: 43, height: 43, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: mobileTheme.accent }, disabled: { opacity: 0.4 }, sendText: { color: '#fff', fontSize: 18 }, monthNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 }, arrow: { color: mobileTheme.accent, fontSize: 30, paddingHorizontal: 10 }, days: { flexDirection: 'row', flexWrap: 'wrap' }, weekday: { width: '14.285%', textAlign: 'center', color: mobileTheme.muted, fontSize: 12, paddingVertical: 8 }, day: { width: '14.285%', height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 10 }, selectedDay: { backgroundColor: mobileTheme.accent }, dayText: { color: mobileTheme.text, fontSize: 14 }, outside: { color: mobileTheme.muted }, eventDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: '#f5b25d', marginTop: 2 } });
