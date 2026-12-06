import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { mobileTheme, Header, InlineError, NativeRow, PrimaryButton, ScreenFrame, SectionTitle, Surface, EmptyState, SearchField} from '../../components/AppChrome';
import { api } from '../../core/api/client';
import { useApp } from '../../core/state/app-context';

type FriendTab = 'friends' | 'requests' | 'messages' | 'sent' | 'suggestions';
type FriendSuggestion = { id: string; username: string; display_name?: string; avatar_url?: string | null; mutual_count?: number };
export default function FriendsRoute() {
  const params = useLocalSearchParams<{ add_friend?: string }>();
  const { bootstrap, messageRequests, token, refresh } = useApp();
  const [tab, setTab] = useState<FriendTab>('friends'); const [query, setQuery] = useState(''); const [friendTag, setFriendTag] = useState(params.add_friend || '');
  const [busyID, setBusyID] = useState<string | null>(null); const [error, setError] = useState<string | null>(null); const [refreshing, setRefreshing] = useState(false);
  const [suggestions, setSuggestions] = useState<FriendSuggestion[]>([]); const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const friends = (bootstrap?.friends || []).filter(user => `${user.display_name || ''} ${user.username}`.toLowerCase().includes(query.toLowerCase()));
  const friendRequests = bootstrap?.friend_requests || []; const sentRequests = bootstrap?.sent_friend_requests || [];
  async function addFriend() {
    if (!token || !friendTag.trim()) return;
    setError(null); setBusyID('add');
    try { await api.post('/api/friends/requests', { tag: friendTag.trim() }, token); setFriendTag(''); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not send friend request.'); }
    finally { setBusyID(null); }
  }
  async function answerFriend(id: string, requestID: string, accept: boolean) {
    if (!token) return; setBusyID(id); setError(null);
    try { await api.post(`/api/friends/requests/${encodeURIComponent(requestID)}/${accept ? 'accept' : 'decline'}`, {}, token); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not update friend request.'); }
    finally { setBusyID(null); }
  }
  async function answerMessage(request: NonNullable<typeof messageRequests>[number], accept: boolean) {
    if (!token) return; setBusyID(request.id); setError(null);
    try {
      await api.post(`/api/message-requests/${encodeURIComponent(request.id)}/${accept ? 'accept' : 'decline'}`, {}, token);
      await refresh();
      if (accept) {
        const user = request.user || request;
        router.push({ pathname: '/conversation/[kind]/[id]', params: { kind: 'dm', id: request.id, title: user.display_name || user.username || 'Direct Message' } });
      }
    }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not update message request.'); }
    finally { setBusyID(null); }
  }
  async function messageUser(user: any) {
    if (!token) return;
    setBusyID(user.id); setError(null);
    try { const response = await api.post<{ conversation_id: string }>('/api/dms', { user_id: user.user_id || user.id }, token); await refresh(); router.push({ pathname: '/conversation/[kind]/[id]', params: { kind: 'dm', id: response.conversation_id, title: user.display_name || user.username } }); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not open direct message.'); }
    finally { setBusyID(null); }
  }
  async function removeFriend(user: any) {
    if (!token) return; setBusyID(user.id); setError(null);
    try { await api.delete(`/api/friends/${encodeURIComponent(user.friendship_id || user.id)}`, token); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not remove friend.'); }
    finally { setBusyID(null); }
  }
  const loadSuggestions = useCallback(async () => {
    if (!token) return;
    setSuggestionsLoading(true); setError(null);
    try { const result = await api.get<{ suggestions?: FriendSuggestion[] }>('/api/friends/suggestions', token); setSuggestions(result.suggestions || []); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load friend suggestions.'); }
    finally { setSuggestionsLoading(false); }
  }, [token]);
  const reload = useCallback(async () => {
    setRefreshing(true); setError(null);
    try {
      await refresh();
      await loadSuggestions();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not refresh friends.'); }
    finally { setRefreshing(false); }
  }, [loadSuggestions, refresh]);
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));
  async function addSuggestedFriend(user: FriendSuggestion) {
    if (!token) return;
    setBusyID(user.id); setError(null);
    try { await api.post('/api/friends/requests', { tag: user.username }, token); setSuggestions(previous => previous.filter(item => item.id !== user.id)); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not send friend request.'); }
    finally { setBusyID(null); }
  }
  function friendActions(user: any) {
    Alert.alert(user.display_name || user.username, undefined, [
      { text: 'Message', onPress: () => void messageUser(user) },
      { text: 'View profile', onPress: () => router.push({ pathname: '/user/[id]', params: { id: user.user_id || user.id } }) },
      { text: 'Remove friend', style: 'destructive', onPress: () => Alert.alert('Remove friend?', `Remove ${user.display_name || user.username} from your friends?`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => void removeFriend(user) }]) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }
  const tabs: [FriendTab | 'suggestions', string][] = [['friends', 'Friends'], ['requests', friendRequests.length ? `Requests · ${friendRequests.length}` : 'Requests'], ['messages', messageRequests.length ? `Messages · ${messageRequests.length}` : 'Messages'], ['sent', 'Sent'], ['suggestions', 'Suggestions']];
  return <ScreenFrame><Header title="Friends" subtitle={bootstrap?.me ? `Signed in as ${bootstrap.me.display_name || bootstrap.me.username}` : undefined} action={() => router.push('/dms')} actionLabel="DMs"/>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>{tabs.map(([value, label]) => <Pressable key={value} onPress={() => { setTab(value); setError(null); if (value === 'suggestions') void loadSuggestions(); }} style={[styles.tab, tab === value && styles.tabActive]}><Text style={[styles.tabText, tab === value && styles.tabTextActive]}>{label}</Text></Pressable>)}</ScrollView>
    {error ? <InlineError message={error}/> : null}
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void reload()} tintColor={mobileTheme.accent} />}>
      {tab === 'friends' ? <>
        <SectionTitle trailing={`${friends.length}`}>Your friends</SectionTitle>
        <Surface contentStyle={styles.addBox}><Text style={styles.addTitle}>Add a friend</Text><TextInput style={styles.input} placeholder="Username or supported friend tag" placeholderTextColor={mobileTheme.muted} value={friendTag} onChangeText={setFriendTag} autoCapitalize="none"/><PrimaryButton title={busyID === 'add' ? 'Sending…' : 'Send friend request'} onPress={addFriend} disabled={!friendTag.trim() || busyID === 'add'}/></Surface>
        <SearchField style={styles.search} placeholder="Search friends" value={query} onChangeText={setQuery}/>
        {friends.length ? <Surface contentStyle={{ paddingVertical: 2 }}>{friends.map(user => <NativeRow key={user.id} title={user.display_name || user.username} subtitle={`@${user.username}${user.presence_status ? ` · ${user.presence_status}` : user.last_seen_at ? ` · last online ${relative(user.last_seen_at)}` : ''}`} avatarURL={user.avatar_url} symbol={(user.display_name || user.username).slice(0, 1)} onPress={() => void messageUser(user)} onLongPress={() => friendActions(user)} trailing={user.online ? <View style={styles.online}/> : null}/>)}</Surface> : <EmptyState title={query ? 'No matching friends' : 'No friends yet'} detail="Send a friend request to find people here." symbol="♧"/>}
      </> : null}
      {tab === 'requests' ? <><SectionTitle trailing={`${friendRequests.length}`}>Incoming friend requests</SectionTitle>{friendRequests.length ? <Surface contentStyle={{ paddingVertical: 2 }}>{friendRequests.map(user => <View key={user.id} style={styles.requestRow}><NativeRow title={user.display_name || user.username} subtitle={`@${user.username}`} avatarURL={user.avatar_url} symbol={(user.display_name || user.username).slice(0, 1)} onPress={() => router.push({ pathname: '/user/[id]', params: { id: user.id } })}/><View style={styles.requestButtons}><Pressable disabled={busyID === user.id} style={styles.accept} onPress={() => void answerFriend(user.id, user.friendship_id || user.id, true)}><Text style={styles.acceptText}>Accept</Text></Pressable><Pressable disabled={busyID === user.id} style={styles.decline} onPress={() => void answerFriend(user.id, user.friendship_id || user.id, false)}><Text style={styles.declineText}>Decline</Text></Pressable></View></View>)}</Surface> : <EmptyState title="No friend requests" detail="New requests will appear here." symbol="♧"/>}</> : null}
      {tab === 'messages' ? <><SectionTitle trailing={`${messageRequests.length}`}>Message requests</SectionTitle>{messageRequests.length ? <Surface contentStyle={{ paddingVertical: 2 }}>{messageRequests.map(request => { const user = request.user || request; const count = request.message_count || 0; const unread = request.unread_count || 0; const preview = request.last_message || 'Wants to message you'; return <View key={request.id} style={styles.requestRow}><NativeRow title={user.display_name || user.username || 'Unknown user'} subtitle={`${preview} · ${count} message${count === 1 ? '' : 's'} · ${unread} unread`} avatarURL={user.avatar_url} symbol={(user.display_name || user.username || '?').slice(0, 1)} onPress={() => router.push({ pathname: '/user/[id]', params: { id: user.id || request.user_id || request.id } })}/><View style={styles.requestButtons}><Pressable disabled={busyID === request.id} style={styles.accept} onPress={() => void answerMessage(request, true)}><Text style={styles.acceptText}>{busyID === request.id ? 'Opening…' : 'Accept and open'}</Text></Pressable><Pressable disabled={busyID === request.id} style={styles.decline} onPress={() => void answerMessage(request, false)}><Text style={styles.declineText}>Decline</Text></Pressable></View></View>; })}</Surface> : <EmptyState title="No message requests" detail="Messages from people you don’t know will appear here for review." symbol="✉"/>}</> : null}
      {tab === 'sent' ? <><SectionTitle trailing={`${sentRequests.length}`}>Outgoing friend requests</SectionTitle>{sentRequests.length ? <Surface contentStyle={{ paddingVertical: 2 }}>{sentRequests.map(user => <NativeRow key={user.id} title={user.display_name || user.username} subtitle={`@${user.username} · Pending`} avatarURL={user.avatar_url} symbol={(user.display_name || user.username).slice(0, 1)}/>)}</Surface> : <EmptyState title="No outgoing requests" detail="Friend requests you send will appear here." symbol="♧"/>}</> : null}
      {tab === 'suggestions' ? <><SectionTitle trailing={suggestionsLoading ? '…' : `${suggestions.length}`}>People you may know</SectionTitle>{suggestionsLoading && !suggestions.length ? <Surface><Text style={styles.emptyText}>Finding people with mutual friends…</Text></Surface> : suggestions.length ? <Surface contentStyle={{ paddingVertical: 2 }}>{suggestions.map(user => <View key={user.id} style={styles.suggestionRow}><NativeRow title={user.display_name || user.username} subtitle={`@${user.username}${user.mutual_count ? ` · ${user.mutual_count} mutual friend${user.mutual_count === 1 ? '' : 's'}` : ''}`} avatarURL={user.avatar_url} symbol={(user.display_name || user.username).slice(0, 1)} onPress={() => router.push({ pathname: '/user/[id]', params: { id: user.id } })}/><Pressable accessibilityRole="button" accessibilityLabel={`Add ${user.display_name || user.username}`} disabled={busyID === user.id} style={styles.addSuggestion} onPress={() => void addSuggestedFriend(user)}><Text style={styles.acceptText}>{busyID === user.id ? '…' : 'Add'}</Text></Pressable></View>)}</Surface> : <EmptyState title="No Suggestions Yet" detail="Friend recommendations appear here when there are mutual connections. You can still add someone by username." symbol="♧"/>}<Pressable onPress={() => void loadSuggestions()} disabled={suggestionsLoading} style={styles.refreshSuggestions}><Text style={styles.refreshText}>{suggestionsLoading ? 'Refreshing…' : 'Refresh suggestions'}</Text></Pressable></> : null}
    </ScrollView>
  </ScreenFrame>;
}

function relative(timestamp: number) { const value = timestamp > 10_000_000_000 ? timestamp / 1000 : timestamp; const delta = Math.max(0, Date.now() / 1000 - value); if (delta < 60) return 'just now'; if (delta < 3600) return `${Math.floor(delta / 60)}m ago`; if (delta < 86400) return `${Math.floor(delta / 3600)}h ago`; return `${Math.floor(delta / 86400)}d ago`; }
const styles = StyleSheet.create({ tabs: { gap: 8, paddingBottom: 5, paddingTop: 6 }, tab: { paddingVertical: 9, paddingHorizontal: 14, borderRadius: 17, backgroundColor: mobileTheme.surface }, tabActive: { backgroundColor: '#4c55bf' }, tabText: { color: mobileTheme.secondary, fontSize: 13, fontWeight: '600' }, tabTextActive: { color: 'white' }, content: { paddingBottom: 112 }, addBox: { gap: 10 }, addTitle: { color: '#fff', fontWeight: '700', fontSize: 15 }, input: { height: 46, backgroundColor: mobileTheme.background, color: 'white', borderRadius: 13, paddingHorizontal: 13, borderWidth: 1, borderColor: mobileTheme.raised }, search: { marginTop: 10 }, online: { height: 10, width: 10, borderRadius: 5, backgroundColor: '#43cf85', marginHorizontal: 8 }, requestRow: { paddingHorizontal: 4, borderBottomColor: 'rgba(130,130,140,0.15)', borderBottomWidth: StyleSheet.hairlineWidth }, requestButtons: { flexDirection: 'row', gap: 8, paddingLeft: 55, paddingBottom: 10 }, accept: { paddingVertical: 8, paddingHorizontal: 13, borderRadius: 12, backgroundColor: '#3b9a68' }, acceptText: { color: '#fff', fontWeight: '700', fontSize: 12 }, decline: { paddingVertical: 8, paddingHorizontal: 13, borderRadius: 12, backgroundColor: mobileTheme.raised }, declineText: { color: mobileTheme.text, fontWeight: '700', fontSize: 12 }, suggestionRow: { flexDirection: 'row', alignItems: 'center', paddingRight: 10 }, addSuggestion: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, backgroundColor: '#3b9a68' }, emptyText: { color: mobileTheme.muted, fontSize: 13, paddingVertical: 6 }, refreshSuggestions: { alignSelf: 'center', padding: 14 }, refreshText: { color: mobileTheme.accent, fontWeight: '600', fontSize: 13 } });
