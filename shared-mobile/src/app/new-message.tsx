import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { EmptyState, Header, InlineError, NativeRow, ScreenFrame, SearchField, SectionTitle, Surface, mobileTheme } from '../components/AppChrome';
import { api } from '../core/api/client';
import { useApp, User } from '../core/state/app-context';

export default function NewMessageRoute() {
  const { bootstrap, token } = useApp();
  const [query, setQuery] = useState('');
  const [busyID, setBusyID] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const friends = useMemo(() => (bootstrap?.friends || []).filter(friend =>
    `${friend.display_name || ''} ${friend.username}`.toLowerCase().includes(query.trim().toLowerCase()),
  ), [bootstrap?.friends, query]);

  async function startConversation(friend: User) {
    if (!token || busyID) return;
    setBusyID(friend.id); setError(null);
    try {
      const result = await api.post<{ conversation_id: string }>('/api/dms', { user_id: friend.user_id || friend.id }, token);
      router.replace({ pathname: '/conversation/[kind]/[id]', params: {
        kind: 'dm', id: result.conversation_id,
        title: friend.display_name || friend.username || 'Direct Message',
      } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not start this conversation.');
      setBusyID(null);
    }
  }

  return <ScreenFrame>
    <Header title="New Message" subtitle="Choose a friend to start a conversation" onBack action={() => router.push('/new-group-message')} actionLabel="New group" />
    <SearchField style={styles.search} placeholder="Find a friend" value={query} onChangeText={setQuery} />
    {error ? <InlineError message={error} /> : null}
    <SectionTitle trailing={`${friends.length}`}>Friends</SectionTitle>
    {friends.length ? <Surface contentStyle={styles.list}>
      {friends.map(friend => <NativeRow key={friend.id}
        title={friend.display_name || friend.username}
        subtitle={`@${friend.username}${friend.online ? ' · Online' : ''}`}
        avatarURL={friend.avatar_url}
        symbol={(friend.display_name || friend.username || '?').slice(0, 1)}
        onPress={() => void startConversation(friend)}
        trailing={busyID === friend.id ? <Text style={styles.loading}>Opening…</Text> : <Text style={styles.chevron}>›</Text>}
      />)}
    </Surface> : <EmptyState
      title={query ? 'No matching friends' : 'No friends yet'}
      detail={query ? 'Try another name.' : 'Add a friend before starting a direct message.'}
      symbol="♧"
    />}
    {busyID ? <View accessibilityLiveRegion="polite" style={styles.srStatus}><Text style={styles.loading}>Opening conversation…</Text></View> : null}
  </ScreenFrame>;
}

const styles = StyleSheet.create({
  search: { marginTop: 8, marginBottom: 8 },
  list: { paddingVertical: 2 },
  chevron: { color: mobileTheme.muted, fontSize: 24, paddingHorizontal: 8 },
  loading: { color: mobileTheme.muted, fontSize: 12 },
  srStatus: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
