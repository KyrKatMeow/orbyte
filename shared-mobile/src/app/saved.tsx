import { useCallback, useState } from 'react';
import { useFocusEffect, router, useLocalSearchParams } from 'expo-router';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { mobileTheme, Header, InlineError, PrimaryButton, ScreenFrame, SectionTitle, Surface} from '../components/AppChrome';
import { OrbyteImage } from '../components/OrbyteImage';
import { api } from '../core/api/client';
import { useApp } from '../core/state/app-context';

type Reminder = { id: string; text: string; remind_at: number; status: string; source_label?: string; created_at?: number };
type SavedSettings = { display_name: string; avatar_url?: string | null };
const REMINDER_BASE_TIME = Date.now();

export default function SavedMessagesRoute() {
  const { sourceKind, sourceMessageId, sourceText, sourceLabel } = useLocalSearchParams<{ sourceKind?: 'dm' | 'channel'; sourceMessageId?: string; sourceText?: string; sourceLabel?: string }>();
  const { token, bootstrap, refresh } = useApp();
  const [settings, setSettings] = useState<SavedSettings>({ display_name: 'Saved Messages' });
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [name, setName] = useState('Saved Messages');
  const [reminderText, setReminderText] = useState(sourceText || '');
  const [sourceActive, setSourceActive] = useState(Boolean(sourceKind && sourceMessageId));
  const [when, setWhen] = useState<'hour' | 'tomorrow' | 'week' | 'custom'>('hour');
  const initialReminderDate = new Date(REMINDER_BASE_TIME + 60 * 60 * 1000);
  const [customReminderDate, setCustomReminderDate] = useState(initialReminderDate);
  const [webDate, setWebDate] = useState(() => localDateValue(initialReminderDate));
  const [webTime, setWebTime] = useState(() => localTimeValue(initialReminderDate));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      const [saved, reminderList] = await Promise.all([
        api.get<{ settings: SavedSettings }>('/api/saved-messages', token),
        api.get<{ reminders: Reminder[] }>('/api/reminders', token),
      ]);
      const current = saved.settings || { display_name: 'Saved Messages' };
      setSettings(current); setName(current.display_name || 'Saved Messages');
      setReminders((reminderList.reminders || []).sort((a, b) => a.remind_at - b.remind_at));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load saved messages and reminders.');
    } finally { setLoading(false); }
  }, [token]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function saveName() {
    if (!token || !name.trim()) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const result = await api.patch<{ settings: SavedSettings }>('/api/saved-messages', { display_name: name.trim() }, token);
      const current = result.settings || { display_name: name.trim() };
      setSettings(current); setName(current.display_name); setNotice('Saved Messages name updated.');
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save this name.'); }
    finally { setBusy(false); }
  }

  async function openSavedMessages() {
    await refresh();
    const savedDM = bootstrap?.dms.find(dm => dm.is_saved_messages || dm.display_name === settings.display_name);
    if (!savedDM) { setError('Saved Messages is not available in this account yet.'); return; }
    router.push({ pathname: '/conversation/[kind]/[id]', params: { kind: 'dm', id: savedDM.id, title: settings.display_name } });
  }

  async function createReminder() {
    if (!token || !reminderText.trim()) return;
    const delay = when === 'hour' ? 60 * 60 * 1000 : when === 'tomorrow' ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
    const remindAt = when === 'custom' ? customReminderDate.getTime() : Date.now() + delay;
    if (remindAt < Date.now() + 10_000 || remindAt > Date.now() + 366 * 24 * 60 * 60 * 1000) {
      setError('Choose a time at least 10 seconds from now and within the next year.'); return;
    }
    setBusy(true); setError(null); setNotice(null);
    try {
      await api.post('/api/reminders', { text: reminderText.trim(), remind_at: remindAt, ...(sourceActive && sourceKind && sourceMessageId ? { source_kind: sourceKind, source_message_id: sourceMessageId } : {}) }, token);
      setReminderText(''); setSourceActive(false); setNotice('Reminder set. It will arrive in Saved Messages.'); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not create this reminder.'); }
    finally { setBusy(false); }
  }

  async function cancelReminder(id: string) {
    if (!token) return;
    try { await api.delete(`/api/reminders/${encodeURIComponent(id)}`, token); setReminders(current => current.filter(item => item.id !== id)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not cancel this reminder.'); }
  }

  return (
    <ScreenFrame>
      <Header title="Saved Messages" onBack />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {error ? <InlineError message={error} retry={() => void load()} /> : null}
        {notice ? <Surface contentStyle={styles.notice}><Text style={styles.noticeText}>✓  {notice}</Text></Surface> : null}
        <SectionTitle>Your private chat</SectionTitle>
        <Surface contentStyle={styles.savedCard}>
          <View style={styles.savedHeader}>
            <View style={styles.avatar}><Text style={styles.avatarFallback}>✦</Text><OrbyteImage uri={settings.avatar_url} style={StyleSheet.absoluteFill} /></View>
            <View style={styles.savedIdentity}><Text style={styles.savedTitle}>{settings.display_name || 'Saved Messages'}</Text><Text style={styles.muted}>Private notes, visible only to you</Text></View>
          </View>
          <TextInput value={name} onChangeText={setName} style={styles.input} maxLength={40} placeholder="Saved Messages name" placeholderTextColor={mobileTheme.muted} />
          <PrimaryButton title={busy ? 'Saving…' : 'Save Name'} onPress={() => void saveName()} disabled={busy || !name.trim()} />
          <PrimaryButton title="Open Saved Messages" secondary onPress={() => void openSavedMessages()} />
          <Text style={styles.helper}>Reminders are delivered to this chat when they’re due.</Text>
        </Surface>

        <SectionTitle>New reminder</SectionTitle>
        <Surface contentStyle={styles.form}>
          {sourceActive ? <View><Text style={styles.savedTitle}>From message</Text><Text numberOfLines={3} style={styles.muted}>{sourceText || 'Attachment or shared message'}</Text><Text style={styles.helper}>This reminder will keep a reference to the original {sourceLabel || 'message'}.</Text></View> : null}
          <TextInput value={reminderText} onChangeText={setReminderText} style={[styles.input, styles.multiline]} multiline maxLength={1000} placeholder="What should I remind you about?" placeholderTextColor={mobileTheme.muted} />
          <View style={styles.whenRow}>{([
            ['hour', 'In 1 hour'], ['tomorrow', 'Tomorrow'], ['week', 'Next week'], ['custom', 'Choose time'],
          ] as const).map(([key, label]) => <Pressable key={key} onPress={() => setWhen(key)} style={[styles.whenButton, when === key && styles.whenSelected]}><Text style={[styles.whenText, when === key && styles.whenTextSelected]}>{label}</Text></Pressable>)}</View>
          {when === 'custom' ? <View style={styles.customTime}>
            <Text style={styles.helper}>Choose a date and time (within the next year)</Text>
            {Platform.OS === 'web' ? <View style={styles.webTimeRow}>
              <TextInput accessibilityLabel="Reminder date" value={webDate} onChangeText={value => { setWebDate(value); const parsed = parseLocalDateTime(value, webTime); if (parsed) setCustomReminderDate(parsed); }} style={[styles.input, styles.webTimeInput]} placeholder="YYYY-MM-DD" placeholderTextColor={mobileTheme.muted} />
              <TextInput accessibilityLabel="Reminder time" value={webTime} onChangeText={value => { setWebTime(value); const parsed = parseLocalDateTime(webDate, value); if (parsed) setCustomReminderDate(parsed); }} style={[styles.input, styles.webTimeInput]} placeholder="HH:MM" placeholderTextColor={mobileTheme.muted} />
            </View> : <View style={styles.nativeTimePickers}>
              <DateTimePicker value={customReminderDate} mode="date" display="compact" presentation="dialog" minimumDate={new Date(REMINDER_BASE_TIME + 10_000)} maximumDate={new Date(REMINDER_BASE_TIME + 366 * 24 * 60 * 60 * 1000)} accentColor={mobileTheme.accent} themeVariant="dark" onValueChange={(_, date) => { setCustomReminderDate(date); }} />
              <DateTimePicker value={customReminderDate} mode="time" display="compact" presentation="dialog" is24Hour accentColor={mobileTheme.accent} themeVariant="dark" onValueChange={(_, date) => { setCustomReminderDate(current => { const next = new Date(current); next.setHours(date.getHours(), date.getMinutes(), 0, 0); return next; }); }} />
            </View>}
            <Text style={styles.helper}>Selected: {customReminderDate.toLocaleString()}</Text>
          </View> : null}
          <PrimaryButton title={busy ? 'Working…' : 'Set Reminder'} onPress={() => void createReminder()} disabled={busy || !reminderText.trim()} />
        </Surface>

        <SectionTitle>Reminders</SectionTitle>
        {loading ? <Surface contentStyle={styles.empty}><Text style={styles.muted}>Loading reminders…</Text></Surface> : null}
        {!loading && reminders.length === 0 ? <Surface contentStyle={styles.empty}><Text style={styles.emptyIcon}>♧</Text><Text style={styles.emptyTitle}>No Reminders</Text><Text style={styles.muted}>Set a reminder above or create one from a message.</Text></Surface> : null}
        {reminders.map(reminder => {
          const timestamp = reminder.remind_at > 10_000_000_000 ? reminder.remind_at : reminder.remind_at * 1000;
          const pending = reminder.status === 'pending';
          return <Surface key={reminder.id} contentStyle={styles.reminder}>
            <View style={styles.reminderIcon}><Text style={styles.reminderGlyph}>{pending ? '♧' : '✓'}</Text></View>
            <View style={styles.reminderCopy}><Text style={styles.reminderText}>{reminder.text}</Text><Text style={styles.muted}>{Number.isFinite(timestamp) ? new Date(timestamp).toLocaleString() : 'Date unavailable'}</Text>{reminder.source_label ? <Text style={styles.helper}>From {reminder.source_label}</Text> : null}<Text style={styles.helper}>{reminder.status.charAt(0).toUpperCase() + reminder.status.slice(1)}</Text></View>
            {pending ? <Pressable accessibilityRole="button" onPress={() => void cancelReminder(reminder.id)}><Text style={styles.cancel}>Cancel</Text></Pressable> : null}
          </Surface>;
        })}
      </ScrollView>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 118 }, savedCard: { gap: 11 }, savedHeader: { flexDirection: 'row', alignItems: 'center', gap: 13, marginBottom: 3 }, avatar: { height: 54, width: 54, borderRadius: 27, overflow: 'hidden', backgroundColor: '#5965d9', alignItems: 'center', justifyContent: 'center' }, avatarFallback: { color: '#fff', fontSize: 22, fontWeight: '800' }, savedIdentity: { flex: 1, gap: 3 }, savedTitle: { color: mobileTheme.text, fontWeight: '800', fontSize: 16 }, muted: { color: '#9898a2', fontSize: 12, lineHeight: 18 }, input: { minHeight: 46, backgroundColor: mobileTheme.background, color: '#fff', borderRadius: 13, paddingHorizontal: 13, borderWidth: 1, borderColor: mobileTheme.raised }, helper: { color: mobileTheme.muted, fontSize: 11, lineHeight: 16 }, form: { gap: 10 }, multiline: { minHeight: 82, paddingTop: 12, textAlignVertical: 'top' }, whenRow: { flexDirection: 'row', gap: 7, flexWrap: 'wrap' }, whenButton: { flexGrow: 1, flexBasis: '22%', paddingVertical: 10, borderRadius: 12, backgroundColor: '#2a2a31', alignItems: 'center' }, whenSelected: { backgroundColor: '#4a54bd' }, whenText: { color: '#c4c4cd', fontWeight: '600', fontSize: 11 }, whenTextSelected: { color: '#fff' }, customTime: { gap: 8, padding: 12, borderRadius: 12, backgroundColor: mobileTheme.background }, webTimeRow: { flexDirection: 'row', gap: 8 }, webTimeInput: { flex: 1 }, nativeTimePickers: { flexDirection: 'row', gap: 10, alignItems: 'center' }, empty: { alignItems: 'center', gap: 8, paddingVertical: 26 }, emptyIcon: { color: '#91919c', fontSize: 30 }, emptyTitle: { color: mobileTheme.text, fontSize: 16, fontWeight: '800' }, reminder: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 }, reminderIcon: { width: 25, alignItems: 'center', paddingTop: 2 }, reminderGlyph: { color: mobileTheme.accent, fontSize: 18 }, reminderCopy: { flex: 1, gap: 4 }, reminderText: { color: mobileTheme.text, fontSize: 14, lineHeight: 20 }, cancel: { color: '#f46f78', fontSize: 12, fontWeight: '700' }, notice: { marginTop: 8 }, noticeText: { color: '#77d69c', fontWeight: '600' },
});

function localDateValue(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function localTimeValue(date: Date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function parseLocalDateTime(date: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const parsed = new Date(`${date}T${time}:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
