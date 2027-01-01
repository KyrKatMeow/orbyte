import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { mobileTheme, Avatar, Header, InlineError, PrimaryButton, ScreenFrame, SectionTitle, Surface } from '../components/AppChrome';
import { api } from '../core/api/client';
import { useApp } from '../core/state/app-context';

type Limitation = { type: string; title: string; detail?: string };
type Appeal = { id: string; violation_id?: string; status: string; resolution?: string; created_at?: number };
type Violation = { id: string; violation_type: string; reason: string; action: string; status: string; bucket?: string; created_at?: number; expires_at?: number; restriction_until?: number; suspension_until?: number; evidence_text?: string; content_removed?: boolean; limitations?: Limitation[]; appeal?: Appeal };
type StandingData = { violations: Violation[]; appeals: Appeal[]; deletion_at?: number | null; appeal_pauses_deletion?: boolean; account_status?: string; account_safety?: { standing_level: number; standing_score: number; standing_next_expiry?: number } };
type Captcha = { challenge_id: string; prompt?: string; choices: { value: string; accessibility_label?: string }[] };

const levels = ['All good', 'Limited', 'Very limited', 'At risk', 'Suspended'];

export default function AccountStandingRoute() {
  const { token, me } = useApp();
  const [data, setData] = useState<StandingData | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [appealFor, setAppealFor] = useState<Violation | null>(null);
  const [appealText, setAppealText] = useState('');
  const [captcha, setCaptcha] = useState<Captcha | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [activeExpanded, setActiveExpanded] = useState(true);
  const [expiredExpanded, setExpiredExpanded] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    try { setData(await api.get<StandingData>('/api/safety', token)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load account standing.'); }
    finally { setLoading(false); }
  }, [token]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const level = Math.max(0, Math.min(4, data?.account_safety?.standing_level || 0));
  const violations = data?.violations || [];
  const active = violations.filter(item => (item.bucket || (isExpired(item) ? 'expired' : 'active')) === 'active');
  const expired = violations.filter(item => (item.bucket || (isExpired(item) ? 'expired' : 'active')) === 'expired');

  async function beginAppeal(item: Violation) {
    if (!token || appealText.trim().length < 20) return;
    setBusy(true); setError(null);
    try { setCaptcha(await api.get<Captcha>(`/api/captcha/challenge?action=appeal&violation_id=${encodeURIComponent(item.id)}`, token)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not start the appeal check.'); }
    finally { setBusy(false); }
  }

  async function answerCaptcha(choice: string) {
    if (!token || !captcha || !appealFor) return;
    setBusy(true); setError(null);
    try {
      const verified = await api.post<{ token: string }>('/api/captcha/verify', { challenge_id: captcha.challenge_id, choice }, token);
      await api.post(`/api/violations/${encodeURIComponent(appealFor.id)}/appeals`, { reason: appealText.trim(), captcha_token: verified.token }, token);
      setCaptcha(null); setAppealFor(null); setAppealText(''); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not submit this appeal.'); }
    finally { setBusy(false); }
  }

  return (
    <ScreenFrame>
      <Header title="Account Standing" onBack />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {error ? <InlineError message={error} retry={() => void load()} /> : null}
        {loading && !data ? <Surface contentStyle={styles.empty}><Text style={styles.muted}>Loading your account record…</Text></Surface> : null}
        {data ? <>
          <Surface contentStyle={styles.scoreCard}>
            <View style={styles.profileStatus}>
              <Avatar name={me?.display_name || me?.username || 'You'} uri={me?.avatar_url} size={72} />
              <View style={[styles.statusBadge, level === 0 ? styles.good : styles.warning]}><Text style={styles.statusGlyph}>{level === 0 ? '✓' : '!'}</Text></View>
            </View>
            <Text style={styles.standingTitle}>Your account is {levels[level].toLowerCase()}</Text>
            <Text style={styles.muted}>{level === 0 ? 'You have no active violations and access to all Orbyte features.' : 'Active violations can limit access to Orbyte features until they expire.'}</Text>
            <View style={styles.levelTrack}>{levels.map((name, index) => <View key={name} style={styles.levelItem}><View style={[styles.levelDot, index === level && (level === 0 ? styles.good : styles.warning), index < level && styles.levelPast]}><Text style={styles.levelMark}>{index === level ? (level === 0 ? '✓' : '!') : ''}</Text></View><Text style={[styles.levelName, index === level && styles.levelNameCurrent]}>{name}</Text></View>)}</View>
            <Text style={styles.score}>Standing score · {data.account_safety?.standing_score ?? 0}</Text>
            {data.account_safety?.standing_next_expiry ? <Text style={styles.muted}>Next standing change · {formatDate(data.account_safety.standing_next_expiry)}</Text> : null}
          </Surface>
          {String(data.account_status || '').toLowerCase() === 'banned' ? <Surface contentStyle={styles.retentionCard}>
            <Text style={styles.retentionTitle}>{data.appeal_pauses_deletion || data.appeals.some(appeal => ['pending', 'reviewing'].includes(String(appeal.status).toLowerCase())) ? 'Automatic deletion is paused' : 'Account deletion scheduled'}</Text>
            <Text style={styles.retentionCopy}>{data.appeal_pauses_deletion || data.appeals.some(appeal => ['pending', 'reviewing'].includes(String(appeal.status).toLowerCase()))
              ? 'An appeal is being reviewed, so the one-year deletion process is paused while it is pending.'
              : `This account is scheduled for automatic deletion after one year of suspension${data.deletion_at ? `, on ${formatDate(data.deletion_at)}` : ''}. Submit an appeal before then to pause automatic deletion.`}</Text>
            <Text style={styles.retentionCopy}>Plus renewal is being canceled automatically.</Text>
          </Surface> : null}
          <Surface contentStyle={styles.group}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: activeExpanded }} onPress={() => setActiveExpanded(value => !value)} style={styles.groupHeader}>
              <View style={[styles.groupIcon, active.length === 0 && styles.groupIconQuiet]}><Text style={styles.groupGlyph}>{active.length ? '!' : '✓'}</Text></View>
              <View style={styles.groupCopy}><Text style={styles.groupTitle}>Active violations — {active.length}</Text><Text style={styles.muted}>{active.length ? 'These affect your account status until they expire.' : 'No active violations. Your account is in good standing.'}</Text></View>
              <Text style={styles.chevron}>{activeExpanded ? '⌃' : '⌄'}</Text>
            </Pressable>
            {activeExpanded ? active.length ? active.map(item => <ViolationCard key={item.id} item={item} expanded={expanded === item.id} onToggle={() => setExpanded(expanded === item.id ? null : item.id)} onAppeal={() => { setAppealFor(item); setAppealText(''); setError(null); }} />) : <Text style={styles.groupEmpty}>No active violations</Text> : null}
          </Surface>
          <Surface contentStyle={styles.group}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: expiredExpanded }} onPress={() => setExpiredExpanded(value => !value)} style={styles.groupHeader}>
              <View style={[styles.groupIcon, styles.groupIconQuiet]}><Text style={styles.groupGlyph}>✓</Text></View>
              <View style={styles.groupCopy}><Text style={styles.groupTitle}>Expired violations — {expired.length}</Text><Text style={styles.muted}>These no longer affect your account status.</Text></View>
              <Text style={styles.chevron}>{expiredExpanded ? '⌃' : '⌄'}</Text>
            </Pressable>
            {expiredExpanded ? expired.length ? expired.map(item => <ViolationCard key={item.id} item={item} expanded={expanded === item.id} onToggle={() => setExpanded(expanded === item.id ? null : item.id)} onAppeal={() => { setAppealFor(item); setAppealText(''); }} />) : <Text style={styles.groupEmpty}>No expired violations</Text> : null}
          </Surface>
          {data.appeals?.length ? <><SectionTitle>Appeals</SectionTitle><Surface contentStyle={styles.appealList}>{data.appeals.map(appeal => <View key={appeal.id} style={styles.appealRow}><Text style={styles.appealTitle}>Appeal · {appeal.status}</Text>{appeal.resolution ? <Text style={styles.muted}>{appeal.resolution}</Text> : null}<Text style={styles.helper}>{formatDate(appeal.created_at)}</Text></View>)}</Surface></> : null}
        </> : null}

        {appealFor && !captcha ? <Surface contentStyle={styles.appealForm}>
          <Text style={styles.formTitle}>Appeal this action</Text>
          <Text style={styles.muted}>{appealFor.violation_type}</Text>
          <TextInput value={appealText} onChangeText={setAppealText} placeholder="Explain why this action should be reviewed" placeholderTextColor={mobileTheme.muted} style={styles.appealInput} multiline maxLength={4000} />
          <Text style={styles.helper}>Please include at least 20 characters. Your appeal will be reviewed by Orbyte staff.</Text>
          <PrimaryButton title={busy ? 'Preparing…' : 'Continue'} disabled={busy || appealText.trim().length < 20} onPress={() => void beginAppeal(appealFor)} />
          <Pressable onPress={() => setAppealFor(null)} style={styles.cancelButton}><Text style={styles.cancelText}>Cancel</Text></Pressable>
        </Surface> : null}
        {captcha ? <Surface contentStyle={styles.appealForm}>
          <Text style={styles.formTitle}>Confirm you’re human</Text>
          <Text style={styles.muted}>{captcha.prompt || 'Complete this quick check to send your appeal.'}</Text>
          <View style={styles.captchaChoices}>{captcha.choices.map(choice => <Pressable key={choice.value} accessibilityRole="button" accessibilityLabel={choice.accessibility_label || choice.value} onPress={() => void answerCaptcha(choice.value)} disabled={busy} style={styles.captchaChoice}><Text style={styles.captchaGlyph}>{choice.value}</Text></Pressable>)}</View>
          {busy ? <Text style={styles.helper}>Verifying and sending appeal…</Text> : null}
          <Pressable onPress={() => { setCaptcha(null); setAppealFor(null); }} style={styles.cancelButton}><Text style={styles.cancelText}>Cancel</Text></Pressable>
        </Surface> : null}
      </ScrollView>
    </ScreenFrame>
  );
}

function ViolationCard({ item, expanded, onToggle, onAppeal }: { item: Violation; expanded: boolean; onToggle: () => void; onAppeal: () => void }) {
  const expired = isExpired(item);
  const appeal = item.appeal;
  return <Surface style={styles.violationCard} contentStyle={styles.violationContent}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={onToggle} style={styles.violationHeader}>
      <View style={[styles.violationIcon, expired && styles.expiredIcon]}><Text style={styles.violationGlyph}>{expired ? '✓' : '!'}</Text></View>
      <View style={styles.violationCopy}><Text numberOfLines={1} style={styles.violationTitle}>{item.violation_type}</Text><Text numberOfLines={1} style={styles.muted}>{humanize(item.action)} · {formatDate(item.created_at)}</Text></View>
      <Text style={styles.chevron}>{expanded ? '⌃' : '›'}</Text>
    </Pressable>
    {expanded ? <View style={styles.detail}>
      <View style={styles.detailBlock}><Text style={styles.detailHeading}>Why this action was taken</Text><Text style={styles.detailCopy}>{item.reason || 'This activity violated Orbyte’s Community Guidelines.'}</Text>{item.content_removed ? <Text style={styles.helper}>Reported content was removed</Text> : null}</View>
      {(item.limitations || []).length || item.expires_at || item.restriction_until || item.suspension_until ? <View style={styles.detailBlock}><Text style={styles.detailHeading}>Account impact</Text>{(item.limitations || []).map(limit => <View key={limit.type} style={styles.limitation}><Text style={styles.detailCopy}>×  {limit.title}</Text>{limit.detail ? <Text style={styles.helper}>{limit.detail}</Text> : null}</View>)}{item.expires_at ? <Text style={styles.detailCopy}>Standing impact ends {formatDate(item.expires_at)} · {remaining(item.expires_at)}</Text> : null}{item.restriction_until ? <Text style={styles.detailCopy}>Restrictions end {formatDate(item.restriction_until)} · {remaining(item.restriction_until)}</Text> : null}{item.suspension_until ? <Text style={styles.detailCopy}>Suspension ends {formatDate(item.suspension_until)} · {remaining(item.suspension_until)}</Text> : null}</View> : null}
      {item.evidence_text ? <View style={styles.detailBlock}><Text style={styles.detailHeading}>Reviewed content</Text><Text style={styles.detailCopy}>{parseEvidence(item.evidence_text)}</Text></View> : null}
      {appeal ? <Text style={styles.appealStatus}>Appeal {appeal.status}</Text> : !expired ? <Pressable accessibilityRole="button" onPress={onAppeal} style={styles.appealButton}><Text style={styles.appealButtonText}>Appeal this action</Text></Pressable> : null}
    </View> : null}
  </Surface>;
}

function isExpired(item: Violation) {
  if (['expired', 'reversed', 'overturned'].includes(item.status.toLowerCase())) return true;
  if (!item.expires_at) return false;
  return (item.expires_at > 10_000_000_000 ? item.expires_at / 1000 : item.expires_at) < Date.now() / 1000;
}
function formatDate(value?: number) { if (!value) return 'Date unavailable'; const ms = value > 10_000_000_000 ? value : value * 1000; return new Date(ms).toLocaleString(); }
function humanize(value: string) { return value.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase()); }
function parseEvidence(value: string) { try { const item = JSON.parse(value) as { content?: string; kind?: string; server_name?: string; channel_name?: string; author_name?: string }; return [item.author_name, item.server_name, item.channel_name ? `#${item.channel_name}` : '', item.content].filter(Boolean).join(' · ') || value; } catch { return value; } }
function remaining(value: number) { const target = value > 10_000_000_000 ? value / 1000 : value; const seconds = Math.max(0, target - Date.now() / 1000); const days = Math.floor(seconds / 86400); const hours = Math.floor(seconds % 86400 / 3600); const minutes = Math.max(1, Math.floor(seconds % 3600 / 60)); return days ? `about ${days}d ${hours}h left` : hours ? `about ${hours}h ${minutes}m left` : `about ${minutes}m left`; }

const styles = StyleSheet.create({
  content: { paddingBottom: 118, gap: 12 }, scoreCard: { alignItems: 'center', paddingVertical: 23, paddingHorizontal: 18, gap: 9 }, retentionCard: { gap: 6, padding: 16, borderRadius: 14, backgroundColor: '#351b20', borderColor: '#74404a', borderWidth: 1, borderLeftWidth: 4, borderLeftColor: '#e34b50' }, retentionTitle: { color: '#fff', fontSize: 14, fontWeight: '800' }, retentionCopy: { color: '#d8c6c9', fontSize: 12, lineHeight: 18 }, profileStatus: { marginBottom: 3 }, statusBadge: { position: 'absolute', right: -2, bottom: -1, width: 25, height: 25, borderRadius: 13, borderWidth: 3, borderColor: mobileTheme.surface, alignItems: 'center', justifyContent: 'center' }, good: { backgroundColor: '#339968' }, warning: { backgroundColor: '#b97c30' }, statusGlyph: { color: '#fff', fontWeight: '900', fontSize: 13 }, standingTitle: { color: mobileTheme.text, fontWeight: '800', fontSize: 20, textAlign: 'center' }, muted: { color: mobileTheme.muted, fontSize: 12, lineHeight: 18 }, levelTrack: { flexDirection: 'row', alignSelf: 'stretch', marginTop: 14, gap: 3 }, levelItem: { flex: 1, alignItems: 'center', gap: 6 }, levelDot: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#3b3b43', alignItems: 'center', justifyContent: 'center' }, levelPast: { backgroundColor: '#767680' }, levelMark: { color: '#fff', fontSize: 11, fontWeight: '900' }, levelName: { minHeight: 28, color: mobileTheme.muted, fontSize: 9, textAlign: 'center' }, levelNameCurrent: { color: '#fff', fontWeight: '800' }, score: { color: '#bfc4ff', fontSize: 12, fontWeight: '700', marginTop: 4 },
  group: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 }, groupHeader: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 12 }, groupIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: '#39302e' }, groupIconQuiet: { backgroundColor: mobileTheme.raised }, groupGlyph: { color: mobileTheme.text, fontSize: 18, fontWeight: '800' }, groupCopy: { flex: 1, gap: 2 }, groupTitle: { color: mobileTheme.text, fontSize: 14, fontWeight: '800' }, groupEmpty: { color: mobileTheme.muted, fontSize: 13, textAlign: 'center', paddingVertical: 16, borderTopColor: mobileTheme.border, borderTopWidth: StyleSheet.hairlineWidth },
  empty: { alignItems: 'center', padding: 20, gap: 7 }, emptyTitle: { color: mobileTheme.text, fontWeight: '800', fontSize: 15 }, violationCard: { borderRadius: 17, marginVertical: 4 }, violationContent: { paddingVertical: 3 }, violationHeader: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 66, paddingHorizontal: 12 }, violationIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#403322', alignItems: 'center', justifyContent: 'center' }, expiredIcon: { backgroundColor: '#33343a' }, violationGlyph: { color: '#f1ad55', fontSize: 18, fontWeight: '900' }, violationCopy: { flex: 1 }, violationTitle: { color: mobileTheme.text, fontSize: 14, fontWeight: '700' }, chevron: { color: '#898993', fontSize: 23 }, detail: { paddingHorizontal: 13, paddingBottom: 14, gap: 10 }, detailBlock: { gap: 6, padding: 12, borderRadius: 13, backgroundColor: '#18181d' }, detailHeading: { color: '#f1f1f4', fontSize: 13, fontWeight: '700' }, detailCopy: { color: '#d2d2d9', fontSize: 13, lineHeight: 19 }, limitation: { gap: 3 }, helper: { color: '#898993', fontSize: 11, lineHeight: 16 }, appealStatus: { color: '#adb4ff', fontSize: 13, fontWeight: '700', padding: 4 }, appealButton: { minHeight: 42, borderRadius: 13, backgroundColor: mobileTheme.accent, alignItems: 'center', justifyContent: 'center' }, appealButtonText: { color: '#fff', fontWeight: '700' }, appealList: { paddingVertical: 1 }, appealRow: { paddingVertical: 10, gap: 4 }, appealTitle: { color: mobileTheme.text, fontWeight: '700', fontSize: 13 }, appealForm: { gap: 10, marginTop: 8 }, formTitle: { color: mobileTheme.text, fontSize: 17, fontWeight: '800' }, appealInput: { minHeight: 100, color: '#fff', backgroundColor: mobileTheme.background, borderRadius: 13, borderColor: mobileTheme.raised, borderWidth: 1, padding: 12, textAlignVertical: 'top' }, cancelButton: { minHeight: 38, alignItems: 'center', justifyContent: 'center' }, cancelText: { color: mobileTheme.accent, fontWeight: '700' }, captchaChoices: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' }, captchaChoice: { minWidth: 70, minHeight: 64, borderRadius: 14, backgroundColor: mobileTheme.raised, alignItems: 'center', justifyContent: 'center' }, captchaGlyph: { fontSize: 27 },
});
