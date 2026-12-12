import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Header, InlineError, ScreenFrame, Surface, mobileTheme } from '../components/AppChrome';
import { api } from '../core/api/client';
import { useApp } from '../core/state/app-context';

type Quest = { key: string; title: string; description: string; target: number; reward: number; progress: number; completions: number; completed: boolean; repeat: boolean };
type QuestResponse = { diamonds: number; quests: Quest[] };

export default function Quests() {
  const { token } = useApp();
  const [data, setData] = useState<QuestResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    try { setData(await api.get<QuestResponse>('/api/quests', token)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load quests.'); }
    finally { setLoading(false); }
  }, [token]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return <ScreenFrame><Header title="Earn Diamonds" onBack/><ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading && !!data} onRefresh={() => { setLoading(true); void load(); }} tintColor={mobileTheme.accent}/> }>
    {error && !data ? <InlineError message={error} retry={() => { setLoading(true); void load(); }}/> : null}
    {data ? <>
      <Surface contentStyle={styles.wallet}><View style={styles.gem}><Text style={styles.gemText}>◇</Text></View><View style={styles.walletCopy}><Text style={styles.balance}>{data.diamonds.toLocaleString()}</Text><Text style={styles.muted}>Diamond balance</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Refresh quests" onPress={() => { setLoading(true); void load(); }} style={styles.refresh}><Text style={styles.refreshText}>↻</Text></Pressable></Surface>
      <Text style={styles.intro}>Complete goals around Orbyte to earn Diamonds. Progress and rewards are verified and credited automatically.</Text>
      {error ? <InlineError message={error} retry={() => { setLoading(true); void load(); }}/> : null}
      {data.quests.map(quest => <QuestCard key={quest.key} quest={quest}/>)}
      {!data.quests.length ? <Surface contentStyle={styles.empty}><Text style={styles.emptyIcon}>✦</Text><Text style={styles.title}>No quests right now</Text><Text style={styles.muted}>Check back soon for new ways to earn Diamonds.</Text></Surface> : null}
    </> : loading ? <View style={styles.loading}><ActivityIndicator color={mobileTheme.accent}/><Text style={styles.muted}>Loading quests…</Text></View> : null}
  </ScrollView></ScreenFrame>;
}

function QuestCard({ quest }: { quest: Quest }) {
  const goal = Math.max(1, quest.target || 1);
  const progress = Math.min(goal, Math.max(0, quest.progress || 0));
  const fraction = quest.completed ? 1 : progress / goal;
  return <Surface contentStyle={styles.card}>
    <View style={styles.cardHeading}><View style={styles.copy}><Text style={styles.title}>{quest.title}</Text><Text style={styles.description}>{quest.description}</Text></View><View style={styles.reward}><Text style={styles.rewardText}>◇ {quest.reward}</Text></View></View>
    <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: goal, now: progress }} style={styles.track}><View style={[styles.fill, { width: `${fraction * 100}%`, backgroundColor: quest.completed ? mobileTheme.success : mobileTheme.accent }]}/></View>
    <View style={styles.foot}><Text style={[styles.progress, quest.completed && styles.complete]}>{quest.completed ? 'Complete · reward credited' : `${progress} / ${goal}`}</Text>{quest.repeat ? <Text style={styles.muted}>{quest.completions ? `Completed ${quest.completions}× · repeatable` : 'Repeatable'}</Text> : quest.completed ? <Text style={styles.complete}>✓</Text> : null}</View>
  </Surface>;
}

const styles = StyleSheet.create({ content: { padding: 16, paddingBottom: 110, gap: 8, maxWidth: 780, width: '100%', alignSelf: 'center' }, wallet: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 15 }, gem: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1b4760' }, gemText: { color: '#81d8ff', fontSize: 30, lineHeight: 34 }, walletCopy: { flex: 1 }, balance: { color: mobileTheme.text, fontSize: 21, fontWeight: '800' }, muted: { color: mobileTheme.muted, fontSize: 12, lineHeight: 17 }, refresh: { width: 40, height: 40, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: mobileTheme.raised }, refreshText: { color: mobileTheme.accent, fontSize: 25 }, intro: { color: mobileTheme.muted, fontSize: 13, lineHeight: 19, paddingHorizontal: 3, marginVertical: 3 }, card: { paddingVertical: 14, gap: 12 }, cardHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 }, copy: { flex: 1, gap: 4 }, title: { color: mobileTheme.text, fontSize: 15, fontWeight: '700' }, description: { color: mobileTheme.muted, fontSize: 13, lineHeight: 18 }, reward: { borderRadius: 8, backgroundColor: '#173548', paddingHorizontal: 10, paddingVertical: 6 }, rewardText: { color: '#83d7ff', fontSize: 12, fontWeight: '800' }, track: { height: 7, backgroundColor: mobileTheme.raised, borderRadius: 5, overflow: 'hidden' }, fill: { height: 7, borderRadius: 5 }, foot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, progress: { color: mobileTheme.secondary, fontSize: 12, fontWeight: '600' }, complete: { color: mobileTheme.success, fontSize: 12, fontWeight: '700' }, empty: { alignItems: 'center', padding: 26, gap: 8 }, emptyIcon: { color: mobileTheme.accent, fontSize: 32 }, loading: { padding: 30, alignItems: 'center', gap: 10 } });
