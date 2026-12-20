import { router } from 'expo-router';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { mobileTheme, Header, ScreenFrame, Surface} from '../../components/AppChrome';
import { OrbyteImage } from '../../components/OrbyteImage';
import ProfileSymbol from '../../components/ProfileSymbol';
import { User, useApp } from '../../core/state/app-context';
import ByteAIWorker from '../../core/byte-ai/bridge';
import { getByteAIWorkerPreference, setByteAIWorkerPreference, subscribeByteAIWorkerPreference } from '../../core/byte-ai/preferences';
import { useEffect, useState } from 'react';
import { api } from '../../core/api/client';

type PresenceStatus = 'online' | 'idle' | 'dnd' | 'invisible';
const presenceOptions: { value: PresenceStatus; label: string; detail: string; color: string }[] = [
  { value: 'online', label: 'Online', detail: 'Visible and available', color: '#36b37e' },
  { value: 'idle', label: 'Idle', detail: 'Appear away', color: '#e8a23a' },
  { value: 'dnd', label: 'Do Not Disturb', detail: 'Mute notification sounds', color: '#ed5965' },
  { value: 'invisible', label: 'Invisible', detail: 'Appear offline to others', color: '#858a98' },
];

type ProfileDetails = User & {
  status_text?: string | null;
};

type MenuItem = {
  title: string;
  symbol: string;
  tint: string;
  route?: string;
  onPress?: () => void;
};

export default function SelfProfileRoute() {
  const { me, token, reportError } = useApp();
  const [byteAIEnabled, setByteAIEnabled] = useState(false);
  const [byteAIAvailable] = useState(() => Platform.OS === 'ios' && ByteAIWorker.isAvailable());
  const [byteAIWorking, setByteAIWorking] = useState(false);
  const [presence, setPresence] = useState<PresenceStatus>(() => presenceOptions.some(option => option.value === me?.presence_status) ? me!.presence_status as PresenceStatus : 'online');
  const [presenceOpen, setPresenceOpen] = useState(false);
  const [presenceBusy, setPresenceBusy] = useState(false);
  useEffect(() => {
    let active = true;
    if (!token) return () => { active = false; };
    void api.get<{ status?: string }>('/api/presence/status', token).then(result => {
      if (active && presenceOptions.some(option => option.value === result.status)) setPresence(result.status as PresenceStatus);
    }).catch(error => { if (active) reportError(error); });
    return () => { active = false; };
  }, [token, reportError]);
  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeByteAIWorkerPreference(value => {
      if (active && value.accountID === me?.id) setByteAIEnabled(value.enabled);
    });
    if (me?.id) void getByteAIWorkerPreference().then(value => {
      if (active) setByteAIEnabled(value.accountID === me.id && value.enabled);
    });
    return () => { active = false; unsubscribe(); };
  }, [me?.id]);
  const profile = me as ProfileDetails | null;
  const selectedPresence = presenceOptions.find(option => option.value === presence) || presenceOptions[0];
  async function changePresence(next: PresenceStatus) {
    if (!token || presenceBusy || next === presence) { setPresenceOpen(false); return; }
    const previous = presence;
    setPresence(next);
    setPresenceOpen(false);
    setPresenceBusy(true);
    try { await api.put('/api/presence/status', { status: next }, token); }
    catch (error) { setPresence(previous); reportError(error); }
    finally { setPresenceBusy(false); }
  }
  const displayName = profile?.display_name || profile?.username || 'Orbyte';
  const staffRole = profile?.role?.toLowerCase();
  const canOpenAdmin = staffRole === 'owner' || staffRole === 'admin' || staffRole === 'moderator';
  const accountItems: MenuItem[] = [
    { title: 'Orbyte Wrapped 2026', symbol: 'sparkles.rectangle.stack', tint: '#e84caa', route: '/wrapped' },
    { title: 'Connect Byte', symbol: 'link.badge.plus', tint: mobileTheme.accent, route: '/connect-byte' },
    { title: 'Approve an app', symbol: 'link.badge.plus', tint: mobileTheme.accent, route: '/approve-app' },
    { title: 'Edit Profile', symbol: 'person.crop.circle', tint: mobileTheme.accent, route: '/profile/edit' },
    { title: 'Account & Security', symbol: 'lock.shield', tint: mobileTheme.accent, route: '/security' },
    { title: 'Switch Accounts', symbol: 'person.2', tint: '#6973FF', route: '/accounts' },
    { title: 'Plus, Diamonds & Gifts', symbol: 'sparkles', tint: '#6B6BFF', route: '/plus' },
    { title: 'Creator Program', symbol: 'video.badge.waveform.fill', tint: mobileTheme.accent, route: '/creator' },
    { title: 'Leaderboards', symbol: 'trophy.fill', tint: mobileTheme.accent, route: '/leaderboards' },
    { title: 'Developer Bots', symbol: 'curlybraces', tint: mobileTheme.accent, route: '/developer-bots' },
    { title: 'Apps & Bots', symbol: 'app.badge', tint: mobileTheme.accent, route: '/account-bots' },
  ];

  return (
    <ScreenFrame>
      <Header title="You" action={() => router.push('/settings')} actionLabel="⚙" />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Surface style={styles.profileCard} contentStyle={styles.profileCardContent}>
          <View style={styles.identity}>
            <View style={styles.avatar}>
              <Text style={styles.initial}>{displayName.slice(0, 1).toUpperCase()}</Text>
              <OrbyteImage uri={profile?.avatar_url} style={styles.avatarImage} />
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="View your profile" style={styles.identityCopy} onPress={() => profile?.id && router.push({ pathname: '/user/[id]', params: { id: profile.id } })}>
              <Text numberOfLines={1} style={styles.name}>{displayName}</Text>
              <Text numberOfLines={1} style={styles.handle}>@{profile?.username || 'user'}</Text>
              {profile?.status_text ? <Text numberOfLines={1} style={styles.status}>{profile.status_text}</Text> : profile?.role ? <Text numberOfLines={1} style={styles.status}>{profile.role}</Text> : null}
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Edit profile" onPress={() => router.push('/profile/edit')} style={styles.editButton}>
              <Text style={styles.editButtonText}>Edit</Text>
            </Pressable>
          </View>
          {profile?.about || profile?.bio ? <Text style={styles.bio}>{profile.about || profile.bio}</Text> : <Text style={styles.bioPlaceholder}>Add a few words about yourself.</Text>}
          {profile?.badges?.length ? <View style={styles.badges}>{profile.badges.slice(0, 5).map((badge, index) => <View key={`${badge}-${index}`} style={styles.badge}><Text style={styles.badgeText}>{badgeSymbol(badge)}</Text></View>)}</View> : null}
        </Surface>

        <View>
          <Text style={styles.sectionTitle}>Status</Text>
          <Surface style={styles.menuCard} contentStyle={styles.statusContent}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Status: ${selectedPresence.label}`} accessibilityState={{ expanded: presenceOpen, disabled: presenceBusy }} disabled={presenceBusy} onPress={() => setPresenceOpen(value => !value)} style={styles.statusRow}>
              <View style={[styles.presenceDot, { backgroundColor: selectedPresence.color }]} />
              <View style={styles.statusCopy}>
                <Text style={styles.menuTitle}>{selectedPresence.label}</Text>
                <Text style={styles.statusDetail}>{selectedPresence.detail}</Text>
              </View>
              <Text style={styles.chevron}>{presenceOpen ? '⌃' : '›'}</Text>
            </Pressable>
            {presenceOpen ? <View style={styles.presenceOptions}>
              {presenceOptions.map(option => <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: presence === option.value, disabled: presenceBusy }} disabled={presenceBusy} onPress={() => void changePresence(option.value)} style={[styles.presenceOption, presence === option.value && styles.presenceOptionSelected]}>
                <View style={[styles.presenceDot, { backgroundColor: option.color }]} />
                <View style={styles.statusCopy}><Text style={styles.menuTitle}>{option.label}</Text><Text style={styles.statusDetail}>{option.detail}</Text></View>
                {presence === option.value ? <Text style={styles.presenceCheck}>✓</Text> : null}
              </Pressable>)}
            </View> : null}
          </Surface>
        </View>

        <MenuSection title="Account" items={accountItems} />
        <MenuSection title="Messages" items={[
          { title: 'Saved Messages & Reminders', symbol: 'bookmark', tint: mobileTheme.accent, route: '/saved' },
          { title: 'Direct Messages', symbol: 'bubble.left.and.bubble.right', tint: mobileTheme.accent, route: '/dms' },
        ]} />
        <MenuSection title="Community" items={[
          { title: 'Surveys & Feedback', symbol: 'list.clipboard', tint: '#7075FF', route: '/surveys' },
        ]} />
        {canOpenAdmin ? <MenuSection title="Staff" items={[
          { title: 'Admin Panel', symbol: 'shield.lefthalf.filled', tint: '#e7a444', route: '/admin' },
        ]} /> : null}
        <MenuSection title="Privacy & Safety" items={[
          { title: 'Account Standing', symbol: 'checkmark.shield', tint: '#727BFF', route: '/standing' },
          { title: 'Blocked Users', symbol: 'hand.raised', tint: '#727BFF', route: '/blocked-users' },
          { title: 'Location Sharing', symbol: 'location', tint: '#727BFF', route: '/location-sharing' },
        ]} />
        {Platform.OS === 'ios' ? <>
          <Text style={styles.sectionTitle}>Byte AI Network</Text>
          <Surface style={styles.menuCard} contentStyle={styles.byteAIContent}>
            <View style={styles.byteAIIcon}><ProfileSymbol name="apple.intelligence" tint="#8c83ff" /></View>
            <View style={styles.byteAICopy}>
              <Text style={styles.menuTitle}>Let this iPhone help Byte</Text>
              <Text style={styles.byteAIDetail}>{byteAIAvailable
                ? 'When Orbyte is open, this iPhone can answer your Byte requests with Apple Intelligence. Prompts are briefly queued on Orbyte’s server and only shared with opted-in devices on your account.'
                : 'Requires an iPhone with Apple Intelligence available. The helper runs only while Orbyte is open.'}</Text>
            </View>
            <Switch
              accessibilityLabel="Let this iPhone help Byte"
              value={byteAIEnabled}
              disabled={!byteAIAvailable || byteAIWorking || !me?.id}
              onValueChange={async enabled => {
                if (!me?.id || byteAIWorking) return;
                setByteAIWorking(true);
                try {
                  await setByteAIWorkerPreference(me.id, enabled);
                  setByteAIEnabled(enabled);
                } finally { setByteAIWorking(false); }
              }}
            />
          </Surface>
        </> : null}
        <MenuSection title="Help" items={[
          { title: 'Help & Support', symbol: 'questionmark.bubble', tint: mobileTheme.accent, route: '/support' },
          { title: 'App updates', symbol: 'arrow.down.app', tint: mobileTheme.accent, route: '/updates' },
        ]} />
        <MenuSection title="Settings" items={[
          { title: 'All Settings', symbol: 'gearshape', tint: '#8A8A94', route: '/settings' },
        ]} />
        <View style={styles.footer}>
          <Text style={styles.version}>Orbyte · {profile?.role ? `${profile.role} account` : 'Your account'}</Text>
        </View>
      </ScrollView>
    </ScreenFrame>
  );
}

function MenuSection({ title, items }: { title: string; items: MenuItem[] }) {
  return (
    <View>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Surface style={styles.menuCard} contentStyle={styles.menuContent}>
        {items.map((item, index) => (
          <Pressable
            key={item.title}
            accessibilityRole="button"
            onPress={item.onPress || (() => item.route && router.push(item.route as never))}
            style={[styles.menuRow, index < items.length - 1 && styles.menuDivider]}
          >
            <View style={styles.iconSlot}><ProfileSymbol name={item.symbol} tint={item.tint} /></View>
            <Text style={styles.menuTitle}>{item.title}</Text>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        ))}
      </Surface>
    </View>
  );
}

function badgeSymbol(value: string) {
  const name = value.toLowerCase();
  if (name.includes('verified')) return '✓';
  if (name.includes('plus')) return '✦';
  if (name.includes('creator') || name.includes('contributor')) return '▶';
  if (name.includes('staff') || name.includes('admin')) return '◆';
  return '●';
}

const styles = StyleSheet.create({
  content: { paddingBottom: 118 },
  profileCard: { borderRadius: 24, marginTop: 8, marginBottom: 15, backgroundColor: mobileTheme.surface },
  profileCardContent: { padding: 17, overflow: 'visible' },
  identity: { flexDirection: 'row', alignItems: 'center', minHeight: 78 },
  avatar: { width: 72, height: 72, borderRadius: 36, borderWidth: 2, borderColor: mobileTheme.raised, backgroundColor: mobileTheme.accent, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  avatarImage: { ...StyleSheet.absoluteFill, zIndex: 1 },
  initial: { color: '#fff', fontSize: 26, fontWeight: '800' },
  identityCopy: { flex: 1, minWidth: 0, marginLeft: 13 },
  name: { color: '#f6f6f8', fontSize: 17, fontWeight: '800' },
  handle: { color: mobileTheme.muted, fontSize: 13, marginTop: 3 },
  status: { color: '#bdbdc5', fontSize: 12, marginTop: 4, textTransform: 'capitalize' },
  editButton: { paddingHorizontal: 15, paddingVertical: 9, borderRadius: 14, backgroundColor: mobileTheme.raised },
  editButtonText: { color: '#c5caff', fontSize: 13, fontWeight: '700' },
  bio: { color: mobileTheme.text, fontSize: 14, lineHeight: 20, paddingTop: 12 },
  bioPlaceholder: { color: '#8d8d97', fontSize: 13, lineHeight: 19, paddingTop: 12 },
  badges: { flexDirection: 'row', gap: 8, paddingHorizontal: 19, paddingBottom: 15 },
  badge: { width: 25, height: 25, borderRadius: 8, backgroundColor: '#34344b', alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: mobileTheme.accent, fontSize: 13, fontWeight: '900' },
  sectionTitle: { color: '#9c9ca6', fontSize: 14, fontWeight: '700', marginTop: 9, marginBottom: 7, paddingHorizontal: 5 },
  menuCard: { borderRadius: 22, marginVertical: 4, backgroundColor: mobileTheme.surface },
  menuContent: { paddingHorizontal: 16, paddingVertical: 2 },
  statusContent: { paddingHorizontal: 13, paddingVertical: 5 },
  statusRow: { minHeight: 65, flexDirection: 'row', alignItems: 'center', gap: 12 },
  statusCopy: { flex: 1, minWidth: 0, gap: 3 },
  statusDetail: { color: mobileTheme.muted, fontSize: 12 },
  presenceDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: mobileTheme.surface },
  presenceOptions: { paddingTop: 4, paddingBottom: 5, borderTopColor: 'rgba(150,150,160,0.17)', borderTopWidth: StyleSheet.hairlineWidth },
  presenceOption: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 9, borderRadius: 13 },
  presenceOptionSelected: { backgroundColor: mobileTheme.raised },
  presenceCheck: { color: mobileTheme.accent, fontSize: 16, fontWeight: '800', paddingHorizontal: 5 },
  byteAIContent: { padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  byteAIIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: `${mobileTheme.accent}22`, alignItems: 'center', justifyContent: 'center' },
  byteAICopy: { flex: 1, minWidth: 0, gap: 4 },
  byteAIDetail: { color: mobileTheme.muted, fontSize: 11, lineHeight: 16 },
  menuRow: { minHeight: 57, flexDirection: 'row', alignItems: 'center', gap: 12 },
  menuDivider: { borderBottomColor: 'rgba(150,150,160,0.17)', borderBottomWidth: StyleSheet.hairlineWidth },
  iconSlot: { width: 30, alignItems: 'flex-start' },
  menuTitle: { color: mobileTheme.text, fontSize: 15, fontWeight: '500', flex: 1 },
  chevron: { color: mobileTheme.muted, fontSize: 25, marginTop: -3 },
  footer: { alignItems: 'center', paddingVertical: 20 },
  version: { color: '#797983', fontSize: 11 },
});
