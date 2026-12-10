import { useCallback, useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Header, InlineError, PrimaryButton, ScreenFrame, SectionTitle, Surface, mobileTheme } from '../../../components/AppChrome';
import { api } from '../../../core/api/client';
import { useApp } from '../../../core/state/app-context';

type Requirements = { min_account_age_days: number; require_verified_email: boolean; can_manage?: boolean };
type Discovery = { listed: boolean; description: string; tags: string[]; member_count: number; eligible: boolean; minimum_members: number; minimum_server_age_days: number };
type Verification = { server: { verified: boolean; member_count: number; created_at: number }; application?: { status: string; statement: string; review_note?: string } | null; eligible: boolean; minimum_server_age_days: number; server_age_days: number };
type Capabilities = { can_manage_server?: boolean };
const AGE_OPTIONS = [0, 1, 3, 7, 14, 30, 90, 180, 365];

export default function ServerPolicy() {
  const { id: rawID, policy: rawPolicy } = useLocalSearchParams<{ id: string; policy: string }>();
  const id = String(rawID || '');
  const policy = String(rawPolicy || '');
  const { token, bootstrap, me } = useApp();
  const server = bootstrap?.servers.find(item => item.id === id);
  const isOwner = server?.owner_id === me?.id;
  const [capabilities, setCapabilities] = useState<Capabilities>({});
  const canManage = Boolean(isOwner || capabilities.can_manage_server);
  const title = policy === 'requirements' ? 'Safety Requirements' : policy === 'discovery' ? 'Discovery' : 'Verification';
  const [requirements, setRequirements] = useState<Requirements>({ min_account_age_days: 0, require_verified_email: false });
  const [discovery, setDiscovery] = useState<Discovery>({ listed: true, description: '', tags: [], member_count: 0, eligible: true, minimum_members: 0, minimum_server_age_days: 0 });
  const [tagsText, setTagsText] = useState('');
  const [verification, setVerification] = useState<Verification | null>(null);
  const [statement, setStatement] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !id) return;
    setLoading(true); setError(null); setNotice(null);
    try {
      try { const access = await api.get<{ capabilities?: Capabilities }>(`/api/servers/${encodeURIComponent(id)}/roles`, token); setCapabilities(access.capabilities || {}); } catch { setCapabilities({}); }
      if (policy === 'requirements') {
        const result = await api.get<{ requirements: Requirements }>(`/api/servers/${encodeURIComponent(id)}/requirements`, token);
        setRequirements(result.requirements);
      } else if (policy === 'discovery') {
        const result = await api.get<{ discovery: Discovery }>(`/api/servers/${encodeURIComponent(id)}/discovery`, token);
        setDiscovery(result.discovery); setTagsText((result.discovery.tags || []).join(', '));
      } else if (policy === 'verification') {
        const result = await api.get<Verification>(`/api/servers/${encodeURIComponent(id)}/verification`, token);
        setVerification(result); setStatement(result.application?.statement || '');
      } else throw new Error('This setting is unavailable.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : `Could not load ${title.toLowerCase()}.`); }
    finally { setLoading(false); }
  }, [id, policy, title, token]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function save() {
    if (!token || busy || !canManage) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      if (policy === 'requirements') {
        await api.patch(`/api/servers/${encodeURIComponent(id)}/requirements`, { min_account_age_days: requirements.min_account_age_days, require_verified_email: requirements.require_verified_email }, token);
      } else if (policy === 'discovery') {
        const tags = tagsText.split(',').map(tag => tag.trim()).filter(Boolean).slice(0, 20);
        await api.patch(`/api/servers/${encodeURIComponent(id)}/discovery`, { listed: discovery.listed, description: discovery.description.trim(), tags }, token);
      } else if (policy === 'verification') {
        if (statement.trim().length < 20) throw new Error('Write at least 20 characters about your community.');
        await api.post(`/api/servers/${encodeURIComponent(id)}/verification`, { statement: statement.trim() }, token);
      }
      await load(); setNotice(policy === 'verification' ? 'Application submitted.' : 'Changes saved.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : `Could not save ${title.toLowerCase()}.`); }
    finally { setBusy(false); }
  }

  if (!server) return <ScreenFrame><Header title={title} onBack/><View style={s.center}><Text style={s.heading}>Server unavailable</Text></View></ScreenFrame>;
  return <ScreenFrame>
    <Header title={title} subtitle={server.name} onBack action={policy !== 'verification' || (verification && !verification.server.verified && !verification.application) ? () => void save() : undefined} actionLabel={busy ? 'Saving…' : policy === 'verification' ? 'Apply' : 'Save'}/>
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      {error ? <InlineError message={error} retry={() => void load()}/> : null}
      {notice ? <Surface contentStyle={s.notice}><Text style={s.noticeText}>{notice}</Text></Surface> : null}
      {loading ? <Surface contentStyle={s.card}><Text style={s.muted}>Loading {title.toLowerCase()}…</Text></Surface> : null}
      {!loading && policy === 'requirements' ? <>
        <SectionTitle>Joining requirements</SectionTitle>
        <Surface contentStyle={s.card}>
          <Text style={s.heading}>Minimum account age</Text><Text style={s.muted}>New accounts below this age cannot join. Existing members are not affected.</Text>
          <View style={s.choices}>{AGE_OPTIONS.map(days => <PrimaryButton key={days} title={days === 0 ? 'None' : `${days}d`} secondary={requirements.min_account_age_days !== days} disabled={!canManage || busy} onPress={() => setRequirements(current => ({ ...current, min_account_age_days: days }))}/>)}</View>
          <View style={s.divider}/><View style={s.switchRow}><View style={s.copy}><Text style={s.heading}>Verified email required</Text><Text style={s.muted}>Require a verified email before joining this server.</Text></View><Switch value={requirements.require_verified_email} disabled={!canManage || busy} onValueChange={value => setRequirements(current => ({ ...current, require_verified_email: value }))}/></View>
          {!canManage ? <Text style={s.muted}>Server management permission is required to change these settings.</Text> : null}
        </Surface>
      </> : null}
      {!loading && policy === 'discovery' ? <>
        <SectionTitle>Public discovery</SectionTitle>
        <Surface contentStyle={s.card}>
          <View style={s.switchRow}><View style={s.copy}><Text style={s.heading}>List this server</Text><Text style={s.muted}>Let people find this community in public discovery.</Text></View><Switch value={discovery.listed} disabled={!canManage || busy} onValueChange={value => setDiscovery(current => ({ ...current, listed: value }))}/></View>
          <View style={s.divider}/><Text style={s.label}>DESCRIPTION</Text><TextInput value={discovery.description} onChangeText={value => setDiscovery(current => ({ ...current, description: value }))} editable={canManage && !busy} maxLength={500} multiline placeholder="What is this community about?" placeholderTextColor={mobileTheme.muted} style={[s.input, s.multiline]}/><Text style={s.muted}>{discovery.description.length}/500 characters</Text>
          <Text style={s.label}>TAGS</Text><TextInput value={tagsText} onChangeText={setTagsText} editable={canManage && !busy} maxLength={300} placeholder="art, games, local" placeholderTextColor={mobileTheme.muted} style={s.input}/><Text style={s.muted}>Separate tags with commas. Members: {discovery.member_count}</Text>
          {!discovery.eligible ? <Text style={s.muted}>This server may not yet meet the discovery requirements ({discovery.minimum_members} members and {discovery.minimum_server_age_days} days old).</Text> : null}
          {!canManage ? <Text style={s.muted}>Server management permission is required to change these settings.</Text> : null}
        </Surface>
      </> : null}
      {!loading && policy === 'verification' && verification ? <>
        <SectionTitle>Server status</SectionTitle>
        <Surface contentStyle={s.card}>
          <Text style={s.heading}>{verification.server.verified ? 'Verified server' : verification.application ? `Application ${verification.application.status}` : 'Not verified'}</Text>
          <Text style={s.muted}>Server age: {Math.floor(verification.server_age_days)} days · {verification.server.member_count} members</Text>
          {verification.application?.review_note ? <Text style={s.copyText}>{verification.application.review_note}</Text> : null}
        </Surface>
        {!verification.server.verified && !verification.application ? <>
          <SectionTitle>Apply for verification</SectionTitle>
          <Surface contentStyle={s.card}>
            <Text style={s.muted}>Describe your community and why it should be verified. Minimum server age: {verification.minimum_server_age_days} days. Your statement must be at least 20 characters.</Text>
            <TextInput value={statement} onChangeText={setStatement} editable={canManage && !busy && verification.eligible} multiline maxLength={2000} placeholder="Tell us about this community…" placeholderTextColor={mobileTheme.muted} style={[s.input, s.multiline]}/>
            <Text style={s.muted}>{statement.trim().length}/20 minimum characters</Text>
            {!verification.eligible ? <Text style={s.muted}>This server is not yet eligible to apply.</Text> : null}
            <PrimaryButton title={busy ? 'Submitting…' : 'Submit application'} disabled={!canManage || !verification.eligible || statement.trim().length < 20 || busy} onPress={() => void save()}/>
          </Surface>
        </> : null}
      </> : null}
    </ScrollView>
  </ScreenFrame>;
}

const s = StyleSheet.create({ content: { paddingHorizontal: 14, paddingBottom: 100, gap: 4 }, card: { padding: 16, gap: 12 }, heading: { color: mobileTheme.text, fontSize: 16, fontWeight: '700' }, muted: { color: mobileTheme.muted, fontSize: 13, lineHeight: 19 }, label: { color: mobileTheme.muted, fontSize: 10, fontWeight: '800', letterSpacing: 0.9 }, input: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: mobileTheme.border, backgroundColor: mobileTheme.background, color: mobileTheme.text, paddingHorizontal: 12, fontSize: 15 }, multiline: { minHeight: 100, paddingVertical: 11, textAlignVertical: 'top' }, choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 }, copy: { flex: 1, gap: 4 }, divider: { height: StyleSheet.hairlineWidth, backgroundColor: mobileTheme.border, marginVertical: 2 }, copyText: { color: mobileTheme.secondary, fontSize: 14, lineHeight: 20 }, notice: { padding: 12 }, noticeText: { color: mobileTheme.accent, fontWeight: '600' }, center: { flex: 1, alignItems: 'center', justifyContent: 'center' } });
