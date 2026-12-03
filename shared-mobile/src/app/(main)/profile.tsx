import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Header, ScreenFrame, Surface } from '../../components/AppChrome';
import { OrbyteImage } from '../../components/OrbyteImage';
import ProfileSymbol from '../../components/ProfileSymbol';
import { User, useApp } from '../../core/state/app-context';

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
  const { me } = useApp();
  const profile = me as ProfileDetails | null;
  const displayName = profile?.display_name || profile?.username || 'Orbyte';
  const staffRole = profile?.role?.toLowerCase();
  const canOpenAdmin = staffRole === 'owner' || staffRole === 'admin' || staffRole === 'moderator';
  const accountItems: MenuItem[] = [
    { title: 'Orbyte Wrapped 2026', symbol: 'sparkles.rectangle.stack', tint: '#e84caa', route: '/wrapped' },
    { title: 'Edit Profile', symbol: 'person.crop.circle', tint: '#5968F2', route: '/profile/edit' },
    { title: 'Account & Security', symbol: 'lock.shield', tint: '#5968F2', route: '/security' },
    { title: 'Switch Accounts', symbol: 'person.2', tint: '#6973FF', route: '/accounts' },
    { title: 'Plus, Diamonds & Gifts', symbol: 'sparkles', tint: '#6B6BFF', route: '/plus' },
    { title: 'Creator Program', symbol: 'video.badge.waveform.fill', tint: '#5865F2', route: '/creator' },
    { title: 'Leaderboards', symbol: 'trophy.fill', tint: '#5865F2', route: '/leaderboards' },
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
            <View style={styles.identityCopy}>
              <Text numberOfLines={1} style={styles.name}>{displayName}</Text>
              <Text numberOfLines={1} style={styles.handle}>@{profile?.username || 'user'}</Text>
              {profile?.status_text ? <Text numberOfLines={1} style={styles.status}>{profile.status_text}</Text> : profile?.role ? <Text numberOfLines={1} style={styles.status}>{profile.role}</Text> : null}
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Edit profile" onPress={() => router.push('/profile/edit')} style={styles.editButton}>
              <Text style={styles.editButtonText}>Edit</Text>
            </Pressable>
          </View>
          {profile?.about || profile?.bio ? <Text style={styles.bio}>{profile.about || profile.bio}</Text> : <Text style={styles.bioPlaceholder}>Add a few words about yourself.</Text>}
          {profile?.badges?.length ? <View style={styles.badges}>{profile.badges.slice(0, 5).map((badge, index) => <View key={`${badge}-${index}`} style={styles.badge}><Text style={styles.badgeText}>{badgeSymbol(badge)}</Text></View>)}</View> : null}
        </Surface>

        <MenuSection title="Account" items={accountItems} />
        <MenuSection title="Messages" items={[
          { title: 'Saved Messages & Reminders', symbol: 'bookmark', tint: '#6574FF', route: '/saved' },
          { title: 'Direct Messages', symbol: 'bubble.left.and.bubble.right', tint: '#6574FF', route: '/dms' },
        ]} />
        <MenuSection title="Community" items={[
          { title: 'Surveys & Feedback', symbol: 'list.clipboard', tint: '#7075FF', route: '/surveys' },
        ]} />
        {canOpenAdmin ? <MenuSection title="Staff" items={[
          { title: 'Admin Panel', symbol: 'shield.lefthalf.filled', tint: '#e7a444', route: '/admin' },
        ]} /> : null}
        <MenuSection title="Privacy & Safety" items={[
          { title: 'Account Standing', symbol: 'checkmark.shield', tint: '#727BFF', route: '/standing' },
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
  profileCard: { borderRadius: 24, marginTop: 8, marginBottom: 15, backgroundColor: '#202025' },
  profileCardContent: { padding: 17, overflow: 'visible' },
  identity: { flexDirection: 'row', alignItems: 'center', minHeight: 78 },
  avatar: { width: 72, height: 72, borderRadius: 36, borderWidth: 2, borderColor: '#34343b', backgroundColor: '#5865F2', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  avatarImage: { ...StyleSheet.absoluteFill, zIndex: 1 },
  initial: { color: '#fff', fontSize: 26, fontWeight: '800' },
  identityCopy: { flex: 1, minWidth: 0, marginLeft: 13 },
  name: { color: '#f6f6f8', fontSize: 17, fontWeight: '800' },
  handle: { color: '#9999a3', fontSize: 13, marginTop: 3 },
  status: { color: '#bdbdc5', fontSize: 12, marginTop: 4, textTransform: 'capitalize' },
  editButton: { paddingHorizontal: 15, paddingVertical: 9, borderRadius: 14, backgroundColor: '#303039' },
  editButtonText: { color: '#c5caff', fontSize: 13, fontWeight: '700' },
  bio: { color: '#d2d2d8', fontSize: 14, lineHeight: 20, paddingTop: 12 },
  bioPlaceholder: { color: '#8d8d97', fontSize: 13, lineHeight: 19, paddingTop: 12 },
  badges: { flexDirection: 'row', gap: 8, paddingHorizontal: 19, paddingBottom: 15 },
  badge: { width: 25, height: 25, borderRadius: 8, backgroundColor: '#34344b', alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#aeb5ff', fontSize: 13, fontWeight: '900' },
  sectionTitle: { color: '#9c9ca6', fontSize: 14, fontWeight: '700', marginTop: 9, marginBottom: 7, paddingHorizontal: 5 },
  menuCard: { borderRadius: 22, marginVertical: 4, backgroundColor: '#202025' },
  menuContent: { paddingHorizontal: 16, paddingVertical: 2 },
  menuRow: { minHeight: 57, flexDirection: 'row', alignItems: 'center', gap: 12 },
  menuDivider: { borderBottomColor: 'rgba(150,150,160,0.17)', borderBottomWidth: StyleSheet.hairlineWidth },
  iconSlot: { width: 30, alignItems: 'flex-start' },
  menuTitle: { color: '#f3f3f5', fontSize: 15, fontWeight: '500', flex: 1 },
  chevron: { color: '#85858f', fontSize: 25, marginTop: -3 },
  footer: { alignItems: 'center', paddingVertical: 20 },
  version: { color: '#797983', fontSize: 11 },
});
