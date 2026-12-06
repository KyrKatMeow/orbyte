import { useCallback, useEffect, useMemo, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Header, InlineError, NativeRow, PrimaryButton, ScreenFrame, SectionTitle, Surface, mobileTheme } from '../../../components/AppChrome';
import { OrbyteImage } from '../../../components/OrbyteImage';
import { api } from '../../../core/api/client';
import { useApp } from '../../../core/state/app-context';

type Capabilities = { can_manage_server?: boolean; can_manage_roles?: boolean; can_manage_channels?: boolean; can_create_invite?: boolean; can_kick_members?: boolean };
type RolesResponse = { capabilities?: Capabilities };
const notificationOptions = [['all', 'All messages', 'Notify for every new message'], ['mentions', 'Mentions only', 'Only direct mentions and alerts'], ['mute', 'Muted', 'Silence this server']] as const;
const managementItems = [
  { section: 'invites', title: 'Invites', subtitle: 'Create, inspect, and revoke invites', symbol: '↗', can: (c: Capabilities) => c.can_create_invite },
  { section: 'roles', title: 'Roles', subtitle: 'Create roles and edit permissions', symbol: '♜', can: (c: Capabilities) => c.can_manage_roles },
  { section: 'channels', title: 'Channels & Categories', subtitle: 'Create and organize server structure', symbol: '▤', can: (c: Capabilities) => c.can_manage_channels },
  { section: 'members', title: 'Members', subtitle: 'Find members and manage access', symbol: '♧', can: (c: Capabilities) => c.can_manage_server || c.can_kick_members },
  { section: 'bans', title: 'Bans', subtitle: 'Review and remove member bans', symbol: '⛔', can: (c: Capabilities) => c.can_manage_server || c.can_kick_members },
  { section: 'requirements', title: 'Safety Requirements', subtitle: 'Set account age and verified email rules', symbol: '◇', can: (c: Capabilities) => c.can_manage_server },
  { section: 'onboarding', title: 'Onboarding', subtitle: 'Welcome new members and guide them', symbol: '✳', can: (c: Capabilities) => c.can_manage_server },
  { section: 'discovery', title: 'Discovery', subtitle: 'Manage public listing and tags', symbol: '⌕', can: (c: Capabilities) => c.can_manage_server },
  { section: 'verification', title: 'Verification', subtitle: 'Apply for an official server badge', symbol: '✓', can: (c: Capabilities) => c.can_manage_server },
  { section: 'emojis', title: 'Custom Emojis', subtitle: 'Manage this server’s emoji library', symbol: '☺', can: (c: Capabilities) => c.can_manage_server },
  { section: 'bots', title: 'Bots & Integrations', subtitle: 'Manage installed bots and their commands', symbol: '⌘', can: (c: Capabilities) => c.can_manage_server },
  { section: 'audit-log', title: 'Audit Log', subtitle: 'Review recent server changes', symbol: '▥', can: (c: Capabilities) => c.can_manage_server },
];

export default function ServerSettings() {
  const { id: rawID } = useLocalSearchParams<{ id: string }>();
  const id = String(rawID || '');
  const { token, me, bootstrap, refresh } = useApp();
  const server = bootstrap?.servers.find(item => item.id === id);
  const isOwner = server?.owner_id === me?.id;
  const [capabilities, setCapabilities] = useState<Capabilities>({});
  const [nameDraft, setNameDraft] = useState<{ serverID: string; value: string } | null>(null);
  const name = nameDraft?.serverID === id ? nameDraft.value : server?.name || '';
  const notificationLevel = server?.notification_level || 'mentions';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bannerBusy, setBannerBusy] = useState(false);
  const [loadingCapabilities, setLoadingCapabilities] = useState(true);
  const canManage = Boolean(isOwner || capabilities.can_manage_server);
  const canEditBanner = Boolean(isOwner);
  const canSaveName = canManage && name.trim().length >= 2 && name.trim() !== server?.name;
  const visibleManagementItems = useMemo(() => managementItems.filter(item => isOwner || item.can(capabilities)), [capabilities, isOwner]);

  const loadCapabilities = useCallback(async () => {
    if (!token || !id) return;
    setLoadingCapabilities(true);
    try { const result = await api.get<RolesResponse>(`/api/servers/${encodeURIComponent(id)}/roles`, token); setCapabilities(result.capabilities || {}); }
    catch { setCapabilities({}); }
    finally { setLoadingCapabilities(false); }
  }, [id, token]);
  useEffect(() => {
    if (!token || !id) return;
    let active = true;
    api.get<RolesResponse>(`/api/servers/${encodeURIComponent(id)}/roles`, token)
      .then(result => { if (active) setCapabilities(result.capabilities || {}); })
      .catch(() => { if (active) setCapabilities({}); })
      .finally(() => { if (active) setLoadingCapabilities(false); });
    return () => { active = false; };
  }, [id, token]);

  async function saveName() {
    if (!token || !canSaveName || busy) return;
    setBusy(true); setError(null);
    try {
      await api.patch(`/api/servers/${encodeURIComponent(id)}`, { name: name.trim() }, token);
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save the server name.'); }
    finally { setBusy(false); }
  }

  async function setNotifications(level: string) {
    if (!token || busy || level === notificationLevel) return;
    setBusy(true); setError(null);
    try { await api.patch(`/api/servers/${encodeURIComponent(id)}/notifications`, { level }, token); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update server notifications.'); }
    finally { setBusy(false); }
  }

  async function chooseBanner() {
    if (!token || !canEditBanner || bannerBusy) return;
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { setError('Allow photo access to choose a server banner.'); return; }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [3, 1], quality: 0.9 });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      setBannerBusy(true); setError(null);
      await api.uploadRaw(`/api/servers/${encodeURIComponent(id)}/banner`, asset.uri, asset.mimeType || 'image/jpeg', token);
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update the server banner.'); }
    finally { setBannerBusy(false); }
  }

  async function removeBanner() {
    if (!token || !canEditBanner || bannerBusy) return;
    setBannerBusy(true); setError(null);
    try { await api.delete(`/api/servers/${encodeURIComponent(id)}/banner`, token); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not remove the server banner.'); }
    finally { setBannerBusy(false); }
  }

  function leaveServer() {
    if (!token || !server || isOwner) return;
    Alert.alert('Leave server?', `You can rejoin ${server.name} later with a valid invite.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Leave server', style: 'destructive', onPress: () => { setBusy(true); void api.delete(`/api/servers/${encodeURIComponent(id)}/members/@me`, token).then(async () => { await refresh(); router.replace('/(main)/servers'); }).catch(cause => setError(cause instanceof Error ? cause.message : 'Could not leave this server.')).finally(() => setBusy(false)); } },
    ]);
  }

  if (!server) return <ScreenFrame><Header title="Server Settings" onBack/><View style={styles.center}><Text style={styles.title}>Server unavailable</Text><Text style={styles.muted}>This server may have been removed or your membership may have changed.</Text></View></ScreenFrame>;

  return <ScreenFrame>
    <Header title="Server Settings" subtitle={server.name} onBack action={canSaveName ? () => void saveName() : undefined} actionLabel={busy ? 'Saving…' : 'Save'}/>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {error ? <InlineError message={error} retry={() => { setError(null); void loadCapabilities(); }}/>:null}
      <SectionTitle>Server</SectionTitle>
      <Surface contentStyle={styles.group}>
        <Text style={styles.label}>SERVER NAME</Text>
        <TextInput accessibilityLabel="Server name" editable={canManage && !busy} value={name} onChangeText={value => setNameDraft({ serverID: id, value })} maxLength={100} placeholder="Server name" placeholderTextColor={mobileTheme.muted} style={[styles.input, !canManage && styles.inputDisabled]}/>
        <Text style={styles.muted}>{canManage ? 'Choose a name your members will recognize.' : 'Only members with server management permission can rename this server.'}</Text>
        <View style={styles.ownerRow}><Text style={styles.label}>OWNER</Text><Text numberOfLines={1} style={styles.owner}>{isOwner ? 'You' : 'Server owner'}</Text></View>
      </Surface>

      <SectionTitle>Server banner</SectionTitle>
      <Surface contentStyle={styles.group}>
        {server.banner_url ? <OrbyteImage uri={server.banner_url} style={styles.banner} resizeMode="cover"/> : <View style={styles.bannerEmpty}><Text style={styles.bannerSymbol}>▱</Text><Text style={styles.muted}>No server banner</Text></View>}
        {canEditBanner ? <View style={styles.buttonRow}><PrimaryButton title={bannerBusy ? 'Updating…' : server.banner_url ? 'Change banner' : 'Choose banner'} disabled={bannerBusy} onPress={() => void chooseBanner()}/>{server.banner_url ? <PrimaryButton title="Remove" secondary disabled={bannerBusy} onPress={() => void removeBanner()}/>:null}</View> : <Text style={styles.muted}>Only the server owner can change its banner.</Text>}
      </Surface>

      <SectionTitle>Notifications</SectionTitle>
      <Surface contentStyle={styles.group}>
        <Text style={styles.muted}>Choose which server activity appears in your notifications.</Text>
        {notificationOptions.map(([value, title, detail]) => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ selected: notificationLevel === value, disabled: busy }} disabled={busy} onPress={() => void setNotifications(value)} style={styles.optionRow}>
          <View style={[styles.radio, notificationLevel === value && styles.radioSelected]}>{notificationLevel === value ? <View style={styles.radioDot}/>:null}</View>
          <View style={styles.optionCopy}><Text style={styles.optionTitle}>{title}</Text><Text style={styles.muted}>{detail}</Text></View>
        </Pressable>)}
      </Surface>

      <SectionTitle trailing={loadingCapabilities ? 'Checking access…' : undefined}>Community tools</SectionTitle>
      {visibleManagementItems.length ? <Surface contentStyle={styles.toolList}>{visibleManagementItems.map(item => <NativeRow key={item.section} title={item.title} subtitle={item.subtitle} symbol={item.symbol} onPress={() => item.section === 'emojis' ? router.push({ pathname: '/server/[id]/emojis', params: { id } }) : item.section === 'bots' ? router.push({ pathname: '/server/[id]/bots', params: { id } }) : item.section === 'onboarding' ? router.push({ pathname: '/server/[id]/onboarding', params: { id } }) : ['requirements', 'discovery', 'verification'].includes(item.section) ? router.push({ pathname: '/server/[id]/policy', params: { id, policy: item.section } }) : router.push({ pathname: '/server/[id]/[section]', params: { id, section: item.section } })}/>)}</Surface> : <Surface contentStyle={styles.group}><Text style={styles.muted}>Community management tools are available to members with the required server permissions.</Text></Surface>}

      <SectionTitle>Tools</SectionTitle>
      <Surface contentStyle={styles.toolList}>
        <NativeRow title="Server Guide" subtitle="Rules, helpful links, and getting started" symbol="▤" onPress={() => router.push({ pathname: '/server/[id]/guide', params: { id } })}/>
        <NativeRow title="Server Boosts" subtitle="View community boost level and perks" symbol="✦" onPress={() => router.push({ pathname: '/server/[id]/boosts', params: { id } })}/>
      </Surface>

      {!isOwner ? <PrimaryButton title={busy ? 'Please wait…' : 'Leave server'} destructive disabled={busy} onPress={leaveServer}/> : null}
    </ScrollView>
  </ScreenFrame>;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 14, paddingBottom: 100 }, group: { gap: 10, paddingHorizontal: 14, paddingVertical: 13 }, toolList: { paddingVertical: 2 }, label: { color: mobileTheme.muted, fontSize: 10, fontWeight: '800', letterSpacing: 0.9 }, input: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: mobileTheme.border, backgroundColor: mobileTheme.background, color: mobileTheme.text, paddingHorizontal: 12, fontSize: 15 }, inputDisabled: { opacity: 0.72 }, muted: { color: mobileTheme.muted, fontSize: 12, lineHeight: 17 }, ownerRow: { minHeight: 35, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: mobileTheme.border, marginTop: 3, paddingTop: 8 }, owner: { color: mobileTheme.secondary, fontSize: 12, fontWeight: '600' }, banner: { width: '100%', height: 118, borderRadius: 13, backgroundColor: mobileTheme.raised }, bannerEmpty: { width: '100%', height: 100, borderRadius: 13, borderWidth: 1, borderStyle: 'dashed', borderColor: mobileTheme.border, backgroundColor: mobileTheme.background, alignItems: 'center', justifyContent: 'center', gap: 4 }, bannerSymbol: { color: mobileTheme.muted, fontSize: 25 }, buttonRow: { flexDirection: 'row', gap: 9, flexWrap: 'wrap' }, optionRow: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 5 }, optionCopy: { flex: 1, gap: 2 }, optionTitle: { color: mobileTheme.text, fontSize: 14, fontWeight: '600' }, radio: { width: 19, height: 19, borderRadius: 10, borderWidth: 1.5, borderColor: mobileTheme.muted, alignItems: 'center', justifyContent: 'center' }, radioSelected: { borderColor: mobileTheme.accent }, radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: mobileTheme.accent }, center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28, gap: 8 }, title: { color: mobileTheme.text, fontSize: 20, fontWeight: '700' },
});
