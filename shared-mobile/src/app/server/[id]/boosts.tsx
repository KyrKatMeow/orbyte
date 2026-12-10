import { useCallback, useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Header, InlineError, PrimaryButton, ScreenFrame, SectionTitle, Surface, mobileTheme } from '../../../components/AppChrome';
import { api } from '../../../core/api/client';
import { useApp } from '../../../core/state/app-context';

type BoostSummary = { level: number; boost_count: number; boosts_to_next_level: number; checkout_available: boolean };
type Checkout = { purchase_url: string };

export default function ServerBoosts() {
  const { id: rawID } = useLocalSearchParams<{ id: string }>();
  const id = String(rawID || '');
  const { token, bootstrap } = useApp();
  const server = bootstrap?.servers.find(item => item.id === id);
  const [summary, setSummary] = useState<BoostSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !id) return;
    setError(null);
    try { setSummary(await api.get<BoostSummary>(`/api/servers/${encodeURIComponent(id)}/boost`, token)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load server boost status.'); }
    finally { setLoading(false); }
  }, [id, token]);
  useEffect(() => {
    if (!token || !id) return;
    let active = true;
    api.get<BoostSummary>(`/api/servers/${encodeURIComponent(id)}/boost`, token)
      .then(result => { if (active) setSummary(result); })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load server boost status.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, token]);

  async function checkout() {
    if (!token || busy || !summary?.checkout_available) return;
    setBusy(true); setError(null);
    try {
      const result = await api.post<Checkout>(`/api/servers/${encodeURIComponent(id)}/boost/checkout`, {}, token);
      const url = new URL(result.purchase_url);
      if (url.protocol !== 'https:') throw new Error('The checkout link was not secure.');
      await Linking.openURL(url.toString());
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not open server boost checkout.'); }
    finally { setBusy(false); }
  }

  return <ScreenFrame>
    <Header title="Server Boosts" subtitle={server?.name} onBack action={() => void load()} actionLabel="Refresh" />
    <ScrollView contentContainerStyle={styles.content}>
      {error ? <InlineError message={error} retry={() => void load()} /> : null}
      {summary ? <>
        <Surface contentStyle={styles.hero}>
          <Text style={styles.sparkle}>✦</Text>
          <Text style={styles.level}>Level {summary.level}</Text>
          <Text style={styles.muted}>Community perks grow as members support this server.</Text>
        </Surface>
        <SectionTitle>Boost activity</SectionTitle>
        <Surface contentStyle={styles.stats}>
          <View style={styles.stat}><Text style={styles.statValue}>{summary.boost_count}</Text><Text style={styles.muted}>Active boosts</Text></View>
          <View style={styles.divider}/>
          <View style={styles.stat}><Text style={styles.statValue}>{summary.boosts_to_next_level}</Text><Text style={styles.muted}>To next level</Text></View>
        </Surface>
        <SectionTitle>Support this server</SectionTitle>
        <Surface contentStyle={styles.card}>
          <Text style={styles.copy}>Server boosts help fund shared community perks. Checkout opens securely with Orbyte’s payment provider.</Text>
          <PrimaryButton title={busy ? 'Opening checkout…' : 'Boost this Server'} disabled={busy || !summary.checkout_available} onPress={() => void checkout()} />
          {!summary.checkout_available ? <Text style={styles.muted}>Boost checkout is not available right now.</Text> : null}
        </Surface>
      </> : loading ? <Text style={styles.muted}>Loading boost status…</Text> : null}
    </ScrollView>
  </ScreenFrame>;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 15, paddingBottom: 110, gap: 12 },
  hero: { minHeight: 178, alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#29254b', borderColor: '#4b457a' },
  sparkle: { color: '#b5a4ff', fontSize: 33 },
  level: { color: mobileTheme.text, fontSize: 26, fontWeight: '800' },
  muted: { color: mobileTheme.muted, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  stats: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingVertical: 18 },
  stat: { alignItems: 'center', gap: 4, minWidth: 100 },
  statValue: { color: mobileTheme.text, fontSize: 22, fontWeight: '800' },
  divider: { width: StyleSheet.hairlineWidth, height: 38, backgroundColor: mobileTheme.border },
  card: { gap: 13 },
  copy: { color: mobileTheme.secondary, fontSize: 13, lineHeight: 20 },
});
