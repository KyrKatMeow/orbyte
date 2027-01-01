import { Link, Slot, usePathname } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { MobileIcon } from '../../components/MobileIcon';
import { useAppPalette } from '../../core/preferences/app-theme';

const tabs = [
  { route: '/servers', label: 'Servers', icon: 'servers' },
  { route: '/friends', label: 'Friends', icon: 'friends' },
  { route: '/email', label: 'Email', icon: 'email' },
  { route: '/map', label: 'Map', icon: 'map' },
  { route: '/feed', label: 'Feed', icon: 'feed' },
  { route: '/profile', label: 'You', icon: 'you' },
] as const;

export default function MainWebLayout() {
  const palette = useAppPalette();
  const pathname = usePathname();
  return (
    <View style={[styles.page, { backgroundColor: palette.background }]}>
      <View style={styles.content}><Slot /></View>
      <View style={styles.dock} accessibilityRole="navigation">
        {tabs.map(tab => {
          const selected = pathname === tab.route || pathname.endsWith(tab.route) || (tab.icon === 'servers' && /\/(?:conversation|dms|server)(?:\/|$)/.test(pathname));
          const color = selected ? '#748aff' : '#b0b0b5';
          return <Link key={tab.route} href={tab.route} style={styles.link as never} aria-current={selected ? "page" : undefined}><View style={styles.item}><MobileIcon name={tab.icon} color={color} /><Text style={[styles.label, { color }]}>{tab.label}</Text></View></Link>;
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0, alignItems: 'center' },
  content: { flex: 1, minHeight: 0, width: '100%', maxWidth: 720 },
  dock: { flexShrink: 0, flexDirection: 'row', width: '100%', maxWidth: 720, minHeight: 64, paddingBottom: 'env(safe-area-inset-bottom, 0px)', backgroundColor: '#222224', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#ffffff24', boxShadow: '0 -6px 26px #0005' } as never,
  link: { display: 'flex', flex: 1, minWidth: 0, textDecorationLine: 'none' } as never,
  item: { width: '100%', minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 5 },
  label: { fontSize: 10, fontWeight: '600' },
});
