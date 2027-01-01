import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as Clipboard from 'expo-clipboard';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { Alert, FlatList, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, SectionList, Share, StyleSheet, Switch, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { NativeGradient } from '../../../components/NativeGradient';
import { OrbyteImage } from '../../../components/OrbyteImage';
import { mobileTheme, Header, InlineError, ScreenFrame} from '../../../components/AppChrome';
import { useCalls } from '../../../core/calls/CallProvider';
import { API_BASE_URL, api, resolveMediaURL } from '../../../core/api/client';
import { Channel, DM, Message, MessagePoll, Server, User, useApp } from '../../../core/state/app-context';
import { normalizeMessage } from '../../../core/messages/normalize';
import { beginOperationActivity, finishOperationActivity, showOperationNotice } from '../../../core/ui/operation-activity';
import { connectRealtime, isRealtimeConnected, subscribeRealtime } from '../../../core/realtime/client';
import { readConversationCache, saveConversationCache } from '../../../core/storage/local-cache';

const wallpapers = {
  aurora: ['#121a32', '#245c63', '#252447'],
  dusk: ['#201b35', '#613d59', '#252044'],
  tide: ['#101c31', '#2b4d6b', '#182940'],
};
type Wallpaper = keyof typeof wallpapers;
type BackgroundSettings = { preset: Wallpaper | null; hidden: boolean; can_edit: boolean };
type BackgroundChange = { preset: Wallpaper | null } | { hidden: boolean };

export default function ConversationRoute() {
  const { startDMCall, joinVoiceChannel, setIncomingMonitoring } = useCalls();
  const { kind: rawKind, id: rawID, title: routeTitle, serverId, messageId, messageTime } = useLocalSearchParams<{ kind: string; id: string; title?: string; serverId?: string; messageId?: string; messageTime?: string }>();
  const kind = rawKind === 'dm' ? 'dm' : 'channel'; const id = String(rawID || '');
  const { token, me, bootstrap, markDMRead, setActiveDM } = useApp();
  const accountID = me?.id;
  const [webhookPermissionChannelID, setWebhookPermissionChannelID] = useState<string | null>(null);
  const specialChannel = kind === 'channel' ? bootstrap?.channels.find(channel => channel.id === id) : undefined;
  const isVoiceChannel = kind === 'channel' && ['voice', 'stage'].includes(String((specialChannel as any)?.channel_kind || specialChannel?.type || '').toLowerCase());
  useEffect(() => {
    if (kind !== 'channel' || !token || !id) return;
    let active = true;
    void api.get<{ access?: { manage_webhooks?: boolean } }>(`/api/channels/${encodeURIComponent(id)}/permissions`, token)
      .then(result => { if (active && result.access?.manage_webhooks) setWebhookPermissionChannelID(id); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [id, kind, token]);
  useEffect(() => {
    const channelKind = String((specialChannel as any)?.channel_kind || specialChannel?.type || '').toLowerCase();
    if (channelKind === 'calendar' || channelKind === 'forum') router.replace({ pathname: '/special-channel/[kind]/[id]', params: { kind: channelKind, id, title: String(routeTitle || specialChannel?.name || 'Channel') } });
  }, [id, routeTitle, specialChannel]);
  const { width } = useWindowDimensions();
  const tablet = width >= 720;
  const [messages, setMessages] = useState<Message[]>([]); const [draft, setDraft] = useState('');
  const [composerSelection, setComposerSelection] = useState({ start: 0, end: 0 });
  const [mentionRemoteUsers, setMentionRemoteUsers] = useState<User[]>([]);
  const [mentionIndex, setMentionIndex] = useState(0);
  const composerRef = useRef<any>(null);
  const [tabletChannels, setTabletChannels] = useState<Channel[]>([]);
  const [tabletCategories, setTabletCategories] = useState<{ id: string; server_id: string; name: string; position?: number }[]>([]);
  const [loading, setLoading] = useState(true); const [olderLoading, setOlderLoading] = useState(false); const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<string | null>(null); const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null); const [editing, setEditing] = useState<Message | null>(null);
  const [attachments, setAttachments] = useState<{ uri: string; name: string; type: string; file?: Blob }[]>([]);
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false);
  const [showPollComposer, setShowPollComposer] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState('');
  const [pollMultiple, setPollMultiple] = useState(false);
  const [pollBusy, setPollBusy] = useState(false);
  const [pollError, setPollError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<Message | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Message | null>(null);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const listRef = useRef<FlatList<Message>>(null); const lastTypingAt = useRef(0); const lastTimestamp = useRef(0); const syncBusy = useRef(false);
  const messagesRef = useRef<Message[]>(messages);
  useEffect(() => { messagesRef.current = messages; }, [messages]);
  const initialBottomPending = useRef(true);
  const activeConversationRef = useRef(`${kind}:${id}`);
  useEffect(() => { activeConversationRef.current = `${kind}:${id}`; }, [kind, id]);
  const olderLoadingRef = useRef(false); const lastOlderCursor = useRef<string | null>(null); const olderLoadArmed = useRef(false);
  const title = String(routeTitle || (kind === 'dm' ? 'Direct Message' : 'Channel'));
  const activeDM = kind === 'dm' ? bootstrap?.dms.find(dm => dm.id === id) : undefined;
  const dmParticipant = useCallback((userID?: string) => activeDM?.participants?.find(participant => participant.user_id === userID), [activeDM?.participants]);
  const messageName = useCallback((message: Message) => message.user?.display_name || message.user?.username || message.display_name || message.username || (message.user_id === me?.id ? me?.display_name || me?.username : dmParticipant(message.user_id)?.display_name || dmParticipant(message.user_id)?.username) || 'Member', [dmParticipant, me?.display_name, me?.id, me?.username]);
  const isGroupDM = Boolean(activeDM?.is_group || activeDM?.kind === 'group');
  const bootstrapChannels = useMemo(() => bootstrap?.channels.filter(channel => channel.server_id === String(serverId || '') && !['voice', 'stage', 'map', 'location'].includes(String((channel as any).channel_kind || channel.type || (channel as any).kind || '').toLowerCase())) || [], [bootstrap?.channels, serverId]);
  const serverChannels = bootstrapChannels.length ? bootstrapChannels : tabletChannels.filter(channel => channel.server_id === String(serverId || ''));
  const bootstrapCategories = useMemo(() => (bootstrap?.categories || []).filter(category => category.server_id === String(serverId || '')), [bootstrap?.categories, serverId]);
  const serverCategories = bootstrapCategories.length ? bootstrapCategories : tabletCategories.filter(category => category.server_id === String(serverId || ''));
  useEffect(() => {
    if (!tablet || kind !== 'channel' || !serverId || !token || (bootstrapChannels.length && bootstrapCategories.length)) return;
    let active = true;
    void api.get<{ channels?: Channel[]; categories?: { id: string; server_id: string; name: string; position?: number }[] }>(`/api/servers/${encodeURIComponent(String(serverId))}/channels`, token)
      .then(result => { if (active) { setTabletChannels((result.channels || []).filter(channel => !['voice', 'stage', 'map', 'location'].includes(String((channel as any).channel_kind || channel.type || (channel as any).kind || '').toLowerCase()))); setTabletCategories(result.categories || []); } })
      .catch(() => { if (active) { setTabletChannels([]); setTabletCategories([]); } });
    return () => { active = false; };
  }, [bootstrapCategories.length, bootstrapChannels.length, kind, serverId, tablet, token]);
  const knownUsers = useMemo(() => {
    const result = new Map<string, User>();
    for (const user of [...(bootstrap?.friends || []), ...messages.flatMap(message => message.user ? [message.user] : []), ...(me ? [me] : [])]) result.set(user.id, user);
    return [...result.values()];
  }, [bootstrap?.friends, me, messages]);
  const activeReference = useMemo(() => {
    const before = draft.slice(0, composerSelection.start);
    const match = before.match(/(^|\s)(<)?([@#&])([^\n@#&>]*)$/);
    return match ? { trigger: match[3] as '@' | '#' | '&', query: match[4], start: before.length - match[4].length - 1 - (match[2] ? 1 : 0) } : null;
  }, [composerSelection.start, draft]);
  useEffect(() => {
    setMentionRemoteUsers([]);
    if (activeReference?.trigger !== '@' || activeReference.query.trim().length < 2 || kind !== 'channel' || !serverId || !token) return;
    let active = true;
    const timer = setTimeout(() => {
      void api.get<{ results?: User[] }>(`/api/search/members?q=${encodeURIComponent(activeReference.query)}&server_id=${encodeURIComponent(String(serverId))}`, token)
        .then(result => { if (active) setMentionRemoteUsers(result.results || []); }).catch(() => undefined);
    }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [activeReference?.query, activeReference?.trigger, kind, serverId, token]);
  const referenceSuggestions = useMemo(() => {
    if (!activeReference) return [];
    const q = activeReference.query.toLocaleLowerCase();
    if (activeReference.trigger === '@') {
      const users = [...mentionRemoteUsers, ...knownUsers, ...(activeDM?.participants || []).map(user => ({ id: user.user_id, username: user.username, display_name: user.display_name, avatar_url: user.avatar_url }))];
      const seen = new Set<string>();
      return users.filter(user => {
        const id = String(user.id || ('user_id' in user ? user.user_id : '') || '');
        if (!id || seen.has(id) || !`${user.display_name || ''} ${user.username || ''}`.toLocaleLowerCase().includes(q)) return false;
        seen.add(id); return true;
      }).slice(0, 7).map(user => ({ trigger: '@' as const, id: String(user.id || ('user_id' in user ? user.user_id : '')), label: user.display_name || user.username, detail: user.username ? `@${user.username}` : 'Member' }));
    }
    if (activeReference.trigger === '#') return serverChannels.filter(channel => channel.name.toLocaleLowerCase().includes(q)).slice(0, 7).map(channel => ({ trigger: '#' as const, id: channel.id, label: channel.name, detail: 'Channel' }));
    return messages.filter(message => String(message.content || '').toLocaleLowerCase().includes(q)).slice(-7).reverse().map(message => ({ trigger: '&' as const, id: message.id, label: String(message.content || 'Attachment').replace(/\s+/g, ' ').slice(0, 72), detail: `${message.user?.display_name || message.display_name || message.username || 'Member'} · message` }));
  }, [activeDM?.participants, activeReference, knownUsers, mentionRemoteUsers, messages, serverChannels]);
  function insertReference(item: { trigger: '@' | '#' | '&'; id: string }) {
    if (!activeReference) return;
    const marker = item.trigger === '@' ? '<@' : item.trigger === '#' ? '<#' : '<&';
    const replacement = `${marker}${item.id}> `;
    const next = draft.slice(0, activeReference.start) + replacement + draft.slice(composerSelection.start);
    const cursor = activeReference.start + replacement.length;
    setDraft(next); setComposerSelection({ start: cursor, end: cursor }); setMentionIndex(0);
    requestAnimationFrame(() => composerRef.current?.focus());
  }
  const messagePath = kind === 'dm' ? `/api/dms/${encodeURIComponent(id)}/messages` : `/api/channels/${encodeURIComponent(id)}/messages`;
  const reversed = useMemo(() => messages.slice().reverse(), [messages]);
  const backgroundPath = `${messagePath.slice(0, -'/messages'.length)}/background`;
  const [background, setBackground] = useState<{ path: string; settings: BackgroundSettings }>();
  const [showBackground, setShowBackground] = useState(false);
  const [backgroundError, setBackgroundError] = useState('');
  const [savingBackground, setSavingBackground] = useState(false);
  const settings = background?.path === backgroundPath ? background.settings : undefined;
  const wallpaper = settings && !settings.hidden && settings.preset ? wallpapers[settings.preset] : undefined;

  const refreshBackground = useCallback(async (signal?: AbortSignal, showError = false) => {
    if (!token || !id) return;
    try {
      const result = await api.get<BackgroundSettings>(backgroundPath, token, signal);
      if (!signal?.aborted) setBackground({ path: backgroundPath, settings: result });
    } catch (error) {
      if (showError && !signal?.aborted) setBackgroundError(error instanceof Error ? error.message : 'Could not load background.');
    }
  }, [backgroundPath, id, token]);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    void refreshBackground(controller.signal, showBackground);
    const timer = showBackground ? undefined : setInterval(() => void refreshBackground(controller.signal), 20000);
    return () => { controller.abort(); if (timer !== undefined) clearInterval(timer); };
  }, [refreshBackground, showBackground]));

  const saveBackground = useCallback(async (change: BackgroundChange) => {
    if (!token || savingBackground) return;
    setSavingBackground(true);
    setBackgroundError('');
    try {
      const result = await api.patch<BackgroundSettings>(backgroundPath, change, token);
      setBackground({ path: backgroundPath, settings: result });
      setShowBackground(false);
    } catch (error) {
      setBackgroundError(error instanceof Error ? error.message : 'Could not save background.');
    } finally { setSavingBackground(false); }
  }, [backgroundPath, savingBackground, token]);




  const markRead = useCallback(async () => { if (!token) return; try { if (kind === 'dm') await markDMRead(id); else await api.post(`/api/channels/${encodeURIComponent(id)}/read`, {}, token); } catch (err) { setError(err instanceof Error ? err.message : 'Could not mark the conversation as read.'); } }, [id, kind, markDMRead, token]);
  useFocusEffect(useCallback(() => {
    if (kind !== 'dm') return;
    setActiveDM(id);
    return () => setActiveDM(null);
  }, [id, kind, setActiveDM]));
  useFocusEffect(useCallback(() => {
    if (!token) return;
    setIncomingMonitoring(true);
    return () => setIncomingMonitoring(false);
  }, [setIncomingMonitoring, token]));
  useFocusEffect(useCallback(() => {
    if (!token) return;
    return connectRealtime(token);
  }, [token]));
  const load = useCallback(async (initial = false) => {
    if (!token || !id) return;
    let cachedPromise: ReturnType<typeof readConversationCache> | null = null;
    let cacheTimer: ReturnType<typeof setTimeout> | null = null;
    if (initial) {
      setError(null); initialBottomPending.current = true;
      cachedPromise = accountID ? readConversationCache(accountID, kind, id) : Promise.resolve(null);
      setLoading(true);
      cacheTimer = setTimeout(() => {
        if (activeConversationRef.current !== `${kind}:${id}`) return;
        void cachedPromise?.then(cached => {
          if (activeConversationRef.current !== `${kind}:${id}`) return;
          if (!cached) return;
          setMessages(cached.messages); setHasMore(cached.hasMore);
          lastTimestamp.current = Math.max(0, ...cached.messages.map(message => stamp(message.created_at)));
          initialBottomPending.current = true;
          setLoading(false);
        });
      }, 3000);
    }
    try {
      const before = kind === 'channel' && initial && messageId && Number(messageTime) > 0 ? `&before_ts=${encodeURIComponent(String(Number(messageTime) + 1))}` : '';
      const result = await api.get<{ messages?: Message[]; has_more?: boolean }>(`${messagePath}?limit=30${before}`, token);
      if (cacheTimer) clearTimeout(cacheTimer);
      const ordered = (result.messages || []).map(message => normalizeMessage(message, accountID)).sort((a, b) => stamp(a.created_at) - stamp(b.created_at));
      initialBottomPending.current = Boolean(initial);
      setMessages(ordered); setHasMore(result.has_more ?? ordered.length >= 30); lastTimestamp.current = Math.max(0, ...ordered.map(message => stamp(message.created_at)));
      if (accountID) void saveConversationCache(accountID, kind, id, ordered, result.has_more ?? ordered.length >= 30);
      await markRead();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load messages.');
      const cached = await cachedPromise;
      if (!cached) { if (cacheTimer) clearTimeout(cacheTimer); if (initial) setLoading(false); }
    } finally { /* If no server response arrives, the three-second timer reveals the saved page. */ }
  }, [accountID, id, kind, markRead, messageId, messagePath, messageTime, token]);
  useFocusEffect(useCallback(() => { void load(true); return () => undefined; }, [load]));

  useFocusEffect(useCallback(() => {
    if (!accountID) return;
    const timer = setInterval(() => {
      void saveConversationCache(accountID, kind, id, messagesRef.current, hasMore);
    }, 10_000);
    return () => clearInterval(timer);
  }, [accountID, hasMore, id, kind]));

  useFocusEffect(useCallback(() => {
    const unsubscribe = subscribeRealtime(event => {
      if (event.type !== 'message.created' || event.kind !== kind || event.target_id !== id || !event.message) return;
      const incoming = normalizeMessage(event.message as Message, accountID);
      setMessages(previous => {
        if (previous.some(message => message.id === incoming.id)) return previous;
        const position = previous.findIndex(message => stamp(message.created_at) > stamp(incoming.created_at));
        if (position < 0) return [...previous, incoming];
        return [...previous.slice(0, position), incoming, ...previous.slice(position)];
      });
      lastTimestamp.current = Math.max(lastTimestamp.current, stamp(incoming.created_at));
      if (accountID) setTimeout(() => void saveConversationCache(accountID, kind, id, messagesRef.current, hasMore), 0);
    });
    return unsubscribe;
  }, [accountID, hasMore, id, kind]));

  const sync = useCallback(async () => {
    if (!token || !id || syncBusy.current) return;
    syncBusy.current = true;
    try {
      const result = await api.post<{ updates?: { kind: string; id: string; messages?: Message[] }[] }>('/api/sync/cursor', { views: [{ kind, id, after: lastTimestamp.current }] }, token);
      const update = result.updates?.find(item => item.kind === kind && item.id === id);
      if (!update?.messages?.length) return;
      const incoming = update.messages.map(message => normalizeMessage(message, accountID));
      setMessages(previous => {
        const map = new Map(previous.map(message => [message.id, message]));
        // The cursor API uses an inclusive timestamp (`created_at >= after`),
        // so an idle conversation often returns its last message on every
        // recovery poll. Keep unchanged deltas from replacing the array: doing
        // so re-renders the full message list and reprocesses every loaded
        // message even when nothing arrived.
        let changed = false;
        for (const message of incoming) {
          const current = map.get(message.id);
          if (current && JSON.stringify(current) === JSON.stringify(message)) continue;
          map.set(message.id, message);
          changed = true;
        }
        if (!changed) return previous;
        const merged = [...map.values()].sort((a, b) => stamp(a.created_at) - stamp(b.created_at));
        lastTimestamp.current = incoming.reduce((cursor, message) => Math.max(cursor, stamp(message.created_at), stamp(message.edited_at)), lastTimestamp.current);
        return merged;
      });
      if (accountID) setTimeout(() => void saveConversationCache(accountID, kind, id, messagesRef.current, hasMore), 0);
      await markRead();
    } catch { /* Reopening or pull-to-refresh recovers if cursor sync is offline. */ }
    finally { syncBusy.current = false; }
  }, [accountID, hasMore, id, kind, markRead, token]);
  useFocusEffect(useCallback(() => {
    // Messages arrive over the socket. Keep cursor sync as a recovery path only
    // when realtime is down, so every open conversation does not poll forever.
    const timer = setInterval(() => { if (!isRealtimeConnected()) void sync(); }, 20000);
    return () => clearInterval(timer);
  }, [sync]));

  async function loadOlder() {
    if (!token || !hasMore || olderLoadingRef.current || !messages.length) return;
    const oldest = messages[0];
    // A virtualized inverted list may report its end more than once for the
    // same viewport. Require a real scroll gesture between pages and never
    // retry a cursor that returned no new messages.
    if (lastOlderCursor.current === oldest.id) return;
    olderLoadingRef.current = true;
    lastOlderCursor.current = oldest.id;
    setOlderLoading(true); setError(null);
    const beforeTs = Math.floor(stamp(oldest.created_at));
    try {
      const result = await api.get<{ messages?: Message[]; has_more?: boolean }>(`${messagePath}?limit=48&before=${encodeURIComponent(oldest.id)}&before_id=${encodeURIComponent(oldest.id)}&before_ts=${beforeTs}`, token);
      const older = (result.messages || []).map(message => normalizeMessage(message, me?.id)).sort((a, b) => stamp(a.created_at) - stamp(b.created_at));
      const known = new Set(messages.map(message => message.id));
      const newMessages = older.filter(message => !known.has(message.id));
      if (!newMessages.length) {
        setHasMore(false);
        return;
      }
      setMessages(previous => {
        const currentIDs = new Set(previous.map(message => message.id));
        return [...newMessages.filter(message => !currentIDs.has(message.id)), ...previous];
      });
      setHasMore(result.has_more ?? older.length > 0);
      if (me?.id) setTimeout(() => void saveConversationCache(me.id, kind, id, messagesRef.current, result.has_more ?? older.length > 0), 0);
    } catch (err) {
      lastOlderCursor.current = null;
      setError(err instanceof Error ? err.message : 'Could not load older messages.');
    } finally { olderLoadingRef.current = false; setOlderLoading(false); }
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
      try { const result = await api.patch<{ message?: Message }>(path, { content }, token); if (result.message) setMessages(previous => previous.map(message => message.id === editing.id ? normalizeMessage(result.message!, me?.id) : message)); else await load(); setEditing(null); setDraft(''); finishOperationActivity('Saved', 'checkmark'); }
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
      if (result.message) setMessages(previous => previous.map(message => message.id === optimistic.id ? normalizeMessage(result.message!, me?.id) : message)); else await load();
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
  async function chooseFiles() {
    if (sending || editing) return;
    const remaining = 4 - attachments.length;
    if (remaining <= 0) { setError('You can attach up to 4 files to a message.'); return; }
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true });
      if (result.canceled) return;
      const picked = result.assets.slice(0, remaining).map(asset => ({
        uri: asset.uri, name: asset.name, type: asset.mimeType || 'application/octet-stream',
        file: Platform.OS === 'web' ? asset.file as Blob | undefined : undefined,
      }));
      setAttachments(previous => [...previous, ...picked].slice(0, 4));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not open the file picker.'); }
  }
  async function toggleVoiceRecording() {
    if (recordingBusy || sending || editing) return;
    setRecordingBusy(true); setError(null);
    try {
      if (recorderState.isRecording) {
        await recorder.stop();
        if (!recorder.uri) throw new Error('The recording could not be saved.');
        const web = Platform.OS === 'web';
        const file = web ? await fetch(recorder.uri).then(response => response.blob()) : undefined;
        const type = web ? (file?.type || 'audio/webm') : 'audio/mp4';
        setAttachments(previous => [...previous, { uri: recorder.uri!, name: `voice-message-${Date.now()}.${web ? 'webm' : 'm4a'}`, type, file }].slice(0, 4));
        await setAudioModeAsync({ allowsRecording: false });
      } else {
        if (attachments.length >= 4) { setError('You can attach up to 4 files to a message.'); return; }
        const permission = await requestRecordingPermissionsAsync();
        if (!permission.granted) { setError('Allow microphone access in Settings to record a voice message.'); return; }
        await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
        await recorder.prepareToRecordAsync();
        recorder.record();
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not record a voice message.'); }
    finally { setRecordingBusy(false); }
  }
  async function createPoll() {
    const question = pollQuestion.trim();
    const options = pollOptions.split(/\r?\n/).map(option => option.trim()).filter(Boolean);
    if (!token || pollBusy || question.length < 2 || options.length < 2 || options.length > 10) return;
    setPollBusy(true); setPollError(null); setError(null);
    try {
      await api.post(kind === 'dm' ? `/api/dms/${encodeURIComponent(id)}/polls` : `/api/channels/${encodeURIComponent(id)}/polls`, { question, options, multiple: pollMultiple }, token);
      setShowPollComposer(false); setPollQuestion(''); setPollOptions(''); setPollMultiple(false);
      await load();
      setTimeout(() => listRef.current?.scrollToOffset({ offset: 0, animated: true }), 40);
    } catch (cause) { setPollError(cause instanceof Error ? cause.message : 'Could not create poll.'); }
    finally { setPollBusy(false); }
  }
  async function votePoll(poll: MessagePoll, optionID: string) {
    if (!token || pollBusy) return;
    setPollBusy(true); setError(null);
    try { await api.post(`/api/polls/${encodeURIComponent(poll.id)}/vote`, { option_id: optionID }, token); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not record your vote.'); }
    finally { setPollBusy(false); }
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
    setActionMessage(message);
  }
  function openUserProfile(userID: string) { router.push({ pathname: '/user/[id]', params: { id: userID, ...(kind === 'channel' && serverId ? { serverId } : {}) } }); }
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
    return <Pressable onLongPress={() => actions(item)} style={[styles.message, mention && styles.mentioned, item.id === messageId && { backgroundColor: '#6877ff33', borderLeftWidth: 3, borderLeftColor: mobileTheme.accent }]}>
      <View style={styles.messageRow}>
        {grouped ? <View style={styles.avatarSpacer}/> : <Pressable accessibilityRole="button" accessibilityLabel={`Open ${messageName(item)} profile`} onPress={() => (item.user?.id || item.user_id) && openUserProfile(item.user?.id || item.user_id!)} style={styles.avatar}>
          <Text style={styles.avatarInitial}>{messageName(item).slice(0, 1).toUpperCase()}</Text>
          {(item.user?.avatar_url || item.avatar_url || (item.user_id === me?.id ? me?.avatar_url : dmParticipant(item.user_id)?.avatar_url)) ? <OrbyteImage uri={(item.user?.avatar_url || item.avatar_url || (item.user_id === me?.id ? me?.avatar_url : dmParticipant(item.user_id)?.avatar_url))!} style={StyleSheet.absoluteFill} resizeMode="cover"/> : null}
        </Pressable>}
        <View style={styles.messageBody}>
          {!grouped ? <View style={styles.authorLine}><Pressable onPress={() => (item.user?.id || item.user_id) && openUserProfile(item.user?.id || item.user_id!)}><Text style={styles.author}>{messageName(item)}</Text></Pressable><Text style={styles.time}>{formatTime(item.created_at)}</Text></View> : null}
          {item.reply_to_id ? <Text numberOfLines={1} style={styles.replyRef}>↩ {item.reply ? `${item.reply.display_name || 'Member'}: ${item.reply.content}` : 'Replied to a message'}</Text> : null}
          {item.content ? <MentionText content={item.content} users={knownUsers} channels={serverChannels} messages={messages} onUserPress={(label, userID) => void openMentionedUser(label, userID)} onChannelPress={openChannelMention}/> : null}
          {item.poll ? <PollCard poll={item.poll} disabled={pollBusy} onVote={optionID => void votePoll(item.poll!, optionID)}/> : null}
          {item.attachments?.map((file, fileIndex) => file.content_type?.startsWith('image/') ? <OrbyteImage key={file.id || fileIndex} uri={file.url} style={styles.attachmentImage} resizeMode="cover"/> : file.content_type?.startsWith('audio/') ? <VoiceAttachment key={file.id || fileIndex} url={file.url} name={file.name || 'Voice message'}/> : <Pressable key={file.id || fileIndex} style={styles.fileCard} onPress={() => void Share.share({ url: file.url, message: file.name || file.url })}><Text style={styles.fileName}>▧  {file.name || 'Open attachment'}</Text>{file.size ? <Text style={styles.fileMeta}>{formatBytes(file.size)}</Text> : null}</Pressable>)}
          {item.reactions?.length ? <View style={styles.reactions}>{item.reactions.map(reaction => <Pressable key={reaction.emoji} onPress={() => void react(item, reaction.emoji)} style={[styles.reaction, reaction.me && styles.reactionMine]}><Text style={styles.reactionText}>{reaction.emoji} {reaction.count}</Text></Pressable>)}</View> : null}
          {kind === 'channel' && item.thread_id ? <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/thread/[id]', params: { id: item.thread_id!, parentId: item.id, channelId: id } })} style={styles.reaction}><Text style={styles.reactionText}>☷ {item.thread_count || 0} {(item.thread_count || 0) === 1 ? 'reply' : 'replies'} · View thread</Text></Pressable> : null}
          {item.id.startsWith('local-') ? <Text style={styles.pending}>Sending…</Text> : item.edited_at ? <Text style={styles.pending}>Edited</Text> : null}
        </View>
        {Platform.OS === 'web' ? <Pressable accessibilityRole="button" accessibilityLabel="Message actions" onPress={() => actions(item)} style={pollStyles.messageMore}><Text style={pollStyles.messageMoreText}>⋯</Text></Pressable> : null}
      </View>
    </Pressable>;
  };
  return <ScreenFrame padded={false}><View style={styles.workspace}>
    {tablet ? <TabletAppRail active={kind === 'dm' ? 'dms' : 'servers'} servers={bootstrap?.servers || []} selectedServerID={String(serverId || specialChannel?.server_id || '')} onSelectServer={async server => {
      try {
        const isTextChannel = (channel: Channel) => !['voice', 'stage', 'map', 'location', 'calendar', 'forum'].includes(String((channel as Channel & { channel_kind?: string; kind?: string }).channel_kind || channel.type || (channel as Channel & { kind?: string }).kind || '').toLowerCase());
        let firstTextChannel = (bootstrap?.channels || []).find(channel => channel.server_id === server.id && isTextChannel(channel));
        if (!firstTextChannel && token) {
          const result = await api.get<{ channels?: Channel[] }>(`/api/servers/${encodeURIComponent(server.id)}/channels`, token);
          firstTextChannel = (result.channels || []).find(isTextChannel);
        }
        if (!firstTextChannel) { Alert.alert('No text channels', `There are no text channels available in ${server.name}.`); return; }
        router.replace({ pathname: '/conversation/[kind]/[id]', params: { kind: 'channel', id: firstTextChannel.id, title: firstTextChannel.name, serverId: server.id } });
      } catch (cause) { Alert.alert('Could not open server', cause instanceof Error ? cause.message : 'Try again in a moment.'); }
    }} onSelect={route => router.replace(`/(main)/${route}` as never)}/> : null}
    {tablet ? <TabletConversationList kind={kind} selectedID={id} serverID={String(serverId || specialChannel?.server_id || '')} title={kind === 'dm' ? title : bootstrap?.servers.find(server => server.id === String(serverId || specialChannel?.server_id || ''))?.name || title} dms={bootstrap?.dms || []} channels={serverChannels} categories={serverCategories} onOpenDM={dm => router.replace({ pathname: '/conversation/[kind]/[id]', params: { kind: 'dm', id: dm.id, title: dm.display_name || dm.username || 'Conversation' } })} onOpenChannel={channel => { const channelKind = String((channel as Channel & { channel_kind?: string }).channel_kind || channel.type || '').toLowerCase(); if (channelKind === 'calendar' || channelKind === 'forum') router.push({ pathname: '/special-channel/[kind]/[id]', params: { kind: channelKind, id: channel.id, title: channel.name } }); else router.replace({ pathname: '/conversation/[kind]/[id]', params: { kind: 'channel', id: channel.id, title: channel.name, serverId: String(serverId || '') } }); }}/>: null}
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 4 : 0}>
    {wallpaper ? <NativeGradient colors={wallpaper} startPoint={{ x: 0, y: 0 }} endPoint={{ x: 1, y: 1 }}/> : null}
    <View style={styles.top}><Header title={title} subtitle={kind === 'dm' ? isGroupDM ? `${activeDM?.member_count || activeDM?.participants?.length || 0} members` : 'Direct Message' : 'Server channel'} onBack action={() => kind === 'dm' ? isGroupDM ? router.push({ pathname: '/group-dm/[id]', params: { id } }) : router.push({ pathname: '/dm-commands/[id]', params: { id } }) : router.push({ pathname: '/server/[id]/[section]', params: { id: String(serverId || ''), section: 'members' } })} actionLabel={kind === 'dm' ? isGroupDM ? 'Group details' : 'Commands' : 'Members'} accessory={<View style={{ flexDirection: 'row', alignItems: 'center' }}>{kind === 'dm' && !isGroupDM ? <Pressable accessibilityRole="button" accessibilityLabel="Start voice call" onPress={() => void startDMCall(id, title)} style={{ paddingHorizontal: 8, paddingVertical: 8 }}><Text style={{ color: mobileTheme.secondary, fontSize: 18 }}>☎</Text></Pressable> : null}{kind === 'channel' && serverId ? <>{isVoiceChannel ? <Pressable accessibilityRole="button" accessibilityLabel="Join voice channel" onPress={() => void joinVoiceChannel(id, title)} style={{ paddingHorizontal: 8, paddingVertical: 8 }}><Text style={{ color: mobileTheme.secondary, fontSize: 18 }}>♫</Text></Pressable> : null}<Pressable accessibilityRole="button" accessibilityLabel="Threads" onPress={() => router.push({ pathname: '/thread/list', params: { channelId: id, title } })} style={{ paddingHorizontal: 8, paddingVertical: 8 }}><Text style={{ color: mobileTheme.secondary, fontSize: 18 }}>☷</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Search server" onPress={() => router.push({ pathname: '/server/[id]/search', params: { id: String(serverId) } })} style={{ paddingHorizontal: 8, paddingVertical: 8 }}><Text style={{ color: mobileTheme.secondary, fontSize: 20 }}>⌕</Text></Pressable>{webhookPermissionChannelID === id ? <Pressable accessibilityRole="button" accessibilityLabel="Channel webhooks" onPress={() => router.push({ pathname: '/channel-webhooks/[id]', params: { id, title } })} style={{ paddingHorizontal: 8, paddingVertical: 8 }}><Text style={{ color: mobileTheme.secondary, fontSize: 18 }}>⌘</Text></Pressable> : null}</> : null}</View>}/></View>
    <Pressable accessibilityRole="button" style={styles.backgroundAction} onPress={() => {
      setBackgroundError('');
      setShowBackground(true);
    }}><Text style={styles.secondary}>Chat background</Text></Pressable>
    <Modal transparent visible={showBackground} onRequestClose={() => setShowBackground(false)}>
      <View style={styles.backgroundOverlay}>
        <View accessibilityViewIsModal style={styles.backgroundSheet}>
          <Text style={styles.emptyTitle}>Chat background</Text>
          {!settings && !backgroundError ? <Text style={styles.secondary}>Loading…</Text> : null}
          {settings?.can_edit ? ([...Object.keys(wallpapers), null] as (Wallpaper | null)[]).map(preset =>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: settings.preset === preset }} key={preset || 'default'} style={styles.backgroundOption}
              disabled={savingBackground} onPress={() => void saveBackground({ preset })}>
              <Text style={styles.author}>{preset ? preset[0].toUpperCase() + preset.slice(1) : 'Default background'}</Text>
            </Pressable>
          ) : null}
          {settings ? <Pressable accessibilityRole="button" disabled={savingBackground} style={styles.backgroundOption} onPress={() => void saveBackground({ hidden: !settings.hidden })}>
            <Text style={styles.author}>{settings.hidden ? 'Show background for me' : 'Hide background for me'}</Text>
          </Pressable> : null}
          {backgroundError ? <Text style={styles.secondary}>{backgroundError}</Text> : null}
          <Pressable accessibilityRole="button" style={styles.backgroundOption} onPress={() => setShowBackground(false)}><Text style={styles.secondary}>Close</Text></Pressable>
        </View>
      </View>
    </Modal>
    {error ? <View style={styles.error}><InlineError message={error} retry={() => void load(true)}/></View> : null}
    {loading ? <View style={styles.center}><Text style={styles.secondary}>Loading messages…</Text></View> : messages.length === 0 ? <View style={styles.center}><Text style={styles.emptyTitle}>This is the beginning</Text><Text style={styles.secondary}>Send a message to start the conversation.</Text></View> : <FlatList ref={listRef} inverted data={reversed} keyExtractor={item => item.id} renderItem={renderMessage} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" onContentSizeChange={() => { if (initialBottomPending.current && messages.length) { initialBottomPending.current = false; requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset: 0, animated: false })); } }} onScrollBeginDrag={() => { olderLoadArmed.current = true; }} onEndReached={() => { if (olderLoadArmed.current && hasMore) { olderLoadArmed.current = false; void loadOlder(); } }} onEndReachedThreshold={0.2} ListFooterComponent={olderLoading ? <Text style={styles.secondary}>Loading older messages…</Text> : undefined} />}
    {replyTo || editing ? <View style={styles.composerMode}><Text numberOfLines={1} style={styles.composerModeText}>{editing ? 'Editing your message' : `Replying to ${replyTo?.user?.display_name || 'member'}`}</Text><Pressable onPress={() => { setReplyTo(null); setEditing(null); setDraft(''); }}><Text style={styles.cancelMode}>Cancel</Text></Pressable></View> : null}
    {recorderState.isRecording ? <View style={pollStyles.recordingBanner}><Text style={pollStyles.recordingText}>● Recording voice message · {Math.floor(recorderState.durationMillis / 1000)}s</Text><Pressable accessibilityRole="button" accessibilityLabel="Stop recording and attach voice message" onPress={() => void toggleVoiceRecording()}><Text style={pollStyles.recordingStop}>Stop</Text></Pressable></View> : null}
    {attachments.length ? <View style={styles.attachmentTray}>{attachments.map((file, index) => <View key={`${file.uri}-${index}`} style={styles.attachmentPreview}>{file.type.startsWith('image/') ? <Image source={{ uri: file.uri }} style={styles.previewImage}/> : <View style={styles.previewVideo}><Text style={styles.previewVideoIcon}>{file.type.startsWith('video/') ? '▶' : file.type.startsWith('audio/') ? '♫' : '▧'}</Text></View>}<Pressable accessibilityRole="button" accessibilityLabel="Remove attachment" onPress={() => setAttachments(previous => previous.filter((_, itemIndex) => itemIndex !== index))} style={styles.removeAttachment}><Text style={styles.removeAttachmentText}>×</Text></Pressable><Text numberOfLines={1} style={styles.previewName}>{file.name}</Text></View>)}</View> : null}
    {activeReference && referenceSuggestions.length ? <View accessibilityLabel="Mention suggestions" style={{ maxHeight: 230, marginHorizontal: 10, marginBottom: 5, padding: 5, borderRadius: 14, backgroundColor: mobileTheme.raised, borderWidth: StyleSheet.hairlineWidth, borderColor: mobileTheme.border }}>{referenceSuggestions.map((item, index) => <Pressable key={`${item.trigger}:${item.id}`} accessibilityRole="button" onPress={() => insertReference(item)} style={{ minHeight: 42, borderRadius: 9, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: index === mentionIndex ? '#6877ff24' : 'transparent' }}><Text style={{ width: 25, color: mobileTheme.accent, fontWeight: '800', textAlign: 'center' }}>{item.trigger}</Text><View style={{ flex: 1 }}><Text numberOfLines={1} style={{ color: mobileTheme.text, fontSize: 13, fontWeight: '700' }}>{item.label}</Text><Text numberOfLines={1} style={{ color: mobileTheme.muted, fontSize: 10 }}>{item.detail}</Text></View></Pressable>)}</View> : null}
    <View style={styles.composer}>{!editing ? <Pressable accessibilityRole="button" accessibilityLabel="Add attachment or poll" onPress={() => setShowAttachmentMenu(true)} style={styles.attach}><Text style={styles.attachText}>＋</Text></Pressable> : null}<TextInput ref={composerRef} style={styles.input} multiline placeholder={kind === 'dm' ? 'Message · start with @silent to skip notifications' : `Message #${title} · @silent skips notifications`} placeholderTextColor="#83838d" value={draft} onChangeText={value => { setDraft(value); void typing(); }} onSelectionChange={event => setComposerSelection(event.nativeEvent.selection)} onKeyPress={event => { const key = event.nativeEvent.key; if (activeReference && referenceSuggestions.length && (key === 'ArrowDown' || key === 'ArrowUp')) setMentionIndex(index => (index + (key === 'ArrowDown' ? 1 : -1) + referenceSuggestions.length) % referenceSuggestions.length); else if (activeReference && referenceSuggestions.length && key === 'Enter') { insertReference(referenceSuggestions[mentionIndex]); } }} onSubmitEditing={event => { if (!event.nativeEvent.text.includes('\n')) void send(); }} blurOnSubmit={false}/>{!editing ? <Pressable accessibilityRole="button" accessibilityLabel={recorderState.isRecording ? 'Stop voice recording' : 'Record voice message'} disabled={recordingBusy || sending} onPress={() => void toggleVoiceRecording()} style={[pollStyles.voiceButton, recorderState.isRecording && pollStyles.voiceButtonActive]}><Text style={pollStyles.voiceSymbol}>{recorderState.isRecording ? '■' : '♫'}</Text></Pressable> : null}<Pressable disabled={(!draft.trim() && !attachments.length) || sending || recorderState.isRecording} onPress={() => void send()} style={[styles.send, ((!draft.trim() && !attachments.length) || sending || recorderState.isRecording) && styles.sendDisabled]}><Text style={styles.sendText}>{sending ? '…' : '➤'}</Text></Pressable></View>
    </KeyboardAvoidingView>
    <Modal visible={Boolean(actionMessage)} transparent animationType="fade" onRequestClose={() => setActionMessage(null)}>
      <View style={pollStyles.modalScrim}>
        <Pressable accessibilityLabel="Close message menu" style={StyleSheet.absoluteFill} onPress={() => setActionMessage(null)}/>
        {actionMessage ? <ScrollView style={pollStyles.messageActionSheet} contentContainerStyle={pollStyles.messageActionContent}>
          <Text style={pollStyles.sheetTitle}>{messageName(actionMessage)}</Text>
          <View style={pollStyles.emojiRow}>{['👍', '❤️', '😂', '🎉', '🔥', '😍', '😢', '😡', '👏', '🙏', '✅', '❌', '💯', '👀', '🥳', '🤔'].map(emoji => <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={`React ${emoji}`} onPress={() => { const selected = actionMessage; setActionMessage(null); void react(selected, emoji); }} style={pollStyles.emojiButton}><Text style={pollStyles.emojiText}>{emoji}</Text></Pressable>)}</View>
          <ActionRow title="Reply" onPress={() => { setEditing(null); setReplyTo(actionMessage); setActionMessage(null); }}/>
          {actionMessage.content ? <ActionRow title="Copy text" onPress={() => { const selected = actionMessage; setActionMessage(null); void Clipboard.setStringAsync(selected.content).catch(() => setError('Could not copy this message.')); }}/> : null}
          {kind === 'channel' ? <ActionRow title={actionMessage.thread_id ? 'Open thread' : 'Start thread'} onPress={() => { const selected = actionMessage; setActionMessage(null); router.push({ pathname: '/thread/[id]', params: { id: selected.thread_id || 'new', parentId: selected.id, channelId: id } }); }}/> : null}
          <ActionRow title="Remind Me" onPress={() => { const selected = actionMessage; setActionMessage(null); router.push({ pathname: '/saved', params: { sourceKind: kind, sourceMessageId: selected.id, sourceText: selected.content || 'Attachment or shared message', sourceLabel: kind === 'channel' ? `#${title}` : 'direct message' } }); }}/>
          {actionMessage.user_id === me?.id || actionMessage.user?.id === me?.id ? <><ActionRow title="Edit" onPress={() => { setReplyTo(null); setEditing(actionMessage); setDraft(actionMessage.content); setActionMessage(null); }}/><ActionRow title="Delete" danger onPress={() => { setPendingDelete(actionMessage); setActionMessage(null); }}/></> : null}
          <ActionRow title="Report Message" danger onPress={() => { const selected = actionMessage; setActionMessage(null); router.push({ pathname: '/report', params: { type: 'message', id: selected.id } }); }}/>
          <ActionRow title="Cancel" onPress={() => setActionMessage(null)}/>
        </ScrollView> : null}
      </View>
    </Modal>
    <Modal visible={Boolean(pendingDelete)} transparent animationType="fade" onRequestClose={() => setPendingDelete(null)}>
      <View style={pollStyles.modalScrim}><Pressable accessibilityLabel="Cancel delete" style={StyleSheet.absoluteFill} onPress={() => setPendingDelete(null)}/><View style={pollStyles.actionSheet}><Text style={pollStyles.sheetTitle}>Delete message?</Text><Text style={pollStyles.pollHint}>This removes your message from the conversation.</Text><ActionRow title="Delete" danger onPress={() => { const selected = pendingDelete; setPendingDelete(null); if (selected) void deleteMessage(selected); }}/><ActionRow title="Cancel" onPress={() => setPendingDelete(null)}/></View></View>
    </Modal>
    <Modal visible={showAttachmentMenu} transparent animationType="fade" onRequestClose={() => setShowAttachmentMenu(false)}>
      <View style={pollStyles.modalScrim}>
        <Pressable accessibilityLabel="Close attachment menu" style={StyleSheet.absoluteFill} onPress={() => setShowAttachmentMenu(false)}/>
        <View style={pollStyles.actionSheet}>
          <Text style={pollStyles.sheetTitle}>Add to message</Text>
          <Pressable onPress={() => { setShowAttachmentMenu(false); void chooseAttachments(); }} style={pollStyles.sheetRow}><Text style={pollStyles.sheetRowText}>▧  Photo or video</Text></Pressable>
          <Pressable onPress={() => { setShowAttachmentMenu(false); void chooseFiles(); }} style={pollStyles.sheetRow}><Text style={pollStyles.sheetRowText}>▤  File</Text></Pressable>
          <Pressable onPress={() => { setShowAttachmentMenu(false); setPollError(null); setShowPollComposer(true); }} style={pollStyles.sheetRow}><Text style={pollStyles.sheetRowText}>▤  Create poll</Text></Pressable>
          <Pressable onPress={() => { setShowAttachmentMenu(false); router.push({ pathname: '/activity/[kind]/[id]', params: { kind, id } }); }} style={pollStyles.sheetRow}><Text style={pollStyles.sheetRowText}>⌘  Start an Activity</Text></Pressable>
          <Pressable onPress={() => setShowAttachmentMenu(false)} style={pollStyles.sheetRow}><Text style={pollStyles.sheetCancel}>Cancel</Text></Pressable>
        </View>
      </View>
    </Modal>
    <Modal visible={showPollComposer} transparent animationType="slide" onRequestClose={() => setShowPollComposer(false)}>
      <KeyboardAvoidingView style={pollStyles.modalScrim} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView style={pollStyles.pollSheet} contentContainerStyle={pollStyles.pollSheetContent} keyboardShouldPersistTaps="handled">
          <View style={pollStyles.pollSheetHeader}><Text style={pollStyles.sheetTitle}>Create Poll</Text><Pressable accessibilityRole="button" accessibilityLabel="Close poll composer" onPress={() => setShowPollComposer(false)}><Text style={pollStyles.sheetCancel}>Cancel</Text></Pressable></View>
          <Text style={pollStyles.pollLabel}>Question</Text>
          <TextInput placeholder="Ask your community" placeholderTextColor={mobileTheme.muted} maxLength={180} multiline value={pollQuestion} onChangeText={setPollQuestion} style={pollStyles.pollInput}/>
          <Text style={pollStyles.pollLabel}>Options</Text>
          <TextInput placeholder="One option per line" placeholderTextColor={mobileTheme.muted} multiline value={pollOptions} onChangeText={setPollOptions} style={[pollStyles.pollInput, pollStyles.pollOptions]}/>
          <Text style={pollStyles.pollHint}>Add between 2 and 10 options.</Text>
          <View style={pollStyles.pollToggle}><Text style={pollStyles.sheetRowText}>Allow multiple choices</Text><Switch value={pollMultiple} onValueChange={setPollMultiple} trackColor={{ true: mobileTheme.accent }}/></View>
          {pollError ? <Text accessibilityRole="alert" style={pollStyles.pollError}>{pollError}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: pollBusy || pollQuestion.trim().length < 2 || pollOptions.split(/\r?\n/).filter(option => option.trim()).length < 2 || pollOptions.split(/\r?\n/).filter(option => option.trim()).length > 10 }} disabled={pollBusy || pollQuestion.trim().length < 2 || pollOptions.split(/\r?\n/).filter(option => option.trim()).length < 2 || pollOptions.split(/\r?\n/).filter(option => option.trim()).length > 10} onPress={() => void createPoll()} style={pollStyles.pollSubmit}><Text style={pollStyles.pollSubmitText}>{pollBusy ? 'Creating…' : 'Create poll'}</Text></Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  </View></ScreenFrame>;
}

function PollCard({ poll, disabled, onVote }: { poll: MessagePoll; disabled: boolean; onVote: (id: string) => void }) {
  const total = poll.options.reduce((sum, option) => sum + Number(option.votes || 0), 0);
  return <View style={pollStyles.pollCard}><Text style={pollStyles.pollTitle}>{poll.question}</Text>{poll.options.map(option => <Pressable key={option.id} accessibilityRole="button" accessibilityLabel={`${option.label}, ${option.votes} votes${option.mine ? ', your vote' : ''}`} disabled={disabled} onPress={() => onVote(option.id)} style={[pollStyles.pollOption, Boolean(option.mine) && pollStyles.pollOptionMine]}><View style={pollStyles.pollOptionLine}><Text style={pollStyles.pollOptionLabel}>{option.label}</Text>{option.mine ? <Text style={pollStyles.pollCheck}>✓</Text> : null}<Text style={pollStyles.pollCount}>{option.votes}</Text></View><View style={pollStyles.pollTrack}><View style={[pollStyles.pollFill, Boolean(option.mine) && pollStyles.pollFillMine, { width: `${total ? Math.min(100, 100 * Number(option.votes || 0) / total) : 0}%` }]}/></View></Pressable>)}<Text style={pollStyles.pollHint}>{total} vote{total === 1 ? '' : 's'}{poll.multiple ? ' · Multiple choices' : ''}</Text></View>;
}

function VoiceAttachment({ url, name }: { url: string; name: string }) {
  const { token } = useApp();
  const resolved = resolveMediaURL(url) || url;
  const source = useMemo(() => {
    try { return { uri: resolved, headers: token && new URL(resolved).host === new URL(API_BASE_URL).host ? { Authorization: `Bearer ${token}` } : undefined }; }
    catch { return { uri: resolved }; }
  }, [resolved, token]);
  const player = useAudioPlayer(source);
  const status = useAudioPlayerStatus(player);
  const duration = Number.isFinite(status.duration) ? Math.floor(status.duration) : 0;
  const position = Number.isFinite(status.currentTime) ? Math.floor(status.currentTime) : 0;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${status.playing ? 'Pause' : 'Play'} voice message: ${name}`} onPress={() => { if (status.playing) player.pause(); else { if (duration && position >= duration) void player.seekTo(0); player.play(); } }} style={pollStyles.voiceCard}>
    <Text style={pollStyles.voicePlay}>{status.playing ? 'Ⅱ' : '▶'}</Text>
    <View style={pollStyles.voiceDetails}><Text numberOfLines={1} style={pollStyles.voiceName}>{name}</Text><View style={pollStyles.voiceTrack}><View style={[pollStyles.voiceProgress, { width: `${duration ? Math.min(100, position / duration * 100) : 0}%` }]}/></View></View>
    <Text style={pollStyles.voiceTime}>{Math.floor(position / 60)}:{String(position % 60).padStart(2, '0')}{duration ? ` / ${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, '0')}` : ''}</Text>
  </Pressable>;
}

function ActionRow({ title, onPress, danger = false }: { title: string; onPress: () => void; danger?: boolean }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={pollStyles.sheetRow}><Text style={[pollStyles.sheetRowText, danger && pollStyles.dangerText]}>{title}</Text></Pressable>;
}

const tabletTabs = [
  { route: 'servers', label: 'Servers', symbol: '▣' }, { route: 'dms', label: 'Messages', symbol: '✉' },
  { route: 'friends', label: 'Friends', symbol: '♧' }, { route: 'map', label: 'Map', symbol: '⌖' },
  { route: 'feed', label: 'Feed', symbol: '▤' }, { route: 'profile', label: 'You', symbol: '◉' },
] as const;
function TabletAppRail({ active, servers, selectedServerID, onSelectServer, onSelect }: { active: string; servers: Server[]; selectedServerID: string; onSelectServer: (server: Server) => void; onSelect: (route: typeof tabletTabs[number]['route']) => void }) {
  return <View style={styles.tabletRail}>
    <View style={styles.tabletBrand}><Text style={styles.tabletBrandMark}>✦</Text><Text style={styles.tabletBrandName}>Orbyte</Text></View>
    {tabletTabs.map(tab => <Pressable key={tab.route} accessibilityRole="button" accessibilityState={{ selected: active === tab.route }} onPress={() => onSelect(tab.route)} style={[styles.tabletTab, active === tab.route && styles.tabletTabActive]}><Text style={[styles.tabletTabSymbol, active === tab.route && styles.tabletTabSelected]}>{tab.symbol}</Text><Text numberOfLines={1} style={[styles.tabletTabLabel, active === tab.route && styles.tabletTabSelected]}>{tab.label}</Text></Pressable>)}
    {active === 'servers' ? <>
      <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: mobileTheme.border, marginVertical: 9 }}/>
      <Text style={{ color: mobileTheme.muted, fontSize: 10, fontWeight: '800', letterSpacing: 0.8, paddingHorizontal: 8, paddingBottom: 5 }}>SERVERS</Text>
      <ScrollView style={{ flex: 1, minHeight: 0 }} contentContainerStyle={{ gap: 3, paddingBottom: 8 }} showsVerticalScrollIndicator={false}>
        {servers.map(server => <Pressable key={server.id} accessibilityRole="button" accessibilityLabel={server.name} accessibilityState={{ selected: selectedServerID === server.id }} onPress={() => onSelectServer(server)} style={{ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 7, borderRadius: 9, backgroundColor: selectedServerID === server.id ? '#6877ff20' : 'transparent' }}>
          <View style={{ width: 28, height: 28, borderRadius: 9, overflow: 'hidden', backgroundColor: mobileTheme.raised, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: mobileTheme.text, fontSize: 12, fontWeight: '800' }}>{server.name.slice(0, 1).toUpperCase()}</Text>
            {server.icon_url ? <OrbyteImage uri={server.icon_url} style={StyleSheet.absoluteFill} resizeMode="cover"/> : null}
          </View>
          <Text numberOfLines={1} style={{ flex: 1, color: selectedServerID === server.id ? mobileTheme.accent : mobileTheme.secondary, fontSize: 12, fontWeight: selectedServerID === server.id ? '700' : '500' }}>{server.name}</Text>
          {server.unread_count ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: mobileTheme.accent }}/> : null}
        </Pressable>)}
      </ScrollView>
    </> : <View style={{ flex: 1 }}/>} 
    <Pressable accessibilityRole="button" onPress={() => router.push('/settings')} style={styles.tabletTab}><Text style={styles.tabletTabSymbol}>⚙</Text><Text style={styles.tabletTabLabel}>Settings</Text></Pressable>
  </View>;
}
function TabletConversationList({ kind, selectedID, serverID, title, dms, channels, categories, onOpenDM, onOpenChannel }: { kind: 'dm' | 'channel'; selectedID: string; serverID: string; title: string; dms: DM[]; channels: Channel[]; categories: { id: string; server_id: string; name: string; position?: number }[]; onOpenDM: (dm: DM) => void; onOpenChannel: (channel: Channel) => void }) {
  const sections = useMemo(() => {
    const sortedCategories = categories.filter(category => category.server_id === serverID).slice().sort((a, b) => Number(a.position || 0) - Number(b.position || 0) || a.name.localeCompare(b.name));
    const result = sortedCategories.map(category => ({ key: category.id, title: category.name, data: channels.filter(channel => channel.category_id === category.id) }));
    const uncategorized = channels.filter(channel => !channel.category_id || !sortedCategories.some(category => category.id === channel.category_id));
    if (uncategorized.length || !result.length) result.push({ key: 'uncategorized', title: 'Channels', data: uncategorized });
    return result;
  }, [categories, channels, serverID]);
  const renderDM = ({ item }: { item: DM }) => <Pressable onPress={() => onOpenDM(item)} style={[styles.masterRow, selectedID === item.id && styles.masterRowActive]}><View style={styles.masterAvatar}><Text style={styles.masterAvatarText}>{(item.display_name || item.username || '?').slice(0, 1).toUpperCase()}</Text><OrbyteImage uri={item.avatar_url} style={styles.masterAvatarImage}/></View><View style={{ flex: 1, minWidth: 0 }}><Text numberOfLines={1} style={styles.masterName}>{item.display_name || item.username || 'Conversation'}</Text><Text numberOfLines={1} style={styles.masterDetail}>{item.last_message || 'Start a conversation'}</Text></View></Pressable>;
  const renderChannel = ({ item }: { item: Channel }) => <Pressable onPress={() => onOpenChannel(item)} style={[styles.masterRow, selectedID === item.id && styles.masterRowActive]}><Text style={styles.masterHash}>#</Text><Text numberOfLines={1} style={[styles.masterName, item.has_unread && { fontWeight: '800' }]}>{item.name}</Text>{item.mention_count ? <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800', backgroundColor: '#e64f5a', borderRadius: 9, overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 2 }}>{item.mention_count}</Text> : item.has_unread ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: mobileTheme.accent }}/> : null}</Pressable>;
  return <View style={styles.tabletMaster}>
    <View style={styles.masterHeader}><Text style={styles.masterTitle}>{kind === 'dm' ? 'Messages' : 'Channels'}</Text><Text numberOfLines={1} style={styles.masterSubtitle}>{kind === 'dm' ? 'Your conversations' : title}</Text></View>
    {kind === 'dm' ? <FlatList<DM> data={dms} keyExtractor={item => item.id} renderItem={renderDM} ListEmptyComponent={<View style={styles.masterEmpty}><Text style={styles.masterDetail}>No conversations yet.</Text></View>}/> : <SectionList<Channel> sections={sections} keyExtractor={item => item.id} renderItem={renderChannel} renderSectionHeader={({ section }) => <Text style={{ color: mobileTheme.muted, fontSize: 10, fontWeight: '800', letterSpacing: 0.8, paddingTop: 12, paddingBottom: 5, paddingHorizontal: 12 }}>{section.title.toUpperCase()}</Text>} stickySectionHeadersEnabled={false} ListEmptyComponent={<View style={styles.masterEmpty}><Text style={styles.masterDetail}>No channels available.</Text></View>}/>}
  </View>;
}

function stamp(value?: number) { const number = Number(value || 0); return number > 10_000_000_000 ? number / 1000 : number; }
function formatTime(value?: number) { if (!value) return ''; return new Date(stamp(value) * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
function formatBytes(value: number) { return value < 1024 * 1024 ? `${Math.round(value / 1024)} KB` : `${(value / (1024 * 1024)).toFixed(1)} MB`; }
async function apiRequestReaction(path: string, method: 'POST' | 'DELETE', emoji: string, token: string) { return api[method.toLowerCase() as 'post' | 'delete'](path, ...(method === 'POST' ? [{ emoji }, token] : [token, { emoji }]) as any); }

type Mention = { start: number; end: number; label: string; display?: string; kind: 'user' | 'channel' | 'special'; id?: string };
function MentionText({ content, users, channels, messages, onUserPress, onChannelPress }: { content: string; users: User[]; channels: Channel[]; messages: Message[]; onUserPress: (label: string, id?: string) => void; onChannelPress: (channel: Channel) => void }) {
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
  for (const match of content.matchAll(/<([@#&])([^>\s]{1,128})>/g)) {
    const token = match[0]; const id = match[2]; const kind = match[1] === '@' ? 'user' : match[1] === '#' ? 'channel' : 'special';
    const user = kind === 'user' ? users.find(item => item.id === id) : undefined;
    const channel = kind === 'channel' ? channels.find(item => item.id === id) : undefined;
    const message = match[1] === '&' ? messages.find(item => item.id === id) : undefined;
    const label = user?.display_name || user?.username || channel?.name || message?.content?.replace(/\s+/g, ' ').slice(0, 62) || (kind === 'special' ? `Message ${id.slice(0, 8)}` : id);
    mentions.push({ start: match.index || 0, end: (match.index || 0) + token.length, label, display: `${match[1]}${label}`, kind, id });
  }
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
    return <Text key={index} accessibilityRole={onPress ? 'link' : undefined} onPress={onPress} style={styles.inlineMention}>{mention.display || part.text}</Text>;
  })}</Text>;
}

const pollStyles = StyleSheet.create({
  recordingBanner: { marginHorizontal: 13, marginTop: 6, paddingVertical: 9, paddingHorizontal: 13, backgroundColor: '#4b1f2b', borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  recordingText: { color: '#ffcbd1', fontSize: 12, fontWeight: '700' },
  recordingStop: { color: '#fff', fontSize: 12, fontWeight: '800' },
  voiceButton: { width: 36, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: mobileTheme.raised },
  voiceButtonActive: { backgroundColor: '#b83248' },
  voiceSymbol: { color: '#fff', fontSize: 20, fontWeight: '700' },
  voiceCard: { maxWidth: 350, minHeight: 55, marginTop: 7, padding: 9, flexDirection: 'row', alignItems: 'center', gap: 9, borderRadius: 12, backgroundColor: mobileTheme.raised },
  voicePlay: { color: '#fff', fontSize: 14, fontWeight: '800', width: 29, height: 29, lineHeight: 29, textAlign: 'center', borderRadius: 15, backgroundColor: mobileTheme.accent },
  voiceDetails: { flex: 1, minWidth: 60, gap: 7 },
  voiceName: { color: mobileTheme.text, fontSize: 12, fontWeight: '600' },
  voiceTrack: { height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: mobileTheme.border },
  voiceProgress: { height: 4, backgroundColor: mobileTheme.accent },
  voiceTime: { color: mobileTheme.muted, fontSize: 10 },
  modalScrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  actionSheet: { backgroundColor: mobileTheme.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, paddingBottom: 28, gap: 7 },
  messageActionSheet: { maxHeight: '85%', backgroundColor: mobileTheme.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  messageActionContent: { padding: 18, paddingBottom: 28, gap: 7 },
  emojiRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 6, marginBottom: 7 },
  emojiButton: { flex: 1, minHeight: 47, alignItems: 'center', justifyContent: 'center', backgroundColor: mobileTheme.raised, borderRadius: 11 },
  emojiText: { fontSize: 22 },
  sheetTitle: { color: mobileTheme.text, fontSize: 18, fontWeight: '700', marginBottom: 5 },
  sheetRow: { minHeight: 50, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 11, backgroundColor: mobileTheme.raised },
  sheetRowText: { color: mobileTheme.text, fontSize: 14, fontWeight: '600' },
  dangerText: { color: mobileTheme.danger },
  messageMore: { width: 27, height: 27, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: mobileTheme.raised },
  messageMoreText: { color: mobileTheme.secondary, fontSize: 20, lineHeight: 23 },
  sheetCancel: { color: mobileTheme.accent, fontSize: 14, fontWeight: '700' },
  pollSheet: { maxHeight: '90%', backgroundColor: mobileTheme.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  pollSheetContent: { padding: 18, paddingBottom: 30, gap: 10 },
  pollError: { color: mobileTheme.danger, fontSize: 13 },
  pollSheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pollLabel: { color: mobileTheme.secondary, fontSize: 13, fontWeight: '700', marginTop: 6 },
  pollInput: { minHeight: 55, borderRadius: 11, padding: 12, color: mobileTheme.text, backgroundColor: mobileTheme.raised, textAlignVertical: 'top' },
  pollOptions: { minHeight: 150 },
  pollHint: { color: mobileTheme.muted, fontSize: 11, lineHeight: 17 },
  pollToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 5 },
  pollSubmit: { minHeight: 45, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: mobileTheme.accent },
  pollSubmitText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  pollCard: { maxWidth: 420, marginTop: 7, borderRadius: 14, padding: 12, backgroundColor: mobileTheme.surface, gap: 7 },
  pollTitle: { color: mobileTheme.text, fontSize: 14, fontWeight: '700', marginBottom: 2 },
  pollOption: { padding: 9, borderRadius: 10, gap: 5 },
  pollOptionMine: { backgroundColor: '#6877ff24' },
  pollOptionLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pollOptionLabel: { flex: 1, color: mobileTheme.text, fontSize: 13 },
  pollCheck: { color: mobileTheme.accent, fontSize: 15, fontWeight: '800' },
  pollCount: { color: mobileTheme.muted, fontSize: 11 },
  pollTrack: { height: 5, borderRadius: 3, backgroundColor: mobileTheme.raised, overflow: 'hidden' },
  pollFill: { height: 5, borderRadius: 3, backgroundColor: mobileTheme.muted },
  pollFillMine: { backgroundColor: mobileTheme.accent },
});

const styles = StyleSheet.create({
  backgroundAction: { alignSelf: 'flex-end', paddingHorizontal: 16, paddingVertical: 8 },
  backgroundOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 18, backgroundColor: '#0008' },
  backgroundSheet: { width: '100%', maxWidth: 400, borderRadius: 20, backgroundColor: '#232634', padding: 16 },
  backgroundOption: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
 workspace: { flex: 1, flexDirection: 'row', backgroundColor: mobileTheme.background }, root: { flex: 1, minWidth: 0, backgroundColor: mobileTheme.background }, tabletRail: { width: 188, padding: 10, paddingTop: 16, backgroundColor: mobileTheme.sidebar, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: mobileTheme.border }, tabletBrand: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 6, marginBottom: 12 }, tabletBrandMark: { width: 30, height: 30, borderRadius: 10, textAlign: 'center', textAlignVertical: 'center', color: '#fff', fontSize: 18, fontWeight: '800', backgroundColor: mobileTheme.accent }, tabletBrandName: { color: mobileTheme.text, fontSize: 16, fontWeight: '800' }, tabletTab: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 9, borderRadius: 10, marginBottom: 3 }, tabletTabActive: { backgroundColor: '#6877ff20' }, tabletTabSymbol: { width: 21, textAlign: 'center', color: mobileTheme.muted, fontSize: 16 }, tabletTabLabel: { flex: 1, color: mobileTheme.secondary, fontSize: 12, fontWeight: '600' }, tabletTabSelected: { color: mobileTheme.accent }, tabletMaster: { width: 238, backgroundColor: mobileTheme.surface, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: mobileTheme.border }, masterHeader: { minHeight: 58, justifyContent: 'center', paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: mobileTheme.border }, masterTitle: { color: mobileTheme.text, fontSize: 15, fontWeight: '700' }, masterSubtitle: { color: mobileTheme.muted, fontSize: 11, marginTop: 2 }, masterRow: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 10, marginHorizontal: 6, marginTop: 3, borderRadius: 10 }, masterRowActive: { backgroundColor: '#ffffff0d' }, masterAvatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: mobileTheme.accent, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, masterAvatarText: { color: '#fff', fontWeight: '800' }, masterAvatarImage: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: 17 }, masterName: { color: mobileTheme.text, fontSize: 12, fontWeight: '600' }, masterDetail: { color: '#9296a4', fontSize: 10, marginTop: 3 }, masterHash: { width: 25, textAlign: 'center', color: mobileTheme.muted, fontSize: 20 }, masterEmpty: { padding: 16 }, top: { paddingHorizontal: 14, paddingTop: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: mobileTheme.border }, list: { paddingTop: 10, paddingBottom: 12, paddingHorizontal: 10 }, message: { paddingVertical: 6, paddingHorizontal: 7, borderRadius: 12 }, messageRow: { flexDirection: 'row', gap: 10 }, avatar: { width: 38, height: 38, borderRadius: 19, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: mobileTheme.accent }, avatarInitial: { color: '#fff', fontWeight: '800', fontSize: 15 }, avatarSpacer: { width: 38 }, messageBody: { flex: 1, minWidth: 0 }, mentioned: { backgroundColor: 'rgba(245,205,73,0.12)', borderColor: 'rgba(245,205,73,0.19)', borderWidth: 1 }, authorLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 2 }, author: { color: mobileTheme.text, fontWeight: '700', fontSize: 14 }, time: { color: mobileTheme.muted, fontSize: 10 }, messageText: { color: mobileTheme.text, fontSize: 15, lineHeight: 21 }, inlineMention: { color: mobileTheme.accent, fontWeight: '600', textDecorationLine: 'underline' }, replyRef: { color: mobileTheme.accent, fontSize: 11, marginBottom: 3 }, reactions: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 6 }, reaction: { borderRadius: 10, backgroundColor: mobileTheme.raised, paddingVertical: 4, paddingHorizontal: 8 }, reactionMine: { borderWidth: 1, borderColor: '#7c86ff' }, reactionText: { color: mobileTheme.text, fontSize: 12 }, pending: { color: mobileTheme.muted, fontSize: 10, marginTop: 2 }, attachmentImage: { width: 250, height: 210, borderRadius: 13, marginTop: 7 }, fileCard: { backgroundColor: mobileTheme.raised, padding: 13, borderRadius: 12, marginTop: 7 }, fileName: { color: mobileTheme.text, fontWeight: '600' }, fileMeta: { color: mobileTheme.muted, fontSize: 11, marginTop: 4 }, center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 25, gap: 8 }, emptyTitle: { color: mobileTheme.text, fontSize: 20, fontWeight: '700' }, secondary: { color: mobileTheme.muted, fontSize: 13 }, error: { paddingHorizontal: 12, paddingVertical: 4 }, composerMode: { marginHorizontal: 12, marginBottom: 4, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: mobileTheme.surface, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12 }, composerModeText: { color: '#b7bbff', flex: 1, fontSize: 12 }, cancelMode: { color: mobileTheme.accent, fontWeight: '600', marginLeft: 10 }, attachmentTray: { flexDirection: 'row', gap: 9, paddingHorizontal: 14, paddingTop: 7, paddingBottom: 2 }, attachmentPreview: { width: 68, alignItems: 'center', position: 'relative' }, previewImage: { width: 62, height: 62, borderRadius: 12, backgroundColor: mobileTheme.raised }, previewVideo: { width: 62, height: 62, borderRadius: 12, backgroundColor: mobileTheme.raised, alignItems: 'center', justifyContent: 'center' }, previewVideoIcon: { color: '#fff', fontSize: 20 }, removeAttachment: { position: 'absolute', right: 0, top: -5, width: 22, height: 22, borderRadius: 11, backgroundColor: '#555562', alignItems: 'center', justifyContent: 'center', zIndex: 1 }, removeAttachmentText: { color: '#fff', fontSize: 18, lineHeight: 21 }, previewName: { width: 66, color: '#aaaab5', fontSize: 9, marginTop: 3 }, composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 9, marginHorizontal: 12, marginTop: 6, marginBottom: 12, padding: 7, borderRadius: 20, backgroundColor: mobileTheme.surface }, attach: { width: 36, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: '#33333d' }, attachText: { color: '#d6d8ff', fontSize: 23, lineHeight: 26 }, input: { flex: 1, color: '#fff', maxHeight: 120, minHeight: 40, paddingHorizontal: 9, paddingTop: 10, paddingBottom: 8, fontSize: 15 }, send: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: mobileTheme.accent }, sendDisabled: { opacity: 0.42 }, sendText: { color: '#fff', fontSize: 16, fontWeight: '800' } });
