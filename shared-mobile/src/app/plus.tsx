import { useCallback, useState } from 'react';
import { useFocusEffect, Link } from 'expo-router';
import { Linking, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { mobileTheme, Header, InlineError, PrimaryButton, ScreenFrame, SectionTitle, Surface } from '../components/AppChrome';
import { api } from '../core/api/client';
import { useApp } from '../core/state/app-context';

type Membership = { plus?: { active?: boolean; expires_at?: number | null; recurring_subscription_active?: boolean } };
type Wallet = { balance?: number; daily_available?: boolean; diamonds?: number };
type Gift = { code: string; duration_label: string; message?: string; available: boolean; redeemed?: boolean; revoked?: boolean; redeemer_name?: string; url: string };
type GiftPage = { gifts?: Gift[]; pagination?: { page: number; pages: number; total: number } };
type GiftPreview = { code: string; duration_label: string; available: boolean; redeemed?: boolean; message?: string; giver?: { name?: string } };
type GiftConfig = { plan?: { configured?: boolean; available?: boolean; purchase_url?: string } };

export default function PlusRoute() {
  const { token } = useApp();
  const [membership, setMembership] = useState<Membership | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [gifts, setGifts] = useState<Gift[]>([]);
  const [giftPage, setGiftPage] = useState(1);
  const [giftPages, setGiftPages] = useState(1);
  const [giftTotal, setGiftTotal] = useState(0);
  const [giftConfig, setGiftConfig] = useState<GiftConfig | null>(null);
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<GiftPreview | null>(null);
  const [editing, setEditing] = useState<Gift | null>(null);
  const [editMessage, setEditMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [pageLoading, setPageLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  const loadGiftPage = useCallback(async (page: number) => {
    if (!token) return;
    setPageLoading(true);
    try {
      const response = await api.get<GiftPage>(`/api/plus-gifts/inventory?page=${Math.max(1, page)}`, token);
      setGifts(response.gifts || []);
      setGiftPage(response.pagination?.page || Math.max(1, page));
      setGiftPages(Math.max(1, response.pagination?.pages || 1));
      setGiftTotal(response.pagination?.total || 0);
    } catch (cause) { setError(messageOf(cause, 'Could not load gift inventory.')); }
    finally { setPageLoading(false); }
  }, [token]);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError(null); setNotice('');
    const [plusResult, walletResult, giftResult, configResult] = await Promise.allSettled([
      api.get<Membership>('/api/plus', token),
      api.get<Wallet>('/api/diamonds', token),
      api.get<GiftPage>('/api/plus-gifts/inventory?page=1', token),
      api.get<GiftConfig>('/api/plus-gifts/whop/config', token),
    ]);
    const failures: string[] = [];
    if (plusResult.status === 'fulfilled') setMembership(plusResult.value); else failures.push('membership');
    if (walletResult.status === 'fulfilled') setWallet(walletResult.value); else failures.push('Diamonds');
    if (giftResult.status === 'fulfilled') {
      setGifts(giftResult.value.gifts || []);
      setGiftPage(giftResult.value.pagination?.page || 1);
      setGiftPages(Math.max(1, giftResult.value.pagination?.pages || 1));
      setGiftTotal(giftResult.value.pagination?.total || 0);
    } else failures.push('gift inventory');
    if (configResult.status === 'fulfilled') setGiftConfig(configResult.value); else setGiftConfig(null);
    if (failures.length) setError(`Could not load ${failures.join(', ')}. Retry to refresh your rewards.`);
    setLoading(false);
  }, [token]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function refreshMembership() {
    if (!token || busy) return;
    setBusy(true); setError(null);
    try { setMembership(await api.get<Membership>('/api/plus', token)); setNotice('Membership status refreshed.'); }
    catch (cause) { setError(messageOf(cause, 'Could not refresh membership.')); }
    finally { setBusy(false); }
  }

  async function checkout(plan: 'monthly' | 'yearly') {
    if (!token || busy) return;
    setBusy(true); setError(null); setNotice('');
    try {
      const response = await api.post<{ purchase_url?: string }>('/api/plus/checkout', { plan }, token);
      if (!response.purchase_url) throw new Error('Orbyte did not return a checkout link.');
      await Linking.openURL(response.purchase_url);
    } catch (cause) { setError(messageOf(cause, 'Could not open checkout.')); }
    finally { setBusy(false); }
  }

  async function claimDaily() {
    if (!token || busy) return;
    setBusy(true); setError(null); setNotice('');
    try {
      await api.post('/api/diamonds/daily', {}, token);
      setWallet(await api.get<Wallet>('/api/diamonds', token));
      setNotice('Daily Diamond claimed.');
    } catch (cause) { setError(messageOf(cause, 'Could not claim your daily Diamond.')); }
    finally { setBusy(false); }
  }

  async function openGiftCheckout() {
    const url = giftConfig?.plan?.purchase_url;
    if (!url) {
      setBusy(true); setError(null);
      try { const next = await api.get<GiftConfig>('/api/plus-gifts/whop/config', token || undefined); setGiftConfig(next); if (next.plan?.purchase_url) await Linking.openURL(next.plan.purchase_url); else setNotice('Gift checkout is not available right now.'); }
      catch (cause) { setError(messageOf(cause, 'Could not check gift checkout.')); }
      finally { setBusy(false); }
      return;
    }
    try { await Linking.openURL(url); } catch (cause) { setError(messageOf(cause, 'Could not open gift checkout.')); }
  }

  async function copyGift(url: string) {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.share) await navigator.share({ title: 'Orbyte Plus gift', url });
      else if (Platform.OS !== 'web') await Share.share({ message: url, url, title: 'Orbyte Plus gift' });
      else { await Clipboard.setStringAsync(url); setNotice('Gift link copied.'); }
    } catch (cause) {
      if (Platform.OS === 'web') { try { await Clipboard.setStringAsync(url); setNotice('Gift link copied.'); } catch { setError(messageOf(cause, 'Could not share this gift link.')); } }
      else if (messageOf(cause, '').toLowerCase() !== 'user did not share') setError(messageOf(cause, 'Could not share this gift link.'));
    }
  }

  async function inspectGift() {
    if (!token || !code.trim() || busy) return;
    setBusy(true); setError(null); setNotice('');
    try {
      const response = await api.get<{ gift?: GiftPreview }>(`/api/plus-gifts/${encodeURIComponent(code.trim())}`, token);
      setPreview(response.gift || null);
      if (!response.gift) throw new Error('That gift could not be found.');
    } catch (cause) { setPreview(null); setError(messageOf(cause, 'Could not find that gift.')); }
    finally { setBusy(false); }
  }

  async function redeemGift() {
    if (!token || !preview || busy) return;
    setBusy(true); setError(null); setNotice('');
    try {
      await api.post(`/api/plus-gifts/${encodeURIComponent(preview.code)}`, {}, token);
      setPreview(null); setCode(''); setNotice(`Accepted ${preview.duration_label} of Orbyte Plus.`);
      await load();
    } catch (cause) { setError(messageOf(cause, 'Could not accept this gift.')); }
    finally { setBusy(false); }
  }

  async function revokeGift(gift: Gift) {
    if (!token || busy) return;
    setBusy(true); setError(null); setNotice('');
    try { await api.delete(`/api/plus-gifts/${encodeURIComponent(gift.code)}`, token); await loadGiftPage(giftPage); setNotice('Gift revoked.'); }
    catch (cause) { setError(messageOf(cause, 'Could not revoke this gift.')); }
    finally { setBusy(false); }
  }

  async function saveGiftMessage() {
    if (!token || !editing || busy) return;
    setBusy(true); setError(null); setNotice('');
    try {
      await api.patch(`/api/plus-gifts/${encodeURIComponent(editing.code)}`, { message: editMessage.slice(0, 500) }, token);
      setEditing(null); await loadGiftPage(giftPage); setNotice('Gift message updated.');
    } catch (cause) { setError(messageOf(cause, 'Could not update the gift message.')); }
    finally { setBusy(false); }
  }

  const active = Boolean(membership?.plus?.active);
  const walletBalance = wallet?.balance ?? wallet?.diamonds;
  const giftURL = giftConfig?.plan?.purchase_url;

  return <ScreenFrame>
    <Header title="Plus & Rewards" subtitle="Membership, Diamonds, and gifts" onBack />
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {error ? <InlineError message={error} retry={() => void load()} /> : null}
      {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}

      <Surface contentStyle={styles.hero}>
        <View style={styles.heroGlow}><Text style={styles.heroSpark}>✦</Text></View>
        <Text style={styles.eyebrow}>ORBYTE PLUS</Text>
        <Text style={styles.heroTitle}>{active ? 'Your account, elevated.' : 'Make Orbyte yours.'}</Text>
        <Text style={styles.heroCopy}>{active ? 'Your Plus membership is active.' : 'Unlock the benefits included with Plus.'}</Text>
        <View style={styles.membershipLine}><Text style={active ? styles.activeMark : styles.membershipMark}>{active ? '✓' : '↗'}</Text><Text style={styles.membershipText}>{active ? membership?.plus?.expires_at ? `Membership ends ${new Date(membership.plus.expires_at).toLocaleDateString()}` : 'Membership active' : 'Checkout opens securely in your browser'}</Text><Pressable accessibilityRole="button" accessibilityLabel="Refresh membership" disabled={busy} onPress={() => void refreshMembership()}><Text style={styles.refresh}>↻</Text></Pressable></View>
      </Surface>

      <View style={styles.planGrid}>
        <PlanCard title="Monthly subscription" detail="Billed monthly" icon="✦" busy={busy} onPress={() => void checkout('monthly')} />
        <PlanCard title="Yearly subscription" detail="Billed annually" icon="♛" busy={busy} onPress={() => void checkout('yearly')} />
      </View>

      <SectionTitle>Diamonds</SectionTitle>
      <Surface contentStyle={styles.wallet}>
        <View style={styles.walletTop}><View><Text style={styles.eyebrow}>YOUR BALANCE</Text><Text style={styles.balance}>{walletBalance?.toLocaleString() ?? '—'}</Text><Text style={styles.muted}>Orbyte Diamonds</Text></View><View style={styles.diamondMark}><Text style={styles.diamondIcon}>◇</Text></View></View>
        <PrimaryButton title={busy ? 'Working…' : wallet?.daily_available ? 'Claim today’s Diamond' : wallet ? 'Daily reward claimed' : 'Loading balance…'} onPress={() => void claimDaily()} disabled={busy || !wallet?.daily_available} />
      </Surface>

      <SectionTitle>Earn rewards</SectionTitle>
      <Link href="/quests" asChild><Pressable style={styles.linkCard}><Text style={[styles.linkIcon, { color: '#ffac54' }]}>◎</Text><View style={styles.linkCopy}><Text style={styles.cardTitle}>Earn Diamonds</Text><Text style={styles.muted}>Quests, progress, and automatic rewards</Text></View><Text style={styles.chevron}>›</Text></Pressable></Link>
      <Link href="/roblox-quests" asChild><Pressable style={styles.linkCard}><Text style={[styles.linkIcon, { color: '#c19aff' }]}>⌘</Text><View style={styles.linkCopy}><Text style={styles.cardTitle}>Roblox Quests</Text><Text style={styles.muted}>Play, track progress, and earn rewards</Text></View><Text style={styles.chevron}>›</Text></Pressable></Link>

      <SectionTitle>Give someone Plus</SectionTitle>
      <Surface contentStyle={styles.giftStore}>
        <Text style={styles.cardTitle}>Send a little extra time</Text>
        <Text style={styles.muted}>Buy a gift through Orbyte’s secure checkout, then share it from your inventory.</Text>
        {giftURL && giftConfig?.plan?.configured && giftConfig.plan.available !== false
          ? <PrimaryButton title="Open gift checkout ↗" onPress={() => void openGiftCheckout()} />
          : <PrimaryButton title={busy ? 'Checking…' : 'Check gift availability'} secondary onPress={() => void openGiftCheckout()} disabled={busy} />}
      </Surface>

      <SectionTitle trailing={giftTotal ? `${giftTotal}` : undefined}>Gift inventory</SectionTitle>
      <Surface contentStyle={styles.inventory}>
        {loading || pageLoading ? <Text style={styles.muted}>Loading gifts…</Text> : gifts.length ? gifts.map(gift => <View key={gift.code} style={styles.giftCard}>
          <View style={styles.giftHeading}><Text style={styles.cardTitle}>{gift.duration_label || 'Orbyte Plus gift'}</Text><Text style={[styles.giftStatus, gift.available && styles.available]}>{gift.redeemed ? 'Redeemed' : gift.revoked ? 'Revoked' : 'Available'}</Text></View>
          {gift.message ? <Text style={styles.muted}>{gift.message}</Text> : null}
          {gift.redeemer_name ? <Text style={styles.muted}>Redeemed by {gift.redeemer_name}</Text> : null}
          {gift.available ? <View style={styles.giftActions}>
            <SmallButton label="Share gift" onPress={() => void copyGift(gift.url)} />
            <SmallButton label="Edit message" onPress={() => { setEditing(gift); setEditMessage(gift.message || ''); }} />
            <SmallButton label={busy ? 'Working…' : 'Revoke'} danger disabled={busy} onPress={() => void revokeGift(gift)} />
          </View> : null}
        </View>) : <Text style={styles.muted}>Plus gifts you purchase will appear here.</Text>}
        {giftPages > 1 ? <View style={styles.pagination}><SmallButton label="‹ Previous" disabled={pageLoading || giftPage <= 1} onPress={() => void loadGiftPage(giftPage - 1)} /><Text style={styles.pageText}>Page {giftPage} of {giftPages} · {giftTotal} gifts</Text><SmallButton label="Next ›" disabled={pageLoading || giftPage >= giftPages} onPress={() => void loadGiftPage(giftPage + 1)} /></View> : null}
      </Surface>

      <SectionTitle>Redeem a gift</SectionTitle>
      <Surface contentStyle={styles.redeem}>
        <Text style={styles.muted}>Have a gift code? Enter it here to check and claim it.</Text>
        <TextInput style={styles.input} value={code} onChangeText={value => { setCode(value.toUpperCase()); setPreview(null); }} placeholder="GIFT CODE" placeholderTextColor={mobileTheme.muted} autoCapitalize="characters" autoCorrect={false} maxLength={64} />
        <PrimaryButton title={busy ? 'Checking…' : 'View gift'} secondary disabled={busy || !code.trim()} onPress={() => void inspectGift()} />
        {preview ? <View style={styles.preview}>
          <Text style={styles.cardTitle}>{preview.duration_label}</Text>
          {preview.giver?.name ? <Text style={styles.muted}>From {preview.giver.name}</Text> : null}
          {preview.message ? <Text style={styles.previewMessage}>{preview.message}</Text> : null}
          {preview.available ? <PrimaryButton title={busy ? 'Accepting…' : 'Accept Plus Gift'} disabled={busy} onPress={() => void redeemGift()} /> : <Text style={styles.muted}>{preview.redeemed ? 'This gift has already been claimed.' : 'This gift is no longer available.'}</Text>}
        </View> : null}
      </Surface>
    </ScrollView>

    <Modal visible={Boolean(editing)} transparent animationType="slide" onRequestClose={() => { if (!busy) setEditing(null); }}>
      <View style={styles.modalScrim}><View style={styles.modalCard}>
        <View style={styles.modalHeader}><View><Text style={styles.modalTitle}>Edit gift message</Text><Text style={styles.muted}>{editing?.duration_label}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close" disabled={busy} onPress={() => setEditing(null)}><Text style={styles.close}>×</Text></Pressable></View>
        <Text style={styles.muted}>This note appears when the recipient opens your gift.</Text>
        <TextInput style={styles.editor} value={editMessage} onChangeText={value => setEditMessage(value.slice(0, 500))} multiline textAlignVertical="top" placeholder="Add a personal note" placeholderTextColor={mobileTheme.muted} maxLength={500} />
        <Text style={styles.counter}>{editMessage.length}/500</Text>
        <View style={styles.modalActions}><SmallButton label="Cancel" disabled={busy} onPress={() => setEditing(null)} /><View style={{ flex: 1 }} /><PrimaryButton title={busy ? 'Saving…' : 'Save message'} disabled={busy || editMessage === (editing?.message || '')} onPress={() => void saveGiftMessage()} /></View>
      </View></View>
    </Modal>
  </ScreenFrame>;
}

function PlanCard({ title, detail, icon, busy, onPress }: { title: string; detail: string; icon: string; busy: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" disabled={busy} onPress={onPress} style={styles.planCard}>
    <Text style={styles.planIcon}>{icon}</Text><Text style={styles.cardTitle}>{title}</Text><Text style={styles.muted}>{detail}</Text><Text style={styles.planAction}>{busy ? 'Opening…' : 'Continue ↗'}</Text>
  </Pressable>;
}

function SmallButton({ label, onPress, disabled = false, danger = false }: { label: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.smallButton, danger && styles.smallButtonDanger, disabled && styles.disabled]}><Text style={[styles.smallButtonText, danger && styles.dangerText]}>{label}</Text></Pressable>;
}

function messageOf(cause: unknown, fallback: string) { return cause instanceof Error ? cause.message : fallback; }

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 124, gap: 8 },
  hero: { minHeight: 190, overflow: 'hidden', padding: 21, gap: 7, backgroundColor: '#292342', borderColor: '#8b72ff55' },
  heroGlow: { position: 'absolute', right: -14, top: -25, width: 180, height: 180, borderRadius: 100, backgroundColor: '#8862ff26', alignItems: 'center', justifyContent: 'center' },
  heroSpark: { color: '#ffffff35', fontSize: 112, fontWeight: '300' }, eyebrow: { color: '#d8d0ff', fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  heroTitle: { maxWidth: 400, color: '#fff', fontSize: 25, lineHeight: 31, fontWeight: '800' }, heroCopy: { color: '#d1cbe4', fontSize: 13, lineHeight: 19 },
  membershipLine: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#ffffff28', paddingTop: 8 },
  activeMark: { color: '#8de4ae', fontWeight: '900', fontSize: 17 }, membershipMark: { color: '#ccc5dd', fontWeight: '900', fontSize: 16 }, membershipText: { flex: 1, color: '#e5e2ef', fontSize: 12 }, refresh: { paddingHorizontal: 8, color: '#d7d1ef', fontSize: 22 },
  planGrid: { flexDirection: 'row', gap: 10 }, planCard: { flex: 1, minHeight: 142, padding: 14, gap: 7, borderRadius: 17, backgroundColor: mobileTheme.surface, borderWidth: 1, borderColor: mobileTheme.border }, planIcon: { color: '#b7a3ff', fontSize: 23 }, cardTitle: { color: mobileTheme.text, fontSize: 14, fontWeight: '700' }, muted: { color: mobileTheme.muted, fontSize: 12, lineHeight: 17 }, planAction: { color: '#aca0ff', fontWeight: '700', fontSize: 12, marginTop: 4 },
  wallet: { padding: 17, gap: 13, borderColor: '#58c8ec55' }, walletTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, balance: { color: mobileTheme.text, fontSize: 32, fontWeight: '800', marginTop: 3 }, diamondMark: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#48cbe51c', alignItems: 'center', justifyContent: 'center' }, diamondIcon: { color: '#5bd7f2', fontSize: 44, lineHeight: 52 },
  linkCard: { minHeight: 68, marginVertical: 3, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 15, backgroundColor: mobileTheme.surface, borderWidth: 1, borderColor: mobileTheme.border, flexDirection: 'row', alignItems: 'center', gap: 12, textDecorationLine: 'none' }, linkIcon: { width: 42, height: 42, borderRadius: 13, overflow: 'hidden', textAlign: 'center', textAlignVertical: 'center', fontSize: 25, fontWeight: '700', backgroundColor: mobileTheme.raised }, linkCopy: { flex: 1, gap: 3 }, chevron: { color: mobileTheme.muted, fontSize: 25 },
  giftStore: { gap: 10 }, inventory: { gap: 9 }, giftCard: { gap: 7, padding: 13, borderRadius: 15, backgroundColor: mobileTheme.raised }, giftHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 }, giftStatus: { color: mobileTheme.muted, fontSize: 10, fontWeight: '800', textTransform: 'uppercase' }, available: { color: mobileTheme.success }, giftActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 2 },
  pagination: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 7, paddingTop: 8 }, pageText: { flex: 1, textAlign: 'center', color: mobileTheme.muted, fontSize: 11 }, smallButton: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 10, backgroundColor: mobileTheme.surface }, smallButtonText: { color: mobileTheme.text, fontSize: 11, fontWeight: '700' }, smallButtonDanger: { backgroundColor: '#632f37' }, dangerText: { color: '#ffb2b6' }, disabled: { opacity: 0.45 },
  redeem: { gap: 10 }, input: { height: 48, borderRadius: 12, paddingHorizontal: 14, color: mobileTheme.text, backgroundColor: mobileTheme.sidebar, borderWidth: 1, borderColor: mobileTheme.border, letterSpacing: 1.1, fontWeight: '700' }, preview: { gap: 8, padding: 13, borderRadius: 14, backgroundColor: mobileTheme.raised }, previewMessage: { color: mobileTheme.text, fontSize: 13, lineHeight: 19 },
  notice: { color: mobileTheme.success, fontSize: 12, paddingHorizontal: 5, paddingVertical: 6 }, modalScrim: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 18, backgroundColor: '#07080bdc' }, modalCard: { width: '100%', maxWidth: 520, padding: 18, borderRadius: 20, backgroundColor: mobileTheme.surface, borderWidth: 1, borderColor: mobileTheme.border, gap: 10 }, modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, modalTitle: { color: mobileTheme.text, fontSize: 19, fontWeight: '800' }, close: { color: mobileTheme.muted, fontSize: 28, paddingHorizontal: 6 }, editor: { minHeight: 140, padding: 12, borderRadius: 12, color: mobileTheme.text, backgroundColor: mobileTheme.sidebar, borderWidth: 1, borderColor: mobileTheme.border, fontSize: 14 }, counter: { alignSelf: 'flex-end', color: mobileTheme.muted, fontSize: 11, marginTop: -7 }, modalActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
