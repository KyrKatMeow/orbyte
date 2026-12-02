import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Header, InlineError, PrimaryButton, ScreenFrame, SectionTitle, Surface } from '../components/AppChrome';
import { api } from '../core/api/client';
import { useApp } from '../core/state/app-context';

const categories = ['Child safety', 'Hate speech', 'Spam', 'Hacks, cheats or phishing', 'Revealing private information', 'Scamming', 'Something else'];
const subcategories: Record<string, string[]> = {
  'Child safety': ['This may involve a minor or child safety concern', 'This contains or promotes CSAM'],
  'Hate speech': ['This contains hateful content targeting protected traits'],
  Spam: ['Repeated or unwanted spam', 'Automating an account or abusing the Orbyte API'],
  'Hacks, cheats or phishing': ['This promotes malware, phishing, hacking or cheating'],
  'Revealing private information': ['This reveals private information or promotes doxxing'],
  Scamming: ['This is scamming users', 'This is promoting a scam'],
  'Something else': ['Something else'],
};
export default function ReportRoute() {
  const { type = 'message', id = '' } = useLocalSearchParams<{ type?: string; id?: string }>();
  const { token } = useApp(); const [reason, setReason] = useState('Something else'); const [subcategory, setSubcategory] = useState('Something else');
  const [details, setDetails] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null); const [section, setSection] = useState<'category' | 'subcategory' | null>(null);
  async function submit() {
    if (!token || !id || busy) return; setBusy(true); setError(null);
    try { await api.post('/api/reports', { target_type: String(type), target_id: String(id), reason, subcategory, details: details.trim() }, token); router.back(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not submit this report.'); }
    finally { setBusy(false); }
  }
  function selectReason(value: string) { setReason(value); const first = subcategories[value]?.[0] || 'Something else'; setSubcategory(first); setSection(null); }
  const choices = section === 'category' ? categories : section === 'subcategory' ? subcategories[reason] || ['Something else'] : [];
  return <ScreenFrame><Header title={`Report ${String(type)}`} onBack/>
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.intro}>Orbyte’s Trust & Safety team will review your report. Choose the closest reason and include any helpful context.</Text>
      <SectionTitle>Reason</SectionTitle>
      <Surface contentStyle={{ paddingVertical: 4 }}>
        <Pressable style={styles.selectRow} onPress={() => setSection(section === 'category' ? null : 'category')}><Text style={styles.label}>Category</Text><Text style={styles.selected}>{reason}  ›</Text></Pressable>
        <Pressable style={styles.selectRow} onPress={() => setSection(section === 'subcategory' ? null : 'subcategory')}><Text style={styles.label}>Details</Text><Text style={styles.selected} numberOfLines={2}>{subcategory}  ›</Text></Pressable>
        {section ? <View style={styles.choices}>{choices.map(value => <Pressable key={value} style={styles.choice} onPress={() => section === 'category' ? selectReason(value) : (setSubcategory(value), setSection(null))}><Text style={styles.choiceText}>{value}</Text><Text style={styles.radio}>{value === (section === 'category' ? reason : subcategory) ? '●' : '○'}</Text></Pressable>)}</View> : null}
      </Surface>
      <SectionTitle>Additional details</SectionTitle>
      <TextInput style={styles.details} placeholder="What should our team know? (optional)" placeholderTextColor="#82828b" multiline value={details} onChangeText={setDetails}/>
      {error ? <InlineError message={error}/> : null}
      <PrimaryButton title={busy ? 'Submitting…' : 'Submit report'} onPress={() => void submit()} disabled={busy || !id}/>
    </ScrollView>
  </ScreenFrame>;
}

const styles = StyleSheet.create({ content: { paddingBottom: 40 }, intro: { color: '#a0a0aa', lineHeight: 20, fontSize: 13, marginTop: 10 }, selectRow: { paddingHorizontal: 8, paddingVertical: 12, gap: 4, borderBottomColor: 'rgba(130,130,140,0.14)', borderBottomWidth: StyleSheet.hairlineWidth }, label: { color: '#92929c', fontSize: 12 }, selected: { color: '#f5f5f7', fontSize: 14, lineHeight: 20 }, choices: { paddingTop: 5 }, choice: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 8, borderTopColor: 'rgba(130,130,140,0.11)', borderTopWidth: StyleSheet.hairlineWidth, gap: 8 }, choiceText: { color: '#ededf0', flex: 1, fontSize: 13, lineHeight: 18 }, radio: { color: '#8d96ff', width: 24, textAlign: 'center' }, details: { minHeight: 112, color: 'white', backgroundColor: '#202025', borderRadius: 15, padding: 13, textAlignVertical: 'top', marginBottom: 18 } });
