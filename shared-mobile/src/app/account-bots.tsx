import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Avatar, EmptyState, Header, InlineError, PrimaryButton, ScreenFrame, mobileTheme } from '../components/AppChrome';
import { api } from '../core/api/client';
import { useApp } from '../core/state/app-context';

type InstalledBot = { bot_id: string; name: string; description: string; bot_type: string; avatar_url?: string; view_profile: number | boolean; join_servers: number | boolean; dm_commands: number | boolean; enabled: number | boolean };
type Permission = 'view_profile' | 'join_servers' | 'dm_commands' | 'enabled';

export default function AccountBotsRoute() {
  const { token } = useApp();
  const [bots, setBots] = useState<InstalledBot[]>([]);
  const [applicationID, setApplicationID] = useState('');
  const [viewProfile, setViewProfile] = useState(true);
  const [joinServers, setJoinServers] = useState(false);
  const [dmCommands, setDmCommands] = useState(true);
  const [editing, setEditing] = useState<InstalledBot | null>(null);
  const [removeID, setRemoveID] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError(null);
    try { setBots((await api.get<{ bots: InstalledBot[] }>('/api/account/bots', token)).bots || []); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Installed bots could not load.'); }
    finally { setLoading(false); }
  }, [token]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const install = async () => {
    if (!token || !applicationID.trim() || busy) return;
    setBusy(true); setError(null);
    try {
      await api.post('/api/account/bots', { bot_id: applicationID.trim(), view_profile: viewProfile, join_servers: joinServers, dm_commands: dmCommands }, token);
      setApplicationID(''); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not add this bot.'); }
    finally { setBusy(false); }
  };
  const save = async () => {
    if (!token || !editing || busy) return;
    setBusy(true); setError(null);
    try {
      await api.patch(`/api/account/bots/${encodeURIComponent(editing.bot_id)}`, { view_profile: Boolean(editing.view_profile), join_servers: Boolean(editing.join_servers), dm_commands: Boolean(editing.dm_commands), enabled: Boolean(editing.enabled) }, token);
      setEditing(null); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save bot permissions.'); }
    finally { setBusy(false); }
  };
  const remove = async (id: string) => {
    if (!token || busy) return;
    setBusy(true); setError(null);
    try { await api.delete(`/api/account/bots/${encodeURIComponent(id)}`, token); setRemoveID(null); setEditing(null); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not remove this bot.'); }
    finally { setBusy(false); }
  };
  const updatePermission = (key: Permission, value: boolean) => setEditing(item => item ? { ...item, [key]: value } : null);
  return <ScreenFrame padded={false}><Header title={editing ? editing.name : 'Apps & Bots'} onBack/>
    {editing ? <Pressable onPress={() => { setEditing(null); setRemoveID(null); }} style={styles.back}><Text style={styles.link}>‹ Installed bots</Text></Pressable> : null}
    {error ? <View style={styles.error}><InlineError message={error}/></View> : null}
    {editing ? <ScrollView contentContainerStyle={styles.content}><Text style={styles.section}>Permissions</Text><PermissionRow title="View my profile details" value={Boolean(editing.view_profile)} onChange={value => updatePermission('view_profile', value)}/><PermissionRow title="Join servers for me" value={Boolean(editing.join_servers)} onChange={value => updatePermission('join_servers', value)}/><PermissionRow title="Add slash commands to DMs" value={Boolean(editing.dm_commands)} onChange={value => updatePermission('dm_commands', value)}/><PermissionRow title="Enable this bot" value={Boolean(editing.enabled)} onChange={value => updatePermission('enabled', value)}/><Text style={styles.note}>These permissions apply to this account install. Server actions still follow Orbyte’s backend authorization.</Text><PrimaryButton title={busy ? 'Saving…' : 'Save permissions'} onPress={() => void save()} disabled={busy}/>{removeID === editing.bot_id ? <View style={styles.confirm}><Text style={styles.note}>Remove {editing.name} from this account?</Text><PrimaryButton title="Confirm removal" destructive onPress={() => void remove(editing.bot_id)} disabled={busy}/><PrimaryButton title="Cancel" secondary onPress={() => setRemoveID(null)}/></View> : <PrimaryButton title="Remove bot" destructive onPress={() => setRemoveID(editing.bot_id)}/>}</ScrollView>
    : <ScrollView contentContainerStyle={styles.content}><Text style={styles.section}>Add a bot</Text><Text style={styles.note}>Account bots can appear in direct messages. Ask the developer for their bot application ID.</Text><TextInput placeholder="Bot application ID" placeholderTextColor={mobileTheme.muted} autoCapitalize="none" autoCorrect={false} value={applicationID} onChangeText={setApplicationID} style={styles.input}/><PermissionRow title="View my name, avatar, and banner" value={viewProfile} onChange={setViewProfile}/><PermissionRow title="Join servers for me" value={joinServers} onChange={setJoinServers}/><PermissionRow title="Enable slash commands in DMs" value={dmCommands} onChange={setDmCommands}/><PrimaryButton title={busy ? 'Adding…' : 'Add bot'} onPress={() => void install()} disabled={busy || !applicationID.trim()}/><Text style={styles.section}>Installed bots</Text>{loading ? <Text style={styles.note}>Loading installed bots…</Text> : null}{!loading && !bots.length ? <EmptyState symbol="⌘" title="No installed bots" detail="Bots you add will appear here."/> : null}{bots.map(item => <Pressable key={item.bot_id} onPress={() => { setEditing(item); setRemoveID(null); }} style={styles.botRow}><Avatar name={item.name} uri={item.avatar_url} size={42}/><View style={styles.botText}><Text style={styles.botName}>{item.name}</Text><Text numberOfLines={1} style={styles.note}>{item.description || 'No description'}</Text><Text numberOfLines={1} style={styles.note}>{[Boolean(item.view_profile) && 'Profile', Boolean(item.join_servers) && 'Join servers', Boolean(item.dm_commands) && 'DM commands'].filter(Boolean).join(' · ') || 'No permissions'}</Text></View><Text style={styles.link}>›</Text></Pressable>)}<PrimaryButton title="Refresh" secondary onPress={() => void load()} disabled={loading}/></ScrollView>}
  </ScreenFrame>;
}

function PermissionRow({ title, value, onChange }: { title: string; value: boolean; onChange: (value: boolean) => void }) {
  return <View style={styles.permission}><Text style={styles.permissionTitle}>{title}</Text><Switch value={value} onValueChange={onChange} trackColor={{ true: mobileTheme.accent }}/></View>;
}

const styles = StyleSheet.create({ content: { padding: 16, gap: 12, paddingBottom: 36 }, back: { paddingHorizontal: 16, paddingTop: 10 }, link: { color: mobileTheme.accent, fontWeight: '700' }, error: { paddingHorizontal: 14 }, section: { color: mobileTheme.text, fontSize: 18, fontWeight: '700', marginTop: 8 }, note: { color: mobileTheme.muted, fontSize: 12, lineHeight: 18 }, input: { minHeight: 46, padding: 12, borderRadius: 11, backgroundColor: mobileTheme.surface, color: mobileTheme.text }, permission: { minHeight: 51, padding: 10, borderRadius: 11, backgroundColor: mobileTheme.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }, permissionTitle: { flex: 1, color: mobileTheme.text, fontSize: 13, fontWeight: '600' }, botRow: { padding: 12, borderRadius: 13, backgroundColor: mobileTheme.surface, flexDirection: 'row', alignItems: 'center', gap: 10 }, botText: { flex: 1, gap: 2 }, botName: { color: mobileTheme.text, fontSize: 14, fontWeight: '700' }, confirm: { gap: 8, padding: 12, borderRadius: 13, backgroundColor: mobileTheme.surface }, });
