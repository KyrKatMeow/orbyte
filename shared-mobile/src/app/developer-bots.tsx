import { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { EmptyState, Header, InlineError, PrimaryButton, ScreenFrame, mobileTheme } from '../components/AppChrome';
import { api } from '../core/api/client';
import { useApp } from '../core/state/app-context';

type Bot = { id: string; name: string; description: string; bot_type: 'visual' | 'external'; prefix: string; token_hint: string };
type Command = { id: string; name: string; description: string; response_text: string; enable_prefix: number | boolean; enable_slash: number | boolean; enabled: number | boolean };
type Mode = 'list' | 'create' | 'detail' | 'command' | 'token';

export default function DeveloperBotsRoute() {
  const { token } = useApp();
  const [mode, setMode] = useState<Mode>('list');
  const [bots, setBots] = useState<Bot[]>([]);
  const [bot, setBot] = useState<Bot | null>(null);
  const [commands, setCommands] = useState<Command[]>([]);
  const [editingCommand, setEditingCommand] = useState<Command | null>(null);
  const [secret, setSecret] = useState('');
  const [name, setName] = useState('My Bot');
  const [description, setDescription] = useState('');
  const [prefix, setPrefix] = useState('!');
  const [botType, setBotType] = useState<'visual' | 'external'>('visual');
  const [commandName, setCommandName] = useState('');
  const [commandDescription, setCommandDescription] = useState('');
  const [response, setResponse] = useState('');
  const [prefixEnabled, setPrefixEnabled] = useState(true);
  const [slashEnabled, setSlashEnabled] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadBots = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError(null);
    try { setBots((await api.get<{ bots: Bot[] }>('/api/developer/bots', token)).bots || []); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load bots.'); }
    finally { setLoading(false); }
  }, [token]);
  useEffect(() => { void Promise.resolve().then(loadBots); }, [loadBots]);

  const loadCommands = async (target: Bot) => {
    if (!token) return;
    setLoading(true); setError(null);
    try { setCommands((await api.get<{ commands: Command[] }>(`/api/developer/bots/${encodeURIComponent(target.id)}/commands`, token)).commands || []); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load commands.'); }
    finally { setLoading(false); }
  };
  const openBot = (target: Bot) => { setBot(target); setName(target.name); setDescription(target.description); setPrefix(target.prefix); setBotType(target.bot_type); setMode('detail'); void loadCommands(target); };
  const handleError = (cause: unknown, fallback: string) => setError(cause instanceof Error ? cause.message : fallback);

  const createBot = async () => {
    if (!token || busy) return;
    setBusy(true); setError(null);
    try {
      const created = await api.post<{ bot: Bot; token: string }>('/api/developer/bots', { name: name.trim(), description: description.trim(), prefix: prefix.trim(), bot_type: botType }, token);
      setBots(items => [created.bot, ...items]); setBot(created.bot); setCommands([]); setSecret(created.token); setMode('token');
    } catch (cause) { handleError(cause, 'Bot could not be created.'); }
    finally { setBusy(false); }
  };
  const saveBot = async () => {
    if (!token || !bot || busy) return;
    setBusy(true); setError(null);
    try {
      await api.patch(`/api/developer/bots/${encodeURIComponent(bot.id)}`, { name: name.trim(), description: description.trim(), prefix: prefix.trim() }, token);
      const updated = { ...bot, name: name.trim(), description: description.trim(), prefix: prefix.trim() };
      setBot(updated); setBots(items => items.map(item => item.id === bot.id ? updated : item));
    } catch (cause) { handleError(cause, 'Bot could not be saved.'); }
    finally { setBusy(false); }
  };
  const resetToken = () => {
    if (!token || !bot) return;
    confirmAction('Reset bot token?', 'The previous token will stop working immediately.', 'Reset Token', () => { void (async () => {
      setBusy(true); setError(null);
      try { const result = await api.post<{ token: string; token_hint: string }>(`/api/developer/bots/${encodeURIComponent(bot.id)}/token`, {}, token); setSecret(result.token); setBot({ ...bot, token_hint: result.token_hint }); setMode('token'); }
      catch (cause) { handleError(cause, 'Token could not be reset.'); }
      finally { setBusy(false); }
    })(); });
  };
  const deleteBot = () => {
    if (!token || !bot) return;
    confirmAction(`Delete ${bot.name}?`, 'The bot will be removed from every server.', 'Delete Bot', () => { void (async () => {
      setBusy(true); setError(null);
      try { await api.delete(`/api/developer/bots/${encodeURIComponent(bot.id)}`, token); setBots(items => items.filter(item => item.id !== bot.id)); setBot(null); setMode('list'); }
      catch (cause) { handleError(cause, 'Bot could not be deleted.'); }
      finally { setBusy(false); }
    })(); });
  };
  const editCommand = (item: Command | null) => {
    setEditingCommand(item); setCommandName(item?.name || ''); setCommandDescription(item?.description || ''); setResponse(item?.response_text || ''); setPrefixEnabled(item ? Boolean(item.enable_prefix) : true); setSlashEnabled(item ? Boolean(item.enable_slash) : true); setEnabled(item ? Boolean(item.enabled) : true); setMode('command'); setError(null);
  };
  const saveCommand = async () => {
    if (!token || !bot || busy) return;
    setBusy(true); setError(null);
    try {
      const path = `/api/developer/bots/${encodeURIComponent(bot.id)}/commands${editingCommand ? `/${encodeURIComponent(editingCommand.id)}` : ''}`;
      const body = { name: commandName.trim(), description: commandDescription.trim(), response_text: response.trim(), enable_prefix: prefixEnabled, enable_slash: slashEnabled, enabled };
      if (editingCommand) await api.patch(path, body, token); else await api.post(path, body, token);
      await loadCommands(bot); setMode('detail');
    } catch (cause) { handleError(cause, 'Command could not be saved.'); }
    finally { setBusy(false); }
  };
  const deleteCommand = (item: Command) => {
    if (!token || !bot) return;
    confirmAction(`Delete ${item.name}?`, 'This command will stop working.', 'Delete', () => { void (async () => {
      try { await api.delete(`/api/developer/bots/${encodeURIComponent(bot.id)}/commands/${encodeURIComponent(item.id)}`, token); await loadCommands(bot); }
      catch (cause) { handleError(cause, 'Command could not be deleted.'); }
    })(); });
  };
  const backToList = () => { setMode('list'); setError(null); void loadBots(); };
  const title = mode === 'create' ? 'Create Bot' : mode === 'detail' ? bot?.name || 'Bot' : mode === 'command' ? editingCommand ? 'Edit Command' : 'Add Command' : mode === 'token' ? 'Bot Token' : 'Developer Bots';
  return <ScreenFrame padded={false}><Header title={title} onBack action={mode === 'list' ? () => { setName('My Bot'); setDescription(''); setPrefix('!'); setBotType('visual'); setMode('create'); } : undefined} actionLabel="Create"/>
    {mode !== 'list' ? <Pressable onPress={mode === 'command' || mode === 'token' ? () => setMode('detail') : backToList} style={styles.back}><Text style={styles.link}>‹ {mode === 'command' || mode === 'token' ? 'Bot details' : 'Developer bots'}</Text></Pressable> : null}
    {error ? <View style={styles.error}><InlineError message={error}/></View> : null}
    {mode === 'list' ? <ScrollView contentContainerStyle={styles.content}><Text style={styles.note}>Create visual bots or connect Python bots using a bot token. Tokens appear only once; keep them private.</Text>{loading ? <Text style={styles.note}>Loading bots…</Text> : null}{!loading && !bots.length ? <EmptyState symbol="⌘" title="No developer bots" detail="Create a bot application to get started."/> : null}{bots.map(item => <Pressable key={item.id} onPress={() => openBot(item)} style={styles.card}><Text style={styles.cardTitle}>{item.name}  ›</Text><Text style={styles.note}>{item.bot_type === 'external' ? 'External bot' : 'Visual bot'} · Prefix {item.prefix} · Token …{item.token_hint}</Text></Pressable>)}<PrimaryButton title="Refresh" secondary onPress={() => void loadBots()} disabled={loading}/></ScrollView> : null}
    {mode === 'create' || mode === 'detail' ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}><Text style={styles.section}>Bot application</Text><TextInput placeholder="Bot name" placeholderTextColor={mobileTheme.muted} maxLength={32} value={name} onChangeText={setName} style={styles.input}/><TextInput placeholder="Description" placeholderTextColor={mobileTheme.muted} maxLength={180} multiline value={description} onChangeText={setDescription} style={[styles.input, styles.description]}/><TextInput placeholder="Command prefix" placeholderTextColor={mobileTheme.muted} maxLength={5} autoCapitalize="none" autoCorrect={false} value={prefix} onChangeText={setPrefix} style={styles.input}/>{mode === 'create' ? <View style={styles.choices}>{(['visual', 'external'] as const).map(item => <Pressable key={item} onPress={() => setBotType(item)} style={[styles.chip, botType === item && styles.selected]}><Text style={styles.chipText}>{item === 'visual' ? 'Visual bot' : 'External bot'}</Text></Pressable>)}</View> : <Text style={styles.note}>Type: {bot?.bot_type} · Application ID: {bot?.id}</Text>}<Text style={styles.note}>{botType === 'visual' ? 'Configure commands and responses in the editor.' : 'External bot code runs on your server and receives commands through the Bot Gateway.'}</Text><PrimaryButton title={busy ? 'Saving…' : mode === 'create' ? 'Create bot' : 'Save changes'} onPress={() => void (mode === 'create' ? createBot() : saveBot())} disabled={busy || name.trim().length < 2 || !prefix.trim() || /\s/.test(prefix)}/>{mode === 'detail' ? <><Text style={styles.section}>Commands</Text>{loading ? <Text style={styles.note}>Loading commands…</Text> : null}{!loading && !commands.length ? <Text style={styles.note}>No commands yet.</Text> : null}{commands.map(item => <View key={item.id} style={styles.card}><Pressable onPress={() => editCommand(item)}><Text style={styles.cardTitle}>{Boolean(item.enable_slash) ? '/' : prefix}{item.name}  ›</Text><Text style={styles.note}>{item.description || 'No description'}{!Boolean(item.enabled) ? ' · Disabled' : ''}</Text>{bot?.bot_type === 'visual' ? <Text numberOfLines={2} style={styles.note}>{item.response_text}</Text> : null}</Pressable><Pressable onPress={() => deleteCommand(item)}><Text style={styles.danger}>Delete command</Text></Pressable></View>)}<PrimaryButton title="Add command" onPress={() => editCommand(null)} secondary/><PrimaryButton title="Reset token" onPress={resetToken} disabled={busy} destructive/><PrimaryButton title="Delete bot" onPress={deleteBot} disabled={busy} destructive/></> : null}</ScrollView> : null}
    {mode === 'command' && bot ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}><Text style={styles.section}>Command</Text><TextInput placeholder="Name" placeholderTextColor={mobileTheme.muted} autoCapitalize="none" autoCorrect={false} value={commandName} onChangeText={value => setCommandName(value.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32))} style={styles.input}/><TextInput placeholder="Description" placeholderTextColor={mobileTheme.muted} maxLength={100} value={commandDescription} onChangeText={setCommandDescription} style={styles.input}/><ToggleRow title={`Prefix · ${prefix}${commandName}`} value={prefixEnabled} onChange={setPrefixEnabled}/><ToggleRow title={`Slash · /${commandName}`} value={slashEnabled} onChange={setSlashEnabled}/>{editingCommand ? <ToggleRow title="Enabled" value={enabled} onChange={setEnabled}/> : null}{bot.bot_type === 'visual' ? <><Text style={styles.section}>Bot response</Text><TextInput placeholder="Response" placeholderTextColor={mobileTheme.muted} maxLength={1900} multiline value={response} onChangeText={setResponse} style={[styles.input, styles.description]}/><Text style={styles.note}>Variables: {'{user}'}, {'{username}'}, {'{tag}'}, {'{args}'}, {'{server}'}, {'{channel}'}</Text></> : <Text style={styles.note}>Your external bot receives command events through the gateway.</Text>}<PrimaryButton title={busy ? 'Saving…' : 'Save command'} onPress={() => void saveCommand()} disabled={busy || !commandName || (!prefixEnabled && !slashEnabled) || (bot.bot_type === 'visual' && !response.trim())}/></ScrollView> : null}
    {mode === 'token' ? <ScrollView contentContainerStyle={styles.content}><Text style={styles.section}>Copy this token now</Text><Text style={styles.note}>Orbyte cannot show it again. Resetting it disables the previous token immediately.</Text><Text selectable style={styles.secret}>{secret}</Text><PrimaryButton title="Copy token" onPress={() => { void Clipboard.setStringAsync(secret).catch(() => setError('Could not copy the token. Select it above.')); }}/><PrimaryButton title="Done" onPress={() => { setSecret(''); setMode('detail'); if (bot) void loadCommands(bot); }}/></ScrollView> : null}
  </ScreenFrame>;
}

function ToggleRow({ title, value, onChange }: { title: string; value: boolean; onChange: (value: boolean) => void }) {
  return <View style={styles.toggle}><Text style={styles.cardTitle}>{title}</Text><Switch value={value} onValueChange={onChange} trackColor={{ true: mobileTheme.accent }}/></View>;
}

function confirmAction(title: string, detail: string, confirmLabel: string, onConfirm: () => void) {
  if (Platform.OS === 'web') { if (typeof window !== 'undefined' && window.confirm(`${title}\n\n${detail}`)) onConfirm(); return; }
  Alert.alert(title, detail, [{ text: 'Cancel' }, { text: confirmLabel, style: 'destructive', onPress: onConfirm }]);
}

const styles = StyleSheet.create({ content: { padding: 16, gap: 12, paddingBottom: 36 }, back: { paddingHorizontal: 16, paddingTop: 10 }, link: { color: mobileTheme.accent, fontWeight: '700' }, error: { paddingHorizontal: 14 }, note: { color: mobileTheme.muted, fontSize: 12, lineHeight: 18 }, section: { color: mobileTheme.text, fontSize: 18, fontWeight: '700', marginTop: 8 }, card: { padding: 15, borderRadius: 15, backgroundColor: mobileTheme.surface, gap: 7 }, cardTitle: { color: mobileTheme.text, fontSize: 14, fontWeight: '700' }, input: { minHeight: 46, backgroundColor: mobileTheme.surface, color: mobileTheme.text, padding: 12, borderRadius: 11 }, description: { minHeight: 85, textAlignVertical: 'top' }, choices: { flexDirection: 'row', gap: 8 }, chip: { paddingHorizontal: 12, paddingVertical: 9, backgroundColor: mobileTheme.surface, borderRadius: 10 }, selected: { backgroundColor: mobileTheme.accent }, chipText: { color: mobileTheme.text, fontSize: 12 }, danger: { color: mobileTheme.danger, fontSize: 12, fontWeight: '700' }, toggle: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 10, borderRadius: 11, backgroundColor: mobileTheme.surface }, secret: { color: mobileTheme.text, fontFamily: 'monospace', fontSize: 12, padding: 14, backgroundColor: mobileTheme.surface, borderRadius: 12 }, });
