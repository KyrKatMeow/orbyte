import { useCallback, useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Header, InlineError, PrimaryButton, ScreenFrame, SectionTitle, Surface, mobileTheme } from '../../../components/AppChrome';
import { api } from '../../../core/api/client';
import { useApp } from '../../../core/state/app-context';

type Choice = { id: string; label: string; emoji: string; role_id?: string | null; channel_id?: string | null; position: number };
type Question = { id: string; prompt: string; required: boolean; position: number; options: Choice[] };
type Onboarding = { enabled: boolean; welcome_title: string; welcome_message: string; rules_text: string; questions: Question[]; can_manage?: boolean };
type OptionItem = { id: string; name: string; type?: string; is_default?: boolean };
const newID = () => `rn-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const emptyChoice = (position: number): Choice => ({ id: newID(), label: '', emoji: '', position });

export default function ServerOnboarding() {
  const { id: rawID } = useLocalSearchParams<{ id: string }>();
  const id = String(rawID || '');
  const { token, bootstrap, me } = useApp();
  const server = bootstrap?.servers.find(item => item.id === id);
  const serverOwnerID = server?.owner_id;
  const currentUserID = me?.id;
  const [data, setData] = useState<Onboarding>({ enabled: false, welcome_title: 'Welcome!', welcome_message: '', rules_text: '', questions: [] });
  const [roles, setRoles] = useState<OptionItem[]>([]);
  const [channels, setChannels] = useState<OptionItem[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    if (!token || !id) return;
    setLoading(true); setError(null); setSaved(false);
    try {
      const [onboarding, access, structure] = await Promise.all([
        api.get<{ onboarding: Onboarding }>(`/api/servers/${encodeURIComponent(id)}/onboarding`, token),
        api.get<{ roles?: OptionItem[]; capabilities?: { can_manage_server?: boolean } }>(`/api/servers/${encodeURIComponent(id)}/roles`, token),
        api.get<{ channels?: OptionItem[] }>(`/api/servers/${encodeURIComponent(id)}/channels`, token),
      ]);
      setData({ ...onboarding.onboarding, questions: onboarding.onboarding.questions || [] });
      setRoles((access.roles || []).filter(role => !role.is_default));
      setChannels((structure.channels || []).filter(channel => !channel.type || channel.type === 'text'));
      setCanManage(Boolean(serverOwnerID === currentUserID || onboarding.onboarding.can_manage || access.capabilities?.can_manage_server));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load onboarding settings.'); }
    finally { setLoading(false); }
  }, [currentUserID, id, serverOwnerID, token]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  function updateQuestion(questionID: string, update: (question: Question) => Question) {
    setData(current => ({ ...current, questions: current.questions.map(question => question.id === questionID ? update(question) : question) }));
  }
  function updateChoice(questionID: string, choiceID: string, patch: Partial<Choice>) {
    updateQuestion(questionID, question => ({ ...question, options: question.options.map(choice => choice.id === choiceID ? { ...choice, ...patch } : choice) }));
  }
  async function save() {
    if (!token || !canManage || busy) return;
    setBusy(true); setError(null); setSaved(false);
    try {
      const questions = data.questions.slice(0, 10).map((question, qi) => ({ ...question, position: qi, options: question.options.slice(0, 12).map((choice, oi) => ({ ...choice, position: oi, role_id: choice.role_id || null, channel_id: choice.channel_id || null })) }));
      await api.patch(`/api/servers/${encodeURIComponent(id)}/onboarding`, { enabled: data.enabled, welcome_title: data.welcome_title, welcome_message: data.welcome_message, rules_text: data.rules_text, questions }, token);
      await load(); setSaved(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save onboarding settings.'); }
    finally { setBusy(false); }
  }
  const chooseFrom = (items: OptionItem[], currentID: string | null | undefined, apply: (value: string | null) => void, noneLabel: string) => {
    const index = currentID ? items.findIndex(item => item.id === currentID) : -1;
    const next = index < 0 ? items[0] : items[index + 1];
    apply(next?.id || null);
  };

  return <ScreenFrame>
    <Header title="Onboarding" subtitle={server?.name} onBack action={canManage ? () => void save() : undefined} actionLabel={busy ? 'Saving…' : 'Save'}/>
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      {error ? <InlineError message={error} retry={() => void load()}/> : null}
      {saved ? <Surface contentStyle={s.notice}><Text style={s.noticeText}>Onboarding settings saved.</Text></Surface> : null}
      {loading ? <Surface contentStyle={s.card}><Text style={s.muted}>Loading onboarding…</Text></Surface> : null}
      {!loading ? <>
        <SectionTitle>Welcome</SectionTitle><Surface contentStyle={s.card}>
          <View style={s.switchRow}><View style={s.copy}><Text style={s.heading}>Enable onboarding</Text><Text style={s.muted}>Show this introduction to new members.</Text></View><Switch value={data.enabled} disabled={!canManage || busy} onValueChange={enabled => setData(current => ({ ...current, enabled }))}/></View>
          <Text style={s.label}>WELCOME TITLE</Text><TextInput value={data.welcome_title} onChangeText={welcome_title => setData(current => ({ ...current, welcome_title }))} editable={canManage && !busy} maxLength={100} placeholder="Welcome!" placeholderTextColor={mobileTheme.muted} style={s.input}/>
          <Text style={s.label}>WELCOME MESSAGE</Text><TextInput value={data.welcome_message} onChangeText={welcome_message => setData(current => ({ ...current, welcome_message }))} editable={canManage && !busy} multiline maxLength={1000} placeholder="Introduce your community…" placeholderTextColor={mobileTheme.muted} style={[s.input, s.multiline]}/>
          <Text style={s.label}>SERVER RULES</Text><TextInput value={data.rules_text} onChangeText={rules_text => setData(current => ({ ...current, rules_text }))} editable={canManage && !busy} multiline maxLength={5000} placeholder="Share the guidelines members should know…" placeholderTextColor={mobileTheme.muted} style={[s.input, s.multiline]}/>
        </Surface>
        <SectionTitle trailing={`${data.questions.length}/10`}>Questions</SectionTitle>
        {data.questions.map((question, qi) => <Surface key={question.id} contentStyle={s.card}>
          <View style={s.questionHeader}><Text style={s.questionTitle}>Question {qi + 1}</Text><Pressable disabled={!canManage || busy} onPress={() => setData(current => ({ ...current, questions: current.questions.filter(item => item.id !== question.id) }))}><Text style={s.remove}>Remove</Text></Pressable></View>
          <TextInput value={question.prompt} onChangeText={prompt => updateQuestion(question.id, item => ({ ...item, prompt }))} editable={canManage && !busy} multiline maxLength={300} placeholder="What should new members answer?" placeholderTextColor={mobileTheme.muted} style={[s.input, s.multilineSmall]}/>
          <View style={s.switchRow}><Text style={s.muted}>Answer required</Text><Switch value={question.required} disabled={!canManage || busy} onValueChange={required => updateQuestion(question.id, item => ({ ...item, required }))}/></View>
          {question.options.map((choice, ci) => <View key={choice.id} style={s.choiceCard}>
            <View style={s.choiceInputs}><TextInput value={choice.emoji} onChangeText={emoji => updateChoice(question.id, choice.id, { emoji })} editable={canManage && !busy} maxLength={4} placeholder="✨" placeholderTextColor={mobileTheme.muted} style={[s.input, s.emojiInput]}/><TextInput value={choice.label} onChangeText={label => updateChoice(question.id, choice.id, { label })} editable={canManage && !busy} maxLength={100} placeholder={`Choice ${ci + 1}`} placeholderTextColor={mobileTheme.muted} style={[s.input, { flex: 1 }]}/><Pressable disabled={!canManage || busy || question.options.length <= 1} onPress={() => updateQuestion(question.id, item => ({ ...item, options: item.options.filter(option => option.id !== choice.id) }))}><Text style={s.remove}>×</Text></Pressable></View>
            <View style={s.linkChoiceRow}><Text style={s.muted}>Role: {roles.find(item => item.id === choice.role_id)?.name || 'None'}</Text><Pressable disabled={!canManage || busy || !roles.length} onPress={() => chooseFrom(roles, choice.role_id, value => updateChoice(question.id, choice.id, { role_id: value }), 'No role')}><Text style={s.linkAction}>Change</Text></Pressable></View>
            <View style={s.linkChoiceRow}><Text style={s.muted}>Channel: {channels.find(item => item.id === choice.channel_id)?.name || 'None'}</Text><Pressable disabled={!canManage || busy || !channels.length} onPress={() => chooseFrom(channels, choice.channel_id, value => updateChoice(question.id, choice.id, { channel_id: value }), 'No channel')}><Text style={s.linkAction}>Change</Text></Pressable></View>
          </View>)}
          {question.options.length < 12 ? <PrimaryButton title="Add choice" secondary disabled={!canManage || busy} onPress={() => updateQuestion(question.id, item => ({ ...item, options: [...item.options, emptyChoice(item.options.length)] }))}/> : null}
        </Surface>)}
        {data.questions.length < 10 ? <PrimaryButton title="＋ Add question" secondary disabled={!canManage || busy} onPress={() => setData(current => ({ ...current, questions: [...current.questions, { id: newID(), prompt: '', required: false, position: current.questions.length, options: [emptyChoice(0)] }] }))}/> : null}
        {!canManage ? <Text style={s.muted}>Server management permission is required to edit onboarding.</Text> : null}
      </> : null}
    </ScrollView>
  </ScreenFrame>;
}
const s = StyleSheet.create({ content: { paddingHorizontal: 14, paddingBottom: 100, gap: 3 }, card: { padding: 14, gap: 11 }, heading: { color: mobileTheme.text, fontSize: 15, fontWeight: '700' }, questionTitle: { color: mobileTheme.text, fontSize: 15, fontWeight: '700' }, muted: { color: mobileTheme.muted, fontSize: 12, lineHeight: 18 }, label: { color: mobileTheme.muted, fontSize: 10, fontWeight: '800', letterSpacing: 0.9 }, input: { minHeight: 44, borderRadius: 11, borderWidth: 1, borderColor: mobileTheme.border, backgroundColor: mobileTheme.background, color: mobileTheme.text, paddingHorizontal: 12, fontSize: 14 }, multiline: { minHeight: 86, paddingVertical: 10, textAlignVertical: 'top' }, multilineSmall: { minHeight: 66, paddingVertical: 10, textAlignVertical: 'top' }, switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, copy: { flex: 1, gap: 3 }, questionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, remove: { color: mobileTheme.danger, fontWeight: '700', padding: 6 }, choiceCard: { backgroundColor: mobileTheme.background, borderColor: mobileTheme.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 9, gap: 7 }, choiceInputs: { flexDirection: 'row', alignItems: 'center', gap: 7 }, emojiInput: { width: 52, textAlign: 'center', paddingHorizontal: 4 }, linkChoiceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, linkAction: { color: mobileTheme.accent, fontSize: 12, fontWeight: '700', padding: 4 }, notice: { padding: 12 }, noticeText: { color: mobileTheme.accent, fontWeight: '700' } });
