import { mobileTheme } from '../../components/AppChrome';
import { Link, Slot, usePathname } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useAppPalette } from '../../core/preferences/app-theme';

const tabs = [
  { route: '/servers', label: 'Servers', icon: '▣' },
  { route: '/friends', label: 'Friends', icon: '♧' },
  { route: '/map', label: 'Map', icon: '⌖' },
  { route: '/feed', label: 'Feed', icon: '▤' },
  { route: '/profile', label: 'You', icon: '◉' },
];

export default function MainWebLayout() {
  const palette = useAppPalette();
  const pathname = usePathname();
  const visibleTabs = tabs;
  return (
    <View style={[styles.page, { backgroundColor: palette.background }]}>
      <View style={[styles.content, { backgroundColor: palette.background }]}><Slot /></View>
      <View style={[styles.dock, { backgroundColor: palette.surface, borderColor: palette.border }]} accessibilityRole="tablist">
        {visibleTabs.map(tab => {
          const selected = pathname === tab.route || pathname.startsWith(`${tab.route}/`);
          return (
            <Link key={tab.route} href={tab.route as never} style={styles.link as never} accessibilityRole="tab" accessibilityState={{ selected }}>
              <View style={[styles.item, selected && { backgroundColor: palette.raised }]}>
                <Text style={[styles.icon, { color: selected ? palette.accent : palette.muted }]}>{tab.icon}</Text>
                <Text style={[styles.label, { color: selected ? palette.accent : palette.muted }]}>{tab.label}</Text>
              </View>
            </Link>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: '100vh', backgroundColor: '#000000', alignItems: 'center' },
  content: { flex: 1, width: '100%', maxWidth: 720, paddingBottom: 92, backgroundColor: '#000000' },
  dock: { position: 'fixed', bottom: 14, display: 'flex', flexDirection: 'row', width: 'min(calc(100% - 28px), 540px)', height: 66, borderRadius: 28, padding: 5, gap: 3, backgroundColor: '#202023', borderWidth: 1, borderColor: mobileTheme.border, boxShadow: '0 10px 32px #0007' } as never,
  link: { flex: 1, textDecorationLine: 'none' } as never,
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 19 },
  itemSelected: { backgroundColor: mobileTheme.raised },
  icon: { color: mobileTheme.muted, fontSize: 18, fontWeight: '700' },
  label: { color: mobileTheme.muted, fontSize: 10, fontWeight: '600' },
  activeText: { color: '#c5c8ff' },
});
