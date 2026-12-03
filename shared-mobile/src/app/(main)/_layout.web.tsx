import { Link, Slot, usePathname } from 'expo-router';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';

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
  const { width } = useWindowDimensions();
  const desktop = width >= 820;
  return (
    <View style={[styles.page, desktop && styles.desktopPage]}>
      {desktop ? <View style={styles.sidebar}>
        <View style={styles.brand}><Text style={styles.brandMark}>O</Text><Text style={styles.brandName}>Orbyte</Text></View>
        <View style={styles.sideNav} accessibilityRole="tablist">
          {tabs.map(tab => {
            const selected = pathname === tab.route || pathname.startsWith(`${tab.route}/`);
            return <Link key={tab.route} href={tab.route as never} style={styles.sideLink as never} accessibilityRole="tab" accessibilityState={{ selected }}>
              <View style={[styles.sideItem, selected && styles.sideItemSelected]}><Text style={[styles.sideIcon, selected && styles.sideSelectedText]}>{tab.icon}</Text><Text style={[styles.sideLabel, selected && styles.sideSelectedText]}>{tab.label}</Text></View>
            </Link>;
          })}
        </View>
        <Text style={styles.sideFoot}>A place for your people</Text>
      </View> : null}
      <View style={[styles.content, desktop && styles.desktopContent]}><Slot /></View>
      {!desktop ? <View style={styles.dock} accessibilityRole="tablist">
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
      </View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: '100vh', backgroundColor: '#111116', alignItems: 'center' },
  desktopPage: { flexDirection: 'row', alignItems: 'stretch' },
  sidebar: { width: 224, flexShrink: 0, padding: 18, backgroundColor: '#17171d', borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: '#ffffff12' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 11, height: 54, paddingLeft: 8 },
  brandMark: { width: 34, height: 34, overflow: 'hidden', textAlign: 'center', textAlignVertical: 'center', borderRadius: 12, backgroundColor: '#655ce8', color: '#fff', fontWeight: '900', fontSize: 18, lineHeight: 34 },
  brandName: { color: '#f5f5f8', fontSize: 17, fontWeight: '800' },
  sideNav: { gap: 6, marginTop: 26 },
  sideLink: { textDecorationLine: 'none' },
  sideItem: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14 },
  sideItemSelected: { backgroundColor: '#282832' },
  sideIcon: { width: 22, textAlign: 'center', color: '#aaaab5', fontSize: 19 },
  sideLabel: { color: '#aaaab5', fontSize: 14, fontWeight: '600' },
  sideSelectedText: { color: '#d5d7ff' },
  sideFoot: { marginTop: 'auto', padding: 10, color: '#777783', fontSize: 11 },
  content: { flex: 1, width: '100%', maxWidth: 720, paddingBottom: 92 },
  desktopContent: { maxWidth: 1180, paddingBottom: 0, minWidth: 0, paddingHorizontal: 28 },
  dock: { position: 'fixed', bottom: 14, display: 'flex', flexDirection: 'row', width: 'min(calc(100% - 28px), 540px)', height: 66, borderRadius: 24, padding: 5, gap: 3, backgroundColor: '#202023', borderWidth: 1, borderColor: '#ffffff14', boxShadow: '0 10px 32px #0007' } as never,
  link: { flex: 1, textDecorationLine: 'none' } as never,
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 19 },
  itemSelected: { backgroundColor: '#303038' },
  icon: { color: '#a2a2ad', fontSize: 18, fontWeight: '700' },
  label: { color: '#a2a2ad', fontSize: 10, fontWeight: '600' },
  activeText: { color: '#c5c8ff' },
});
