import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { mobileTheme, Header, InlineError, PrimaryButton, ScreenFrame, SectionTitle, Surface} from '../components/AppChrome';
import { NativeGradient } from '../components/NativeGradient';
import { api } from '../core/api/client';
import { useApp } from '../core/state/app-context';

type Submission = {
  id: string;
  video_url: string;
  title: string;
  notes?: string;
  status: string;
  submitted_at: number;
  review_note?: string;
};

export default function CreatorProgramRoute() {
  const { token } = useApp();
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [title, setTitle] = useState('');
  const [videoURL, setVideoURL] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const response = await api.get<{ submissions: Submission[] }>('/api/creator/submissions', token);
      setSubmissions(response.submissions || []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load your video submissions.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function submit() {
    if (!token || !title.trim() || !videoURL.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await api.post<{ submission: Submission }>('/api/creator/submissions', {
        title: title.trim(), video_url: videoURL.trim(), notes: notes.trim(),
      }, token);
      if (response.submission) setSubmissions(current => [response.submission, ...current]);
      else await load();
      setTitle(''); setVideoURL(''); setNotes('');
      setNotice('Your video was submitted for admin review.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not submit your video.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenFrame>
      <Header title="Creator Program" onBack />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Surface style={styles.hero} contentStyle={styles.heroContent}>
          <NativeGradient colors={[mobileTheme.accent, '#8653D8', '#372A68']} startPoint={{ x: 0, y: 0 }} endPoint={{ x: 1, y: 1 }} />
          <Text style={styles.heroIcon}>▶</Text>
          <Text style={styles.heroTitle}>Make Orbyte videos. Get rewarded.</Text>
          <Text style={styles.heroCopy}>Accepted videos earn one free month of Orbyte Plus, 25 Diamonds, and the Contributor badge. Each video is reviewed by an admin.</Text>
        </Surface>

        <SectionTitle>Submit a video</SectionTitle>
        <Surface contentStyle={styles.form}>
          <Text style={styles.label}>Video title</Text>
          <TextInput value={title} onChangeText={setTitle} placeholder="Give your video a title" placeholderTextColor={mobileTheme.muted} style={styles.input} maxLength={120} />
          <Text style={styles.label}>Video link</Text>
          <TextInput value={videoURL} onChangeText={setVideoURL} placeholder="https://…" placeholderTextColor={mobileTheme.muted} style={styles.input} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
          <Text style={styles.label}>Notes for reviewers · optional</Text>
          <TextInput value={notes} onChangeText={setNotes} placeholder="Anything our reviewers should know?" placeholderTextColor={mobileTheme.muted} style={[styles.input, styles.notes]} multiline maxLength={1000} />
          <PrimaryButton title={busy ? 'Submitting…' : 'Submit for review'} onPress={() => void submit()} disabled={busy || !title.trim() || !videoURL.trim()} />
          <Text style={styles.helper}>You can have up to five videos awaiting review.</Text>
        </Surface>

        {notice ? <Surface contentStyle={styles.notice}><Text style={styles.noticeText}>✓  {notice}</Text></Surface> : null}
        {error ? <InlineError message={error} retry={() => void load()} /> : null}
        <SectionTitle>Your submissions</SectionTitle>
        {loading && submissions.length === 0 ? <Surface contentStyle={styles.empty}><Text style={styles.bodyCopy}>Loading submissions…</Text></Surface> : null}
        {!loading && submissions.length === 0 ? <Surface contentStyle={styles.empty}><Text style={styles.emptyIcon}>▣</Text><Text style={styles.emptyTitle}>No videos submitted</Text><Text style={styles.bodyCopy}>Submit an HTTPS video link to start your creator review.</Text></Surface> : null}
        {submissions.map(item => <SubmissionCard key={item.id} submission={item} />)}
      </ScrollView>
    </ScreenFrame>
  );
}

function SubmissionCard({ submission }: { submission: Submission }) {
  const status = submission.status.toLowerCase();
  const color = status === 'accepted' ? '#56ce91' : status === 'rejected' ? '#f16b76' : '#e8a84f';
  const date = submission.submitted_at > 10_000_000_000 ? submission.submitted_at : submission.submitted_at * 1000;
  return (
    <Surface contentStyle={styles.submission}>
      <View style={styles.submissionHead}>
        <View style={styles.submissionTitleBlock}><Text style={styles.submissionTitle}>{submission.title}</Text><Text style={styles.submissionDate}>{Number.isFinite(date) && date > 0 ? new Date(date).toLocaleDateString() : 'Date unavailable'}</Text></View>
        <Text style={[styles.status, { color, backgroundColor: `${color}20` }]}>{status.charAt(0).toUpperCase() + status.slice(1)}</Text>
      </View>
      {submission.notes ? <Text style={styles.bodyCopy}>{submission.notes}</Text> : null}
      <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(submission.video_url)}><Text style={styles.videoLink}>↗  Open submitted video</Text></Pressable>
      {status === 'accepted' ? <Text style={styles.reward}>✦  +30 days Plus · +25 Diamonds · Contributor badge</Text> : null}
      {submission.review_note ? <Text style={styles.reviewNote}>Review note: {submission.review_note}</Text> : null}
    </Surface>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 118 }, hero: { minHeight: 215, borderRadius: 24, marginTop: 7, overflow: 'hidden', backgroundColor: '#5149B5' }, heroContent: { padding: 20, gap: 10 }, heroIcon: { color: '#fff', fontSize: 32, fontWeight: '900' }, heroTitle: { color: '#fff', fontSize: 23, fontWeight: '800', lineHeight: 29 }, heroCopy: { color: 'rgba(255,255,255,0.87)', fontSize: 14, lineHeight: 20 },
  form: { gap: 9 }, label: { color: '#c3c3cc', fontWeight: '700', fontSize: 12, marginTop: 4 }, input: { minHeight: 46, backgroundColor: mobileTheme.background, color: '#fff', borderRadius: 13, paddingHorizontal: 13, borderWidth: 1, borderColor: mobileTheme.raised }, notes: { minHeight: 92, paddingTop: 12, textAlignVertical: 'top' }, helper: { color: '#8f8f99', fontSize: 12, lineHeight: 17 }, notice: { marginTop: 10 }, noticeText: { color: '#76d79e', fontWeight: '600' },
  empty: { alignItems: 'center', paddingVertical: 28, gap: 8 }, emptyIcon: { fontSize: 34, color: mobileTheme.muted }, emptyTitle: { color: mobileTheme.text, fontWeight: '800', fontSize: 17 }, bodyCopy: { color: mobileTheme.muted, fontSize: 13, lineHeight: 19 }, submission: { gap: 10 }, submissionHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 }, submissionTitleBlock: { flex: 1 }, submissionTitle: { color: mobileTheme.text, fontSize: 16, fontWeight: '700' }, submissionDate: { color: '#8d8d97', fontSize: 11, marginTop: 4 }, status: { overflow: 'hidden', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, fontSize: 11, fontWeight: '800' }, videoLink: { color: mobileTheme.accent, fontWeight: '700', fontSize: 13 }, reward: { color: '#6fd69b', fontSize: 12, fontWeight: '700' }, reviewNote: { color: mobileTheme.muted, fontSize: 12, lineHeight: 18 },
});
