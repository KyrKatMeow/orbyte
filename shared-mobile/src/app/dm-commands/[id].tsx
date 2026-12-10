import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Avatar, EmptyState, Header, InlineError, PrimaryButton, ScreenFrame, Surface, mobileTheme } from '../../components/AppChrome';
import { api } from '../../core/api/client';
import { useApp } from '../../core/state/app-context';

type Command = { id: string; bot_id: string; name: string; description?: string; bot_name: string; bot_type?: string; response_text?: string; avatar_url?: string };

export default function DmCommandsRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useApp();
  const [commands, setCommands] = useState<Command[]>([]);
  const [selected, setSelected] = useState<Command | null>(null);
  const [args, setArgs] = useState('');
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!token || !id) return;
    setLoading(true); setError(null);
    try { const result = await api.get<{ commands: Command[] }>(`/api/dms/${encodeURIComponent(id)}/bot-commands`, token); setCommands(result.commands || []); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Bot commands could not load.'); }
    finally { setLoading(false); }
  }, [id, token]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  async function run() {
    if (!token || !selected || running) return;
    setRunning(true); setError(null);
    try {
      await api.post(`/api/dms/${encodeURIComponent(String(id))}/bot-command`, { name: selected.name, bot_id: selected.bot_id, args }, token);
      router.back();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Command could not run.'); }
    finally { setRunning(false); }
  }
  return <ScreenFrame padded={false}><Header title={selected ? `/${selected.name}` : 'Bot Commands'} onBack/>
    {error ? <View style={styles.inset}><InlineError message={error} retry={() => void load()}/></View> : null}
    {selected ? <View style={styles.inset}><Surface contentStyle={styles.detail}>
      <View style={styles.bot}><Avatar name={selected.bot_name} uri={selected.avatar_url} size={38}/><View><Text style={styles.name}>{selected.bot_name}</Text><Text style={styles.sub}>{selected.description || 'Run this command in the direct message.'}</Text></View></View>
      <TextInput value={args} onChangeText={setArgs} placeholder="Arguments (optional)" placeholderTextColor={mobileTheme.muted} multiline style={styles.input}/>
      {selected.bot_type === 'visual' && selected.response_text ? <Text style={styles.preview}>Response preview: {selected.response_text}</Text> : null}
      <PrimaryButton title={running ? 'Running…' : 'Run Command'} onPress={() => void run()} disabled={running}/>
      <Pressable onPress={() => { setSelected(null); setArgs(''); }}><Text style={styles.back}>All commands</Text></Pressable>
    </Surface></View> : <>
      {loading ? <ActivityIndicator color={mobileTheme.accent} style={styles.loading}/> : null}
      {!loading && !error && !commands.length ? <EmptyState symbol="⌘" title="No DM bot commands" detail="Install a bot and enable DM commands in Apps & Bots."/> : null}
      <FlatList data={commands} keyExtractor={item => item.id} onRefresh={() => void load()} refreshing={loading && commands.length > 0} renderItem={({ item }) => <Pressable onPress={() => setSelected(item)} style={styles.row}><Avatar name={item.bot_name} uri={item.avatar_url} size={38}/><View style={styles.copy}><Text style={styles.name}>/{item.name}</Text><Text numberOfLines={1} style={styles.sub}>{item.bot_name} · {item.description || 'No description'}</Text></View><Text style={styles.chevron}>›</Text></Pressable>}/>
    </>}
  </ScreenFrame>;
}
const styles = StyleSheet.create({ inset: { padding: 14 }, loading: { padding: 20 }, row: { minHeight: 65, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: mobileTheme.border }, copy: { flex: 1, gap: 4 }, name: { color: mobileTheme.text, fontSize: 14, fontWeight: '700' }, sub: { color: mobileTheme.muted, fontSize: 12, flexShrink: 1 }, chevron: { color: mobileTheme.muted, fontSize: 24 }, detail: { gap: 16 }, bot: { flexDirection: 'row', alignItems: 'center', gap: 10 }, input: { minHeight: 45, maxHeight: 120, padding: 11, borderRadius: 10, color: mobileTheme.text, backgroundColor: mobileTheme.background }, preview: { color: mobileTheme.secondary, fontSize: 13 }, back: { color: mobileTheme.accent, textAlign: 'center', fontWeight: '700' } });
