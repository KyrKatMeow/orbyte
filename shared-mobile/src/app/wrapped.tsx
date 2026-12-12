import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { mobileTheme, ScreenFrame} from '../components/AppChrome';
import { OrbyteImage } from '../components/OrbyteImage';
import { api } from '../core/api/client';
import { DM, useApp } from '../core/state/app-context';

type WrappedFriend = { id: string; display_name: string; username: string; avatar_url: string; message_count: number };
type WrappedStats = { year: number; servers_joined: number; servers_created: number; messages_sent: number; days_on_orbyte: number; months_on_orbyte: number; best_friends: WrappedFriend[]; most_active_server: { id: string; name: string; message_count: number } | null };

export default function Wrapped2026Route() {
  const { token, bootstrap } = useApp();
  const [stats, setStats] = useState<WrappedStats | null>(null);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState(false);
  const [shareStatus, setShareStatus] = useState('');
  const [busyDM, setBusyDM] = useState('');
  const fade = useMemo(() => new Animated.Value(0), []);
  const slide = useMemo(() => new Animated.Value(18), []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    api.get<WrappedStats>('/api/wrapped/2026', token).then(value => {
      if (!active) return;
      setStats(value);
      Animated.parallel([
        Animated.timing(fade, { toValue: 1, duration: 520, useNativeDriver: true }),
        Animated.spring(slide, { toValue: 0, speed: 14, bounciness: 5, useNativeDriver: true }),
      ]).start();
    }).catch(e => { if (active) setError(e instanceof Error ? e.message : 'Could not load your Wrapped.'); });
    return () => { active = false; };
  }, [token, fade, slide]);

  const shareText = useMemo(() => {
    if (!stats) return 'My Orbyte Wrapped 2026 ✨';
    const friend = stats.best_friends[0];
    return `✨ My Orbyte Wrapped 2026 ✨\n${stats.messages_sent.toLocaleString()} messages · ${stats.servers_joined} servers joined · ${stats.servers_created} created${friend ? `\nMy best friend was ${friend.display_name} (${friend.message_count.toLocaleString()} messages together)` : ''}\nI’ve been on Orbyte for ${stats.days_on_orbyte.toLocaleString()} days.`;
  }, [stats]);

  async function shareToDM(dm: DM) {
    if (!token) return;
    setBusyDM(dm.id); setShareStatus('');
    try {
      await api.post('/api/wrapped/2026/share', { kind: 'dm', target_id: dm.id }, token);
      setShareStatus(`Shared with ${dm.display_name || dm.username || 'your friend'} ✨`);
    } catch (e) { setShareStatus(e instanceof Error ? e.message : 'Could not share to that chat.'); }
    finally { setBusyDM(''); }
  }

  return <ScreenFrame>
    <View style={styles.backdrop}><View style={styles.orbPink}/><View style={styles.orbBlue}/><View style={styles.orbGold}/></View>
    <View style={styles.top}><Text style={styles.brand}>ORBYTE · 2026</Text><Pressable accessibilityRole="button" accessibilityLabel="Close Wrapped" style={styles.close} onPress={() => router.back()}><Text style={styles.closeText}>×</Text></Pressable></View>
    {!stats && !error ? <View style={styles.loading}><ActivityIndicator color="#ff67b7" size="large"/><Text style={styles.muted}>Gathering your year… ✦</Text></View> : null}
    {error ? <View style={styles.loading}><Text style={styles.title}>Your year is still here.</Text><Text style={styles.muted}>{error}</Text><Pressable style={styles.button} onPress={() => router.back()}><Text style={styles.buttonText}>Close</Text></Pressable></View> : null}
    {stats ? <Animated.ScrollView style={{ opacity: fade, transform: [{ translateY: slide }] }} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={styles.eyebrow}>YOUR YEAR, IN ORBYTE</Text>
      <Text style={styles.title}>Look back at{ '\n' }your 2026.</Text>
      <Text style={styles.intro}>A year of conversations, new places, and people who made it yours.</Text>
      <View style={styles.grid}>
        <Stat label="MESSAGES SENT" value={stats.messages_sent.toLocaleString()} detail="Every chat added up." tint="#f24a9a"/>
        <Stat label="SERVERS JOINED" value={String(stats.servers_joined)} detail="New corners of Orbyte." tint="#4ac8ef"/>
        <Stat label="SERVERS CREATED" value={String(stats.servers_created)} detail="Worlds you started." tint="#ffd260"/>
        <Stat label="DAYS ON ORBYTE" value={stats.days_on_orbyte.toLocaleString()} detail={`About ${stats.months_on_orbyte} months.`} tint="#ad81ff"/>
      </View>
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>YOUR BEST FRIENDS</Text>
        {stats.best_friends.length ? stats.best_friends.map((friend, index) => <View key={friend.id} style={styles.friend}><Text style={[styles.rank, index === 0 && { color: '#ffd260' }]}>{index + 1}</Text><View style={styles.avatar}><OrbyteImage uri={friend.avatar_url} style={StyleSheet.absoluteFill}/></View><Text numberOfLines={1} style={styles.friendName}>{friend.display_name}</Text><Text style={styles.friendCount}>{friend.message_count.toLocaleString()}</Text></View>) : <Text style={styles.muted}>You spent this year meeting new people. Your leaderboard is warming up.</Text>}
        {stats.best_friends[0] ? <Text style={styles.bestFriend}>Your best friend was {stats.best_friends[0].display_name} 💜</Text> : null}
      </View>
      {stats.most_active_server ? <View style={styles.feature}><View style={styles.flex}><Text style={styles.panelTitle}>YOUR BUSIEST SERVER</Text><Text style={styles.featureTitle}>{stats.most_active_server.name}</Text><Text style={styles.muted}>{stats.most_active_server.message_count.toLocaleString()} messages there</Text></View><Text style={styles.star}>✦</Text></View> : null}
      <Pressable accessibilityRole="button" style={styles.button} onPress={() => setSharing(value => !value)}><Text style={styles.buttonText}>{sharing ? 'Choose a chat below' : 'Share in an Orbyte chat'}</Text></Pressable>
      {sharing ? <View style={styles.panel}><Text style={styles.panelTitle}>SEND YOUR RECAP</Text>{(bootstrap?.dms || []).filter(dm => !dm.is_saved_messages).slice(0, 12).map(dm => <Pressable key={dm.id} disabled={Boolean(busyDM)} style={styles.dmRow} onPress={() => void shareToDM(dm)}><View style={styles.avatar}><OrbyteImage uri={dm.avatar_url} style={StyleSheet.absoluteFill}/></View><Text style={styles.friendName}>{dm.display_name || dm.username || 'Direct message'}</Text><Text style={styles.friendCount}>{busyDM === dm.id ? 'Sending…' : 'Share ›'}</Text></Pressable>)}{!bootstrap?.dms?.length ? <Text style={styles.muted}>Start a direct message before sharing your recap.</Text> : null}{shareStatus ? <Text style={styles.shareStatus}>{shareStatus}</Text> : null}</View> : null}
      <Pressable style={styles.copyButton} onPress={async () => { try { const Clipboard = await import('expo-clipboard'); await Clipboard.setStringAsync(shareText); setShareStatus('Your recap is copied and ready to share ✨'); } catch { setShareStatus(shareText); } }}><Text style={styles.copyText}>Copy a shareable recap</Text></Pressable>
      <Text style={styles.footer}>Your stats are private until you choose to share them.</Text>
    </Animated.ScrollView> : null}
  </ScreenFrame>;
}

function Stat({ label, value, detail, tint }: { label: string; value: string; detail: string; tint: string }) {
  return <View style={styles.stat}><Text style={styles.statLabel}>{label}</Text><Text style={[styles.statValue,{color:tint}]}>{value}</Text><Text style={styles.statDetail}>{detail}</Text></View>;
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: '#111122', overflow: 'hidden' },
  orbPink: { position: 'absolute', width: 310, height: 310, borderRadius: 170, backgroundColor: '#922a72', opacity: 0.36, top: -170, left: -110 },
  orbBlue: { position: 'absolute', width: 260, height: 260, borderRadius: 140, backgroundColor: '#165c87', opacity: 0.32, top: -130, right: -100 },
  orbGold: { position: 'absolute', width: 190, height: 190, borderRadius: 100, backgroundColor: '#824025', opacity: 0.18, bottom: 100, left: -120 },
  top: { zIndex: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, paddingTop: 8, paddingBottom: 5 },
  brand: { color: '#fff', fontSize: 11, fontWeight: '900', letterSpacing: 2.2 },
  close: { width: 40, height: 40, borderRadius: 22, backgroundColor: mobileTheme.border, alignItems: 'center', justifyContent: 'center' },
  closeText: { color: '#fff', fontSize: 26, lineHeight: 29 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 25 },
  content: { paddingHorizontal: 18, paddingTop: 23, paddingBottom: 40, gap: 16 },
  eyebrow: { color: '#66daf2', fontSize: 11, fontWeight: '900', letterSpacing: 2 },
  title: { color: '#fff', fontSize: 48, lineHeight: 50, fontWeight: '900', letterSpacing: -2.3 },
  intro: { color: '#e1ddf0', fontSize: 16, lineHeight: 23, maxWidth: 430 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { flexBasis: '48%', flexGrow: 1, minHeight: 116, padding: 15, borderRadius: 20, backgroundColor: mobileTheme.border, borderWidth: 1, borderColor: '#ffffff19' },
  statLabel: { color: '#c2bfd4', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  statValue: { marginTop: 12, fontSize: 35, fontWeight: '900', letterSpacing: -1.4 },
  statDetail: { marginTop: 6, color: '#b4b1c5', fontSize: 11 },
  panel: { padding: 17, borderRadius: 20, backgroundColor: '#ffffff10', borderWidth: 1, borderColor: '#ffffff16', gap: 7 },
  panelTitle: { color: '#c4c1d8', fontSize: 10, fontWeight: '900', letterSpacing: 1.5, marginBottom: 4 },
  friend: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: mobileTheme.border },
  rank: { width: 22, color: '#aaa8bd', fontWeight: '900' },
  avatar: { width: 38, height: 38, borderRadius: 22, overflow: 'hidden', backgroundColor: '#5958bc' },
  friendName: { flex: 1, minWidth: 0, color: '#fff', fontSize: 14, fontWeight: '800' },
  friendCount: { color: '#c5c1da', fontSize: 11, fontWeight: '700' },
  bestFriend: { color: '#ff76bd', fontSize: 15, fontWeight: '800', paddingTop: 7 },
  feature: { flexDirection: 'row', alignItems: 'center', padding: 17, borderRadius: 20, backgroundColor: '#343064' },
  featureTitle: { marginTop: 4, color: '#fff', fontSize: 18, fontWeight: '900' },
  star: { color: '#69daf0', fontSize: 30, marginLeft: 10 },
  button: { marginTop: 1, paddingVertical: 15, borderRadius: 16, backgroundColor: '#9a4bfa', alignItems: 'center' },
  buttonText: { color: '#fff', fontSize: 14, fontWeight: '900' },
  copyButton: { paddingVertical: 14, borderRadius: 15, backgroundColor: '#ffffff15', alignItems: 'center' },
  copyText: { color: '#f4efff', fontSize: 13, fontWeight: '800' },
  dmRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  muted: { color: '#bbb8cc', fontSize: 13, lineHeight: 19 },
  shareStatus: { color: '#74e0c2', fontSize: 12, paddingTop: 6 },
  footer: { color: '#88869a', fontSize: 11, textAlign: 'center', paddingTop: 1 },
  flex: { flex: 1 },
});
