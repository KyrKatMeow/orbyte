import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Header, InlineError, mobileTheme, PrimaryButton, ScreenFrame, SectionTitle, Surface, EmptyState } from '../../../components/AppChrome';
import { api } from '../../../core/api/client';
import { useApp } from '../../../core/state/app-context';

type Activity = { id: string; name: string; description: string; icon: string; entrypoint: string };
type Room = { id: string; title: string; activity_name: string; participants: number };
type FileItem = { id: string; path: string; version: number; content?: string | null };
type Member = { user_id: string; display_name: string; editing_file: string; cursor_start: number; cursor_end: number };
type EditOp = string | number;
type RemoteEdit = { version: number; ops: EditOp[] };
type DocumentResponse = { file?: FileItem | null; files: FileItem[]; members: Member[]; ops: RemoteEdit[] };
type Joined = { files: FileItem[]; can_edit: boolean };
const enc = encodeURIComponent;

function sameFiles(left: FileItem[], right: FileItem[]) {
  return left.length === right.length && left.every((item, index) => {
    const other = right[index];
    return item.id === other.id && item.path === other.path && item.version === other.version && item.content === other.content;
  });
}

function sameMembers(left: Member[], right: Member[]) {
  return left.length === right.length && left.every((item, index) => {
    const other = right[index];
    return item.user_id === other.user_id && item.display_name === other.display_name && item.editing_file === other.editing_file && item.cursor_start === other.cursor_start && item.cursor_end === other.cursor_end;
  });
}

export default function ActivityRoute() {
  const { kind: rawKind, id: rawID } = useLocalSearchParams<{ kind: string; id: string }>();
  const kind = rawKind === 'dm' ? 'dm' : 'channel';
  const contextID = String(rawID || '');
  const { token, me } = useApp();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [roomID, setRoomID] = useState<string | null>(null);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [fileID, setFileID] = useState<string | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [baseline, setBaseline] = useState('');
  const [draft, setDraft] = useState('');
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyID, setBusyID] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileDialog, setFileDialog] = useState<'create' | 'rename' | null>(null);
  const [pathInput, setPathInput] = useState('');
  const draftRef = useRef('');
  const baselineRef = useRef('');
  const versionRef = useRef(0);
  const selectionRef = useRef(selection);
  const savingRef = useRef(false);
  const syncRef = useRef(false);
  const fileIDRef = useRef<string | null>(null);
  const filesRef = useRef<FileItem[]>([]);
  const setText = useCallback((value: string) => { draftRef.current = value; setDraft(value); }, []);
  const setBase = useCallback((value: string) => { baselineRef.current = value; setBaseline(value); }, []);
  const setVersionValue = useCallback((value: number) => { versionRef.current = value; }, []);
  const setSelectedFile = useCallback((value: string | null) => { fileIDRef.current = value; setFileID(value); }, []);
  const updateFiles = useCallback((value: FileItem[]) => {
    const current = filesRef.current;
    if (sameFiles(current, value)) return;
    filesRef.current = value;
    setFiles(value);
  }, []);
  const updateMembers = useCallback((value: Member[]) => {
    setMembers(current => sameMembers(current, value) ? current : value);
  }, []);
  const selectedFile = files.find(file => file.id === fileID);

  const loadCatalog = useCallback(async () => {
    if (!token || !contextID) return;
    setLoading(true); setError(null);
    try {
      const [catalog, active] = await Promise.all([
        api.get<{ activities: Activity[] }>('/api/activities', token),
        api.get<{ rooms: Room[] }>(`/api/activities/rooms?context_kind=${kind}&context_id=${enc(contextID)}`, token),
      ]);
      setActivities(catalog.activities || []); setRooms(active.rooms || []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load activities.'); }
    finally { setLoading(false); }
  }, [contextID, kind, token]);
  useEffect(() => { void Promise.resolve().then(loadCatalog); }, [loadCatalog]);

  const fetchDocument = useCallback(async (targetFileID: string, reset: boolean, roomIDOverride?: string) => {
    const activeRoomID = roomIDOverride || roomID;
    if (!token || !activeRoomID) return;
    try {
      const response = await api.get<DocumentResponse>(`/api/activities/rooms/${enc(activeRoomID)}?file_id=${enc(targetFileID)}&since=-1`, token);
      if (!response.file) throw new Error('This workspace file is unavailable.');
      updateFiles(response.files || []); updateMembers(response.members || []); setVersionValue(response.file.version || 0);
      if (reset) { setText(response.file.content || ''); setBase(response.file.content || ''); }
      setError(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load the shared file.'); }
  }, [roomID, token, updateFiles, updateMembers, setBase, setText, setVersionValue]);

  const joinRoom = useCallback(async (targetID: string) => {
    if (!token) return;
    setBusyID(targetID); setError(null);
    try {
      const joined = await api.post<Joined>(`/api/activities/rooms/${enc(targetID)}/join`, {}, token);
      setRoomID(targetID); setCanEdit(Boolean(joined.can_edit)); updateFiles(joined.files || []);
      const firstFile = joined.files?.[0];
      if (firstFile) { setSelectedFile(firstFile.id); await fetchDocument(firstFile.id, true, targetID); }
      else setError('This activity does not have a workspace file yet.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not join this activity.'); }
    finally { setBusyID(null); }
  }, [fetchDocument, token, updateFiles, setSelectedFile]);

  const startActivity = useCallback(async (activity: Activity) => {
    if (!token) return;
    setBusyID(activity.id); setError(null);
    try {
      const result = await api.post<{ room_id: string }>('/api/activities/rooms', { activity_id: activity.id, context_kind: kind, context_id: contextID }, token);
      await joinRoom(result.room_id); await loadCatalog();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not start this activity.'); }
    finally { setBusyID(null); }
  }, [contextID, joinRoom, kind, loadCatalog, token]);

  const save = useCallback(async () => {
    const activeRoomID = roomID, activeFileID = fileIDRef.current;
    if (!token || !activeRoomID || !activeFileID || savingRef.current || draftRef.current === baselineRef.current || !canEdit) return;
    const sentText = draftRef.current, sentBaseline = baselineRef.current;
    const sentOps = diffText(sentBaseline, sentText), sentVersion = versionRef.current;
    savingRef.current = true; setSaving(true); setError(null);
    try {
      const response = await api.post<{ version: number; ops: EditOp[]; prior: EditOp[][] }>(`/api/activities/rooms/${enc(activeRoomID)}/edit`, {
        file_id: activeFileID, op_id: createOperationID(), base_version: sentVersion, ops: sentOps,
      }, token);
      let accepted = sentOps, unsent = diffText(sentText, draftRef.current), rebasedBase = sentBaseline;
      let start = selectionRef.current.start, end = selectionRef.current.end;
      for (const remote of response.prior || []) {
        const transformed = transformOps(accepted, remote);
        const buffered = transformOps(unsent, transformed.remoteAfterLocal);
        accepted = transformed.localAfterRemote; unsent = buffered.localAfterRemote;
        start = transformCursor(start, buffered.remoteAfterLocal); end = transformCursor(end, buffered.remoteAfterLocal);
        rebasedBase = applyOps(rebasedBase, remote);
      }
      const acceptedShadow = applyOps(rebasedBase, response.ops || sentOps);
      const current = applyOps(acceptedShadow, unsent);
      setVersionValue(response.version); setBase(acceptedShadow); setText(current);
      const safeStart = Math.min(Math.max(0, start), current.length), safeEnd = Math.min(Math.max(safeStart, end), current.length);
      const nextSelection = { start: safeStart, end: safeEnd }; selectionRef.current = nextSelection; setSelection(nextSelection);
    } catch (cause) { setError(`${cause instanceof Error ? cause.message : 'Could not save this file.'} Your unsynced text is still here.`); }
    finally { savingRef.current = false; setSaving(false); }
  }, [canEdit, roomID, setBase, setText, setVersionValue, token]);

  const pollRemote = useCallback(async () => {
    if (!token || !roomID || !fileIDRef.current || syncRef.current) return;
    syncRef.current = true;
    const targetID = fileIDRef.current, expectedVersion = versionRef.current;
    try {
      await api.post(`/api/activities/rooms/${enc(roomID)}/presence`, { file_id: targetID, cursor_start: selectionRef.current.start, cursor_end: selectionRef.current.end }, token);
      if (savingRef.current || draftRef.current !== baselineRef.current) return;
      const response = await api.get<DocumentResponse>(`/api/activities/rooms/${enc(roomID)}?file_id=${enc(targetID)}&since=${expectedVersion}`, token);
      if (fileIDRef.current !== targetID || versionRef.current !== expectedVersion || draftRef.current !== baselineRef.current) return;
      updateFiles(response.files || filesRef.current); updateMembers(response.members || []);
      if (response.file?.content != null && response.file.version > expectedVersion) {
        let nextStart = selectionRef.current.start, nextEnd = selectionRef.current.end;
        for (const remote of response.ops || []) { nextStart = transformCursor(nextStart, remote.ops); nextEnd = transformCursor(nextEnd, remote.ops); }
        setVersionValue(response.file.version); setBase(response.file.content); setText(response.file.content);
        const nextSelection = { start: Math.min(nextStart, response.file.content.length), end: Math.min(nextEnd, response.file.content.length) };
        selectionRef.current = nextSelection; setSelection(nextSelection);
      }
    } catch { /* Retry on the next sync; local changes remain intact. */ }
    finally { syncRef.current = false; }
  }, [roomID, setBase, setText, setVersionValue, token, updateFiles, updateMembers]);
  useFocusEffect(useCallback(() => {
    if (!roomID || !fileID) return;
    let active = true;
    let pollBusy = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const visible = () => AppState.currentState === 'active' && (Platform.OS !== 'web' || document.visibilityState === 'visible');
    const schedule = (delay: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { timer = null; void poll(); }, delay);
    };
    const poll = async () => {
      if (!active || pollBusy) return;
      pollBusy = true;
      try { if (visible()) await pollRemote(); }
      finally {
        pollBusy = false;
        if (active) schedule(visible() ? 4000 : 10000);
      }
    };
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active' && active) {
        if (timer) clearTimeout(timer);
        void poll();
      }
    });
    const onVisibilityChange = () => {
      if (visible() && active) {
        if (timer) clearTimeout(timer);
        void poll();
      }
    };
    if (Platform.OS === 'web') document.addEventListener('visibilitychange', onVisibilityChange);
    void poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      appState.remove();
      if (Platform.OS === 'web') document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [fileID, pollRemote, roomID]));
  useEffect(() => {
    if (!roomID || !canEdit || draft === baseline) return;
    const timer = setTimeout(() => { void save(); }, 600);
    return () => clearTimeout(timer);
  }, [baseline, canEdit, draft, roomID, save]);

  async function switchFile(file: FileItem) {
    if (draftRef.current !== baselineRef.current) { setError('Save your changes before switching files.'); return; }
    setSelectedFile(file.id); await fetchDocument(file.id, true);
  }
  async function mutateFile(action: 'create' | 'rename' | 'delete') {
    if (!roomID || !token || !canEdit) return;
    if (draftRef.current !== baselineRef.current) { setError('Save your changes before changing files.'); setFileDialog(null); return; }
    if (action !== 'delete' && !pathInput.trim()) return;
    setBusyID('files'); setError(null);
    try {
      const selected = filesRef.current.find(file => file.id === fileIDRef.current);
      const response = await api.post<{ files: FileItem[]; file_id?: string }>(`/api/activities/rooms/${enc(roomID)}/files`, {
        action, ...(action === 'rename' ? { file_id: selected?.id, new_path: pathInput.trim() } : {}),
        ...(action === 'create' ? { path: pathInput.trim() } : {}), ...(action === 'delete' ? { file_id: selected?.id, version: selected?.version } : {}),
      }, token);
      updateFiles(response.files || []); setFileDialog(null);
      const next = response.files?.find(file => file.id === response.file_id) || response.files?.[0];
      if (next) { setSelectedFile(next.id); await fetchDocument(next.id, true); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update workspace files.'); }
    finally { setBusyID(null); }
  }
  const leave = useCallback(async () => {
    if (draftRef.current !== baselineRef.current) { await save(); if (draftRef.current !== baselineRef.current) return; }
    if (token && roomID) { try { await api.post(`/api/activities/rooms/${enc(roomID)}/leave`, {}, token); } catch { /* The view can close when offline. */ } }
    setRoomID(null); setSelectedFile(null); await loadCatalog();
  }, [loadCatalog, roomID, save, setSelectedFile, token]);

  if (roomID) return <ScreenFrame>
    <Header title="Code Together" subtitle={selectedFile?.path || `${members.length} here`} onBack action={() => void leave()} actionLabel="Leave" accessory={<Pressable accessibilityRole="button" disabled={!canEdit || saving || draft === baseline} onPress={() => void save()}><Text style={styles.saveButton}>{saving ? 'Saving…' : 'Save'}</Text></Pressable>}/>
    <View style={styles.workspace}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.fileBar}>
        {files.map(file => <Pressable key={file.id} onPress={() => void switchFile(file)} style={[styles.fileChip, file.id === fileID && styles.fileChipActive]}><Text numberOfLines={1} style={[styles.fileChipText, file.id === fileID && styles.fileChipTextActive]}>{file.path}</Text></Pressable>)}
        {canEdit ? <Pressable accessibilityRole="button" onPress={() => { setPathInput(''); setFileDialog('create'); }} style={styles.addFile}><Text style={styles.addFileText}>＋</Text></Pressable> : null}
      </ScrollView>
      <View style={styles.memberBar}><Text style={styles.memberSummary}>{members.length} here{members.length ? ` · ${members.map(member => member.display_name).join(', ')}` : ''}</Text><Pressable accessibilityRole="button" onPress={() => { if (draftRef.current !== baselineRef.current) { setError('Save your changes before refreshing.'); return; } if (selectedFile) void fetchDocument(selectedFile.id, true); }}><Text style={styles.refresh}>Refresh</Text></Pressable></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.cursorBar} contentContainerStyle={styles.cursorList}>
        {members.filter(member => member.user_id !== me?.id && member.editing_file === fileID).map(member => <View key={member.user_id} style={styles.cursorChip}><Text style={styles.cursorText}>{member.display_name} · {cursorLocation(draft, member.cursor_start)}</Text></View>)}
      </ScrollView>
      {error ? <InlineError message={error} retry={() => { if (draftRef.current !== baselineRef.current) { setError('Your unsaved edits are still here. Save before refreshing.'); return; } if (selectedFile) void fetchDocument(selectedFile.id, true); else void loadCatalog(); }}/> : null}
      <KeyboardAvoidingView style={styles.editorWrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <TextInput accessibilityLabel="Shared source code" value={draft} onChangeText={value => { draftRef.current = value; setDraft(value); }} onSelectionChange={event => { const next = event.nativeEvent.selection; selectionRef.current = next; setSelection(next); }} editable={canEdit} multiline autoCapitalize="none" autoCorrect={false} spellCheck={false} textAlignVertical="top" selection={selection} placeholder="Start writing together…" placeholderTextColor={mobileTheme.muted} style={styles.editor}/>
      </KeyboardAvoidingView>
      {!canEdit ? <Text style={styles.readOnly}>You can view this workspace, but you don’t have permission to edit here.</Text> : null}
      {canEdit && selectedFile ? <View style={styles.fileActions}><Pressable onPress={() => { setPathInput(selectedFile.path); setFileDialog('rename'); }}><Text style={styles.fileAction}>Rename</Text></Pressable><Pressable onPress={() => Alert.alert('Delete file?', `Delete ${selectedFile.path}? At least one file must remain.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => void mutateFile('delete') }])}><Text style={[styles.fileAction, styles.deleteAction]}>Delete</Text></Pressable></View> : null}
    </View>
    <Modal visible={Boolean(fileDialog)} transparent animationType="fade" onRequestClose={() => setFileDialog(null)}><View style={styles.modalScrim}><View style={styles.pathDialog}><Text style={styles.dialogTitle}>{fileDialog === 'rename' ? 'Rename file' : 'New file'}</Text><TextInput value={pathInput} onChangeText={setPathInput} autoCapitalize="none" autoCorrect={false} placeholder="src/main.js" placeholderTextColor={mobileTheme.muted} style={styles.pathInput}/><PrimaryButton title={busyID === 'files' ? 'Saving…' : fileDialog === 'rename' ? 'Rename' : 'Create'} disabled={busyID === 'files' || !pathInput.trim()} onPress={() => void mutateFile(fileDialog || 'create')}/><PrimaryButton title="Cancel" secondary onPress={() => setFileDialog(null)}/></View></View></Modal>
  </ScreenFrame>;

  return <ScreenFrame>
    <Header title="Activities" subtitle={kind === 'dm' ? 'Play or build together in this conversation' : 'Play or build together in this channel'} onBack/>
    <ScrollView contentContainerStyle={styles.catalog}>
      {error ? <InlineError message={error} retry={() => void loadCatalog()}/> : null}
      {rooms.length ? <><SectionTitle>In Progress</SectionTitle><Surface contentStyle={styles.list}>{rooms.map(room => <Pressable key={room.id} accessibilityRole="button" disabled={Boolean(busyID)} onPress={() => void joinRoom(room.id)} style={styles.activityRow}><View style={styles.activityIcon}><Text style={styles.iconText}>⌘</Text></View><View style={styles.activityCopy}><Text style={styles.activityName}>{room.activity_name || room.title || 'Activity'}</Text><Text numberOfLines={1} style={styles.activityDetail}>{room.participants} active · {room.title}</Text></View><Text style={styles.rowAction}>{busyID === room.id ? '…' : '›'}</Text></Pressable>)}</Surface></> : null}
      <SectionTitle>Start an Activity</SectionTitle>
      {loading ? <Surface><Text style={styles.emptyText}>Loading activities…</Text></Surface> : activities.length ? <Surface contentStyle={styles.list}>{activities.map(activity => <Pressable key={activity.id} accessibilityRole="button" disabled={Boolean(busyID)} onPress={() => void startActivity(activity)} style={styles.activityRow}><View style={styles.activityIcon}><Text style={styles.iconText}>{activitySymbol(activity.icon)}</Text></View><View style={styles.activityCopy}><Text style={styles.activityName}>{activity.name}</Text><Text numberOfLines={2} style={styles.activityDetail}>{activity.description}</Text></View><Text style={styles.rowAction}>{busyID === activity.id ? '…' : '＋'}</Text></Pressable>)}</Surface> : <EmptyState title="No Activities Available" detail="There are no activities enabled for Orbyte yet." symbol="⌘"/>}
      <Text style={styles.footer}>Activities are shared in this conversation. Orbyte checks access and editing permissions.</Text>
    </ScrollView>
  </ScreenFrame>;
}

function diffText(oldValue: string, newValue: string): EditOp[] {
  const before = Array.from({ length: oldValue.length }, (_, index) => oldValue.charCodeAt(index));
  const after = Array.from({ length: newValue.length }, (_, index) => newValue.charCodeAt(index));
  let prefix = 0;
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) prefix++;
  let oldEnd = before.length, newEnd = after.length;
  while (oldEnd > prefix && newEnd > prefix && before[oldEnd - 1] === after[newEnd - 1]) { oldEnd--; newEnd--; }
  const operations: EditOp[] = [];
  if (prefix) operations.push(prefix);
  if (oldEnd > prefix) operations.push(-(oldEnd - prefix));
  if (newEnd > prefix) operations.push(newValue.slice(prefix, newEnd));
  const suffix = before.length - oldEnd;
  if (suffix) operations.push(suffix);
  return operations;
}
function transformOps(local: EditOp[], remote: EditOp[]) {
  const a = [...local], b = [...remote], left: EditOp[] = [], right: EditOp[] = []; let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    const x = a[i], y = b[j];
    if (typeof x === 'string') { left.push(x); right.push(x.length); i++; continue; }
    if (typeof y === 'string') { left.push(y.length); right.push(y); j++; continue; }
    if (typeof x !== 'number') { if (typeof y === 'number') { right.push(y); j++; continue; } break; }
    if (typeof y !== 'number') { left.push(x); i++; continue; }
    const amount = Math.min(Math.abs(x), Math.abs(y));
    if (x > 0 && y > 0) { left.push(amount); right.push(amount); }
    else if (x < 0 && y > 0) left.push(-amount);
    else if (x > 0 && y < 0) right.push(-amount);
    a[i] = x - (x > 0 ? amount : -amount); b[j] = y - (y > 0 ? amount : -amount);
    if (a[i] === 0) i++; if (b[j] === 0) j++;
  }
  return { localAfterRemote: compactOps(left), remoteAfterLocal: compactOps(right) };
}
function compactOps(ops: EditOp[]) {
  const result: EditOp[] = [];
  for (const item of ops) {
    if (typeof item === 'string') { if (!item) continue; if (typeof result[result.length - 1] === 'string') result[result.length - 1] = `${result[result.length - 1]}${item}`; else result.push(item); }
    else if (item) { const previous = result[result.length - 1]; if (typeof previous === 'number' && Math.sign(previous) === Math.sign(item)) result[result.length - 1] = previous + item; else result.push(item); }
  }
  return result;
}
function applyOps(value: string, ops: EditOp[]) {
  let cursor = 0, output = '';
  for (const item of ops) { if (typeof item === 'string') output += item; else if (item > 0) { output += value.slice(cursor, cursor + item); cursor += item; } else if (item < 0) cursor += Math.abs(item); if (cursor > value.length) throw new Error('The shared file changed. Refresh and retry.'); }
  if (cursor !== value.length) throw new Error('The shared file changed. Refresh and retry.'); return output;
}
function transformCursor(position: number, ops: EditOp[]) {
  let base = 0, output = 0;
  for (const item of ops) { if (typeof item === 'string') { output += item.length; continue; } const count = Math.abs(item); if (position < base + count) return output + (item > 0 ? position - base : 0); base += count; if (item > 0) output += count; }
  return output;
}
function cursorLocation(text: string, offset: number) { const lines = text.slice(0, Math.min(Math.max(0, offset), text.length)).split('\n'); return `Ln ${lines.length}, Col ${lines[lines.length - 1].length + 1}`; }
function activitySymbol(icon: string) { const value = icon.toLowerCase(); return value.includes('game') ? '🎮' : value.includes('music') ? '♫' : value.includes('code') ? '⌘' : '✦'; }
function createOperationID() { return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`; }

const styles = StyleSheet.create({
  catalog: { padding: 16, paddingBottom: 120, gap: 8 }, list: { paddingVertical: 3 }, activityRow: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 9 }, activityIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: '#6876ff22', alignItems: 'center', justifyContent: 'center' }, iconText: { color: '#b5bcff', fontSize: 20, fontWeight: '700' }, activityCopy: { flex: 1, minWidth: 0, gap: 4 }, activityName: { color: mobileTheme.text, fontSize: 14, fontWeight: '700' }, activityDetail: { color: mobileTheme.muted, fontSize: 11, lineHeight: 16 }, rowAction: { color: mobileTheme.accent, fontSize: 22, fontWeight: '700', paddingHorizontal: 6 }, footer: { color: mobileTheme.muted, fontSize: 11, lineHeight: 16, padding: 10 }, emptyText: { color: mobileTheme.muted, textAlign: 'center', padding: 15 },
  workspace: { flex: 1, minHeight: 0 }, saveButton: { color: mobileTheme.accent, fontSize: 14, fontWeight: '700', paddingHorizontal: 12, paddingVertical: 8 }, fileBar: { alignItems: 'center', gap: 7, paddingHorizontal: 12, paddingVertical: 8 }, fileChip: { maxWidth: 190, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: mobileTheme.raised }, fileChipActive: { backgroundColor: '#515ee7' }, fileChipText: { color: mobileTheme.secondary, fontSize: 12 }, fileChipTextActive: { color: '#fff', fontWeight: '700' }, addFile: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: mobileTheme.raised }, addFileText: { color: mobileTheme.accent, fontSize: 22 }, memberBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 15, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: mobileTheme.border }, memberSummary: { flex: 1, color: mobileTheme.muted, fontSize: 11 }, refresh: { color: mobileTheme.accent, fontSize: 12, fontWeight: '700', paddingLeft: 10 }, cursorBar: { maxHeight: 38 }, cursorList: { gap: 6, paddingHorizontal: 12, paddingBottom: 7 }, cursorChip: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 10, backgroundColor: '#6876ff1c' }, cursorText: { color: '#b9c0ff', fontSize: 10 }, editorWrap: { flex: 1, minHeight: 220, paddingHorizontal: 10, paddingBottom: 10 }, editor: { flex: 1, color: mobileTheme.text, fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }), fontSize: 13, lineHeight: 20, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: mobileTheme.border, backgroundColor: mobileTheme.surface }, readOnly: { color: mobileTheme.muted, fontSize: 11, padding: 12 }, fileActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 18, paddingHorizontal: 16, paddingVertical: 8 }, fileAction: { color: mobileTheme.accent, fontSize: 12, fontWeight: '700' }, deleteAction: { color: '#ed707a' }, modalScrim: { flex: 1, justifyContent: 'center', padding: 22, backgroundColor: '#0009' }, pathDialog: { gap: 12, padding: 18, borderRadius: 21, backgroundColor: mobileTheme.surface, borderWidth: 1, borderColor: mobileTheme.border }, dialogTitle: { color: mobileTheme.text, fontSize: 18, fontWeight: '800' }, pathInput: { height: 45, paddingHorizontal: 12, borderRadius: 12, backgroundColor: mobileTheme.background, color: mobileTheme.text, borderWidth: 1, borderColor: mobileTheme.border },
});
