import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { ActivityIndicator, Image, Linking, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Header, InlineError, PrimaryButton, ScreenFrame, Surface, mobileTheme } from '../components/AppChrome';
import { api } from '../core/api/client';
import { useApp } from '../core/state/app-context';

type Quest = { id: string; title: string; description: string; place_id: string; game_name?: string; icon_url?: string | null; banner_url?: string | null; target_seconds: number; reward_type?: string; reward_key?: string; entry_id?: string | null; progress: number; verified: boolean | number; reward_status?: string | null; roblox_username?: string | null; enabled: boolean | number };
type Action = { quest: Quest; mode: 'accept' | 'link' } | null;

export default function RobloxQuests() {
  const { token } = useApp();
  const [quests, setQuests] = useState<Quest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [action, setAction] = useState<Action>(null);
  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    try { const result = await api.get<{ quests?: Quest[] }>('/api/game-quests', token); setQuests(result.quests || []); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load Roblox quests.'); }
    finally { setLoading(false); }
  }, [token]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return <ScreenFrame><Header title="Roblox Quests" onBack action={() => { setLoading(true); void load(); }} actionLabel="↻"/><ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading && quests.length > 0} onRefresh={() => { setLoading(true); void load(); }} tintColor={mobileTheme.accent}/> }>
    {notice ? <Surface contentStyle={styles.notice}><Text style={styles.noticeText}>✓  {notice}</Text></Surface> : null}
    {error && !quests.length ? <InlineError message={error} retry={() => { setLoading(true); void load(); }}/> : null}
    {error && quests.length ? <InlineError message={error} retry={() => { setLoading(true); void load(); }}/> : null}
    {loading && !quests.length ? <View style={styles.loading}><ActivityIndicator color={mobileTheme.accent}/><Text style={styles.muted}>Loading Roblox quests…</Text></View> : null}
    {!loading && !error && !quests.length ? <Surface contentStyle={styles.empty}><Text style={styles.emptyIcon}>◉</Text><Text style={styles.title}>No Roblox quests yet</Text><Text style={styles.muted}>New experiences will appear here when they’re available.</Text></Surface> : null}
    {quests.map(quest => <QuestCard key={quest.id} quest={quest} onAction={mode => setAction({ quest, mode })}/>)}
  </ScrollView>
  <QuestDialog key={action ? `${action.mode}-${action.quest.id}` : 'closed'} action={action} token={token} close={() => setAction(null)} onAccepted={async () => { await load(); }} onLinked={async () => { setNotice('Roblox account linked. Progress will update as you play.'); await load(); }}/>
  </ScreenFrame>;
}

function QuestCard({ quest, onAction }: { quest: Quest; onAction: (mode: 'accept' | 'link') => void }) {
  const target = Math.max(1, Number(quest.target_seconds) || 1);
  const progress = Math.max(0, Number(quest.progress) || 0);
  const ratio = Math.min(1, progress / target);
  const verified = quest.verified === true || quest.verified === 1;
  const enabled = quest.enabled === true || quest.enabled === 1;
  const gameUrl = `https://www.roblox.com/games/${encodeURIComponent(quest.place_id)}`;
  const status = quest.reward_status === 'paid' ? 'Reward delivered' : progress >= target ? 'Complete · reward verified' : !quest.entry_id ? 'Available quest' : verified ? 'Tracking playtime' : 'Link your Roblox account to start';
  return <Surface style={styles.quest} contentStyle={styles.questContent}>
    <View style={styles.banner}>
      {quest.banner_url ? <Image source={{ uri: quest.banner_url }} style={StyleSheet.absoluteFill} resizeMode="cover"/> : null}
      <View style={styles.bannerShade}/>
      <View style={styles.game}><View style={styles.gameIcon}>{quest.icon_url ? <Image source={{ uri: quest.icon_url }} style={styles.iconImage}/> : <Text style={styles.iconFallback}>◉</Text>}</View><Text numberOfLines={1} style={styles.gameName}>{quest.game_name || 'Roblox experience'}</Text></View>
    </View>
    <View style={styles.questInfo}>
      <View style={styles.heading}><View style={styles.copy}><Text style={styles.title}>{quest.title}</Text>{quest.description ? <Text style={styles.description}>{quest.description}</Text> : null}</View><Text style={styles.reward}>{quest.reward_type === 'plus' ? '✦ 7 days Plus' : `♙ ${quest.reward_key || 'Reward'}`}</Text></View>
      <View style={styles.meta}><Text style={styles.muted}>◷  Play {Math.ceil(target / 60)} minutes</Text><Text style={styles.muted}>{Math.floor(ratio * 100)}%</Text></View>
      <View style={styles.track}><View style={[styles.fill, { width: `${ratio * 100}%`, backgroundColor: ratio >= 1 ? mobileTheme.success : mobileTheme.accent }]}/></View>
      <View style={styles.footer}><View style={styles.copy}><Text style={[styles.status, (quest.reward_status === 'paid' || progress >= target) && styles.done]}>{status}</Text>{quest.roblox_username ? <Text style={styles.muted}>Roblox: {quest.roblox_username}</Text> : null}</View>
        {!enabled ? <Text style={styles.muted}>Unavailable</Text> : !quest.entry_id ? <Pressable style={styles.smallButton} onPress={() => onAction('accept')}><Text style={styles.smallButtonText}>Accept</Text></Pressable> : !verified ? <Pressable style={styles.smallButton} onPress={() => onAction('link')}><Text style={styles.smallButtonText}>Link account</Text></Pressable> : <Pressable style={styles.smallButton} onPress={() => void Linking.openURL(gameUrl)}><Text style={styles.smallButtonText}>Open game ↗</Text></Pressable>}
      </View>
    </View>
  </Surface>;
}

function QuestDialog({ action, token, close, onAccepted, onLinked }: { action: Action; token: string | null; close: () => void; onAccepted: () => Promise<void>; onLinked: () => Promise<void> }) {
  const [username, setUsername] = useState('');
  const [code, setCode] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!action) return null;
  const selected = action;
  const isAccept = selected.mode === 'accept' && !accepted;
  const gameURL = `https://www.roblox.com/games/${encodeURIComponent(selected.quest.place_id)}`;
  async function submit() {
    if (!token || busy) return;
    setBusy(true); setError('');
    try {
      if (isAccept) {
        await api.post(`/api/game-quests/${encodeURIComponent(selected.quest.id)}/accept`, { roblox_username: username.trim() }, token);
        setAccepted(true); await onAccepted();
      } else {
        await api.post(`/api/game-quests/${encodeURIComponent(selected.quest.id)}/link`, { code: code.trim() }, token);
        await onLinked(); close();
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'That request could not be completed.'); }
    finally { setBusy(false); }
  }
  return <Modal visible transparent animationType="fade" onRequestClose={close}>
    <View style={styles.scrim}><View style={styles.dialog}>
      <View style={styles.dialogHeader}><Text style={styles.dialogTitle}>{isAccept ? 'Accept Quest' : 'Link Roblox Account'}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} style={styles.close}><Text style={styles.closeText}>×</Text></Pressable></View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.dialogBody}>
      <Text style={styles.questName}>{selected.quest.title}</Text><Text style={styles.muted}>{selected.quest.game_name || 'Roblox experience'} · Play for {Math.ceil((Number(selected.quest.target_seconds) || 1) / 60)} minutes to earn {selected.quest.reward_type === 'plus' ? '7 days of Orbyte Plus' : selected.quest.reward_key || 'a reward'}.</Text>
        {isAccept ? <><Text style={styles.label}>Roblox username</Text><TextInput value={username} onChangeText={setUsername} placeholder="Username, not display name" placeholderTextColor={mobileTheme.muted} autoCapitalize="none" autoCorrect={false} style={styles.input}/><Text style={styles.helper}>Orbyte verifies your username with Roblox. One Roblox account can be linked to one Orbyte account.</Text></> : <><Pressable onPress={() => void Linking.openURL(gameURL)} style={styles.gameLink}><Text style={styles.gameLinkText}>Open Roblox experience ↗</Text></Pressable><Text style={styles.label}>Verification code</Text><TextInput value={code} onChangeText={setCode} placeholder="Code shown inside the game" placeholderTextColor={mobileTheme.muted} autoCapitalize="none" autoCorrect={false} style={[styles.input, styles.codeInput]}/><Text style={styles.helper}>Open the experience and copy the code from its Orbyte quest panel. The code expires after 15 minutes and allows five attempts.</Text></>}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <PrimaryButton title={busy ? 'Working…' : isAccept ? 'Accept quest' : 'Link account'} onPress={() => void submit()} disabled={busy || (isAccept ? username.trim().length < 3 : !code.trim())}/>
      </ScrollView>
    </View></View>
  </Modal>;
}

const styles = StyleSheet.create({ content: { padding: 16, paddingBottom: 110, gap: 12, maxWidth: 800, width: '100%', alignSelf: 'center' }, quest: { padding: 0 }, questContent: { padding: 0 }, banner: { height: 128, overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: '#34315c' }, bannerShade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(11,12,22,0.42)' }, game: { height: 128, flexDirection: 'row', alignItems: 'flex-end', gap: 9, padding: 13 }, gameIcon: { width: 34, height: 34, borderRadius: 9, overflow: 'hidden', backgroundColor: '#222432', alignItems: 'center', justifyContent: 'center' }, iconImage: { width: 34, height: 34 }, iconFallback: { color: '#b8c5ff', fontSize: 22 }, gameName: { flex: 1, color: '#fff', fontSize: 13, fontWeight: '700', marginBottom: 7 }, questInfo: { padding: 14, gap: 11 }, heading: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 }, copy: { flex: 1, gap: 4 }, title: { color: mobileTheme.text, fontSize: 15, fontWeight: '700' }, description: { color: mobileTheme.muted, fontSize: 13, lineHeight: 18 }, reward: { color: '#8ddaff', fontSize: 10, fontWeight: '800', backgroundColor: '#1b3444', borderRadius: 20, paddingHorizontal: 9, paddingVertical: 6, overflow: 'hidden' }, meta: { flexDirection: 'row', justifyContent: 'space-between' }, muted: { color: mobileTheme.muted, fontSize: 12, lineHeight: 17 }, track: { height: 7, backgroundColor: mobileTheme.raised, borderRadius: 5, overflow: 'hidden' }, fill: { height: 7, borderRadius: 5 }, footer: { flexDirection: 'row', alignItems: 'center', gap: 8 }, status: { color: mobileTheme.secondary, fontSize: 12, fontWeight: '700' }, done: { color: mobileTheme.success }, smallButton: { backgroundColor: mobileTheme.accent, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 8 }, smallButtonText: { color: '#fff', fontSize: 12, fontWeight: '700' }, empty: { alignItems: 'center', padding: 26, gap: 8 }, emptyIcon: { color: mobileTheme.accent, fontSize: 33 }, loading: { padding: 30, alignItems: 'center', gap: 10 }, notice: { backgroundColor: '#183b2c' }, noticeText: { color: '#82dda9', fontSize: 13 }, scrim: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 18, backgroundColor: 'rgba(0,0,0,0.66)' }, dialog: { width: '100%', maxWidth: 520, maxHeight: '85%', borderRadius: 20, backgroundColor: mobileTheme.surface, borderWidth: 1, borderColor: mobileTheme.border, overflow: 'hidden' }, dialogHeader: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, borderBottomWidth: 1, borderBottomColor: mobileTheme.border }, dialogTitle: { color: mobileTheme.text, fontSize: 17, fontWeight: '800' }, close: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: mobileTheme.raised }, closeText: { color: mobileTheme.text, fontSize: 23 }, dialogBody: { padding: 18, gap: 12 }, questName: { color: mobileTheme.text, fontSize: 15, fontWeight: '700' }, label: { color: mobileTheme.text, fontSize: 13, fontWeight: '700', marginTop: 4 }, input: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: mobileTheme.border, backgroundColor: mobileTheme.sidebar, paddingHorizontal: 12, color: mobileTheme.text, fontSize: 14 }, codeInput: { fontFamily: 'monospace' }, helper: { color: mobileTheme.muted, fontSize: 12, lineHeight: 18 }, error: { color: '#ff9da4', fontSize: 12, lineHeight: 18 }, gameLink: { alignSelf: 'flex-start', paddingVertical: 5 }, gameLinkText: { color: mobileTheme.accent, fontWeight: '700', fontSize: 13 } });
