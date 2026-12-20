/* eslint-disable react-hooks/set-state-in-effect */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { mobileTheme, Header, InlineError, NativeRow, ScreenFrame, SectionTitle, Surface, EmptyState} from '../../components/AppChrome';
import { Channel, DM, Server, useApp } from '../../core/state/app-context';
import { API_BASE_URL, resolveMediaURL } from '../../core/api/client';
import { OrbyteImage } from '../../components/OrbyteImage';
import { NativeGradient } from '../../components/NativeGradient';
import { MobileIcon } from '../../components/MobileIcon';
import { useMobileLayout } from '../../core/preferences/mobile-layout';

export default function ServersRoute() {
  const { server_id: requestedServerID } = useLocalSearchParams<{ server_id?: string }>();
  const { bootstrap, token, refresh, clearError } = useApp();
  const [selectedID, setSelectedID] = useState<string | null>(null);
  const [channels, setChannels] = useState<Channel[]>(bootstrap?.channels || []);
  const [categories, setCategories] = useState<any[]>(bootstrap?.categories || []);
  const [loading, setLoading] = useState(false); const [loadError, setLoadError] = useState<string | null>(null);
  const bootstrappedServerIDs = useRef(new Set<string>());
  const { width } = useWindowDimensions(); const tablet = width >= 720;
  const horizontalLayout = useMobileLayout() === 'horizontal' && !tablet;
  const servers = useMemo(() => bootstrap?.servers || [], [bootstrap?.servers]);
  const selected = useMemo(() => servers.find(server => server.id === selectedID) || servers[0] || null, [servers, selectedID]);
  useEffect(() => { if (requestedServerID) setSelectedID(requestedServerID); }, [requestedServerID]);
  useEffect(() => { if (!selectedID && servers[0]) setSelectedID(servers[0].id); }, [selectedID, servers]);
  useEffect(() => {
    setChannels(bootstrap?.channels || []); setCategories(bootstrap?.categories || []);
    bootstrappedServerIDs.current = new Set((bootstrap?.channels || []).map(channel => channel.server_id));
  }, [bootstrap]);
  useEffect(() => {
    if (!selected || !token || bootstrappedServerIDs.current.has(selected.id)) return;
    let active = true; setLoading(true); setLoadError(null);
    void (async () => {
      try { const result = await fetchServerChannels(selected.id, token); if (active) { setChannels(prev => [...prev.filter(channel => channel.server_id !== selected.id), ...result.channels]); setCategories(prev => [...prev.filter((category: any) => category.server_id !== selected.id), ...result.categories]); bootstrappedServerIDs.current.add(selected.id); } }
      catch (err) { if (active) setLoadError(err instanceof Error ? err.message : 'Could not load channels.'); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [selected, token]);
  const visibleChannels = useMemo(() => channels.filter(channel => channel.server_id === selected?.id && !['map', 'location'].includes(String((channel as any).channel_kind || channel.type || (channel as any).kind || '').toLowerCase())), [channels, selected?.id]);
  const grouped = useMemo(() => {
    const byCategory = categories.filter(category => category.server_id === selected?.id).map((category: any) => ({ category, items: visibleChannels.filter(channel => channel.category_id === category.id) }));
    const uncategorized = visibleChannels.filter(channel => !channel.category_id || !byCategory.some(group => group.category.id === channel.category_id));
    return [...byCategory, ...(uncategorized.length ? [{ category: { id: 'other', name: 'Other' }, items: uncategorized }] : [])];
  }, [categories, selected?.id, visibleChannels]);
  const serverList = <View style={tablet ? styles.tabletServers : undefined}><SectionTitle trailing={`${servers.length}`}>Your servers</SectionTitle>{servers.length ? <Surface contentStyle={{ paddingVertical: 4 }}>{servers.map((server: Server) => <NativeRow key={server.id} title={server.name} subtitle={server.unread_count ? `${server.unread_count} unread` : `${server.member_count || 0} members`} avatarURL={server.icon_url} avatarShape="squircle" symbol={server.name.slice(0, 1).toUpperCase()} onPress={() => setSelectedID(server.id)} trailing={selected?.id === server.id ? <Text style={styles.selectedMark}>●</Text> : null}/>)}</Surface> : <EmptyState title="No servers yet" detail="Join a community or create a server to get started." symbol="▣"/>}</View>;
  const channelsPanel = <View style={styles.channelPanel}>
    {selected ? <>
      {loadError ? <InlineError message={loadError} retry={() => { clearError(); void refresh(); }}/> : null}
      <ScrollView style={styles.channelScroll} contentContainerStyle={{ paddingBottom: 24 }}>
        <View style={styles.serverHero}>
          {selected.banner_url ? <ServerBannerBackdrop uri={selected.banner_url} /> : <NativeGradient colors={['#272b38', '#080808', '#000000']} startPoint={{x:0,y:0}} endPoint={{x:0,y:1}} />}
          <View style={styles.serverHeader}><Text accessibilityRole="header" numberOfLines={1} style={styles.serverTitle}>{selected.name}</Text><Pressable accessibilityRole="button" accessibilityLabel="Server settings" style={styles.settingsGlass} onPress={() => router.push({ pathname: '/server/[id]/settings', params: { id: selected.id } })}><MobileIcon name="more" size={20} color="#7bddaa"/></Pressable></View>
        </View>
        {loading && visibleChannels.length === 0 ? <Text style={styles.loading}>Loading channels…</Text> : null}
        {grouped.map(group => <View key={group.category.id}><Text style={styles.categoryLabel}>{group.category.name}</Text><Surface style={styles.channelCard} contentStyle={styles.channelGroup}>{group.items.map((channel: Channel) => <ChannelListRow key={channel.id} channel={channel} onPress={() => { const channelKind = String((channel as Channel & { channel_kind?: string }).channel_kind || channel.type || '').toLowerCase(); if (channelKind === 'calendar' || channelKind === 'forum') router.push({ pathname: '/special-channel/[kind]/[id]', params: { kind: channelKind, id: channel.id, title: channel.name } }); else router.push({ pathname: '/conversation/[kind]/[id]', params: { kind: 'channel', id: channel.id, title: channel.name, serverId: selected.id } }); }}/>)}</Surface></View>)}
        {!loading && !loadError && !grouped.length ? <EmptyState title="No channels" detail="This server has no channels you can view." symbol="#"/> : null}
      </ScrollView>
    </> : <><Header title="Servers" action={() => router.push('/dms')} actionLabel="DMs"/><EmptyState title="Choose a server" detail="Select a server to view its channels."/></>}
  </View>;
  return <ScreenFrame padded={false}><View style={styles.layout}>{tablet ? <View style={styles.tabletLayout}>{serverList}{channelsPanel}</View> : <View style={styles.phoneLayout}>
    {!horizontalLayout ? <View style={styles.phoneRail}><Pressable accessibilityRole="button" accessibilityLabel="Direct messages" style={styles.dmButton} onPress={() => router.push('/dms')}><Text style={styles.dmGlyph}>✉</Text></Pressable>{(bootstrap?.dms || []).filter(dm => (dm.unread_count || 0) > 0).slice(0, 4).map(dm => <DMRailIcon key={dm.id} dm={dm} onPress={() => router.push({ pathname: '/conversation/[kind]/[id]', params: { kind: 'dm', id: dm.id, title: dm.display_name || dm.username || 'Messages' } })}/>)}{(bootstrap?.dms || []).some(dm => (dm.unread_count || 0) > 0) ? <View style={styles.railDivider}/> : null}<ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.railList}>{servers.map(server => <ServerRailIcon key={server.id} server={server} selected={selected?.id === server.id} onPress={() => setSelectedID(server.id)}/>)}</ScrollView><Pressable accessibilityRole="button" accessibilityLabel="Create or join a server" style={[styles.dmButton, styles.addButton]} onPress={() => router.push('/server/manage')}><Text style={styles.addGlyph}>＋</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Explore servers" style={styles.exploreButton} onPress={() => router.push('/server/manage')}><Text style={styles.exploreGlyph}>⌕</Text></Pressable></View> : null}
    <View style={[styles.phoneChannels, horizontalLayout && styles.phoneChannelsHorizontal]}>{channelsPanel}{horizontalLayout ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalDock}>
      {servers.map(server => <ServerRailIcon key={server.id} server={server} selected={selected?.id === server.id} onPress={() => setSelectedID(server.id)} />)}
      <Pressable accessibilityRole="button" accessibilityLabel="Create or join a server" style={[styles.serverIcon, styles.addButton]} onPress={() => router.push('/server/manage')}><Text style={styles.addGlyph}>＋</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Explore servers" style={styles.serverIcon} onPress={() => router.push('/server/manage')}><Text style={styles.exploreGlyph}>⌕</Text></Pressable>
    </ScrollView> : null}</View>
  </View>}</View></ScreenFrame>;
}

async function fetchServerChannels(id: string, token: string): Promise<{ channels: Channel[]; categories: any[] }> {
  const response = await fetch(`${API_BASE_URL}/api/servers/${encodeURIComponent(id)}/channels`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Could not load channels (${response.status}).`);
  return { channels: result.channels || [], categories: result.categories || [] };
}

function ChannelListRow({ channel, onPress }: { channel: Channel; onPress: () => void }) {
  const voice = channel.type === 'voice' || channel.type === 'stage';
  const channelKind = String((channel as Channel & { channel_kind?: string }).channel_kind || channel.type || '').toLowerCase();
  return <Pressable accessibilityRole="button" onPress={onPress} style={styles.channelRow}>
    <Text style={[styles.channelSymbol, voice && styles.voiceSymbol]}>{channelKind === 'calendar' ? '▦' : channelKind === 'forum' ? '▤' : voice ? '◖' : '#'}</Text>
    <Text numberOfLines={1} style={[styles.channelName, channel.has_unread && styles.channelUnread]}>{channel.name}</Text>
    <View style={{ flex: 1 }}/>
    {channel.mention_count ? <Text style={styles.mentionBadge}>{channel.mention_count}</Text> : channel.has_unread ? <View style={styles.channelUnreadDot}/> : null}
    <Text style={styles.channelChevron}>›</Text>
  </Pressable>;
}

function ServerRailIcon({ server, selected, onPress }: { server: Server; selected: boolean; onPress: () => void }) {
  const [failed, setFailed] = useState(false);
  const imageURL = resolveMediaURL(server.icon_url);
  useEffect(() => setFailed(false), [imageURL]);
  return <Pressable accessibilityRole="button" accessibilityLabel={server.name} onPress={onPress} style={[styles.serverIcon, selected && styles.serverIconOn]}>
    {imageURL && !failed ? <OrbyteImage uri={imageURL} style={styles.serverImage} onError={() => setFailed(true)}/> : <Text style={styles.serverInitial}>{server.name.slice(0, 1).toUpperCase()}</Text>}
    {server.unread_count ? <View style={styles.unreadDot}/> : null}
  </Pressable>;
}

function DMRailIcon({ dm, onPress }: { dm: DM; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${dm.display_name || dm.username || 'Conversation'}, ${dm.unread_count} unread`} onPress={onPress} style={styles.dmRailIcon}>
    <Text style={styles.dmRailInitial}>{(dm.display_name || dm.username || '?').slice(0, 1).toUpperCase()}</Text>
    <OrbyteImage uri={dm.avatar_url} style={styles.dmRailImage}/>
    <View style={styles.dmUnread}><Text style={styles.dmUnreadText}>{(dm.unread_count || 0) > 99 ? '99+' : dm.unread_count}</Text></View>
  </Pressable>;
}

function ServerBannerBackdrop({ uri }: { uri: string }) {
  return <View pointerEvents="none" style={styles.bannerBackdrop}>
    <OrbyteImage uri={uri} style={StyleSheet.absoluteFill} resizeMode="cover" />
    <NativeGradient colors={['#10000000', '#75000000', '#000000']} startPoint={{ x: 0, y: 0.32 }} endPoint={{ x: 0, y: 1 }} />
  </View>;
}

const styles = StyleSheet.create({ layout: { flex: 1, width: '100%', maxWidth: 1440, alignSelf: 'center' }, tabletLayout: { flex: 1, flexDirection: 'row', padding: 12 }, tabletServers: { width: 258, marginRight: 12 }, phoneLayout: { flex: 1, flexDirection: 'row' }, phoneChannels: { flex: 1, minWidth: 0 }, phoneChannelsHorizontal: { paddingBottom: 64 }, horizontalDock: { minHeight: 52, alignItems: 'center', gap: 10, paddingHorizontal: 5, paddingVertical: 5 }, channelPanel: { flex: 1, minWidth: 0, backgroundColor: '#000' }, serverHero: { height: 165, overflow: 'hidden', position: 'relative' }, bannerBackdrop: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 0 }, serverHeader: { position: 'relative', zIndex: 2, minHeight: 62, paddingHorizontal: 40, justifyContent: 'center', alignItems: 'center' }, channelScroll: { zIndex: 1 }, serverTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center', maxWidth: '100%', color: '#fff', textShadowColor: '#000', textShadowRadius: 6 }, settingsGlass: { position: 'absolute', right: 9, top: 11, width: 40, height: 40, borderRadius: 20, backgroundColor: '#262827d9', alignItems: 'center', justifyContent: 'center' }, settingsGlassContent: { flex: 1 }, settingsDots: { color: '#7d89ff', fontSize: 16, fontWeight: '800', textAlign: 'center', lineHeight: 38 }, phoneRail: { width: 60, backgroundColor: '#202923', alignItems: 'center', paddingTop: 8, paddingBottom: 12, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: mobileTheme.border }, railList: { alignItems: 'center', gap: 9, paddingVertical: 8 }, serverIcon: { width: 43, height: 43, borderRadius: 22, backgroundColor: '#5366e6', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, serverIconOn: { borderColor: mobileTheme.accent, borderWidth: 2 }, serverImage: { width: '100%', height: '100%', borderRadius: 22 }, serverInitial: { color: '#fff', fontWeight: '800', fontSize: 16 }, unreadDot: { position: 'absolute', right: -2, bottom: -2, width: 12, height: 12, borderRadius: 6, backgroundColor: '#f45c66', borderColor: mobileTheme.sidebar, borderWidth: 2 }, dmButton: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#292a34', alignItems: 'center', justifyContent: 'center', marginBottom: 7 }, dmGlyph: { color: mobileTheme.accent, fontWeight: '800', fontSize: 18 }, addButton: { marginTop: 7, backgroundColor: mobileTheme.raised }, addGlyph: { color: mobileTheme.accent, fontSize: 23, lineHeight: 25 }, exploreButton: { width: 42, height: 42, borderRadius: 21, backgroundColor: mobileTheme.surface, alignItems: 'center', justifyContent: 'center', marginTop: 2 }, exploreGlyph: { color: '#97a0ff', fontSize: 26, lineHeight: 29 }, dmRailIcon: { width: 42, height: 42, marginBottom: 7, borderRadius: 14, backgroundColor: mobileTheme.accent, alignItems: 'center', justifyContent: 'center' }, dmRailInitial: { color: '#fff', fontSize: 15, fontWeight: '800' }, dmRailImage: { ...StyleSheet.absoluteFill, borderRadius: 14 }, dmUnread: { position: 'absolute', right: -4, bottom: -4, minWidth: 16, height: 16, borderRadius: 9, paddingHorizontal: 3, backgroundColor: '#e64f5a', borderWidth: 1, borderColor: mobileTheme.sidebar, alignItems: 'center', justifyContent: 'center' }, dmUnreadText: { color: '#fff', fontSize: 8, fontWeight: '800' }, railDivider: { width: 28, height: StyleSheet.hairlineWidth, backgroundColor: mobileTheme.border, marginBottom: 7 }, loading: { color: mobileTheme.muted, padding: 16 }, selectedMark: { color: mobileTheme.accent, marginHorizontal: 8 }, categoryLabel: { color: '#b0b0b6', fontSize: 15, fontWeight: '600', marginHorizontal: 25, marginTop: 16, marginBottom: 8 }, channelCard: { marginHorizontal: 13, marginBottom: 10, borderWidth: 0, borderRadius: 23, backgroundColor: '#1c1c1e' }, channelGroup: { paddingHorizontal: 12, paddingVertical: 2 }, channelRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: mobileTheme.border }, channelSymbol: { width: 22, color: '#858a9b', fontSize: 25, fontWeight: '400', textAlign: 'center' }, voiceSymbol: { fontSize: 20, color: '#8b92ff' }, channelName: { color: '#b5b5bb', fontSize: 15, flexShrink: 1 }, channelUnread: { color: '#fff', fontWeight: '700' }, channelUnreadDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#9ba3ff' }, mentionBadge: { color: '#fff', fontSize: 11, fontWeight: '700', backgroundColor: '#ed5366', borderRadius: 8, overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 2 }, channelChevron: { color: '#646a78', fontSize: 21, marginLeft: 5 } });
