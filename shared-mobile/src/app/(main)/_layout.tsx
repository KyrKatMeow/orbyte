import { NativeTabs } from 'expo-router/native-tabs';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../../core/state/app-context';
import { useAppPalette } from '../../core/preferences/app-theme';

/** Use the platform tab host so iOS gets its Liquid Glass bar and iPad gets
 * the native sidebar. Inactive tab state is retained to avoid remounting and
 * reloading a screen when someone returns to it. */
export default function MainLayout() {
  const palette = useAppPalette();
  const { bootstrap, messageRequests } = useApp();
  const didOpenWrapped = useRef(false);
  const [showWrappedPrompt, setShowWrappedPrompt] = useState(false);
  const incoming = (bootstrap?.friend_requests?.length || 0) + messageRequests.length;
  const unreadDMs = bootstrap?.dms?.reduce((total, dm) => total + (dm.unread_count || 0), 0) || 0;

  useEffect(() => {
    if (!bootstrap?.me || didOpenWrapped.current) return;
    didOpenWrapped.current = true;
    const timer = setTimeout(() => setShowWrappedPrompt(true), 900);
    return () => clearTimeout(timer);
  }, [bootstrap?.me]);

  return <View style={[styles.root, { backgroundColor: palette.background }]}>
    <NativeTabs
      sidebarAdaptable
      activityEnabled
      tintColor={palette.accent}
      iconColor={{ default: palette.muted, selected: palette.accent }}
      labelStyle={{ color: palette.muted, fontSize: 10, fontWeight: '600' }}
      badgeBackgroundColor={palette.danger}
      minimizeBehavior="never"
    >
      <NativeTabs.Trigger name="servers">
        <NativeTabs.Trigger.Label>Servers</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'rectangle.3.group.bubble.left', selected: 'rectangle.3.group.bubble.left.fill' }} md="forum" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="friends">
        <NativeTabs.Trigger.Label>Friends</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.2', selected: 'person.2.fill' }} md="group" />
        {incoming > 0 ? <NativeTabs.Trigger.Badge>{incoming > 99 ? '99+' : String(incoming)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="email">
        <NativeTabs.Trigger.Label>Email</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'envelope', selected: 'envelope.fill' }} md="mail" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="map">
        <NativeTabs.Trigger.Label>Map</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'map', selected: 'map.fill' }} md="map" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="feed">
        <NativeTabs.Trigger.Label>Feed</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'text.bubble', selected: 'text.bubble.fill' }} md="dynamic_feed" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Label>You</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} md="account_circle" />
      </NativeTabs.Trigger>
      {/* Keep DMs routable from Friends and server member lists without using a
          scarce bottom-bar slot. */}
      <NativeTabs.Trigger name="dms" hidden>
        <NativeTabs.Trigger.Label>Messages</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="bubble.left.and.bubble.right" md="chat" />
        {unreadDMs > 0 ? <NativeTabs.Trigger.Badge>{unreadDMs > 99 ? '99+' : String(unreadDMs)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
    </NativeTabs>
    {showWrappedPrompt ? <View style={styles.wrappedPrompt} accessibilityLabel="Orbyte Wrapped is ready">
      <Pressable accessibilityRole="button" onPress={() => { setShowWrappedPrompt(false); router.push('/wrapped?launch=1'); }} style={styles.wrappedMain}>
        <View style={styles.wrappedSpark}><Text style={styles.wrappedSparkText}>✦</Text></View>
        <View style={styles.wrappedCopy}><Text style={styles.wrappedTitle}>Your Orbyte Wrapped is ready</Text><Text style={styles.wrappedSubtitle}>Tap to look back at your 2026</Text></View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss Wrapped prompt" onPress={() => setShowWrappedPrompt(false)} style={styles.wrappedClose}><Text style={styles.wrappedCloseText}>×</Text></Pressable>
    </View> : null}
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  wrappedPrompt: { position: 'absolute', zIndex: 40, left: 16, right: 16, bottom: 82, minHeight: 68, borderRadius: 21, paddingRight: 42, backgroundColor: '#a243d5', borderWidth: 1, borderColor: '#ffffff55', flexDirection: 'row', alignItems: 'center', shadowColor: '#000', shadowOpacity: 0.32, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 12 },
  wrappedMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 12, paddingVertical: 11 },
  wrappedSpark: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#ffffff2c', alignItems: 'center', justifyContent: 'center' },
  wrappedSparkText: { color: '#fff', fontSize: 23, fontWeight: '900' }, wrappedCopy: { flex: 1 }, wrappedTitle: { color: '#fff', fontSize: 13, fontWeight: '900' }, wrappedSubtitle: { marginTop: 3, color: '#ffffffcf', fontSize: 11 },
  wrappedClose: { position: 'absolute', right: 8, top: 8, width: 28, height: 28, borderRadius: 15, backgroundColor: '#20143160', alignItems: 'center', justifyContent: 'center' }, wrappedCloseText: { color: '#fff', fontSize: 20, lineHeight: 23 },
});
