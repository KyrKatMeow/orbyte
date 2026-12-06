import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { mobileTheme } from './AppChrome';
import { useApp } from '../core/state/app-context';

const commands = [
  { title: 'Messages', route: '/dms', key: 'D', group: 'Navigate' },
  { title: 'Servers', route: '/servers', key: 'S', group: 'Navigate' },
  { title: 'Friends', route: '/friends', key: 'F', group: 'Navigate' },
  { title: 'Feed', route: '/feed', key: 'H', group: 'Navigate' },
  { title: 'Map', route: '/map', key: 'M', group: 'Navigate' },
  { title: 'Your profile', route: '/profile', key: 'P', group: 'Navigate' },
  { title: 'Plus & Rewards', route: '/plus', key: '', group: 'More' },
  { title: 'Leaderboards', route: '/leaderboards', key: '', group: 'More' },
  { title: 'Wrapped', route: '/wrapped', key: '', group: 'More' },
  { title: 'Settings', route: '/settings', key: ',', group: 'More' },
];

/** Web-only command palette and keyboard navigation. */
export function WebKeyboardShortcuts() {
  const { token } = useApp();
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => commands.filter(command => command.title.toLowerCase().includes(query.trim().toLowerCase())), [query]);

  useEffect(() => {
    if (typeof window === 'undefined' || !token) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = !!target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      if (event.key === 'Escape' && open) { event.preventDefault(); setOpen(false); setQuery(''); return; }
      const command = event.metaKey || event.ctrlKey;
      if (command && event.key.toLowerCase() === 'k') {
        event.preventDefault(); setOpen(value => !value); setQuery(''); return;
      }
      if (command && event.key === ',') { event.preventDefault(); router.push('/settings'); return; }
      if (!typing && event.altKey && event.shiftKey) {
        const key = event.key.toLowerCase();
        const match = commands.find(item => item.key.toLowerCase() === key && item.key);
        if (match) { event.preventDefault(); router.replace(match.route as never); }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, token]);

  if (!token) return null;

  return <>
    {width >= 720 ? <Pressable accessibilityRole="button" accessibilityLabel="Open command palette, keyboard shortcut Command or Control K" onPress={() => { setQuery(''); setOpen(true); }} style={styles.shortcutButton}><Text style={styles.shortcutText}>⌘ / Ctrl K</Text></Pressable> : null}
    <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
      <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
        <Pressable style={styles.palette} onPress={event => event.stopPropagation()}>
          <View style={styles.searchRow}><Text style={styles.searchIcon}>⌕</Text><TextInput autoFocus value={query} onChangeText={setQuery} placeholder="Go to a screen or feature…" placeholderTextColor={mobileTheme.muted} style={styles.input} returnKeyType="go" onSubmitEditing={() => { const first = filtered[0]; if (first) { setOpen(false); router.replace(first.route as never); } }}/><View style={styles.keyCap}><Text style={styles.keyCapText}>ESC</Text></View></View>
          <ScrollView keyboardShouldPersistTaps="handled" style={styles.list}>
            {filtered.length ? filtered.map(item => <Pressable key={item.route} onPress={() => { setOpen(false); router.replace(item.route as never); }} style={({ pressed }) => [styles.option, pressed && styles.optionPressed]}><View><Text style={styles.optionTitle}>{item.title}</Text><Text style={styles.group}>{item.group}</Text></View>{item.key ? <View style={styles.keyCap}><Text style={styles.keyCapText}>⌥ ⇧ {item.key}</Text></View> : null}</Pressable>) : <Text style={styles.empty}>No matching screens</Text>}
          </ScrollView>
          <View style={styles.footer}><Text style={styles.footerText}>Open with ⌘ K or Ctrl K</Text><Text style={styles.footerText}>Navigate with Alt + Shift + D/S/F/H/M/P</Text></View>
        </Pressable>
      </Pressable>
    </Modal>
  </>;
}

const styles = StyleSheet.create({ shortcutButton: { position: 'fixed', top: 16, right: 18, zIndex: 30, minHeight: 30, justifyContent: 'center', paddingHorizontal: 9, backgroundColor: mobileTheme.surface, borderColor: mobileTheme.border, borderWidth: 1, borderRadius: 6 } as never, shortcutText: { color: mobileTheme.muted, fontSize: 11, fontWeight: '700' }, backdrop: { flex: 1, justifyContent: 'flex-start', alignItems: 'center', paddingHorizontal: 16, paddingTop: '12%', backgroundColor: 'rgba(0,0,0,0.64)' }, palette: { width: '100%', maxWidth: 560, maxHeight: '75%', backgroundColor: mobileTheme.surface, borderRadius: 12, borderWidth: 1, borderColor: mobileTheme.border, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.28, shadowRadius: 24, shadowOffset: { width: 0, height: 12 } }, searchRow: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 15, borderBottomWidth: 1, borderBottomColor: mobileTheme.border }, searchIcon: { color: mobileTheme.muted, fontSize: 24 }, input: { flex: 1, color: mobileTheme.text, fontSize: 15, outlineStyle: 'none' } as never, keyCap: { borderWidth: 1, borderColor: mobileTheme.border, borderRadius: 6, minHeight: 25, paddingHorizontal: 7, justifyContent: 'center', backgroundColor: mobileTheme.raised }, keyCapText: { color: mobileTheme.muted, fontSize: 10, fontWeight: '700' }, list: { maxHeight: 420 }, option: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 15, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: mobileTheme.border }, optionPressed: { backgroundColor: mobileTheme.raised }, optionTitle: { color: mobileTheme.text, fontSize: 14, fontWeight: '600' }, group: { color: mobileTheme.muted, fontSize: 10, marginTop: 2 }, empty: { color: mobileTheme.muted, padding: 20, textAlign: 'center' }, footer: { minHeight: 40, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 15, borderTopWidth: 1, borderTopColor: mobileTheme.border }, footerText: { color: mobileTheme.muted, fontSize: 10 } });
