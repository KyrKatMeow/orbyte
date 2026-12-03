import { Link, Slot, usePathname } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

const tabs = [
  { route: '/servers', label: 'Servers', icon: '▣' },
  { route: '/dms', label: 'Messages', icon: '✉' },
  { route: '/friends', label: 'Friends', icon: '♧' },
  { route: '/map', label: 'Map', icon: '⌖' },
  { route: '/feed', label: 'Feed', icon: '▤' },
  { route: '/profile', label: 'You', icon: '◉' },
];

export default function MainWebLayout() {
  const pathname = usePathname();
  return (
    <View style={styles.page}>
      <View style={styles.content}><Slot /></View>
      <View style={styles.dock} accessibilityRole="tablist">
        {tabs.map(tab => {
          const selected = pathname === tab.route || pathname.startsWith(`${tab.route}/`);
          return (
            <Link key={tab.route} href={tab.route as never} style={styles.link as never} accessibilityRole="tab" accessibilityState={{ selected }}>
              <View style={[styles.item, selected && styles.itemSelected]}>
                <Text style={[styles.icon, selected && styles.activeText]}>{tab.icon}</Text>
                <Text style={[styles.label, selected && styles.activeText]}>{tab.label}</Text>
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
  dock: { position: 'fixed', bottom: 14, display: 'flex', flexDirection: 'row', width: 'min(calc(100% - 28px), 540px)', height: 66, borderRadius: 28, padding: 5, gap: 3, backgroundColor: '#202023', borderWidth: 1, borderColor: '#ffffff14', boxShadow: '0 10px 32px #0007' } as never,
  link: { flex: 1, textDecorationLine: 'none' } as never,
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 19 },
  itemSelected: { backgroundColor: '#303038' },
  icon: { color: '#a2a2ad', fontSize: 18, fontWeight: '700' },
  label: { color: '#a2a2ad', fontSize: 10, fontWeight: '600' },
  activeText: { color: '#c5c8ff' },
});
