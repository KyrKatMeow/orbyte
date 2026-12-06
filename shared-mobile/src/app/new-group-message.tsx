import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Avatar, Header, InlineError, ScreenFrame, SearchField, SectionTitle, Surface } from '../components/AppChrome';
import { useAppPalette } from '../core/preferences/app-theme';
import { api } from '../core/api/client';
import { useApp } from '../core/state/app-context';

export default function NewGroupMessageRoute() {
  const palette = useAppPalette();
  const { bootstrap, token, refresh } = useApp();
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const friends = useMemo(() => (bootstrap?.friends || []).filter(friend =>
    `${friend.display_name || ''} ${friend.username}`.toLowerCase().includes(query.trim().toLowerCase()),
  ), [bootstrap?.friends, query]);

  function toggle(id: string) {
    setSelected(current => current.includes(id) ? current.filter(value => value !== id) : current.length < 9 ? [...current, id] : current);
  }

  async function create() {
    if (!token || busy || selected.length < 2 || selected.length > 9) return;
    setBusy(true); setError(null);
    try {
      const result = await api.post<{ conversation_id: string }>('/api/group-dms', {
        user_ids: selected,
        name: name.trim().slice(0, 60),
      }, token);
      await refresh();
      router.replace({ pathname: '/conversation/[kind]/[id]', params: { kind: 'dm', id: result.conversation_id, title: name.trim() || 'Group DM' } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create this group conversation.');
      setBusy(false);
    }
  }

  return <ScreenFrame>
    <Header title="New Group DM" subtitle="Start a conversation with friends" onBack action={() => router.back()} actionLabel="Cancel" />
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <Text style={[styles.label, { color: palette.secondary }]}>Group name <Text style={{ color: palette.muted }}>(optional)</Text></Text>
      <TextInput value={name} onChangeText={setName} placeholder="Give your group a name" placeholderTextColor={palette.muted} maxLength={60} style={[styles.input, { color: palette.text, backgroundColor: palette.surface, borderColor: palette.border }]} />
      <Text style={[styles.hint, { color: palette.muted }]}>Choose 2–9 friends. You can have up to 10 people in a group.</Text>
      <SearchField style={styles.search} placeholder="Find friends" value={query} onChangeText={setQuery} />
      <View style={styles.sectionHeader}><SectionTitle>Friends</SectionTitle><Text style={[styles.count, { color: palette.muted }]}>{selected.length}/9 selected</Text></View>
      {error ? <InlineError message={error} /> : null}
      {friends.length ? <Surface contentStyle={styles.list}>{friends.map(friend => {
        const id = friend.user_id || friend.id;
        const checked = selected.includes(id);
        return <Pressable key={friend.id} accessibilityRole="checkbox" accessibilityState={{ checked, disabled: !checked && selected.length >= 9 }} onPress={() => toggle(id)} style={({ pressed }) => [styles.friend, { borderBottomColor: palette.border }, pressed && { opacity: 0.7 }]}>
          <Avatar name={friend.display_name || friend.username} uri={friend.avatar_url} size={42} online={friend.online} />
          <View style={styles.copy}><Text numberOfLines={1} style={[styles.friendName, { color: palette.text }]}>{friend.display_name || friend.username}</Text><Text style={[styles.handle, { color: palette.muted }]}>@{friend.username}</Text></View>
          <View style={[styles.check, { borderColor: checked ? palette.accent : palette.border, backgroundColor: checked ? palette.accent : 'transparent' }]}><Text style={styles.checkmark}>{checked ? '✓' : ''}</Text></View>
        </Pressable>;
      })}</Surface> : <Surface contentStyle={styles.empty}><Text style={[styles.emptyTitle, { color: palette.text }]}>{query ? 'No matching friends' : 'No friends yet'}</Text><Text style={[styles.hint, { color: palette.muted }]}>{query ? 'Try another name.' : 'Add friends before creating a group DM.'}</Text></Surface>}
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy || selected.length < 2 }} disabled={busy || selected.length < 2} onPress={() => void create()} style={[styles.create, { backgroundColor: palette.accent }, (busy || selected.length < 2) && styles.disabled]}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.createText}>Create Group DM{selected.length ? ` · ${selected.length + 1} people` : ''}</Text>}
      </Pressable>
    </ScrollView>
  </ScreenFrame>;
}

const styles = StyleSheet.create({
  content: { paddingBottom: 112 }, label: { fontSize: 13, fontWeight: '700', marginTop: 16, marginBottom: 7 }, input: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, fontSize: 15 }, hint: { fontSize: 12, lineHeight: 18, marginTop: 7 }, search: { marginTop: 14, marginBottom: 3 }, sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }, count: { fontSize: 12, fontWeight: '600' }, list: { paddingVertical: 2 }, friend: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth }, copy: { flex: 1, minWidth: 0 }, friendName: { fontWeight: '600', fontSize: 14 }, handle: { fontSize: 12, marginTop: 2 }, check: { width: 23, height: 23, borderRadius: 7, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginRight: 4 }, checkmark: { color: '#fff', fontSize: 15, fontWeight: '800', lineHeight: 18 }, create: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 16 }, createText: { color: '#fff', fontSize: 14, fontWeight: '700' }, disabled: { opacity: 0.45 }, empty: { alignItems: 'center', padding: 22 }, emptyTitle: { fontSize: 15, fontWeight: '700' },
});
