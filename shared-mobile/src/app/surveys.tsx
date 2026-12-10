import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { mobileTheme, Header, InlineError, PrimaryButton, ScreenFrame, SectionTitle, Surface} from '../components/AppChrome';
import { NativeGradient } from '../components/NativeGradient';
import { api } from '../core/api/client';
import { useApp } from '../core/state/app-context';

type Question = { id: string; question: string; type: 'short_text' | 'long_text' | 'single_choice' | 'multiple_choice' | 'rating' | string; required?: boolean; options?: string[]; scale_min?: number; scale_max?: number; scale_min_label?: string; scale_max_label?: string };
type Survey = { id: string; title: string; description?: string; prompt_title?: string; prompt_body?: string; questions: Question[] };

export default function SurveysRoute() {
  const { token } = useApp();
  const [survey, setSurvey] = useState<Survey | null>(null);
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({});
  const [taking, setTaking] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError(null); setNotice(null);
    try { const response = await api.get<{ survey: Survey | null }>('/api/surveys/prompt', token); setSurvey(response.survey || null); setAnswers({}); setTaking(false); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not check for community surveys.'); }
    finally { setLoading(false); }
  }, [token]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  function setAnswer(id: string, value: string | string[]) { setAnswers(current => ({ ...current, [id]: value })); }

  async function dismiss() {
    if (!token || !survey) return;
    setBusy(true); setError(null);
    try { await api.post(`/api/surveys/${encodeURIComponent(survey.id)}/dismiss`, { days: 7 }, token); setSurvey(null); setTaking(false); setNotice('You can find another survey here later.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not dismiss this survey.'); }
    finally { setBusy(false); }
  }

  async function submit() {
    if (!token || !survey) return;
    const values: Record<string, string | string[]> = {};
    for (const question of survey.questions) {
      const value = answers[question.id];
      const hasAnswer = Array.isArray(value) ? value.length > 0 : Boolean(value?.trim());
      if (question.required && !hasAnswer) { setError(`Please answer: ${question.question}`); return; }
      values[question.id] = value ?? (question.type === 'multiple_choice' ? [] : '');
    }
    setBusy(true); setError(null);
    try { await api.post(`/api/surveys/${encodeURIComponent(survey.id)}/responses`, { answers: values }, token); setSurvey(null); setTaking(false); setNotice('Thanks for sharing your feedback.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not send your survey answers.'); }
    finally { setBusy(false); }
  }

  return (
    <ScreenFrame>
      <Header title="Surveys & Feedback" onBack action={() => void load()} actionLabel="↻" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {error ? <InlineError message={error} retry={() => void load()} /> : null}
        {notice ? <Surface contentStyle={styles.notice}><Text style={styles.noticeText}>✓  {notice}</Text></Surface> : null}
        {loading ? <Surface contentStyle={styles.empty}><Text style={styles.muted}>Checking for surveys…</Text></Surface> : null}
        {!loading && !survey ? <Surface contentStyle={styles.empty}><Text style={styles.emptyIcon}>☷</Text><Text style={styles.emptyTitle}>No Surveys Right Now</Text><Text style={styles.muted}>There are no community surveys available for your account. Check back later.</Text></Surface> : null}
        {survey && !taking ? <>
          <Surface style={styles.hero} contentStyle={styles.heroContent}>
            <NativeGradient colors={[mobileTheme.accent, '#8653D8', '#372A68']} startPoint={{ x: 0, y: 0 }} endPoint={{ x: 1, y: 1 }} />
            <Text style={styles.heroEyebrow}>ORBYTE FEEDBACK</Text>
            <Text style={styles.heroTitle}>{survey.prompt_title || 'Help improve Orbyte'}</Text>
            <Text style={styles.heroCopy}>{survey.prompt_body || 'Share feedback with the Orbyte team.'}</Text>
          </Surface>
          <Surface contentStyle={styles.detailCard}>
            <Text style={styles.surveyTitle}>{survey.title}</Text>
            {survey.description ? <Text style={styles.muted}>{survey.description}</Text> : null}
            <Text style={styles.helper}>☷  {survey.questions.length} questions</Text>
          </Surface>
          <Text style={styles.privacy}>Your responses are linked to your Orbyte account and can be viewed by Orbyte administrators with survey access.</Text>
          <PrimaryButton title="Take Survey" onPress={() => { setTaking(true); setError(null); }} />
          <PrimaryButton title={busy ? 'Saving…' : 'Not now'} secondary onPress={() => void dismiss()} disabled={busy} />
        </> : null}
        {survey && taking ? <>
          <SectionTitle>{survey.title}</SectionTitle>
          {survey.description ? <Text style={styles.muted}>{survey.description}</Text> : null}
          {survey.questions.map((question, index) => <QuestionInput key={question.id} question={question} index={index} value={answers[question.id]} onChange={value => setAnswer(question.id, value)} />)}
          <PrimaryButton title={busy ? 'Sending…' : 'Submit Answers'} onPress={() => void submit()} disabled={busy} />
          <PrimaryButton title="Not now" secondary onPress={() => void dismiss()} disabled={busy} />
        </> : null}
      </ScrollView>
    </ScreenFrame>
  );
}

function QuestionInput({ question, index, value, onChange }: { question: Question; index: number; value?: string | string[]; onChange: (value: string | string[]) => void }) {
  const selected = Array.isArray(value) ? value : [];
  return <Surface contentStyle={styles.question}>
    <Text style={styles.questionTitle}>{index + 1}. {question.question}{question.required ? ' *' : ''}</Text>
    {question.type === 'short_text' || question.type === 'long_text' ? <TextInput value={typeof value === 'string' ? value : ''} onChangeText={onChange} placeholder="Your answer" placeholderTextColor={mobileTheme.muted} maxLength={question.type === 'long_text' ? 6000 : 1000} multiline={question.type === 'long_text'} style={[styles.input, question.type === 'long_text' && styles.longInput]} /> : null}
    {question.type === 'single_choice' ? (question.options || []).map(option => <Pressable key={option} onPress={() => onChange(option)} style={styles.choiceRow}><Text style={styles.choiceMark}>{value === option ? '◉' : '○'}</Text><Text style={styles.choiceText}>{option}</Text></Pressable>) : null}
    {question.type === 'multiple_choice' ? (question.options || []).map(option => <Pressable key={option} onPress={() => onChange(selected.includes(option) ? selected.filter(item => item !== option) : [...selected, option])} style={styles.choiceRow}><Text style={styles.choiceMark}>{selected.includes(option) ? '☑' : '□'}</Text><Text style={styles.choiceText}>{option}</Text></Pressable>) : null}
    {question.type === 'rating' ? <><View style={styles.ratings}>{Array.from({ length: Math.max(1, (question.scale_max || 5) - (question.scale_min || 1) + 1) }, (_, offset) => String((question.scale_min || 1) + offset)).map(item => <Pressable key={item} onPress={() => onChange(item)} style={[styles.ratingButton, value === item && styles.ratingSelected]}><Text style={styles.ratingText}>{item}</Text></Pressable>)}</View><View style={styles.scaleLabels}><Text style={styles.helper}>{question.scale_min_label}</Text><Text style={styles.helper}>{question.scale_max_label}</Text></View></> : null}
    {!['short_text', 'long_text', 'single_choice', 'multiple_choice', 'rating'].includes(question.type) ? <Text style={styles.muted}>This question type can’t be answered in this app version yet.</Text> : null}
  </Surface>;
}

const styles = StyleSheet.create({
  content: { paddingBottom: 118, gap: 10 }, hero: { minHeight: 190, borderRadius: 24, marginTop: 8, overflow: 'hidden', backgroundColor: '#5149B5' }, heroContent: { flex: 1, justifyContent: 'flex-end', padding: 21, gap: 8 }, heroEyebrow: { color: 'rgba(255,255,255,0.76)', letterSpacing: 2, fontSize: 10, fontWeight: '800' }, heroTitle: { color: '#fff', fontSize: 22, fontWeight: '800' }, heroCopy: { color: 'rgba(255,255,255,0.87)', fontSize: 14, lineHeight: 19 }, detailCard: { gap: 8 }, surveyTitle: { color: mobileTheme.text, fontSize: 18, fontWeight: '800' }, muted: { color: mobileTheme.muted, fontSize: 13, lineHeight: 19 }, helper: { color: mobileTheme.muted, fontSize: 11 }, privacy: { color: mobileTheme.muted, fontSize: 12, lineHeight: 18, paddingHorizontal: 4 }, empty: { minHeight: 190, alignItems: 'center', justifyContent: 'center', padding: 20, gap: 8 }, emptyIcon: { color: mobileTheme.muted, fontSize: 38 }, emptyTitle: { color: mobileTheme.text, fontSize: 18, fontWeight: '800' }, notice: { marginTop: 8 }, noticeText: { color: '#75d49b', fontWeight: '600' }, question: { gap: 10 }, questionTitle: { color: '#f1f1f4', fontSize: 15, fontWeight: '700', lineHeight: 21 }, input: { minHeight: 45, borderRadius: 13, borderWidth: 1, borderColor: '#37373e', backgroundColor: mobileTheme.background, paddingHorizontal: 12, color: '#fff' }, longInput: { minHeight: 100, paddingTop: 12, textAlignVertical: 'top' }, choiceRow: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 10 }, choiceMark: { color: '#9fa8ff', fontSize: 19, width: 22 }, choiceText: { color: '#dedee4', fontSize: 14 }, ratings: { flexDirection: 'row', gap: 8 }, ratingButton: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2c2c34' }, ratingSelected: { backgroundColor: mobileTheme.accent }, ratingText: { color: '#fff', fontWeight: '700' }, scaleLabels: { flexDirection: 'row', justifyContent: 'space-between' },
});
