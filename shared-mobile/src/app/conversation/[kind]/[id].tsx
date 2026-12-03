import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { Alert, FlatList, Image, KeyboardAvoidingView, Platform, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { OrbyteImage } from '../../../components/OrbyteImage';
import { Header, InlineError, ScreenFrame } from '../../../components/AppChrome';
import { api } from '../../../core/api/client';
import { Channel, Message, User, useApp } from '../../../core/state/app-context';
import { beginOperationActivity, finishOperationActivity, showOperationNotice } from '../../../core/ui/operation-activity';

export default function ConversationRoute() {
  const { kind: rawKind, id: rawID, title: routeTitle, serverId } = useLocalSearchParams<{ kind: string; id: string; title?: string; serverId?: string }>();
  const kind = rawKind === 'dm' ? 'dm' : 'channel'; const id = String(rawID || '');
  const { token, me, bootstrap } = useApp();
  const [messages, setMessages] = useState<Message[]>([]); const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true); const [olderLoading, setOlderLoading] = useState(false); const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<string | null>(null); const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null); const [editing, setEditing] = useState<Message | null>(null);
  const [attachments, setAttachments] = useState<{ uri: string; name: string; type: string }[]>([]);
  const listRef = useRef<FlatList<Message>>(null); const lastTypingAt = useRef(0); const lastTimestamp = useRef(0); const syncBusy = useRef(false);
  const title = String(routeTitle || (kind === 'dm' ? 'Direct Message' : 'Channel'));
  const serverChannels = useMemo(() => bootstrap?.channels.filter(channel => channel.server_id === String(serverId || '') && !['voice', 'stage', 'map', 'location'].includes(String((channel as any).channel_kind || channel.type || (channel as any).kind || '').toLowerCase())) || [], [bootstrap?.channels, serverId]);
  const knownUsers = useMemo(() => {
    const result = new Map<string, User>();
    for (const user of [...(bootstrap?.friends || []), ...messages.flatMap(message => message.user ? [message.user] : []), ...(me ? [me] : [])]) result.set(user.id, user);
    return [...result.values()];
  }, [bootstrap?.friends, me, messages]);
  const messagePath = kind === 'dm' ? `/api/dms/${encodeURIComponent(id)}/messages` : `/api/channels/${encodeURIComponent(id)}/messages`;
  const reversed = useMemo(() => messages.slice().reverse(), [messages]);

  const markRead = useCallback(async () => { if (!token) return; try { await api.post(kind === 'dm' ? `/api/dms/${encodeURIComponent(id)}/read` : `/api/channels/${encodeURIComponent(id)}/read`, {}, token); } catch (err) { setError(err instanceof Error ? err.message : 'Could not mark the conversation as read.'); } }, [id, kind, token]);
  const load = useCallback(async (initial = false) => {
    if (!token || !id) return; if (initial) { setLoading(true); setError(null); }
    try {
      const result = await api.get<{ messages?: Message[]; has_more?: boolean }>(`${messagePath}?limit=48`, token);
      const ordered = (result.messages || []).slice().sort((a, b) => stamp(a.created_at) - stamp(b.created_at));
      setMessages(ordered); setHasMore(result.has_more ?? ordered.length >= 48); lastTimestamp.current = Math.max(0, ...ordered.map(message => stamp(message.created_at)));
      await markRead();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not load messages.'); }
    finally { if (initial) setLoading(false); }
  }, [id, markRead, messagePath, token]);
  useFocusEffect(useCallback(() => { void load(true); return () => undefined; }, [load]));

  const sync = useCallback(async () => {
    if (!token || !id || syncBusy.current) return;
    syncBusy.current = true;
    try {
      const result = await api.post<{ updates?: { kind: string; id: string; messages?: Message[] }[] }>('/api/sync/cursor', { views: [{ kind, id, after: lastTimestamp.current }] }, token);
      const update = result.updates?.find(item => item.kind === kind && item.id === id);
      if (!update?.messages?.length) return;
      setMessages(previous => {
        const map = new Map(previous.map(message => [message.id, message]));
        for (const message of update.messages || []) map.set(message.id, message);
        const merged = [...map.values()].sort((a, b) => stamp(a.created_at) - stamp(b.created_at));
        lastTimestamp.current = Math.max(lastTimestamp.current, ...merged.map(message => stamp(message.created_at)));
        return merged;
      });
      await markRead();
    } catch { /* Reopening or pull-to-refresh recovers if cursor sync is offline. */ }
    finally { syncBusy.current = false; }
  }, [id, kind, markRead, token]);
  useFocusEffect(useCallback(() => { const timer = setInterval(() => { void sync(); }, 20000); return () => clearInterval(timer); }, [sync]));

  async function loadOlder() {
    if (!token || !hasMore || olderLoading || !messages.length) return;
    setOlderLoading(true); setError(null);
    const oldest = messages[0]; const beforeTs = Math.floor(stamp(oldest.created_at));
    try {
      const result = await api.get<{ messages?: Message[]; has_more?: boolean }>(`${messagePath}?limit=48&before=${encodeURIComponent(oldest.id)}&before_id=${encodeURIComponent(oldest.id)}&before_ts=${beforeTs}`, token);
      const older = (result.messages || []).slice().sort((a, b) => stamp(a.created_at) - stamp(b.created_at));
      const known = new Set(messages.map(message => message.id));
      setMessages(previous => [...older.filter(message => !known.has(message.id)), ...previous]); setHasMore(result.has_more ?? older.length > 0);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not load older messages.'); }
    finally { setOlderLoading(false); }
  }
  async function typing() {
    const now = Date.now(); if (!token || !draft || now - lastTypingAt.current < 3000) return; lastTypingAt.current = now;
    try { await api.post('/api/typing', { kind, target_id: id }, token); } catch { /* Typing is best-effort; sending remains available. */ }
  }
  async function send() {
    const content = draft.trim(); if (!token || sending || (!content && !attachments.length)) return;
    setSending(true); setError(null);
    if (editing) {
      const path = kind === 'dm' ? `/api/dm-messages/${encodeURIComponent(editing.id)}` : `/api/messages/${encodeURIComponent(editing.id)}`;
      beginOperationActivity('Saving changes', 'arrow.down.to.line');
      try { const result = await api.patch<{ message?: Message }>(path, { content }, token); if (result.message) setMessages(previous => previous.map(message => message.id === editing.id ? result.message! : message)); else await load(); setEditing(null); setDraft(''); finishOperationActivity('Saved', 'checkmark'); }
      catch (err) { setError(err instanceof Error ? err.message : 'Could not edit message.'); finishOperationActivity('Save failed', 'exclamationmark'); }
      finally { setSending(false); }
      return;
    }
    const optimistic: Message = { id: `local-${Date.now()}`, content, user_id: me?.id, user: me || undefined, created_at: Date.now(), reply_to_id: replyTo?.id };
    setMessages(previous => [...previous, optimistic]); setDraft(''); const replyID = replyTo?.id; const selectedFiles = attachments; setReplyTo(null);
    beginOperationActivity(selectedFiles.length ? 'Uploading attachment' : 'Sending message', selectedFiles.length ? 'arrow.up.doc.fill' : 'paperplane.fill');
    try {
      const result = selectedFiles.length
        ? await api.uploadMessage<{ message?: Message }>(messagePath, content, replyID, selectedFiles, token)
        : await api.post<{ message?: Message }>(messagePath, { content, ...(replyID ? { reply_to_id: replyID } : {}) }, token);
      if (result.message) setMessages(previous => previous.map(message => message.id === optimistic.id ? result.message! : message)); else await load();
      setAttachments([]);
      finishOperationActivity('Sent', 'checkmark');
      setTimeout(() => listRef.current?.scrollToOffset({ offset: 0, animated: true }), 40);
    } catch (err) { setMessages(previous => previous.filter(message => message.id !== optimistic.id)); setDraft(content); setReplyTo(replyID ? messages.find(message => message.id === replyID) || null : null); setError(err instanceof Error ? err.message : 'Could not send message.'); finishOperationActivity('Not sent', 'exclamationmark'); }
    finally { setSending(false); }
  }
  async function chooseAttachments() {
    if (sending || editing) return;
    const remaining = 4 - attachments.length;
    if (remaining <= 0) { Alert.alert('Attachment limit', 'You can attach up to 4 files to a message.'); return; }
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { showOperationNotice('Photo access needed to share media in a message.', 'info', 'lock.shield'); return; }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], allowsMultipleSelection: true, selectionLimit: remaining, quality: 1, videoQuality: ImagePicker.UIImagePickerControllerQualityType.High });
      if (result.canceled) return;
      const picked = result.assets.slice(0, remaining).map((asset, index) => ({
        uri: asset.uri,
        name: asset.fileName || `attachment-${Date.now()}-${index}.${asset.type === 'video' ? 'mp4' : 'jpg'}`,
        type: asset.mimeType || (asset.type === 'video' ? 'video/mp4' : 'image/jpeg'),
      }));
      setAttachments(previous => [...previous, ...picked].slice(0, 4));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not open your photo library.'); }
  }
  async function react(message: Message, emoji: string) {
    if (!token) return;
    const own = message.reactions?.find(reaction => reaction.emoji === emoji)?.me;
    const path = kind === 'dm' ? `/api/dm-messages/${encodeURIComponent(message.id)}/reactions` : `/api/messages/${encodeURIComponent(message.id)}/reactions`;
    try { await apiRequestReaction(path, own ? 'DELETE' : 'POST', emoji, token); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not update reaction.'); }
  }
  async function deleteMessage(message: Message) {
    if (!token) return;
    const path = kind === 'dm' ? `/api/dm-messages/${encodeURIComponent(message.id)}` : `/api/messages/${encodeURIComponent(message.id)}`;
    try { await api.delete(path, token); setMessages(previous => previous.filter(item => item.id !== message.id)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not delete message.'); }
  }
  function actions(message: Message) {
    const mine = message.user_id === me?.id || message.user?.id === me?.id;
    const options: any[] = [
      { text: 'Reply', onPress: () => { setEditing(null); setReplyTo(message); } },
      { text: 'Copy', onPress: () => void Share.share({ message: message.content }) },
      { text: 'React 👍', onPress: () => void react(message, '👍') },
      { text: 'React ❤️', onPress: () => void react(message, '❤️') },
      ...(mine ? [{ text: 'Edit', onPress: () => { setReplyTo(null); setEditing(message); setDraft(message.content); } }] : []),
      ...(mine ? [{ text: 'Delete', style: 'destructive', onPress: () => Alert.alert('Delete message?', 'This removes your message from the conversation.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => void deleteMessage(message) }]) }] : []),
      { text: 'Report Message', style: 'destructive', onPress: () => router.push({ pathname: '/report', params: { type: 'message', id: message.id } }) },
      { text: 'Cancel', style: 'cancel' },
    ];
    Alert.alert(message.user?.display_name || 'Message', undefined, options);
  }
  function openUserProfile(userID: string) { router.push({ pathname: '/user/[id]', params: { id: userID } }); }
  async function openMentionedUser(label: string, userID?: string) {
    if (userID) { openUserProfile(userID); return; }
    if (!token || kind !== 'channel' || !serverId) { setError(`Could not resolve @${label} in this conversation.`); return; }
    try {
      const result = await api.get<{ results?: User[] }>(`/api/search/members?q=${encodeURIComponent(label)}&server_id=${encodeURIComponent(String(serverId))}`, token);
      const normalized = label.replace(/^@/, '').toLowerCase();
      const user = (result.results || []).find(candidate => candidate.username.toLowerCase() === normalized || candidate.display_name?.toLowerCase() === normalized || `${candidate.username}#${(candidate as User & { discriminator?: string }).discriminator || ''}`.toLowerCase() === normalized);
      if (!user) { setError(`Could not find a server member named @${label}.`); return; }
      openUserProfile(user.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : `Could not open @${label}.`); }
  }
  function openChannelMention(channel: Channel) {
    router.push({ pathname: '/conversation/[kind]/[id]', params: { kind: 'channel', id: channel.id, title: channel.name, serverId: channel.server_id } });
  }
  const renderMessage = ({ item, index }: { item: Message; index: number }) => {
    const grouped = index > 0 && reversed[index - 1]?.user_id === item.user_id;
    const mention = Boolean(me?.id && (item.content.includes(`<@${me.id}>`) || item.content.includes(`@${me.username}`) || item.content.includes('@everyone') || item.content.includes('@here')));
    return <Pressable onLongPress={() => actions(item)} style={[styles.message, mention && styles.mentioned]}>
      <View style={styles.messageRow}>
        {grouped ? <View style={styles.avatarSpacer}/> : <Pressable accessibilityRole="button" accessibilityLabel={`Open ${item.user?.display_name || item.user?.username || 'member'} profile`} onPress={() => item.user?.id && openUserProfile(item.user.id)} style={styles.avatar}>
          <Text style={styles.avatarInitial}>{(item.user?.display_name || item.user?.username || (item.user_id === me?.id ? me?.display_name : 'M') || 'M').slice(0, 1).toUpperCase()}</Text>
          {item.user?.avatar_url ? <OrbyteImage uri={item.user.avatar_url} style={StyleSheet.absoluteFill} resizeMode="cover"/> : null}
        </Pressable>}
        <View style={styles.messageBody}>
          {!grouped ? <View style={styles.authorLine}><Pressable onPress={() => item.user?.id && openUserProfile(item.user.id)}><Text style={styles.author}>{item.user?.display_name || item.user?.username || (item.user_id === me?.id ? me?.display_name : 'Member') || 'Member'}</Text></Pressable><Text style={styles.time}>{formatTime(item.created_at)}</Text></View> : null}
          {item.reply_to_id ? <Text style={styles.replyRef}>↩ Replied to a message</Text> : null}
          {item.content ? <MentionText content={item.content} users={knownUsers} channels={serverChannels} onUserPress={(label, userID) => void openMentionedUser(label, userID)} onChannelPress={openChannelMention}/> : null}
          {item.attachments?.map((file, fileIndex) => file.content_type?.startsWith('image/') ? <OrbyteImage key={file.id || fileIndex} uri={file.url} style={styles.attachmentImage} resizeMode="cover"/> : <Pressable key={file.id || fileIndex} style={styles.fileCard} onPress={() => void Share.share({ url: file.url, message: file.name || file.url })}><Text style={styles.fileName}>▧  {file.name || 'Open attachment'}</Text>{file.size ? <Text style={styles.fileMeta}>{formatBytes(file.size)}</Text> : null}</Pressable>)}
          {item.reactions?.length ? <View style={styles.reactions}>{item.reactions.map(reaction => <Pressable key={reaction.emoji} onPress={() => void react(item, reaction.emoji)} style={[styles.reaction, reaction.me && styles.reactionMine]}><Text style={styles.reactionText}>{reaction.emoji} {reaction.count}</Text></Pressable>)}</View> : null}
          {item.id.startsWith('local-') ? <Text style={styles.pending}>Sending…</Text> : item.edited_at ? <Text style={styles.pending}>Edited</Text> : null}
        </View>
      </View>
    </Pressable>;
  };
  return <ScreenFrame padded={false}><KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 4 : 0}>
    <View style={styles.top}><Header title={title} subtitle={kind === 'dm' ? 'Direct Message' : 'Server channel'} onBack action={() => kind === 'dm' ? router.push('/dms') : router.push({ pathname: '/server/[id]/members', params: { id: String(serverId || '') } })} actionLabel={kind === 'dm' ? '•••' : 'Members'}/></View>
    {error ? <View style={styles.error}><InlineError message={error} retry={() => void load(true)}/></View> : null}
    {loading ? <View style={styles.center}><Text style={styles.secondary}>Loading messages…</Text></View> : messages.length === 0 ? <View style={styles.center}><Text style={styles.emptyTitle}>This is the beginning</Text><Text style={styles.secondary}>Send a message to start the conversation.</Text></View> : <FlatList ref={listRef} inverted data={reversed} keyExtractor={item => item.id} renderItem={renderMessage} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" onEndReached={() => { if (hasMore) void loadOlder(); }} onEndReachedThreshold={0.2} ListFooterComponent={olderLoading ? <Text style={styles.secondary}>Loading older messages…</Text> : undefined} />}
    {replyTo || editing ? <View style={styles.composerMode}><Text numberOfLines={1} style={styles.composerModeText}>{editing ? 'Editing your message' : `Replying to ${replyTo?.user?.display_name || 'member'}`}</Text><Pressable onPress={() => { setReplyTo(null); setEditing(null); setDraft(''); }}><Text style={styles.cancelMode}>Cancel</Text></Pressable></View> : null}
    {attachments.length ? <View style={styles.attachmentTray}>{attachments.map((file, index) => <View key={`${file.uri}-${index}`} style={styles.attachmentPreview}>{file.type.startsWith('image/') ? <Image source={{ uri: file.uri }} style={styles.previewImage}/> : <View style={styles.previewVideo}><Text style={styles.previewVideoIcon}>▶</Text></View>}<Pressable accessibilityRole="button" accessibilityLabel="Remove attachment" onPress={() => setAttachments(previous => previous.filter((_, itemIndex) => itemIndex !== index))} style={styles.removeAttachment}><Text style={styles.removeAttachmentText}>×</Text></Pressable><Text numberOfLines={1} style={styles.previewName}>{file.name}</Text></View>)}</View> : null}
    <View style={styles.composer}>{!editing ? <Pressable accessibilityRole="button" accessibilityLabel="Add photo or video" onPress={() => void chooseAttachments()} style={styles.attach}><Text style={styles.attachText}>＋</Text></Pressable> : null}<TextInput style={styles.input} multiline placeholder={kind === 'dm' ? 'Message' : `Message #${title}`} placeholderTextColor="#83838d" value={draft} onChangeText={value => { setDraft(value); void typing(); }} onSubmitEditing={event => { if (!event.nativeEvent.text.includes('\n')) void send(); }} blurOnSubmit={false}/><Pressable disabled={(!draft.trim() && !attachments.length) || sending} onPress={() => void send()} style={[styles.send, ((!draft.trim() && !attachments.length) || sending) && styles.sendDisabled]}><Text style={styles.sendText}>{sending ? '…' : '➤'}</Text></Pressable></View>
  </KeyboardAvoidingView></ScreenFrame>;
}

function stamp(value?: number) { const number = Number(value || 0); return number > 10_000_000_000 ? number / 1000 : number; }
function formatTime(value?: number) { if (!value) return ''; return new Date(stamp(value) * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
function formatBytes(value: number) { return value < 1024 * 1024 ? `${Math.round(value / 1024)} KB` : `${(value / (1024 * 1024)).toFixed(1)} MB`; }
async function apiRequestReaction(path: string, method: 'POST' | 'DELETE', emoji: string, token: string) { return api[method.toLowerCase() as 'post' | 'delete'](path, ...(method === 'POST' ? [{ emoji }, token] : [token, { emoji }]) as any); }

type Mention = { start: number; end: number; label: string; kind: 'user' | 'channel' | 'special'; id?: string };
function MentionText({ content, users, channels, onUserPress, onChannelPress }: { content: string; users: User[]; channels: Channel[]; onUserPress: (label: string, id?: string) => void; onChannelPress: (channel: Channel) => void }) {
  const mentions: Mention[] = [];
  const addMatches = (label: string, kind: Mention['kind'], id?: string) => {
    if (!label.trim()) return;
    const marker = kind === 'channel' ? '#' : '@';
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const expression = new RegExp(`(^|[\\s([{])(${marker}${escaped})(?=$|[\\s.,!?;:)}\\]])`, 'giu');
    for (const match of content.matchAll(expression)) {
      const leading = match[1] || ''; const token = match[2] || '';
      const start = (match.index || 0) + leading.length;
      mentions.push({ start, end: start + token.length, label: token.slice(1), kind, id });
    }
  };
  for (const user of users) {
    addMatches(user.username, 'user', user.id);
    if (user.display_name && user.display_name.toLowerCase() !== user.username.toLowerCase()) addMatches(user.display_name, 'user', user.id);
    const discriminator = (user as User & { discriminator?: string }).discriminator;
    if (discriminator) addMatches(`${user.username}#${discriminator}`, 'user', user.id);
  }
  for (const channel of channels) addMatches(channel.name.replace(/^#/, ''), 'channel', channel.id);
  const unresolved = /(^|[\s([{])(@[\p{L}\p{N}_.-]+(?:#\d{4})?)(?=$|[\s.,!?;:)}\]])/gu;
  for (const match of content.matchAll(unresolved)) {
    const label = match[2] || '';
    const normalized = label.slice(1).toLowerCase();
    if (normalized === 'everyone' || normalized === 'here') mentions.push({ start: (match.index || 0) + (match[1] || '').length, end: (match.index || 0) + (match[1] || '').length + label.length, label: label.slice(1), kind: 'special' });
    else if (!mentions.some(item => item.start === (match.index || 0) + (match[1] || '').length)) mentions.push({ start: (match.index || 0) + (match[1] || '').length, end: (match.index || 0) + (match[1] || '').length + label.length, label: label.slice(1), kind: 'user' });
  }
  mentions.sort((left, right) => left.start - right.start || (right.end - right.start) - (left.end - left.start));
  const parts: { text: string; mention?: Mention }[] = [];
  let cursor = 0;
  for (const mention of mentions) {
    if (mention.start < cursor || mention.end > content.length) continue;
    if (mention.start > cursor) parts.push({ text: content.slice(cursor, mention.start) });
    parts.push({ text: content.slice(mention.start, mention.end), mention });
    cursor = mention.end;
  }
  if (cursor < content.length) parts.push({ text: content.slice(cursor) });
  return <Text style={styles.messageText}>{parts.map((part, index) => {
    const mention = part.mention;
    if (!mention) return <Text key={index}>{part.text}</Text>;
    const onPress = mention.kind === 'channel'
      ? () => { const channel = channels.find(item => item.id === mention.id); if (channel) onChannelPress(channel); }
      : mention.kind === 'user' ? () => onUserPress(mention.label, mention.id) : undefined;
    return <Text key={index} accessibilityRole={onPress ? 'link' : undefined} onPress={onPress} style={styles.inlineMention}>{part.text}</Text>;
  })}</Text>;
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: '#111116' }, top: { paddingHorizontal: 14, paddingTop: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#29292f' }, list: { paddingTop: 10, paddingBottom: 12, paddingHorizontal: 10 }, message: { paddingVertical: 6, paddingHorizontal: 7, borderRadius: 12 }, messageRow: { flexDirection: 'row', gap: 10 }, avatar: { width: 38, height: 38, borderRadius: 19, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: '#5865F2' }, avatarInitial: { color: '#fff', fontWeight: '800', fontSize: 15 }, avatarSpacer: { width: 38 }, messageBody: { flex: 1, minWidth: 0 }, mentioned: { backgroundColor: 'rgba(245,205,73,0.12)', borderColor: 'rgba(245,205,73,0.19)', borderWidth: 1 }, authorLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 2 }, author: { color: '#f3f3f5', fontWeight: '700', fontSize: 14 }, time: { color: '#85858f', fontSize: 10 }, messageText: { color: '#e8e8ec', fontSize: 15, lineHeight: 21 }, inlineMention: { color: '#aeb8ff', fontWeight: '600', textDecorationLine: 'underline' }, replyRef: { color: '#aeb4ff', fontSize: 11, marginBottom: 3 }, reactions: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 6 }, reaction: { borderRadius: 10, backgroundColor: '#292930', paddingVertical: 4, paddingHorizontal: 8 }, reactionMine: { borderWidth: 1, borderColor: '#7c86ff' }, reactionText: { color: '#ededf0', fontSize: 12 }, pending: { color: '#9999a4', fontSize: 10, marginTop: 2 }, attachmentImage: { width: 250, height: 210, borderRadius: 13, marginTop: 7 }, fileCard: { backgroundColor: '#26262d', padding: 13, borderRadius: 12, marginTop: 7 }, fileName: { color: '#e9e9ed', fontWeight: '600' }, fileMeta: { color: '#91919b', fontSize: 11, marginTop: 4 }, center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 25, gap: 8 }, emptyTitle: { color: '#f4f4f7', fontSize: 20, fontWeight: '700' }, secondary: { color: '#96969f', fontSize: 13 }, error: { paddingHorizontal: 12, paddingVertical: 4 }, composerMode: { marginHorizontal: 12, marginBottom: 4, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#202026', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12 }, composerModeText: { color: '#b7bbff', flex: 1, fontSize: 12 }, cancelMode: { color: '#aeb4ff', fontWeight: '600', marginLeft: 10 }, attachmentTray: { flexDirection: 'row', gap: 9, paddingHorizontal: 14, paddingTop: 7, paddingBottom: 2 }, attachmentPreview: { width: 68, alignItems: 'center', position: 'relative' }, previewImage: { width: 62, height: 62, borderRadius: 12, backgroundColor: '#2a2a32' }, previewVideo: { width: 62, height: 62, borderRadius: 12, backgroundColor: '#30303a', alignItems: 'center', justifyContent: 'center' }, previewVideoIcon: { color: '#fff', fontSize: 20 }, removeAttachment: { position: 'absolute', right: 0, top: -5, width: 22, height: 22, borderRadius: 11, backgroundColor: '#555562', alignItems: 'center', justifyContent: 'center', zIndex: 1 }, removeAttachmentText: { color: '#fff', fontSize: 18, lineHeight: 21 }, previewName: { width: 66, color: '#aaaab5', fontSize: 9, marginTop: 3 }, composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 9, marginHorizontal: 12, marginTop: 6, marginBottom: 12, padding: 7, borderRadius: 20, backgroundColor: '#222228' }, attach: { width: 36, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: '#33333d' }, attachText: { color: '#d6d8ff', fontSize: 23, lineHeight: 26 }, input: { flex: 1, color: '#fff', maxHeight: 120, minHeight: 40, paddingHorizontal: 9, paddingTop: 10, paddingBottom: 8, fontSize: 15 }, send: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: '#5865F2' }, sendDisabled: { opacity: 0.42 }, sendText: { color: '#fff', fontSize: 16, fontWeight: '800' } });
