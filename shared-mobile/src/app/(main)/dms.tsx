import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { mobileTheme, Header, InlineError, NativeRow, ScreenFrame, SectionTitle, Surface, EmptyState, SearchField} from '../../components/AppChrome';
import { api } from '../../core/api/client';
import { DM, useApp } from '../../core/state/app-context';
import { useAppPalette } from '../../core/preferences/app-theme';

export default function DMsRoute() {
  const palette = useAppPalette();
  const { bootstrap, token, refresh, markDMRead } = useApp();
  const [query, setQuery] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const dms = (bootstrap?.dms || [])
    .filter(dm => `${dm.is_saved_messages ? 'Saved Messages' : ''} ${dm.display_name || ''} ${dm.username || ''} ${dm.last_message || ''}`.toLowerCase().includes(query.trim().toLowerCase()))
    .slice()
    .sort((a, b) => Number(b.updated_at || 0) - Number(a.updated_at || 0));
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
      await markDMRead(dm.id);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not update this conversation.'); }
  }
  async function close(dm: DM) { if (!token) return; try { await api.delete(`/api/dms/${encodeURIComponent(dm.id)}`, token); await refresh(); } catch (err) { setError(err instanceof Error ? err.message : 'Could not close this conversation.'); } }
  return <ScreenFrame><Header title="Messages" subtitle="Your conversations" onBack action={() => router.push('/new-message')} actionLabel="＋ New message"/><SearchField style={styles.search} placeholder="Search messages" value={query} onChangeText={setQuery}/>
    <ScrollView refreshControl={<RefreshControl refreshing={busy} onRefresh={reload} tintColor="#929aff"/>} contentContainerStyle={styles.content}>
      {error ? <InlineError message={error} retry={reload}/> : null}
      <SectionTitle trailing={`${dms.length}`}>Conversations</SectionTitle>
      {dms.length ? <Surface contentStyle={{ paddingVertical: 2 }}>{dms.map(dm => {
        const name = dm.is_saved_messages ? 'Saved Messages' : dm.display_name || dm.username || 'Conversation';
        const group = Boolean(dm.is_group || dm.kind === 'group');
        const preview = group ? `${dm.member_count || dm.participants?.length || 0} members · ${dm.last_message || 'No messages yet'}` : dm.last_message || (dm.is_saved_messages ? 'Your personal notes' : 'No messages yet');
        return <NativeRow key={dm.id} title={name} subtitle={preview} avatarURL={group ? null : dm.avatar_url} symbol={group ? '♧' : name.slice(0, 1)} onPress={() => router.push({ pathname: '/conversation/[kind]/[id]', params: { kind: 'dm', id: dm.id, title: name } })} onLongPress={() => actions(dm)} trailing={dm.unread_count ? <View style={[styles.unread, { backgroundColor: palette.accent }]}><Text style={styles.unreadText}>{dm.unread_count > 99 ? '99+' : dm.unread_count}</Text></View> : <Text style={[styles.chevron, { color: palette.muted }]}>›</Text>}/>;
      })}</Surface> : <EmptyState title={query ? 'No matching conversations' : 'No direct messages yet'} detail={query ? 'Try another name or message.' : 'Use New Message to start a conversation with a friend.'} symbol="◌" action={!query ? <Pressable onPress={() => router.push('/new-message')} style={[styles.compose, { backgroundColor: palette.accent }]}><Text style={styles.composeText}>New Message</Text></Pressable> : undefined}/>}
    </ScrollView>
  </ScreenFrame>;
}

const styles = StyleSheet.create({ content: { paddingBottom: 112 }, search: { marginTop: 8, marginBottom: 10 }, unread: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: mobileTheme.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }, unreadText: { color: '#fff', fontSize: 11, fontWeight: '800' }, chevron: { color: '#777780', fontSize: 24, paddingHorizontal: 8 }, compose: { minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, borderRadius: 10, backgroundColor: mobileTheme.accent }, composeText: { color: '#fff', fontSize: 13, fontWeight: '700' } });
