import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { mobileTheme, Header, InlineError, PrimaryButton, ScreenFrame, SectionTitle, Surface} from '../components/AppChrome';
import { api } from '../core/api/client';
import { useApp } from '../core/state/app-context';

const categories = ['I don’t like it', 'Spam', 'Abuse or harassment', 'Harmful misinformation or glorifying violence', 'Exposing private identifying information', 'Something else'];
const subcategories: Record<string, string[]> = {
  'Abuse or harassment': ['Verbally harassing me or someone else', 'Using rude, vulgar, or offensive language', 'Promoting hate based on identity or vulnerability', 'Explicit, graphic, or unwanted sexual content', 'Threatening violence or real world harm', 'Content targeting or involving a minor'],
  Spam: ['Repeated or unwanted spam', 'Automating an account or abusing the Orbyte API'],
  'Harmful misinformation or glorifying violence': ['Promoting harmful misinformation', 'Glorifying violence or real-world harm'],
  'Exposing private identifying information': ['This reveals private information or promotes doxxing'],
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
  return <ScreenFrame><Header title="Report Message" onBack/>
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.heroTitle}>Report Message</Text>
      <Text style={styles.intro}>Please select the option that best describes the problem.</Text>
      <Surface contentStyle={styles.selectedMessage}><Text style={styles.messageLabel}>Selected message</Text><Text style={styles.messageValue}>{String(type)} · {String(id).slice(0, 18) || 'Unknown message'}</Text></Surface>
      <SectionTitle>Report category</SectionTitle>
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

const styles = StyleSheet.create({ content: { paddingBottom: 40 }, heroTitle: { color: mobileTheme.text, fontSize: 24, fontWeight: '800', marginTop: 10 }, intro: { color: mobileTheme.muted, lineHeight: 20, fontSize: 14, marginTop: 5, marginBottom: 16 }, selectedMessage: { padding: 15, marginBottom: 12 }, messageLabel: { color: mobileTheme.muted, fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.8, fontWeight: '700' }, messageValue: { color: mobileTheme.text, fontSize: 14, marginTop: 6 }, selectRow: { paddingHorizontal: 8, paddingVertical: 12, gap: 4, borderBottomColor: 'rgba(130,130,140,0.14)', borderBottomWidth: StyleSheet.hairlineWidth }, label: { color: '#92929c', fontSize: 12 }, selected: { color: mobileTheme.text, fontSize: 14, lineHeight: 20 }, choices: { paddingTop: 5 }, choice: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 8, borderTopColor: 'rgba(130,130,140,0.11)', borderTopWidth: StyleSheet.hairlineWidth, gap: 8 }, choiceText: { color: mobileTheme.text, flex: 1, fontSize: 13, lineHeight: 18 }, radio: { color: '#8d96ff', width: 24, textAlign: 'center' }, details: { minHeight: 112, color: 'white', backgroundColor: mobileTheme.surface, borderRadius: 15, padding: 13, textAlignVertical: 'top', marginBottom: 18 } });
