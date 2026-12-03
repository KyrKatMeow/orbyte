import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Header, InlineError, NativeRow, ScreenFrame, SectionTitle, Surface, EmptyState } from '../../components/AppChrome';
import { api } from '../../core/api/client';
import { DM, useApp } from '../../core/state/app-context';

export default function DMsRoute() {
  const { bootstrap, token, refresh } = useApp();
  const [query, setQuery] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const dms = (bootstrap?.dms || []).filter(dm => `${dm.display_name || ''} ${dm.username || ''} ${dm.last_message || ''}`.toLowerCase().includes(query.toLowerCase()));
  const reload = useCallback(async () => { setBusy(true); setError(null); try { await refresh(); } catch (err) { setError(err instanceof Error ? err.message : 'Could not refresh conversations.'); } finally { setBusy(false); } }, [refresh]);
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));
  function actions(dm: DM) {
    Alert.alert(dm.display_name || dm.username || 'Conversation', undefined, [
      ...(dm.unread_count ? [{ text: 'Mark as read', onPress: () => void markRead(dm) }] : []),
      { text: 'Close conversation', style: 'destructive', onPress: () => Alert.alert('Close conversation?', 'It will be removed from your conversation list.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Close', style: 'destructive', onPress: () => void close(dm) }]) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }
  async function markRead(dm: DM) {
    if (!token) return;
    try {
      await api.post(`/api/dms/${encodeURIComponent(dm.id)}/read`, {}, token);
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not update this conversation.'); }
  }
  async function close(dm: DM) { if (!token) return; try { await api.delete(`/api/dms/${encodeURIComponent(dm.id)}`, token); await refresh(); } catch (err) { setError(err instanceof Error ? err.message : 'Could not close this conversation.'); } }
  return <ScreenFrame><Header title="Direct Messages" onBack action={() => router.push('/(main)/friends')} actionLabel="＋"/><TextInput style={styles.search} placeholder="Find a conversation" placeholderTextColor="#85858d" value={query} onChangeText={setQuery}/>
    <ScrollView refreshControl={<RefreshControl refreshing={busy} onRefresh={reload} tintColor="#929aff"/>} contentContainerStyle={styles.content}>
      {error ? <InlineError message={error} retry={reload}/> : null}
      <SectionTitle trailing={`${dms.length}`}>Conversations</SectionTitle>
      {dms.length ? <Surface contentStyle={{ paddingVertical: 2 }}>{dms.map(dm => <NativeRow key={dm.id} title={dm.display_name || dm.username || 'Conversation'} subtitle={dm.last_message || 'Start a conversation'} avatarURL={dm.avatar_url} symbol={(dm.display_name || dm.username || '?').slice(0, 1)} onPress={() => router.push({ pathname: '/conversation/[kind]/[id]', params: { kind: 'dm', id: dm.id, title: dm.display_name || dm.username || 'Conversation' } })} onLongPress={() => actions(dm)} trailing={dm.unread_count ? <View style={styles.unread}><Text style={styles.unreadText}>{dm.unread_count > 99 ? '99+' : dm.unread_count}</Text></View> : <Text style={styles.chevron}>›</Text>}/>)}</Surface> : <EmptyState title={query ? 'No matching conversations' : 'No direct messages yet'} detail={query ? 'Try another name or message.' : 'Start a conversation from a friend’s profile.'} symbol="◌"/>}
    </ScrollView>
  </ScreenFrame>;
}

const styles = StyleSheet.create({ content: { paddingBottom: 112 }, search: { backgroundColor: '#222228', color: '#fff', height: 48, borderRadius: 16, paddingHorizontal: 15, marginTop: 8, marginBottom: 10 }, unread: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: '#5865F2', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }, unreadText: { color: '#fff', fontSize: 11, fontWeight: '800' }, chevron: { color: '#777780', fontSize: 24, paddingHorizontal: 8 } });
