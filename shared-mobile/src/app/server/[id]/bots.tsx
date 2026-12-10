import { useCallback, useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Avatar, Header, InlineError, PrimaryButton, ScreenFrame, SectionTitle, Surface, mobileTheme } from '../../../components/AppChrome';
import { api } from '../../../core/api/client';
import { useApp } from '../../../core/state/app-context';

type ServerBot = { id: string; bot_user_id: string; name: string; description: string; bot_type: string; prefix: string; enabled: boolean | number; avatar_url?: string | null };
type BotCommand = { id: string; name: string; description: string; bot_id: string; bot_name: string; bot_type: string; prefix: string; enable_slash: boolean | number; enable_prefix: boolean | number };
export default function ServerBots() {
  const { id: rawID } = useLocalSearchParams<{ id: string }>();
  const id = String(rawID || '');
  const { token, bootstrap } = useApp();
  const server = bootstrap?.servers.find(item => item.id === id);
  const [bots, setBots] = useState<ServerBot[]>([]);
  const [commands, setCommands] = useState<BotCommand[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [botID, setBotID] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !id) return;
    setLoading(true); setError(null);
    try {
      const [installed, commandResult] = await Promise.all([
        api.get<{ bots?: ServerBot[]; can_manage?: boolean }>(`/api/servers/${encodeURIComponent(id)}/bots`, token),
        api.get<{ commands?: BotCommand[] }>(`/api/servers/${encodeURIComponent(id)}/bot-commands`, token),
      ]);
      setBots(installed.bots || []); setCanManage(Boolean(installed.can_manage)); setCommands(commandResult.commands || []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load server bots.'); }
    finally { setLoading(false); }
  }, [id, token]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function install() {
    if (!token || !canManage || !botID.trim() || busy) return;
    setBusy(true); setError(null);
    try { await api.post(`/api/servers/${encodeURIComponent(id)}/bots`, { bot_id: botID.trim() }, token); setBotID(''); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not add this bot.'); }
    finally { setBusy(false); }
  }
  function remove(bot: ServerBot) {
    if (!token || !canManage || busy) return;
    Alert.alert(`Remove ${bot.name}?`, `This removes the bot from ${server?.name || 'this server'}.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove bot', style: 'destructive', onPress: () => { setBusy(true); setError(null); void api.delete(`/api/servers/${encodeURIComponent(id)}/bots/${encodeURIComponent(bot.id)}`, token).then(load).catch(cause => setError(cause instanceof Error ? cause.message : 'Could not remove this bot.')).finally(() => setBusy(false)); } },
    ]);
  }

  return <ScreenFrame>
    <Header title="Bots & Integrations" subtitle={server?.name} onBack action={() => void load()} actionLabel="↻"/>
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      {error ? <InlineError message={error} retry={() => void load()}/> : null}
      {canManage ? <><SectionTitle>Install a bot</SectionTitle><Surface contentStyle={s.card}>
        <TextInput value={botID} onChangeText={setBotID} autoCapitalize="none" autoCorrect={false} placeholder="Bot application ID" placeholderTextColor={mobileTheme.muted} style={s.input}/>
        <Text style={s.muted}>The bot’s owner must share its application ID. Orbyte will add the bot account as a server member.</Text>
        <PrimaryButton title={busy ? 'Adding…' : 'Add bot'} disabled={busy || !botID.trim()} onPress={() => void install()}/>
      </Surface></> : null}
      <SectionTitle trailing={`${bots.length}`}>Installed bots</SectionTitle>
      {loading && !bots.length ? <Surface contentStyle={s.empty}><Text style={s.muted}>Loading bots…</Text></Surface> : null}
      {!loading && !bots.length ? <Surface contentStyle={s.empty}><Text style={s.emptyTitle}>No bots installed</Text><Text style={s.muted}>Bots added to this server will appear here.</Text></Surface> : null}
      {bots.length ? <Surface contentStyle={s.list}>{bots.map((bot, index) => <View key={bot.id} style={[s.botRow, index < bots.length - 1 && s.divider]}>
        <Avatar name={bot.name} uri={bot.avatar_url} size={42}/><View style={s.botInfo}><View style={s.botNameRow}><Text numberOfLines={1} style={s.botName}>{bot.name}</Text><Text style={s.badge}>BOT</Text></View><Text numberOfLines={2} style={s.muted}>{bot.description || `${bot.bot_type === 'external' ? 'External' : 'Visual'} · ${bot.prefix}`}</Text></View>
        {canManage ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => remove(bot)} style={s.remove}><Text style={s.removeText}>Remove</Text></Pressable> : null}
      </View>)}</Surface> : null}
      <SectionTitle trailing={`${commands.length}`}>Available commands</SectionTitle>
      {commands.length ? <Surface contentStyle={s.commandList}>{commands.map((command, index) => {
        const forms = [Boolean(command.enable_slash) && `/${command.name}`, Boolean(command.enable_prefix) && `${command.prefix}${command.name}`].filter(Boolean).join(' · ');
        return <View key={command.id} style={[s.commandRow, index < commands.length - 1 && s.divider]}><Text style={s.command}>{forms || command.name}</Text><Text style={s.muted}>{command.bot_name} · {command.description || 'No description'}</Text></View>;
      })}</Surface> : !loading ? <Surface contentStyle={s.empty}><Text style={s.muted}>No commands are currently available.</Text></Surface> : null}
      <Text style={s.footer}>Run slash commands by typing their name in chat. Prefix commands respond when you send the displayed prefix.</Text>
    </ScrollView>
  </ScreenFrame>;
}
const s = StyleSheet.create({ content: { paddingHorizontal: 14, paddingBottom: 100 }, card: { padding: 14, gap: 11 }, input: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: mobileTheme.border, backgroundColor: mobileTheme.background, color: mobileTheme.text, paddingHorizontal: 12, fontSize: 15 }, muted: { color: mobileTheme.muted, fontSize: 12, lineHeight: 17 }, list: { paddingVertical: 2 }, botRow: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 9 }, divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: mobileTheme.border }, botInfo: { flex: 1, gap: 5 }, botNameRow: { flexDirection: 'row', alignItems: 'center', gap: 7 }, botName: { color: mobileTheme.text, fontSize: 14, fontWeight: '700', maxWidth: '80%' }, badge: { color: mobileTheme.accent, fontSize: 9, fontWeight: '900', backgroundColor: `${mobileTheme.accent}22`, overflow: 'hidden', borderRadius: 5, paddingHorizontal: 5, paddingVertical: 2 }, remove: { padding: 8, backgroundColor: mobileTheme.raised, borderRadius: 9 }, removeText: { color: mobileTheme.danger, fontSize: 11, fontWeight: '700' }, commandList: { paddingVertical: 2 }, commandRow: { paddingHorizontal: 13, paddingVertical: 11, gap: 4 }, command: { color: mobileTheme.text, fontSize: 13, fontWeight: '700', fontFamily: 'monospace' }, empty: { padding: 18, alignItems: 'center', gap: 6 }, emptyTitle: { color: mobileTheme.text, fontSize: 15, fontWeight: '700' }, footer: { color: mobileTheme.muted, fontSize: 11, lineHeight: 17, paddingHorizontal: 4, paddingTop: 8 } });
