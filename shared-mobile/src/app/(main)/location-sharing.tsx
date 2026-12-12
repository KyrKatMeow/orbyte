import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import * as Location from 'expo-location';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Header, InlineError, NativeRow, PrimaryButton, ScreenFrame, SectionTitle, Surface, mobileTheme } from '../../components/AppChrome';
import { api } from '../../core/api/client';
import { useApp } from '../../core/state/app-context';

type ShareState = { sharing: boolean; forever?: boolean; audience?: 'friends' | 'selected'; recipient_ids?: string[]; expires_at?: number | null };
const durations = [{ label: '1 hour', hours: 1 }, { label: '2 hours', hours: 2 }, { label: '4 hours', hours: 4 }, { label: '8 hours', hours: 8 }, { label: 'Until I stop', hours: 0 }];

export default function LocationSharingRoute() {
  const { token, bootstrap } = useApp();
  const [share, setShare] = useState<ShareState>({ sharing: false, audience: 'friends', recipient_ids: [] });
  const [audience, setAudience] = useState<'friends' | 'selected'>('friends');
  const [recipients, setRecipients] = useState<string[]>([]);
  const [hours, setHours] = useState(2);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      const current = await api.get<ShareState>('/api/map/location', token);
      setShare(current);
      setAudience(current.audience || 'friends');
      setRecipients(current.recipient_ids || []);
      setHours(current.forever ? 0 : current.expires_at ? Math.max(1, Math.ceil((current.expires_at - Date.now()) / 3600000)) : 2);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load location sharing.'); }
    finally { setLoading(false); }
  }, [token]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const toggleRecipient = (id: string) => setRecipients(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]);

  async function startSharing() {
    if (!token || saving || (audience === 'selected' && recipients.length === 0)) return;
    setSaving(true); setError(null); setStatus('');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) throw new Error('Allow location access to share your live location.');
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      await api.put('/api/map/location', { lat: position.coords.latitude, lng: position.coords.longitude, hours: hours || 2, forever: hours === 0, audience, recipient_ids: audience === 'selected' ? recipients : [] }, token);
      setShare({ sharing: true, audience, forever: hours === 0, recipient_ids: audience === 'selected' ? recipients : [], expires_at: hours ? Date.now() + hours * 3600000 : null });
      setStatus('Live location sharing is on. You can stop it here at any time.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not start location sharing.'); }
    finally { setSaving(false); }
  }

  async function stopSharing() {
    if (!token || saving) return;
    setSaving(true); setError(null); setStatus('');
    try { await api.delete('/api/map/location', token); setShare({ sharing: false, audience, recipient_ids: recipients }); setStatus('Location sharing stopped.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not stop location sharing.'); }
    finally { setSaving(false); }
  }

  return <ScreenFrame><Header title="Location Sharing" subtitle="Choose who can see where you are" onBack/>
    <ScrollView contentContainerStyle={styles.content}>
      {error ? <InlineError message={error} retry={() => void load()}/> : null}
      {status ? <Text style={styles.status}>{status}</Text> : null}
      {share.sharing ? <Surface contentStyle={styles.active}><View style={styles.activeDot}/><View style={{ flex: 1 }}><Text style={styles.activeTitle}>Sharing live location</Text><Text style={styles.muted}>{share.forever ? 'Until you stop sharing' : share.expires_at ? `Ends ${new Date(share.expires_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'Sharing is active'}</Text></View><Text style={styles.live}>LIVE</Text></Surface> : null}
      <SectionTitle>Audience</SectionTitle>
      <Surface contentStyle={styles.options}>
        {(['friends', 'selected'] as const).map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ selected: audience === value }} onPress={() => setAudience(value)} style={styles.choice}><View style={[styles.radio, audience === value && styles.radioOn]}>{audience === value ? <View style={styles.radioDot}/> : null}</View><View style={{ flex: 1 }}><Text style={styles.title}>{value === 'friends' ? 'All friends' : 'Specific friends'}</Text><Text style={styles.muted}>{value === 'friends' ? 'Accepted friends can see your live location.' : 'Only the friends you select below can see it.'}</Text></View></Pressable>)}
      </Surface>
      {audience === 'selected' ? <>
        <SectionTitle trailing={`${recipients.length} selected`}>Share with</SectionTitle>
        {bootstrap?.friends.length ? <Surface contentStyle={{ paddingVertical: 2 }}>{bootstrap.friends.map(friend => <View key={friend.id} style={styles.friend}><NativeRow title={friend.display_name || friend.username} subtitle={`@${friend.username}`} avatarURL={friend.avatar_url} symbol={(friend.display_name || friend.username).slice(0, 1).toUpperCase()}/><Switch value={recipients.includes(friend.id)} onValueChange={() => toggleRecipient(friend.id)} trackColor={{ true: mobileTheme.accent }}/></View>)}</Surface> : <Surface contentStyle={{ padding: 16 }}><Text style={styles.muted}>Add friends before sharing with specific people.</Text></Surface>}
      </> : null}
      <SectionTitle>Duration</SectionTitle>
      <Surface contentStyle={styles.duration}>{durations.map(option => <Pressable key={option.label} accessibilityRole="radio" accessibilityState={{ selected: hours === option.hours }} onPress={() => setHours(option.hours)} style={[styles.durationOption, hours === option.hours && styles.durationSelected]}><Text style={[styles.durationText, hours === option.hours && styles.durationTextSelected]}>{option.label}</Text></Pressable>)}</Surface>
      <Surface contentStyle={styles.privacy}><Text style={styles.privacyIcon}>⌖</Text><Text style={styles.muted}>Orbyte uses your device location only while you choose to share it. You can stop sharing at any time. Your live location is visible only to accepted friends in the audience you choose.</Text></Surface>
      {share.sharing ? <PrimaryButton title={saving ? 'Stopping…' : 'Stop Sharing Location'} destructive disabled={saving} onPress={() => void stopSharing()}/> : <PrimaryButton title={saving ? 'Getting location…' : 'Start Sharing'} disabled={loading || saving || (audience === 'selected' && recipients.length === 0)} onPress={() => void startSharing()}/>}
      {loading ? <ActivityIndicator color={mobileTheme.accent} style={{ marginTop: 16 }}/> : null}
    </ScrollView>
  </ScreenFrame>;
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 36, gap: 7 },
  active: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 14, borderColor: `${mobileTheme.success}66` }, activeDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: mobileTheme.success }, activeTitle: { color: mobileTheme.text, fontSize: 14, fontWeight: '700' }, live: { color: mobileTheme.success, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  options: { paddingVertical: 2 }, choice: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: mobileTheme.border }, radio: { width: 21, height: 21, borderRadius: 11, borderWidth: 1.5, borderColor: mobileTheme.muted, alignItems: 'center', justifyContent: 'center' }, radioOn: { borderColor: mobileTheme.accent }, radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: mobileTheme.accent }, title: { color: mobileTheme.text, fontWeight: '600', fontSize: 14 }, muted: { color: mobileTheme.muted, fontSize: 12, lineHeight: 17, marginTop: 3 },
  friend: { flexDirection: 'row', alignItems: 'center', gap: 12 }, duration: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, durationOption: { borderRadius: 12, borderWidth: 1, borderColor: mobileTheme.border, backgroundColor: mobileTheme.raised, paddingVertical: 10, paddingHorizontal: 13 }, durationSelected: { backgroundColor: `${mobileTheme.accent}2b`, borderColor: mobileTheme.accent }, durationText: { color: mobileTheme.secondary, fontSize: 13, fontWeight: '600' }, durationTextSelected: { color: mobileTheme.text },
  privacy: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 8 }, privacyIcon: { color: mobileTheme.accent, fontSize: 18 }, status: { color: mobileTheme.success, fontSize: 13, paddingHorizontal: 4, paddingVertical: 7 },
});
