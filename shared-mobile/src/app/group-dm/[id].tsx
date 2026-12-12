import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Avatar, Header, InlineError, NativeRow, ScreenFrame, SectionTitle, Surface } from '../../components/AppChrome';
import { api } from '../../core/api/client';
import { useAppPalette } from '../../core/preferences/app-theme';
import { DM, useApp } from '../../core/state/app-context';

export default function GroupDMDetailsRoute() {
  const palette = useAppPalette();
  const { id: rawID } = useLocalSearchParams<{ id: string }>();
  const id = String(rawID || '');
  const { bootstrap, token, me, refresh } = useApp();
  const dm = bootstrap?.dms.find(item => item.id === id) as DM | undefined;
  const isGroup = Boolean(dm?.is_group || dm?.kind === 'group');
  const isOwner = dm?.owner_id === me?.id;
  const participants = useMemo(() => dm?.participants || [], [dm?.participants]);
  const existing = useMemo(() => new Set(participants.map(person => person.user_id)), [participants]);
  const availableFriends = (bootstrap?.friends || []).filter(friend => !existing.has(friend.user_id || friend.id));
  const [renameOpen, setRenameOpen] = useState(false);
  const [rename, setRename] = useState(dm?.name || '');
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function saveName() {
    if (!token || !dm || !isOwner) return;
    try { await api.patch(`/api/dms/${encodeURIComponent(id)}`, { name: rename.trim().slice(0, 60) }, token); await refresh(); setRenameOpen(false); setError(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not rename this group.'); }
  }

  async function addFriend(userID: string) {
    if (!token || !dm || !isOwner || adding || participants.length >= 10) return;
    setAdding(userID); setError(null);
    try { await api.post(`/api/dms/${encodeURIComponent(id)}/participants`, { user_id: userID }, token); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not add this friend.'); }
    finally { setAdding(null); }
  }

  function leave() {
    Alert.alert('Leave group?', 'You’ll stop receiving messages from this group. If you own it, ownership transfers to another member.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Leave group', style: 'destructive', onPress: () => void (async () => {
        if (!token) return;
        try { await api.delete(`/api/dms/${encodeURIComponent(id)}/participants/@me`, token); await refresh(); router.replace('/(main)/dms'); }
        catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not leave this group.'); }
      })() },
    ]);
  }

  if (!dm || !isGroup) return <ScreenFrame><Header title="Group details" onBack/><View style={styles.inset}><InlineError message="This group conversation is unavailable. Refresh your messages and try again." retry={() => void refresh()}/></View></ScreenFrame>;

  return <ScreenFrame>
    <Header title="Group details" subtitle={dm.display_name || 'Group DM'} onBack action={() => router.back()} actionLabel="Done" />
    <ScrollView contentContainerStyle={styles.content}>
      {error ? <InlineError message={error} retry={() => setError(null)} /> : null}
      <SectionTitle>About this group</SectionTitle>
      <Surface contentStyle={styles.about}>
        <View style={[styles.groupIcon, { backgroundColor: `${palette.accent}22` }]}><Text style={[styles.groupGlyph, { color: palette.accent }]}>♧</Text></View>
        <Text style={[styles.groupName, { color: palette.text }]}>{dm.name || dm.display_name || 'Group DM'}</Text>
        <Text style={[styles.subtle, { color: palette.muted }]}>{participants.length || dm.member_count || 0} members · {dm.owner_id === me?.id ? 'You own this group' : 'Group conversation'}</Text>
      </Surface>
      <SectionTitle trailing={`${participants.length || dm.member_count || 0}`}>People</SectionTitle>
      <Surface contentStyle={styles.people}>{participants.map(person => <NativeRow key={person.user_id} title={`${person.display_name || person.username}${person.user_id === dm.owner_id ? ' · Owner' : ''}`} subtitle={`@${person.username}`} avatarURL={person.avatar_url} symbol={person.display_name || person.username} onPress={() => router.push({ pathname: '/user/[id]', params: { id: person.user_id } })} />)}</Surface>
      {isOwner ? <>
        <SectionTitle>Manage group</SectionTitle>
        <Surface contentStyle={styles.manage}>
          <Pressable accessibilityRole="button" onPress={() => { setRename(dm.name || ''); setRenameOpen(true); }} style={styles.manageRow}><Text style={[styles.manageText, { color: palette.text }]}>Rename group</Text><Text style={[styles.chevron, { color: palette.muted }]}>›</Text></Pressable>
          <Text style={[styles.addTitle, { color: palette.secondary }]}>Add a friend</Text>
          <Text style={[styles.subtle, { color: palette.muted }]}>Only the group owner can add people. Groups can have up to 10 members.</Text>
          {participants.length >= 10 ? <Text style={[styles.subtle, { color: palette.muted, marginTop: 10 }]}>This group is full.</Text> : availableFriends.length ? availableFriends.map(friend => {
            const userID = friend.user_id || friend.id;
            return <Pressable key={friend.id} accessibilityRole="button" disabled={Boolean(adding)} onPress={() => void addFriend(userID)} style={styles.friendRow}>
              <Avatar name={friend.display_name || friend.username} uri={friend.avatar_url} size={38}/>
              <View style={{ flex: 1 }}><Text style={[styles.manageText, { color: palette.text }]}>{friend.display_name || friend.username}</Text><Text style={[styles.subtle, { color: palette.muted }]}>@{friend.username}</Text></View>
              {adding === userID ? <ActivityIndicator color={palette.accent}/> : <Text style={[styles.addGlyph, { color: palette.accent }]}>＋</Text>}
            </Pressable>;
          }) : <Text style={[styles.subtle, { color: palette.muted, marginTop: 10 }]}>All your friends are already in this group.</Text>}
        </Surface>
      </> : null}
      <Pressable accessibilityRole="button" onPress={leave} style={[styles.leave, { borderColor: `${palette.danger}66` }]}><Text style={[styles.leaveText, { color: palette.danger }]}>Leave group</Text></Pressable>
    </ScrollView>
    <Modal visible={renameOpen} transparent animationType="fade" onRequestClose={() => setRenameOpen(false)}>
      <View style={styles.scrim}><Pressable accessibilityLabel="Close rename dialog" style={StyleSheet.absoluteFill} onPress={() => setRenameOpen(false)}/><View style={[styles.renameCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.groupName, { color: palette.text, textAlign: 'left' }]}>Rename group</Text>
        <Text style={[styles.subtle, { color: palette.muted }]}>Leave blank to use the members’ names.</Text>
        <TextInput autoFocus value={rename} onChangeText={setRename} maxLength={60} placeholder="Group name" placeholderTextColor={palette.muted} style={[styles.input, { color: palette.text, backgroundColor: palette.background, borderColor: palette.border }]}/>
        <View style={styles.modalActions}><Pressable accessibilityRole="button" onPress={() => setRenameOpen(false)} style={[styles.modalButton, { backgroundColor: palette.raised }]}><Text style={[styles.modalButtonText, { color: palette.text }]}>Cancel</Text></Pressable><Pressable accessibilityRole="button" onPress={() => void saveName()} style={[styles.modalButton, { backgroundColor: palette.accent }]}><Text style={[styles.modalButtonText, { color: '#fff' }]}>Save</Text></Pressable></View>
      </View></View>
    </Modal>
  </ScreenFrame>;
}

const styles = StyleSheet.create({ content: { paddingBottom: 112 }, inset: { padding: 14 }, about: { alignItems: 'center', paddingVertical: 20, gap: 7 }, groupIcon: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' }, groupGlyph: { fontSize: 26, fontWeight: '700' }, groupName: { fontSize: 18, fontWeight: '700' }, subtle: { fontSize: 12, lineHeight: 18 }, people: { paddingVertical: 2 }, manage: { paddingVertical: 7 }, manageRow: { minHeight: 45, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#ffffff18' }, manageText: { fontSize: 14, fontWeight: '600' }, chevron: { fontSize: 23, paddingHorizontal: 7 }, addTitle: { fontSize: 13, fontWeight: '700', marginTop: 14, marginBottom: 4 }, friendRow: { minHeight: 57, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#ffffff18', marginTop: 5, paddingVertical: 8 }, addGlyph: { fontSize: 23, fontWeight: '600', paddingHorizontal: 7 }, leave: { minHeight: 46, borderWidth: 1, borderRadius: 12, marginTop: 22, alignItems: 'center', justifyContent: 'center' }, leaveText: { fontSize: 14, fontWeight: '700' }, scrim: { flex: 1, backgroundColor: '#0009', alignItems: 'center', justifyContent: 'center', padding: 20 }, renameCard: { width: '100%', maxWidth: 440, borderRadius: 18, padding: 18, borderWidth: 1, gap: 10 }, input: { minHeight: 46, borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, fontSize: 15 }, modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 9, marginTop: 5 }, modalButton: { minHeight: 40, minWidth: 88, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 }, modalButtonText: { fontSize: 13, fontWeight: '700' } });
