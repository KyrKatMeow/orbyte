import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar, EmptyState, Header, InlineError, ScreenFrame, SearchField, SegmentedControl, mobileTheme } from '../../../components/AppChrome';
import { api } from '../../../core/api/client';
import { User, useApp } from '../../../core/state/app-context';

type MessageResult = {
  id: string; channel_id: string; channel_name: string; server_id: string;
  content: string; created_at: number; display_name?: string; username: string; avatar_url?: string;
};
type SearchKind = 'messages' | 'members';

export default function ServerSearchRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const serverID = String(id || '');
  const { token, bootstrap } = useApp();
  const server = bootstrap?.servers.find(item => item.id === serverID);
  const channels = useMemo(() => bootstrap?.channels.filter(item => item.server_id === serverID && !['voice', 'stage', 'map', 'location'].includes(String(item.type || '').toLowerCase())) || [], [bootstrap?.channels, serverID]);
  const [kind, setKind] = useState<SearchKind>('messages');
  const [query, setQuery] = useState('');
  const [channelID, setChannelID] = useState('');
  const [messages, setMessages] = useState<MessageResult[]>([]);
  const [members, setMembers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resetResults = () => { setMessages([]); setMembers([]); setError(null); setLoading(false); };

  useEffect(() => {
    const trimmed = query.trim();
    if (!token || !serverID || trimmed.length < (kind === 'messages' ? 2 : 1)) return;
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      const params = new URLSearchParams({ server_id: serverID, q: trimmed });
      if (kind === 'messages' && channelID) params.set('channel_id', channelID);
      void api.get<{ results: MessageResult[] | User[] }>(`/api/search/${kind}?${params.toString()}`, token)
        .then(result => { if (!active) return; if (kind === 'messages') setMessages(result.results as MessageResult[]); else setMembers(result.results as User[]); })
        .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Search failed.'); })
        .finally(() => { if (active) setLoading(false); });
    }, 280);
    return () => { active = false; clearTimeout(timer); };
  }, [channelID, kind, query, serverID, token]);

  const enoughQuery = query.trim().length >= (kind === 'messages' ? 2 : 1);
  return <ScreenFrame padded={false}>
    <Header title={`Search ${server?.name || 'server'}`} onBack/>
    <View style={styles.controls}>
      <SegmentedControl value={kind} options={[{ value: 'messages', label: 'Messages' }, { value: 'members', label: 'Members' }]} onChange={value => { resetResults(); setKind(value); }}/>
      <SearchField value={query} onChangeText={value => { resetResults(); setQuery(value); }} placeholder={kind === 'messages' ? 'Search messages' : 'Find members'}/>
      {kind === 'messages' && channels.length > 0 ? <View style={styles.channelFilters}>
        <Pressable onPress={() => { resetResults(); setChannelID(''); }} style={[styles.filter, !channelID && styles.filterSelected]}><Text style={styles.filterText}>All channels</Text></Pressable>
        {channels.map(channel => <Pressable key={channel.id} onPress={() => { resetResults(); setChannelID(channel.id); }} style={[styles.filter, channelID === channel.id && styles.filterSelected]}><Text numberOfLines={1} style={styles.filterText}># {channel.name}</Text></Pressable>)}
      </View> : null}
    </View>
    {error ? <View style={styles.error}><InlineError message={error} retry={() => setQuery(value => `${value} `)}/></View> : null}
    {loading ? <ActivityIndicator color={mobileTheme.accent} style={styles.loading}/> : null}
    {!enoughQuery ? <EmptyState symbol="⌕" title={`Search ${kind}`} detail={kind === 'messages' ? 'Enter at least two characters to search this server.' : 'Enter a name or username to find a member.'}/> : null}
    {enoughQuery && !loading && !error && (kind === 'messages' ? messages.length === 0 : members.length === 0) ? <EmptyState symbol="⌕" title="No results" detail="Try another search."/> : null}
    {kind === 'messages' ? <FlatList data={messages} keyExtractor={item => item.id} keyboardShouldPersistTaps="handled" renderItem={({ item }) => <Pressable onPress={() => router.push({ pathname: '/conversation/[kind]/[id]', params: { kind: 'channel', id: item.channel_id, title: item.channel_name, serverId: item.server_id, messageId: item.id, messageTime: String(item.created_at) } })} style={styles.result}>
      <Avatar name={item.display_name || item.username} uri={item.avatar_url} size={38}/><View style={styles.resultCopy}><Text numberOfLines={1} style={styles.name}>{item.display_name || item.username} <Text style={styles.meta}>in #{item.channel_name}</Text></Text><Text numberOfLines={3} style={styles.body}>{item.content}</Text></View>
    </Pressable>}/> : <FlatList data={members} keyExtractor={item => item.id} keyboardShouldPersistTaps="handled" renderItem={({ item }) => <Pressable onPress={() => router.push({ pathname: '/user/[id]', params: { id: item.id } })} style={styles.result}>
      <Avatar name={item.display_name || item.username} uri={item.avatar_url} size={42}/><View style={styles.resultCopy}><Text numberOfLines={1} style={styles.name}>{item.display_name || item.username}</Text><Text numberOfLines={1} style={styles.meta}>@{item.username}</Text></View>
    </Pressable>}/>}
  </ScreenFrame>;
}

const styles = StyleSheet.create({
  controls: { gap: 12, padding: 14, borderBottomWidth: 1, borderBottomColor: mobileTheme.border },
  channelFilters: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  filter: { paddingHorizontal: 10, paddingVertical: 6, backgroundColor: mobileTheme.surface, borderRadius: 9 },
  filterSelected: { backgroundColor: mobileTheme.accent },
  filterText: { color: mobileTheme.text, fontSize: 12 },
  loading: { padding: 16 }, error: { paddingHorizontal: 14 },
  result: { flexDirection: 'row', gap: 11, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: mobileTheme.border },
  resultCopy: { flex: 1, gap: 3 }, name: { color: mobileTheme.text, fontSize: 14, fontWeight: '700' },
  meta: { color: mobileTheme.muted, fontSize: 12, fontWeight: '400' }, body: { color: mobileTheme.secondary, fontSize: 13, lineHeight: 18 },
});
