import { router, Tabs } from 'expo-router';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../../core/state/app-context';
import { Host, Image as NativeSymbol } from '@expo/ui/swift-ui';

const glyphs: Record<string, string> = { servers: '▣', dms: '✉', friends: '♧', map: '⌖', feed: '▤', profile: '◉' };
const symbols: Record<string, string> = { servers: 'bubble.left.and.bubble.right.fill', dms: 'bubble.left.and.bubble.right', friends: 'person.2.fill', map: 'map.fill', feed: 'rectangle.stack.fill', profile: 'person.crop.circle.fill' };
function TabIcon({ route, focused }: { route: string; focused: boolean }) {
  return Platform.OS === 'ios'
    ? <Host style={styles.symbolHost}><NativeSymbol systemName={symbols[route] as never} size={21} color={focused ? '#5865F2' : '#f2f2f7'} /></Host>
    : <Text style={[styles.glyph, focused && styles.glyphFocused]}>{glyphs[route] || '•'}</Text>;
}

export default function MainLayout() {
  const { bootstrap, messageRequests } = useApp();
  const didOpenWrapped = useRef(false);
  const [showWrappedPrompt, setShowWrappedPrompt] = useState(false);
  const incoming = (bootstrap?.friend_requests?.length || 0) + messageRequests.length;
  const unreadDMs = bootstrap?.dms?.reduce((total, dm) => total + (dm.unread_count || 0), 0) || 0;
  const nativeGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable();
  useEffect(() => {
    if (!bootstrap?.me || didOpenWrapped.current) return;
    didOpenWrapped.current = true;
    const timer = setTimeout(() => setShowWrappedPrompt(true), 900);
    return () => clearTimeout(timer);
  }, [bootstrap?.me]);
  return <View style={{ flex: 1 }}><Tabs screenOptions={({ route }) => ({
    headerShown: false,
    tabBarLabelStyle: styles.label,
    tabBarActiveTintColor: '#8d96ff',
    tabBarInactiveTintColor: '#9a9aa4',
    tabBarIcon: ({ focused }) => <TabIcon route={route.name} focused={focused} />,
    tabBarStyle: { position: 'absolute', left: 16, right: 16, bottom: 12, height: 66, borderRadius: 28, borderTopWidth: 0, backgroundColor: nativeGlass ? 'transparent' : '#202023', elevation: 0 },
    tabBarBackground: () => nativeGlass ? <GlassView glassEffectStyle="regular" style={[StyleSheet.absoluteFill, styles.glassBar]} /> : <View style={StyleSheet.absoluteFill} />,
  })}>
    <Tabs.Screen name="servers" options={{ title: 'Servers' }}/>
    <Tabs.Screen name="dms" options={{ title: 'Messages', ...(unreadDMs ? { tabBarBadge: unreadDMs > 99 ? '99+' : unreadDMs } : {}) }}/>
    <Tabs.Screen name="friends" options={{ title: 'Friends', ...(incoming ? { tabBarBadge: incoming > 99 ? '99+' : incoming } : {}) }}/>
    <Tabs.Screen name="map" options={{ title: 'Map' }}/>
    <Tabs.Screen name="feed" options={{ title: 'Feed' }}/>
    <Tabs.Screen name="profile" options={{ title: 'You' }}/>
  </Tabs>
    {showWrappedPrompt ? <View style={styles.wrappedPrompt} accessibilityLabel="Orbyte Wrapped is ready">
      <Pressable accessibilityRole="button" onPress={() => { setShowWrappedPrompt(false); router.push('/wrapped?launch=1'); }} style={styles.wrappedMain}>
        <View style={styles.wrappedSpark}><Text style={styles.wrappedSparkText}>✦</Text></View>
        <View style={styles.wrappedCopy}><Text style={styles.wrappedTitle}>Your Orbyte Wrapped is ready</Text><Text style={styles.wrappedSubtitle}>Tap to look back at your 2026</Text></View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss Wrapped prompt" onPress={() => setShowWrappedPrompt(false)} style={styles.wrappedClose}><Text style={styles.wrappedCloseText}>×</Text></Pressable>
    </View> : null}
  </View>;
}

const styles = StyleSheet.create({ label: { fontSize: 10, fontWeight: '600', marginTop: -1 }, glyph: { color: '#9a9aa4', fontSize: 19, fontWeight: '700', textAlign: 'center' }, glyphFocused: { color: '#8d96ff' }, glassBar: { borderRadius: 28, overflow: 'hidden' }, symbolHost: { width: 26, height: 26 }, wrappedPrompt: { position: 'absolute', zIndex: 40, left: 16, right: 16, bottom: 90, minHeight: 68, borderRadius: 21, paddingRight: 42, backgroundColor: '#a243d5', borderWidth: 1, borderColor: '#ffffff55', flexDirection: 'row', alignItems: 'center', shadowColor: '#000', shadowOpacity: 0.32, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 12 }, wrappedMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 12, paddingVertical: 11 }, wrappedSpark: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#ffffff2c', alignItems: 'center', justifyContent: 'center' }, wrappedSparkText: { color: '#fff', fontSize: 23, fontWeight: '900' }, wrappedCopy: { flex: 1 }, wrappedTitle: { color: '#fff', fontSize: 13, fontWeight: '900' }, wrappedSubtitle: { marginTop: 3, color: '#ffffffcf', fontSize: 11 }, wrappedClose: { position: 'absolute', right: 8, top: 8, width: 28, height: 28, borderRadius: 15, backgroundColor: '#20143160', alignItems: 'center', justifyContent: 'center' }, wrappedCloseText: { color: '#fff', fontSize: 20, lineHeight: 23 } });
