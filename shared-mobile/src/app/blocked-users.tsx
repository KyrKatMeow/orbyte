import { useCallback, useState } from 'react';
import { useFocusEffect, router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { EmptyState, Header, InlineError, ScreenFrame, mobileTheme } from '../components/AppChrome';
import { OrbyteImage } from '../components/OrbyteImage';
import { api } from '../core/api/client';
import { useApp } from '../core/state/app-context';

type BlockedUser = { user_id: string; username: string; discriminator?: string | null; display_name?: string; avatar_url?: string | null; created_at?: number };

export default function BlockedUsersRoute() {
  const { token } = useApp();
  const [users, setUsers] = useState<BlockedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [unblockingID, setUnblockingID] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError(null);
    try { const result = await api.get<{ blocked_users?: BlockedUser[] }>('/api/blocks', token); setUsers(result.blocked_users || []); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load blocked users.'); }
    finally { setLoading(false); }
  }, [token]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  async function unblock(user: BlockedUser) {
    if (!token || unblockingID) return;
    setUnblockingID(user.user_id); setError(null);
    try { await api.delete(`/api/blocks/${encodeURIComponent(user.user_id)}`, token); setUsers(previous => previous.filter(item => item.user_id !== user.user_id)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not unblock this user.'); }
    finally { setUnblockingID(null); }
  }
  return <ScreenFrame padded={false}><Header title="Blocked Users" onBack action={() => void load()} actionLabel="Refresh"/>
    <FlatList data={users} keyExtractor={item => item.user_id} refreshing={loading} onRefresh={() => void load()} contentContainerStyle={styles.list}
      ListHeaderComponent={<Text style={styles.explanation}>Blocking prevents new friend requests, direct messages, reactions, and calls. Unblocking does not restore a friendship.</Text>}
      ListEmptyComponent={loading ? <Text style={styles.muted}>Loading blocked users…</Text> : error ? <InlineError message={error} retry={() => void load()}/> : <EmptyState symbol="⊘" title="No Blocked Users" detail="People you block will appear here."/>}
      renderItem={({ item }) => <View style={styles.row}><Pressable accessibilityRole="button" accessibilityLabel={`View ${item.display_name || item.username}`} onPress={() => router.push({ pathname: '/user/[id]', params: { id: item.user_id } })} style={styles.person}>
        <View style={styles.avatar}><Text style={styles.avatarText}>{(item.display_name || item.username || '?').slice(0, 1).toUpperCase()}</Text>{item.avatar_url ? <OrbyteImage uri={item.avatar_url} style={StyleSheet.absoluteFill} resizeMode="cover"/> : null}</View>
        <View style={styles.identity}><Text numberOfLines={1} style={styles.name}>{item.display_name || item.username}</Text><Text numberOfLines={1} style={styles.handle}>@{item.username}{item.discriminator ? `#${item.discriminator}` : ''}</Text>{item.created_at ? <Text style={styles.date}>Blocked {new Date(item.created_at < 10_000_000_000 ? item.created_at * 1000 : item.created_at).toLocaleDateString()}</Text> : null}</View>
      </Pressable><Pressable accessibilityRole="button" accessibilityLabel={`Unblock ${item.display_name || item.username}`} disabled={Boolean(unblockingID)} onPress={() => void unblock(item)} style={styles.button}><Text style={styles.buttonText}>{unblockingID === item.user_id ? 'Unblocking…' : 'Unblock'}</Text></Pressable></View>}
      ListFooterComponent={users.length && error ? <InlineError message={error} retry={() => void load()}/> : undefined}/>
  </ScreenFrame>;
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingBottom: 80, gap: 8, maxWidth: 760, width: '100%', alignSelf: 'center', flexGrow: 1 },
  explanation: { color: mobileTheme.secondary, fontSize: 13, lineHeight: 20, marginBottom: 13 },
  muted: { color: mobileTheme.muted, fontSize: 13 },
  row: { minHeight: 67, padding: 10, borderRadius: 13, backgroundColor: mobileTheme.surface, flexDirection: 'row', alignItems: 'center', gap: 10 },
  person: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 42, height: 42, borderRadius: 21, overflow: 'hidden', backgroundColor: mobileTheme.accent, justifyContent: 'center', alignItems: 'center' },
  avatarText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  identity: { flex: 1, minWidth: 0, gap: 2 },
  name: { color: mobileTheme.text, fontSize: 14, fontWeight: '700' },
  handle: { color: mobileTheme.secondary, fontSize: 12 },
  date: { color: mobileTheme.muted, fontSize: 10 },
  button: { minHeight: 35, paddingHorizontal: 11, backgroundColor: mobileTheme.raised, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: mobileTheme.text, fontSize: 12, fontWeight: '700' },
});
