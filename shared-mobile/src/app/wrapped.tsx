import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Animated, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { mobileTheme, ScreenFrame} from '../components/AppChrome';
import { OrbyteImage } from '../components/OrbyteImage';
import { api } from '../core/api/client';
import { DM, useApp } from '../core/state/app-context';

type WrappedFriend = { id: string; display_name: string; username: string; avatar_url: string; message_count: number };
type WrappedStats = { year: number; servers_joined: number; servers_created: number; messages_sent: number; days_on_orbyte: number; months_on_orbyte: number; best_friends: WrappedFriend[]; most_active_server: { id: string; name: string; message_count: number } | null };
type Wrapped2027Claim = { claimed: boolean; slot: number | null; claimed_count: number; limit: number; remaining: number };
type ArchiveMonth = { month: string; available: boolean; deployed_at?: string; deployment_id?: string; web_url?: string; mobile_url?: string };
const archiveMonths: ArchiveMonth[] = [
  { month: '2026-07', available: true, deployed_at: '2026-07-31T18:03:24.346Z', deployment_id: '9bbb650d-631d-4314-854b-5605b2ae366c', web_url: 'https://9bbb650d.orbytechat.pages.dev/', mobile_url: 'https://9bbb650d.orbytechat.pages.dev/mobile.html' },
  { month: '2026-08', available: true, deployed_at: '2026-08-31T19:11:42.388Z', deployment_id: '0a3c6c27-3fc5-42cf-8b52-434fbcf3bd45', web_url: 'https://0a3c6c27.orbytechat.pages.dev/', mobile_url: 'https://0a3c6c27.orbytechat.pages.dev/mobile.html' },
  { month: '2026-09', available: true, deployed_at: '2026-09-29T18:50:27.718Z', deployment_id: '1eecc880-6144-4f9f-96d0-3f52966f6056', web_url: 'https://1eecc880.orbytechat.pages.dev/', mobile_url: 'https://1eecc880.orbytechat.pages.dev/mobile.html' },
  { month: '2026-10', available: true, deployed_at: '2026-10-31T10:36:21.209Z', deployment_id: 'e51c9efb-c072-4c7f-9c17-0357a90ee83b', web_url: 'https://e51c9efb.orbytechat.pages.dev/', mobile_url: 'https://e51c9efb.orbytechat.pages.dev/mobile.html' },
  { month: '2026-11', available: true, deployed_at: '2026-11-30T20:42:59.630Z', deployment_id: 'aa82019c-9c71-4d39-b97f-276905ba571b', web_url: 'https://aa82019c.orbytechat.pages.dev/', mobile_url: 'https://aa82019c.orbytechat.pages.dev/mobile.html' },
  { month: '2026-12', available: true, deployed_at: '2026-12-20T08:56:57.427Z', deployment_id: '0274567f-4e5d-42a3-bcec-6e4372715e14', web_url: 'https://0274567f.orbytechat.pages.dev/', mobile_url: 'https://0274567f.orbytechat.pages.dev/mobile.html' },
];
const archiveMonthName = (value: string) => new Date(`${value}-01T12:00:00Z`).toLocaleDateString(undefined, { month: 'long', timeZone: 'UTC' });

export default function Wrapped2026Route() {
  const { token, bootstrap } = useApp();
  const [stats, setStats] = useState<WrappedStats | null>(null);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState(false);
  const [shareStatus, setShareStatus] = useState('');
  const [busyDM, setBusyDM] = useState('');
  const [selectedArchiveMonth, setSelectedArchiveMonth] = useState('2026-12');
  const [claim, setClaim] = useState<Wrapped2027Claim | null>(null);
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimError, setClaimError] = useState('');
  const fade = useMemo(() => new Animated.Value(0), []);
  const slide = useMemo(() => new Animated.Value(18), []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    Promise.allSettled([api.get<WrappedStats>('/api/wrapped/2026', token), api.get<Wrapped2027Claim>('/api/wrapped/2027/claim', token)]).then(results => {
      if (!active) return;
      if (results[0].status === 'fulfilled') setStats(results[0].value);
      else setError(results[0].reason instanceof Error ? results[0].reason.message : 'Could not load your Wrapped.');
      if (results[1].status === 'fulfilled') setClaim(results[1].value);
      Animated.parallel([
        Animated.timing(fade, { toValue: 1, duration: 520, useNativeDriver: true }),
        Animated.spring(slide, { toValue: 0, speed: 14, bounciness: 5, useNativeDriver: true }),
      ]).start();
    });
    return () => { active = false; };
  }, [token, fade, slide]);

  const shareText = useMemo(() => {
    if (!stats) return 'My Orbyte Wrapped 2026 ✨';
    const friend = stats.best_friends[0];
    return `✨ My Orbyte Wrapped 2026 ✨\n${stats.messages_sent.toLocaleString()} messages · ${stats.servers_joined} servers joined · ${stats.servers_created} created${friend ? `\nMy best friend was ${friend.display_name} (${friend.message_count.toLocaleString()} messages together)` : ''}\nI’ve been on Orbyte for ${stats.days_on_orbyte.toLocaleString()} days.`;
  }, [stats]);
  const selectedArchive = archiveMonths.find(item => item.month === selectedArchiveMonth) || archiveMonths[archiveMonths.length - 1];

  async function shareToDM(dm: DM) {
    if (!token) return;
    setBusyDM(dm.id); setShareStatus('');
    try {
      await api.post('/api/wrapped/2026/share', { kind: 'dm', target_id: dm.id }, token);
      setShareStatus(`Shared with ${dm.display_name || dm.username || 'your friend'} ✨`);
    } catch (e) { setShareStatus(e instanceof Error ? e.message : 'Could not share to that chat.'); }
    finally { setBusyDM(''); }
  }

  async function claim2027Set() {
    if (!token || claimBusy || claim?.claimed || claim?.remaining === 0) return;
    setClaimBusy(true); setClaimError('');
    try { setClaim(await api.post<Wrapped2027Claim>('/api/wrapped/2027/claim', {}, token)); }
    catch (e) {
      setClaimError(e instanceof Error ? e.message : 'Could not claim the 2027 set.');
      try { setClaim(await api.get<Wrapped2027Claim>('/api/wrapped/2027/claim', token)); } catch { /* Keep the retry message visible. */ }
    } finally { setClaimBusy(false); }
  }

  return <ScreenFrame>
    <View style={styles.backdrop}><View style={styles.orbPink}/><View style={styles.orbBlue}/><View style={styles.orbGold}/></View>
    <View style={styles.top}><Text style={styles.brand}>ORBYTE · 2026</Text><Pressable accessibilityRole="button" accessibilityLabel="Close Wrapped" style={styles.close} onPress={() => router.back()}><Text style={styles.closeText}>×</Text></Pressable></View>
    <View style={styles.rewardCard}><Text style={styles.rewardEyebrow}>A LITTLE NEW YEAR GIFT</Text><Text style={styles.rewardTitle}>Step into 2027</Text><Text style={styles.rewardCopy}>Choose the 2027 theme in Appearance, then claim the free Starlight avatar frame and First Light nameplate. The set is limited to the first 100 people.</Text><View style={styles.rewardPreview}><OrbyteImage uri="/assets/cosmetics/wrapped-2027-frame.svg" style={styles.rewardFrame}/><OrbyteImage uri="/assets/cosmetics/wrapped-2027-nameplate.svg" style={styles.rewardNameplate}/></View>{claim?.claimed ? <Text style={styles.rewardClaimed}>Claimed · spot {claim.slot} of 100 · both cosmetics equipped</Text> : <Pressable accessibilityRole="button" disabled={!claim || claimBusy || claim.remaining===0} style={[styles.rewardButton,(!claim||claimBusy||claim.remaining===0)&&styles.rewardButtonDisabled]} onPress={() => void claim2027Set()}><Text style={styles.rewardButtonText}>{claimBusy?'Claiming…':claim?.remaining===0?'All 100 claimed':claim?`Claim free set · ${claim.remaining} left`:'Checking availability…'}</Text></Pressable>}{claimError ? <Text style={styles.shareStatus}>{claimError}</Text> : null}</View>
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
      <View style={styles.archiveSection}>
        <Text style={styles.archiveEyebrow}>THE YEAR, BUILD BY BUILD</Text>
        <Text style={styles.archiveTitle}>2026 has been a long year…</Text>
        <Text style={styles.archiveIntro}>Open an original Orbyte client from each month saved in Cloudflare.</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.archiveRail} accessibilityLabel="2026 monthly build timeline">
          {archiveMonths.map(item => <Pressable key={item.month} accessibilityRole="button" accessibilityLabel={`${archiveMonthName(item.month)} 2026${item.available ? ' build available' : ' build unavailable'}`} accessibilityState={{ selected: selectedArchiveMonth === item.month }} onPress={() => setSelectedArchiveMonth(item.month)} style={[styles.archiveMonth, selectedArchiveMonth === item.month && styles.archiveMonthSelected, !item.available && styles.archiveMonthMissing]}><View style={[styles.archiveDot, selectedArchiveMonth === item.month && styles.archiveDotSelected, !item.available && styles.archiveDotMissing]}/><Text style={[styles.archiveMonthText, selectedArchiveMonth === item.month && styles.archiveMonthTextSelected]}>{archiveMonthName(item.month).slice(0, 3)}</Text></Pressable>)}
        </ScrollView>
        <View style={styles.archiveCard}>
          <View style={styles.archiveCardHead}><View style={[styles.archiveDot, selectedArchive.available && styles.archiveDotAvailable]}/><Text style={styles.archiveCardMeta}>{String(Number(selectedArchiveMonth.slice(5))).padStart(2, '0')} / 12 · 2026</Text></View>
          <Text style={styles.archiveCardTitle}>{archiveMonthName(selectedArchiveMonth)}</Text>
          {selectedArchive.available ? <>
            <Text style={styles.archiveCardCopy}>Saved {new Date(selectedArchive.deployed_at!).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}. This opens the original client without changing its interface.</Text>
            <View style={styles.archiveActions}><Pressable accessibilityRole="link" onPress={() => void Linking.openURL(selectedArchive.web_url!).catch(() => setError('Could not open the archived web build.'))} style={styles.archivePrimary}><Text style={styles.archivePrimaryText}>Open web build</Text></Pressable><Pressable accessibilityRole="link" onPress={() => void Linking.openURL(selectedArchive.mobile_url!).catch(() => setError('Could not open the archived mobile build.'))} style={styles.archiveSecondary}><Text style={styles.archiveSecondaryText}>Open mobile build</Text></Pressable></View>
            <Text style={styles.archiveFootnote}>Cloudflare deployment {selectedArchive.deployment_id?.slice(0, 8)}</Text>
          </> : <Text style={styles.archiveCardCopy}>No Orbyte deployment was saved in Cloudflare for this month.</Text>}
        </View>
        <Text style={styles.archiveNote}>Original builds open from their saved Cloudflare deployments.</Text>
      </View>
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
  rewardCard: { marginHorizontal: 16, marginTop: 10, padding: 16, borderRadius: 19, backgroundColor: '#22294a', borderWidth: 1, borderColor: '#9b9aff55', gap: 8 },
  rewardEyebrow: { color: '#c5c0ff', fontSize: 10, fontWeight: '900', letterSpacing: 1.6 },
  rewardTitle: { color: '#fff', fontSize: 24, lineHeight: 29, fontWeight: '800', letterSpacing: -0.5 },
  rewardCopy: { color: '#d1d1e4', fontSize: 12, lineHeight: 18 },
  rewardPreview: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  rewardFrame: { width: 58, height: 58 },
  rewardNameplate: { flex: 1, height: 52, borderRadius: 10 },
  rewardButton: { minHeight: 44, paddingHorizontal: 12, borderRadius: 13, backgroundColor: '#7475ef', alignItems: 'center', justifyContent: 'center' },
  rewardButtonDisabled: { opacity: 0.62 },
  rewardButtonText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  rewardClaimed: { color: '#84e1bd', fontSize: 12, fontWeight: '700' },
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
  archiveSection: { marginTop: 12, padding: 16, borderRadius: 18, backgroundColor: '#22252b', borderWidth: StyleSheet.hairlineWidth, borderColor: '#ffffff20', gap: 9 },
  archiveEyebrow: { color: '#aeb4c0', fontSize: 10, fontWeight: '700', letterSpacing: 0.6 },
  archiveTitle: { color: '#f4f5f7', fontSize: 25, lineHeight: 30, fontWeight: '600', letterSpacing: -0.5 },
  archiveIntro: { color: '#b8bdc7', fontSize: 13, lineHeight: 19 },
  archiveRail: { gap: 7, paddingVertical: 6 },
  archiveMonth: { minWidth: 76, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, paddingVertical: 9, borderRadius: 10, backgroundColor: '#2b2f36', borderWidth: StyleSheet.hairlineWidth, borderColor: '#ffffff18' },
  archiveMonthSelected: { backgroundColor: '#29314a', borderColor: '#7185ff99' },
  archiveMonthMissing: { opacity: 0.62 },
  archiveDot: { width: 9, height: 9, borderRadius: 5, borderWidth: 1, borderColor: '#9198a4' },
  archiveDotSelected: { borderWidth: 3, borderColor: '#7185ff', backgroundColor: '#fff' },
  archiveDotMissing: { backgroundColor: 'transparent' },
  archiveDotAvailable: { borderWidth: 0, backgroundColor: '#65bd91' },
  archiveMonthText: { color: '#c0c5ce', fontSize: 12, fontWeight: '600' },
  archiveMonthTextSelected: { color: '#fff' },
  archiveCard: { padding: 15, borderRadius: 13, backgroundColor: '#191b20', borderWidth: StyleSheet.hairlineWidth, borderColor: '#ffffff16' },
  archiveCardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  archiveCardMeta: { color: '#8e95a0', fontSize: 11 },
  archiveCardTitle: { marginTop: 8, color: '#f4f5f7', fontSize: 21, fontWeight: '600', letterSpacing: -0.3 },
  archiveCardCopy: { marginTop: 6, color: '#b6bbc5', fontSize: 12, lineHeight: 18 },
  archiveActions: { flexDirection: 'row', gap: 8, marginTop: 15 },
  archivePrimary: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 9, borderRadius: 10, backgroundColor: '#e8ebf3' },
  archivePrimaryText: { color: '#17191e', fontSize: 12, fontWeight: '700' },
  archiveSecondary: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 9, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: '#ffffff28', backgroundColor: '#292d34' },
  archiveSecondaryText: { color: '#e1e4e9', fontSize: 12, fontWeight: '600' },
  archiveFootnote: { marginTop: 10, color: '#858b95', fontSize: 10 },
  archiveNote: { color: '#818792', fontSize: 10, lineHeight: 15 },
  flex: { flex: 1 },
});
