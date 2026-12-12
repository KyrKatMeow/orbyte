import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { EmptyState, Header, InlineError, ScreenFrame, mobileTheme } from '../../components/AppChrome';
import { api } from '../../core/api/client';
import { useApp } from '../../core/state/app-context';

type Thread = { id: string; name: string; message_count: number; creator_name?: string; display_name?: string; updated_at: number };

export default function ThreadListRoute() {
  const { channelId, title } = useLocalSearchParams<{ channelId: string; title?: string }>();
  const { token } = useApp();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!token || !channelId) return;
    setLoading(true); setError(null);
    try { const result = await api.get<{ threads: Thread[] }>(`/api/channels/${encodeURIComponent(channelId)}/threads`, token); setThreads(result.threads || []); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Threads could not load.'); }
    finally { setLoading(false); }
  }, [channelId, token]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  return <ScreenFrame padded={false}><Header title={`Threads · #${title || 'channel'}`} onBack/>
    {error ? <View style={styles.inset}><InlineError message={error} retry={() => void load()}/></View> : null}
    {loading ? <ActivityIndicator color={mobileTheme.accent} style={styles.loading}/> : null}
    {!loading && !error && !threads.length ? <EmptyState symbol="☷" title="No threads yet" detail="Long press a channel message to start one."/> : null}
    <FlatList data={threads} keyExtractor={item => item.id} onRefresh={() => void load()} refreshing={loading && threads.length > 0} renderItem={({ item }) => <Pressable onPress={() => router.push({ pathname: '/thread/[id]', params: { id: item.id, channelId } })} style={styles.row}>
      <Text style={styles.symbol}>☷</Text><View style={styles.copy}><Text numberOfLines={2} style={styles.name}>{item.name}</Text><Text style={styles.meta}>{item.message_count} {item.message_count === 1 ? 'reply' : 'replies'}{item.creator_name || item.display_name ? ` · Started by ${item.creator_name || item.display_name}` : ''}</Text></View><Text style={styles.chevron}>›</Text>
    </Pressable>}/>
  </ScreenFrame>;
}
const styles = StyleSheet.create({ inset: { padding: 14 }, loading: { padding: 20 }, row: { minHeight: 65, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: mobileTheme.border }, symbol: { color: mobileTheme.accent, fontSize: 24 }, copy: { flex: 1, gap: 4 }, name: { color: mobileTheme.text, fontSize: 14, fontWeight: '700' }, meta: { color: mobileTheme.muted, fontSize: 12 }, chevron: { color: mobileTheme.muted, fontSize: 24 } });
