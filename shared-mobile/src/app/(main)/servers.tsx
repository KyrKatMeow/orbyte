/* eslint-disable react-hooks/set-state-in-effect */
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Header, InlineError, NativeRow, ScreenFrame, SectionTitle, Surface, EmptyState } from '../../components/AppChrome';
import { Channel, Server, useApp } from '../../core/state/app-context';
import { API_BASE_URL, resolveMediaURL } from '../../core/api/client';
import { OrbyteImage } from '../../components/OrbyteImage';
import { NativeGradient } from '../../components/NativeGradient';
import { GlassSurface } from '../../components/GlassSurface';

export default function ServersRoute() {
  const { bootstrap, token, refresh, clearError } = useApp();
  const [selectedID, setSelectedID] = useState<string | null>(null);
  const [channels, setChannels] = useState<Channel[]>(bootstrap?.channels || []);
  const [categories, setCategories] = useState<any[]>(bootstrap?.categories || []);
  const [loading, setLoading] = useState(false); const [loadError, setLoadError] = useState<string | null>(null);
  const bootstrappedServerIDs = useRef(new Set<string>());
  const { width } = useWindowDimensions(); const tablet = width >= 720;
  const servers = useMemo(() => bootstrap?.servers || [], [bootstrap?.servers]);
  const selected = useMemo(() => servers.find(server => server.id === selectedID) || servers[0] || null, [servers, selectedID]);
  useEffect(() => { if (!selectedID && servers[0]) setSelectedID(servers[0].id); }, [selectedID, servers]);
  useEffect(() => { setChannels(bootstrap?.channels || []); setCategories(bootstrap?.categories || []); bootstrappedServerIDs.current = new Set((bootstrap?.servers || []).map(server => server.id)); }, [bootstrap]);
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
  const serverList = <View style={tablet ? styles.tabletServers : undefined}><SectionTitle trailing={`${servers.length}`}>Your servers</SectionTitle>{servers.length ? <Surface contentStyle={{ paddingVertical: 4 }}>{servers.map((server: Server) => <NativeRow key={server.id} title={server.name} subtitle={server.unread_count ? `${server.unread_count} unread` : `${server.member_count || 0} members`} avatarURL={server.icon_url} symbol={server.name.slice(0, 1).toUpperCase()} onPress={() => setSelectedID(server.id)} trailing={selected?.id === server.id ? <Text style={styles.selectedMark}>●</Text> : null}/>)}</Surface> : <EmptyState title="No servers yet" detail="Join a community or create a server to get started." symbol="▣"/>}</View>;
  const channelsPanel = <View style={styles.channelPanel}>
    {selected ? <>{selected.banner_url ? <ServerBannerBackdrop uri={selected.banner_url} /> : null}<View style={styles.serverHeader}><Text numberOfLines={1} style={styles.serverTitle}>{selected.name}</Text><GlassSurface style={styles.settingsGlass} contentStyle={styles.settingsGlassContent} interactive><Pressable accessibilityRole="button" accessibilityLabel="Server settings" onPress={() => router.push({ pathname: '/server/[id]/settings', params: { id: selected.id } })}><Text style={styles.settingsDots}>•••</Text></Pressable></GlassSurface></View>
      {loadError ? <InlineError message={loadError} retry={() => { clearError(); refresh(); }}/>: null}
      <ScrollView style={styles.channelScroll} contentContainerStyle={{ paddingTop: 55, paddingBottom: 112 }}>
        {loading && visibleChannels.length === 0 ? <Text style={styles.loading}>Loading channels…</Text> : null}
        {grouped.map(group => <View key={group.category.id}><SectionTitle>{group.category.name}</SectionTitle><Surface contentStyle={styles.channelGroup}>{group.items.map((channel: Channel) => <ChannelListRow key={channel.id} channel={channel} onPress={() => router.push({ pathname: '/conversation/[kind]/[id]', params: { kind: 'channel', id: channel.id, title: channel.name, serverId: selected.id } })}/>)}</Surface></View>)}
        {!loading && !loadError && !grouped.length ? <EmptyState title="No channels" detail="This server has no channels you can view." symbol="#"/> : null}
      </ScrollView>
    </> : <><Header title="Servers" action={() => router.push('/dms')} actionLabel="DMs"/><EmptyState title="Choose a server" detail="Select a server to view its channels."/></>}
  </View>;
  return <ScreenFrame padded={false}><View style={styles.layout}>{tablet ? <View style={styles.tabletLayout}>{serverList}{channelsPanel}</View> : <View style={styles.phoneLayout}><View style={styles.phoneRail}><Pressable style={styles.dmButton} onPress={() => router.push('/dms')}><Text style={styles.dmGlyph}>•••</Text></Pressable><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.railList}>{servers.map(server => <ServerRailIcon key={server.id} server={server} selected={selected?.id === server.id} onPress={() => setSelectedID(server.id)}/>)}</ScrollView><Pressable style={styles.dmButton} onPress={() => router.push('/dms')}><Text style={styles.addGlyph}>＋</Text></Pressable></View><View style={styles.phoneChannels}>{channelsPanel}</View></View>}</View></ScreenFrame>;
}

async function fetchServerChannels(id: string, token: string): Promise<{ channels: Channel[]; categories: any[] }> {
  const response = await fetch(`${API_BASE_URL}/api/servers/${encodeURIComponent(id)}/channels`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Could not load channels (${response.status}).`);
  return { channels: result.channels || [], categories: result.categories || [] };
}

function ChannelListRow({ channel, onPress }: { channel: Channel; onPress: () => void }) {
  const voice = channel.type === 'voice' || channel.type === 'stage';
  return <Pressable accessibilityRole="button" onPress={onPress} style={styles.channelRow}>
    <Text style={[styles.channelSymbol, voice && styles.voiceSymbol]}>{voice ? '◖' : '#'}</Text>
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

function ServerBannerBackdrop({ uri }: { uri: string }) {
  return <View pointerEvents="none" style={styles.bannerBackdrop}>
    <OrbyteImage uri={uri} style={StyleSheet.absoluteFill} resizeMode="cover" />
    <NativeGradient colors={['#00111116', '#70111116', '#FF111116']} startPoint={{ x: 0, y: 0.32 }} endPoint={{ x: 0, y: 1 }} />
  </View>;
}

const styles = StyleSheet.create({ layout: { flex: 1, width: '100%', maxWidth: 1200, alignSelf: 'center' }, tabletLayout: { flex: 1, flexDirection: 'row', padding: 18 }, tabletServers: { width: 290, marginRight: 18 }, phoneLayout: { flex: 1, flexDirection: 'row' }, phoneChannels: { flex: 1, paddingHorizontal: 14 }, channelPanel: { flex: 1, position: 'relative' }, bannerBackdrop: { position: 'absolute', left: 0, right: -14, top: -54, height: 190, zIndex: 0 }, serverHeader: { position: 'relative', zIndex: 2, minHeight: 56, justifyContent: 'center', alignItems: 'center' }, channelScroll: { zIndex: 1 }, serverTitle: { color: '#fff', fontSize: 16, fontWeight: '700', textAlign: 'center', maxWidth: '75%' }, settingsGlass: { position: 'absolute', right: 0, top: 8, width: 38, height: 38, borderRadius: 19 }, settingsGlassContent: { flex: 1 }, settingsDots: { color: '#5865F2', fontSize: 16, fontWeight: '800', textAlign: 'center', lineHeight: 38 }, phoneRail: { width: 60, backgroundColor: '#17171b', alignItems: 'center', paddingTop: 8, paddingBottom: 84 }, railList: { alignItems: 'center', gap: 9, paddingVertical: 8 }, serverIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#33333a', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, serverIconOn: { borderRadius: 14, borderColor: '#5865f2', borderWidth: 2 }, serverImage: { width: '100%', height: '100%', borderRadius: 21 }, serverInitial: { color: '#fff', fontWeight: '800', fontSize: 16 }, unreadDot: { position: 'absolute', right: -2, bottom: -2, width: 12, height: 12, borderRadius: 6, backgroundColor: '#f45c66', borderColor: '#17171b', borderWidth: 2 }, dmButton: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#24242a', alignItems: 'center', justifyContent: 'center', marginBottom: 6 }, dmGlyph: { color: '#8390ff', fontWeight: '800', fontSize: 17 }, addGlyph: { color: '#b0b0b8', fontSize: 23, lineHeight: 25 }, loading: { color: '#a0a0aa', padding: 16 }, selectedMark: { color: '#8b95ff', marginHorizontal: 8 }, channelGroup: { paddingHorizontal: 15, paddingVertical: 3 }, channelRow: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(130,130,140,0.16)' }, channelSymbol: { width: 22, color: '#85858f', fontSize: 25, fontWeight: '400', textAlign: 'center' }, voiceSymbol: { fontSize: 20, color: '#8b92ff' }, channelName: { color: '#dedee3', fontSize: 15 }, channelUnread: { color: '#fff', fontWeight: '700' }, channelUnreadDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#9ba3ff' }, mentionBadge: { color: '#fff', fontSize: 11, fontWeight: '700', backgroundColor: '#ed5366', borderRadius: 8, overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 2 }, channelChevron: { color: '#64646e', fontSize: 21, marginLeft: 5 } });
