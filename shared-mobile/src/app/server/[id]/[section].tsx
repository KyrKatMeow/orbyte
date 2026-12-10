import { useCallback, useMemo, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { mobileTheme, Header, InlineError, PrimaryButton, ScreenFrame, SectionTitle, Surface, EmptyState} from '../../../components/AppChrome';
import { OrbyteImage } from '../../../components/OrbyteImage';
import { api } from '../../../core/api/client';
import { useApp } from '../../../core/state/app-context';
import { subscribeRealtime } from '../../../core/realtime/client';

type Item = {
  id: string; name?: string; display_name?: string; username?: string; user_id?: string;
  code?: string; uses?: number; permissions?: number; position?: number; color?: string;
  is_default?: boolean; category_id?: string | null; type?: string; reason?: string;
  action?: string; event_type?: string; content?: string; created_at?: number;
  expires_at?: number; avatar_url?: string; role?: string; roles?: string[];
  server_roles?: Item[]; can_kick?: boolean; member_role?: string; status?: string; presence_status?: string; online?: boolean;
  mention_count?: number;
};
type Permission = { name: string; bit: number };
type Capabilities = { can_manage_roles?: boolean; can_manage_channels?: boolean; can_create_invite?: boolean; can_kick_members?: boolean };
type ServerRolesResponse = { roles: Item[]; permissions?: Record<string, number>; capabilities?: Capabilities };

const FALLBACK_PERMISSIONS: Permission[] = [
  { name: 'View channels', bit: 1 }, { name: 'Send messages', bit: 2 }, { name: 'Read history', bit: 4 },
  { name: 'Manage messages', bit: 8 }, { name: 'Manage channels', bit: 16 }, { name: 'Manage roles', bit: 32 },
  { name: 'Manage server', bit: 64 }, { name: 'Create invites', bit: 128 }, { name: 'Kick members', bit: 256 },
  { name: 'Ban members', bit: 512 }, { name: 'Connect to voice', bit: 1024 }, { name: 'Speak in voice', bit: 2048 },
  { name: 'View audit log', bit: 4096 },
];
const ROLE_COLORS = ['#ff6b19', '#ff3f47', '#617dff', '#36b97a', '#bb72ef', '#f1b533', '#99aab5'];

export default function ServerSectionRoute() {
  const { id, section } = useLocalSearchParams<{ id: string; section: string }>();
  const { token, bootstrap, me } = useApp();
  const server = bootstrap?.servers.find(item => item.id === id);
  const isOwner = server?.owner_id === me?.id;
  const [items, setItems] = useState<Item[]>([]);
  const [serverRoles, setServerRoles] = useState<Item[]>([]);
  const [categories, setCategories] = useState<Item[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>(FALLBACK_PERMISSIONS);
  const [capabilities, setCapabilities] = useState<Capabilities>({});
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editorVisible, setEditorVisible] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const [editorKind, setEditorKind] = useState<'role' | 'channel' | 'category' | 'invite' | 'ban'>('role');
  const [name, setName] = useState('');
  const [color, setColor] = useState(ROLE_COLORS[6]);
  const [permissionBits, setPermissionBits] = useState(0);
  const [channelType, setChannelType] = useState('text');
  const [categoryID, setCategoryID] = useState('');
  const [inviteUses, setInviteUses] = useState('0');
  const [inviteExpiry, setInviteExpiry] = useState('24');
  const [reason, setReason] = useState('');
  const [memberResults, setMemberResults] = useState<Item[]>([]);
  const [selectedMember, setSelectedMember] = useState<Item | null>(null);
  const [memberRoleTarget, setMemberRoleTarget] = useState<Item | null>(null);
  const [roleMutation, setRoleMutation] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const title = sectionTitle(String(section || ''));
  const canManageRoles = isOwner || capabilities.can_manage_roles === true;
  const canManageChannels = isOwner || capabilities.can_manage_channels === true;
  const canCreateInvite = isOwner || capabilities.can_create_invite === true;
  const canKickMembers = isOwner || capabilities.can_kick_members === true;
  const canAdd = section === 'roles' ? canManageRoles
    : section === 'channels' ? canManageChannels
      : section === 'invites' ? canCreateInvite
        : section === 'bans' ? canKickMembers : false;

  const load = useCallback(async () => {
    if (!token || !id) return;
    setLoading(true); setError(null);
    try {
      let roleInfo: ServerRolesResponse | null = null;
      if (['roles', 'channels', 'members', 'bans', 'invites'].includes(String(section))) {
        try { roleInfo = await api.get<ServerRolesResponse>(`/api/servers/${encodeURIComponent(id)}/roles`, token); }
        catch { roleInfo = null; }
      }
      if (roleInfo) {
        setServerRoles(roleInfo.roles || []);
        setCapabilities(roleInfo.capabilities || {});
        if (roleInfo.permissions) setPermissions(Object.entries(roleInfo.permissions).map(([key, bit]) => ({ name: humanize(key), bit: Number(bit) })).filter(item => item.bit > 0).sort((a, b) => a.bit - b.bit));
        if (section === 'roles') { setItems(roleInfo.roles || []); return; }
      }
      if (section === 'channels') {
        const result = await api.get<{ channels: Item[]; categories: Item[] }>(`/api/servers/${encodeURIComponent(id)}/channels`, token);
        setItems(result.channels || []); setCategories(result.categories || []);
      } else if (section === 'members') {
        const result = await api.get<{ members: Item[] }>(`/api/servers/${encodeURIComponent(id)}/members`, token); setItems(result.members || []);
      } else if (section === 'bans') {
        const result = await api.get<{ bans: Item[] }>(`/api/servers/${encodeURIComponent(id)}/bans`, token); setItems(result.bans || []);
      } else if (section === 'invites') {
        const result = await api.get<{ invites: Item[] }>(`/api/servers/${encodeURIComponent(id)}/invites`, token); setItems(result.invites || []);
      } else if (section === 'audit-log') {
        const result = await api.get<{ entries: Item[] }>(`/api/servers/${encodeURIComponent(id)}/audit-log?limit=100`, token); setItems(result.entries || []);
      } else throw new Error('This server setting is not available.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : `Could not load ${title.toLowerCase()}.`); }
    finally { setLoading(false); }
  }, [id, section, title, token]);

  useFocusEffect(useCallback(() => { void load(); return undefined; }, [load]));

  useFocusEffect(useCallback(() => {
    if (section !== 'members' || !id) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = subscribeRealtime(event => {
      if (event.type === 'presence.updated' && event.user_id && event.status) {
        setItems(previous => {
          let changed = false;
          const next = previous.map(member => {
            if ((member.user_id || member.id) !== event.user_id || member.presence_status === event.status) return member;
            changed = true;
            return { ...member, online: event.status !== 'offline', status: event.status, presence_status: event.status };
          });
          return changed ? next : previous;
        });
      }
      if (event.type !== 'state.invalidate' || event.scope !== 'server' || event.server_id !== id) return;
      if (!/\/api\/invites\/join|\/members(?:\/|$)|\/leave(?:\/|$)/i.test(String(event.reason || ''))) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { timer = null; void load(); }, 280);
    });
    return () => { unsubscribe(); if (timer) clearTimeout(timer); };
  }, [id, load, section]));

  const visibleItems = useMemo(() => items.filter(item => (section !== 'channels' || !['map', 'location'].includes(String((item as any).channel_kind || (item as any).type || (item as any).kind || '').toLowerCase())) && `${item.name || ''} ${item.display_name || ''} ${item.username || ''} ${item.code || ''}`.toLowerCase().includes(query.toLowerCase())), [items, query, section]);
  const channelGroups = useMemo(() => {
    const groups = categories.map(category => ({ category, channels: visibleItems.filter(item => item.category_id === category.id) }));
    const unassigned = visibleItems.filter(item => !item.category_id || !categories.some(category => category.id === item.category_id));
    if (unassigned.length) groups.push({ category: { id: 'other', name: 'Other' }, channels: unassigned });
    return groups;
  }, [categories, visibleItems]);

  function openCreate(kind?: typeof editorKind) {
    const inferred = kind || (section === 'roles' ? 'role' : section === 'channels' ? 'channel' : section === 'invites' ? 'invite' : 'ban');
    setEditorKind(inferred); setEditing(null); setName(''); setColor(ROLE_COLORS[6]); setPermissionBits(0); setChannelType('text'); setCategoryID(''); setInviteUses('0'); setInviteExpiry('24'); setReason(''); setSelectedMember(null); setMemberResults([]); setEditorVisible(true);
  }

  function openEdit(item: Item, kind?: typeof editorKind) {
    setEditorKind(kind || (section === 'roles' ? 'role' : 'channel')); setEditing(item); setName(item.name || ''); setColor(item.color ? normalizeColor(item.color) : ROLE_COLORS[6]); setPermissionBits(item.permissions || 0); setChannelType(item.type || 'text'); setCategoryID(item.category_id || ''); setEditorVisible(true);
  }

  async function saveEditor() {
    if (!token) return;
    setBusy(true); setError(null);
    try {
      if (editorKind === 'role') {
        const body = { name: name.trim(), color: color.replace('#', ''), permissions: permissionBits };
        if (editing) await api.patch(`/api/servers/${encodeURIComponent(id)}/roles/${encodeURIComponent(editing.id)}`, body, token);
        else await api.post(`/api/servers/${encodeURIComponent(id)}/roles`, body, token);
      } else if (editorKind === 'category') {
        if (editing) await api.patch(`/api/categories/${encodeURIComponent(editing.id)}`, { name: name.trim() }, token);
        else await api.post(`/api/servers/${encodeURIComponent(id)}/categories`, { name: name.trim() }, token);
      } else if (editorKind === 'channel') {
        const body = { name: name.trim(), type: channelType, category_id: categoryID || null };
        if (editing) await api.patch(`/api/channels/${encodeURIComponent(editing.id)}`, body, token);
        else await api.post(`/api/servers/${encodeURIComponent(id)}/channels`, body, token);
      } else if (editorKind === 'invite') {
        const result = await api.post<{ code: string }>(`/api/servers/${encodeURIComponent(id)}/invites`, { max_uses: Number(inviteUses) || 0, expires_hours: Number(inviteExpiry) || null }, token);
        Alert.alert('Invite created', result.code);
      } else if (editorKind === 'ban') {
        if (!selectedMember) throw new Error('Choose a server member to ban.');
        await api.post(`/api/servers/${encodeURIComponent(id)}/bans`, { user_id: selectedMember.user_id || selectedMember.id, reason: reason.trim() }, token);
      }
      setEditorVisible(false); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : `Could not save ${editorKind}.`); }
    finally { setBusy(false); }
  }

  async function remove(item: Item, kind: 'role' | 'channel' | 'category' | 'invite' | 'ban') {
    if (!token) return;
    const path = kind === 'role' ? `/api/servers/${id}/roles/${item.id}`
      : kind === 'category' ? `/api/categories/${item.id}`
        : kind === 'channel' ? `/api/channels/${item.id}`
          : kind === 'invite' ? `/api/servers/${id}/invites/${item.code || item.id}`
            : `/api/servers/${id}/bans/${item.user_id || item.id}`;
    try { await api.delete(path, token); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not remove this item.'); }
  }

  function showItemActions(item: Item, kind: 'role' | 'channel' | 'category' | 'invite' | 'ban') {
    const choices: { text: string; onPress?: () => void; style?: 'cancel' | 'destructive' }[] = [];
    if (kind === 'role' || kind === 'channel' || kind === 'category') choices.push({ text: 'Edit', onPress: () => openEdit(item, kind === 'category' ? 'category' : kind === 'role' ? 'role' : 'channel') });
    if (kind === 'role' && item.is_default) { Alert.alert(item.name || 'Default role', 'The default role cannot be deleted.'); return; }
    choices.push({ text: kind === 'ban' ? 'Unban' : kind === 'invite' ? 'Revoke Invite' : 'Delete', style: 'destructive', onPress: () => Alert.alert('Confirm', `${kind === 'ban' ? 'Remove this ban' : kind === 'invite' ? 'Revoke this invite' : 'Delete this item'}?`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Continue', style: 'destructive', onPress: () => void remove(item, kind) }]) });
    choices.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(item.name || item.display_name || title, undefined, choices);
  }

  function showMemberActions(member: Item) {
    const memberID = member.user_id || member.id;
    const actions: { text: string; onPress?: () => void; style?: 'cancel' | 'destructive' }[] = [
      { text: 'View Profile', onPress: () => router.push({ pathname: '/user/[id]', params: { id: memberID } }) },
    ];
    if (canManageRoles && member.member_role !== 'owner') {
      actions.push({ text: 'Manage Roles', onPress: () => setMemberRoleTarget(member) });
    }
    if (member.can_kick === true) {
      actions.push({ text: 'Kick Member', style: 'destructive', onPress: () => Alert.alert('Kick member?', `Remove ${member.display_name || member.username || 'this member'} from the server?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Kick', style: 'destructive', onPress: () => void api.delete(`/api/servers/${encodeURIComponent(id)}/members/${encodeURIComponent(memberID)}`, token || undefined).then(load).catch(cause => setError(cause instanceof Error ? cause.message : 'Could not kick this member.')) },
      ]) });
      actions.push({ text: 'Ban Member…', style: 'destructive', onPress: () => {
        setEditorKind('ban'); setEditing(null); setName(''); setReason(''); setSelectedMember(member); setMemberResults([]); setEditorVisible(true);
      } });
    }
    actions.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(member.display_name || member.username || 'Member', undefined, actions);
  }

  async function assignMemberRole(member: Item, role: Item, assigned: boolean) {
    if (!token) return;
    const memberID = member.user_id || member.id;
    const operationID = `${memberID}:${role.id}`;
    setRoleMutation(operationID); setError(null);
    try {
      const path = `/api/servers/${encodeURIComponent(id)}/members/${encodeURIComponent(memberID)}/roles/${encodeURIComponent(role.id)}`;
      if (assigned) await api.put(path, undefined, token);
      else await api.delete(path, token);
      setMemberRoleTarget(current => current ? {
        ...current,
        server_roles: assigned
          ? [...(current.server_roles || []).filter(value => value.id !== role.id), role]
          : (current.server_roles || []).filter(value => value.id !== role.id),
      } : current);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update this member role.');
    } finally { setRoleMutation(null); }
  }

  async function searchMembers(value: string) {
    setName(value); setSelectedMember(null);
    if (!token || value.trim().length < 2) { setMemberResults([]); return; }
    try { const result = await api.get<{ results: Item[] }>(`/api/search/members?server_id=${encodeURIComponent(id)}&q=${encodeURIComponent(value.trim())}`, token); setMemberResults(result.results || []); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not search server members.'); }
  }

  const searchEnabled = ['members', 'roles', 'channels', 'invites', 'bans'].includes(String(section));

  return (
    <ScreenFrame>
      <Header title={title} onBack action={canAdd ? () => openCreate() : undefined} actionLabel={canAdd ? '＋' : undefined} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {error ? <InlineError message={error} retry={() => void load()} /> : null}
        {searchEnabled && section !== 'roles' && section !== 'channels' ? <TextInput value={query} onChangeText={setQuery} style={styles.search} placeholder={`Search ${title.toLowerCase()}`} placeholderTextColor={mobileTheme.muted} /> : null}
        {loading && items.length === 0 ? <Surface contentStyle={styles.empty}><Text style={styles.muted}>Loading {title.toLowerCase()}…</Text></Surface> : null}

        {section === 'roles' ? visibleItems.length ? <Surface contentStyle={styles.roleList}>{visibleItems.map((role, index) => <Pressable key={role.id} onPress={canAdd ? () => openEdit(role, 'role') : undefined} onLongPress={canAdd ? () => showItemActions(role, 'role') : undefined} style={[styles.roleRow, index < visibleItems.length - 1 && styles.rowDivider]}>
          <View style={[styles.roleDot, { backgroundColor: role.color ? normalizeColor(role.color) : ROLE_COLORS[6] }]} />
          <View style={styles.roleText}><Text style={styles.roleName}>{role.name || 'Role'}</Text><Text style={styles.roleMeta}>{bitCount(role.permissions || 0)} permissions · position {role.position || 0}</Text></View>
          {role.is_default ? <Text style={styles.defaultText}>Default</Text> : null}
        </Pressable>)}</Surface> : !loading ? <EmptyState title="No Roles" detail="This server has no roles." symbol="♜" /> : null : null}

        {section === 'channels' ? channelGroups.map(group => <View key={group.category.id}>
          <View style={styles.categoryHeading}><Text style={styles.categoryName}>{group.category.name || 'Other'}</Text>{canAdd ? <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${group.category.name || 'category'}`} onPress={() => group.category.id === 'other' ? openCreate('category') : showItemActions(group.category, 'category')} onLongPress={() => group.category.id !== 'other' && showItemActions(group.category, 'category')}><Text style={styles.categoryMenu}>•••</Text></Pressable> : null}</View>
          {group.channels.length ? <Surface contentStyle={styles.channelList}>{group.channels.map((channel, index) => <Pressable key={channel.id} onPress={() => openEdit(channel, 'channel')} onLongPress={canAdd ? () => showItemActions(channel, 'channel') : undefined} style={[styles.channelRow, index < group.channels.length - 1 && styles.rowDivider]}>
            <Text style={channel.type === 'voice' || channel.type === 'stage' ? styles.voiceGlyph : styles.channelGlyph}>{channel.type === 'voice' ? '◖' : channel.type === 'stage' ? '♬' : '#'}</Text>
            <Text numberOfLines={1} style={styles.channelName}>{channel.name || 'channel'}</Text><View style={{ flex: 1 }} />
            {channel.mention_count ? <Text style={styles.mention}>{channel.mention_count}</Text> : null}<Text style={styles.chevron}>›</Text>
          </Pressable>)}</Surface> : canAdd && group.category.id !== 'other' ? <Text style={styles.emptyCategory}>No channels in this category</Text> : null}
        </View>) : null}

        {section === 'members' ? visibleItems.length ? <Surface contentStyle={styles.memberList}>{visibleItems.map(member => <Pressable key={member.id} style={styles.memberRow} onPress={() => router.push({ pathname: '/user/[id]', params: { id: member.user_id || member.id } })} onLongPress={() => showMemberActions(member)}>
          <View style={[styles.memberAvatar, { backgroundColor: avatarColor(member.display_name || member.username || '') }]}>{member.avatar_url ? <OrbyteImage uri={member.avatar_url} style={styles.memberAvatarImage} resizeMode="cover" /> : <Text style={styles.memberInitial}>{(member.display_name || member.username || '?').slice(0, 1).toUpperCase()}</Text>}</View><View style={styles.memberCopy}><Text style={styles.memberName}>{member.display_name || member.username}</Text><Text style={styles.muted}>@{member.username || 'user'}</Text></View><Text style={styles.chevron}>›</Text>
        </Pressable>)}</Surface> : !loading ? <EmptyState title="No Members" detail="No members were returned for this server." symbol="♧" /> : null : null}

        {section === 'bans' ? visibleItems.length ? <Surface contentStyle={styles.genericList}>{visibleItems.map((ban, index) => <Pressable key={ban.user_id || ban.id} onPress={() => showItemActions(ban, 'ban')} style={[styles.genericRow, index < visibleItems.length - 1 && styles.rowDivider]}><View style={styles.memberAvatar}>{ban.avatar_url ? <OrbyteImage uri={ban.avatar_url} style={styles.memberAvatarImage} resizeMode="cover" /> : <Text style={styles.memberInitial}>{(ban.display_name || ban.username || '?').slice(0, 1).toUpperCase()}</Text>}</View><View style={styles.roleText}><Text style={styles.roleName}>{ban.display_name || ban.username || 'Banned member'}</Text><Text style={styles.roleMeta}>@{ban.username || 'unknown'}</Text>{ban.reason ? <Text style={styles.muted}>{ban.reason}</Text> : null}</View><Text style={styles.chevron}>›</Text></Pressable>)}</Surface> : !loading ? <EmptyState title="No Bans" detail="This server has no active bans." symbol="✋" /> : null : null}

        {section === 'invites' ? visibleItems.length ? <Surface contentStyle={styles.genericList}>{visibleItems.map((invite, index) => <Pressable key={invite.id || invite.code} onLongPress={() => showItemActions(invite, 'invite')} style={[styles.genericRow, index < visibleItems.length - 1 && styles.rowDivider]}><View style={styles.inviteIcon}><Text style={styles.inviteGlyph}>↗</Text></View><View style={styles.roleText}><Text style={styles.roleName}>{invite.code || 'Invite'}</Text><Text style={styles.roleMeta}>{invite.uses || 0} uses{invite.expires_at ? ` · expires ${formatDate(invite.expires_at)}` : ''}</Text></View><Text style={styles.chevron}>›</Text></Pressable>)}</Surface> : !loading ? <EmptyState title="No Invites" detail="Create an invite to welcome people to this server." symbol="↗" /> : null : null}

        {section === 'audit-log' ? visibleItems.length ? <Surface contentStyle={styles.genericList}>{visibleItems.map((entry, index) => <View key={entry.id} style={[styles.auditRow, index < visibleItems.length - 1 && styles.rowDivider]}><Text style={styles.roleName}>{humanize(entry.event_type || entry.action || 'Server update')}</Text><Text style={styles.roleMeta}>{entry.username ? `by @${entry.username}` : 'Server activity'} · {formatDate(entry.created_at)}</Text>{entry.content || entry.reason ? <Text style={styles.muted}>{entry.content || entry.reason}</Text> : null}</View>)}</Surface> : !loading ? <EmptyState title="No Audit Entries" detail="Server changes will appear here when they are recorded." symbol="▤" /> : null : null}
      </ScrollView>

      <Modal visible={editorVisible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setEditorVisible(false)}>
        <ScreenFrame>
          <Header title={`${editing ? 'Edit' : 'New'} ${kindTitle(editorKind)}`} onBack action={() => void saveEditor()} actionLabel={busy ? '…' : 'Save'} />
          <ScrollView contentContainerStyle={styles.editorContent} keyboardShouldPersistTaps="handled">
            {editorKind === 'ban' ? <>
              <SectionTitle>Find a server member</SectionTitle><TextInput value={name} onChangeText={value => void searchMembers(value)} style={styles.search} placeholder="Search by username or display name" placeholderTextColor={mobileTheme.muted} />
              {selectedMember ? <Pressable onPress={() => setSelectedMember(null)} style={styles.selectedMember}><Text style={styles.roleName}>{selectedMember.display_name || selectedMember.username}</Text><Text style={styles.muted}>@{selectedMember.username} · Tap to change</Text></Pressable> : null}
              {!selectedMember ? memberResults.map(member => <Pressable key={member.id} onPress={() => { setSelectedMember(member); setMemberResults([]); }} style={styles.memberPick}><Text style={styles.roleName}>{member.display_name || member.username}</Text><Text style={styles.muted}>@{member.username}</Text></Pressable>) : null}
              <TextInput value={reason} onChangeText={setReason} style={styles.input} placeholder="Reason (optional)" placeholderTextColor={mobileTheme.muted} />
            </> : null}
            {editorKind === 'invite' ? <>
              <SectionTitle>Invite settings</SectionTitle><Text style={styles.muted}>Set the maximum number of uses and how long this invite stays active.</Text>
              <TextInput value={inviteUses} onChangeText={setInviteUses} style={styles.input} placeholder="Maximum uses · 0 means unlimited" placeholderTextColor={mobileTheme.muted} keyboardType="number-pad" />
              <TextInput value={inviteExpiry} onChangeText={setInviteExpiry} style={styles.input} placeholder="Expiration in hours" placeholderTextColor={mobileTheme.muted} keyboardType="number-pad" />
            </> : null}
            {editorKind === 'role' || editorKind === 'channel' || editorKind === 'category' ? <>
              <SectionTitle>{editorKind === 'role' ? 'Role' : editorKind === 'category' ? 'Category' : 'Channel'}</SectionTitle>
              <TextInput value={name} onChangeText={setName} style={styles.input} placeholder="Name" placeholderTextColor={mobileTheme.muted} autoCapitalize="none" editable={!(editorKind === 'role' && editing?.is_default)} />
            </> : null}
            {editorKind === 'role' ? <>
              <SectionTitle>Role color</SectionTitle><View style={styles.colors}>{ROLE_COLORS.map(value => <Pressable key={value} onPress={() => setColor(value)} style={[styles.colorChoice, { backgroundColor: value }, color.toLowerCase() === value && styles.colorChosen]} />)}</View>
              <SectionTitle>Permissions</SectionTitle><Surface contentStyle={styles.permissionList}>{permissions.map((permission, index) => <View key={`${permission.name}-${permission.bit}`} style={[styles.permissionRow, index < permissions.length - 1 && styles.rowDivider]}><Text style={styles.permissionName}>{permission.name}</Text><Switch value={(permissionBits & permission.bit) !== 0} onValueChange={enabled => setPermissionBits(current => enabled ? current | permission.bit : current & ~permission.bit)} /></View>)}</Surface>
            </> : null}
            {editorKind === 'channel' ? <>
              <SectionTitle>Channel type</SectionTitle><View style={styles.segment}>{[['text','Text'],['voice','Voice'],['forum','Forum']].map(([key,label])=><Pressable key={key} onPress={() => setChannelType(key)} style={[styles.segmentItem, channelType === key && styles.segmentActive]}><Text style={[styles.segmentText, channelType === key && styles.segmentTextActive]}>{label}</Text></Pressable>)}</View>
              <SectionTitle>Category</SectionTitle><View style={styles.categoryChoices}><Pressable onPress={() => setCategoryID('')} style={[styles.categoryChoice, !categoryID && styles.segmentActive]}><Text style={!categoryID ? styles.segmentTextActive : styles.segmentText}>No category</Text></Pressable>{categories.map(category => <Pressable key={category.id} onPress={() => setCategoryID(category.id)} style={[styles.categoryChoice, categoryID === category.id && styles.segmentActive]}><Text style={categoryID === category.id ? styles.segmentTextActive : styles.segmentText}>{category.name}</Text></Pressable>)}</View>
            </> : null}
            <PrimaryButton title={busy ? 'Saving…' : editing ? 'Save changes' : `Create ${kindTitle(editorKind)}`} onPress={() => void saveEditor()} disabled={busy || (['role','channel','category'].includes(editorKind) && !name.trim()) || (editorKind === 'ban' && !selectedMember)} />
            <PrimaryButton title="Cancel" secondary onPress={() => setEditorVisible(false)} disabled={busy} />
          </ScrollView>
        </ScreenFrame>
      </Modal>

      <Modal visible={memberRoleTarget !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setMemberRoleTarget(null)}>
        <ScreenFrame>
          <Header title={`Roles · ${memberRoleTarget?.display_name || memberRoleTarget?.username || 'Member'}`} onBack action={() => setMemberRoleTarget(null)} actionLabel="Done" />
          <ScrollView contentContainerStyle={styles.editorContent}>
            {error ? <InlineError message={error} retry={() => void load()} /> : null}
            <Text style={styles.muted}>Changes save immediately. Orbyte checks role hierarchy and your permissions on every update.</Text>
            {serverRoles.filter(item => !item.is_default).map(role => {
              const assigned = memberRoleTarget?.server_roles?.some(current => current.id === role.id) === true;
              const operationID = `${memberRoleTarget?.user_id || memberRoleTarget?.id}:${role.id}`;
              return <Surface key={role.id} contentStyle={styles.memberRoleRow}>
                <View style={[styles.roleDot, { backgroundColor: role.color ? normalizeColor(role.color) : ROLE_COLORS[6] }]} />
                <View style={styles.roleText}><Text style={styles.roleName}>{role.name || 'Role'}</Text><Text style={styles.roleMeta}>{bitCount(role.permissions || 0)} permissions · position {role.position || 0}</Text></View>
                <Switch value={assigned} disabled={roleMutation === operationID} onValueChange={value => { if (memberRoleTarget) void assignMemberRole(memberRoleTarget, role, value); }} />
              </Surface>;
            })}
            {!serverRoles.some(item => !item.is_default) ? <EmptyState title="No Assignable Roles" detail="Create a role before assigning it to a member." symbol="♜" /> : null}
          </ScrollView>
        </ScreenFrame>
      </Modal>
    </ScreenFrame>
  );
}

function sectionTitle(section: string) { return section === 'audit-log' ? 'Audit Log' : section === 'channels' ? 'Channels & Categories' : section.charAt(0).toUpperCase() + section.slice(1).replace(/-/g, ' '); }
function kindTitle(kind: string) { return kind === 'role' ? 'Role' : kind === 'channel' ? 'Channel' : kind === 'category' ? 'Category' : kind === 'invite' ? 'Invite' : 'Ban'; }
function humanize(value: string) { return value.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase()); }
function normalizeColor(value: string) { const clean = value.replace('#', ''); return `#${clean.length === 6 ? clean : clean.slice(-6)}`; }
function bitCount(value: number) { let n = Math.max(0, value | 0); let count = 0; while (n) { count += n & 1; n >>>= 1; } return count; }
function avatarColor(value: string) { const colors = ['#64d858','#5167e9','#ed5c68','#8b65ec','#f0a84d','#20a6a1']; let sum = 0; for (let i = 0; i < value.length; i++) sum += value.charCodeAt(i); return colors[sum % colors.length]; }
function formatDate(value?: number) { if (!value) return ''; return new Date(value > 10_000_000_000 ? value : value * 1000).toLocaleDateString(); }

const styles = StyleSheet.create({
  content: { paddingBottom: 110, gap: 2 }, search: { minHeight: 44, borderRadius: 16, paddingHorizontal: 14, color: '#fff', backgroundColor: '#25252b', marginBottom: 10 }, empty: { marginTop: 5, minHeight: 196, borderRadius: 22 }, muted: { color: mobileTheme.muted, fontSize: 12, lineHeight: 18 },
  roleList: { paddingHorizontal: 16, paddingVertical: 2, borderRadius: 22 }, roleRow: { minHeight: 67, flexDirection: 'row', alignItems: 'center', gap: 12 }, rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(150,150,160,0.17)' }, roleDot: { width: 14, height: 14, borderRadius: 7 }, roleText: { flex: 1, gap: 3 }, roleName: { color: mobileTheme.text, fontSize: 15, fontWeight: '600' }, roleMeta: { color: mobileTheme.muted, fontSize: 11 }, defaultText: { color: mobileTheme.muted, fontSize: 11, marginHorizontal: 9 },
  categoryHeading: { minHeight: 47, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 5 }, categoryName: { color: '#a3a3ad', fontSize: 14, fontWeight: '700' }, categoryMenu: { color: mobileTheme.muted, paddingHorizontal: 8, fontSize: 16, fontWeight: '700' }, channelList: { borderRadius: 22, paddingHorizontal: 16, paddingVertical: 2 }, channelRow: { minHeight: 53, flexDirection: 'row', alignItems: 'center', gap: 11 }, channelGlyph: { width: 22, color: '#6972ff', fontSize: 25, fontWeight: '300', textAlign: 'center' }, voiceGlyph: { width: 22, color: '#6972ff', fontSize: 19, textAlign: 'center' }, channelName: { color: '#e4e4e8', fontSize: 15 }, mention: { color: '#fff', fontSize: 10, backgroundColor: '#e84e60', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2 }, chevron: { color: '#797983', fontSize: 22, marginLeft: 4 }, emptyCategory: { color: '#8a8a94', fontSize: 12, padding: 12 },
  memberList: { borderRadius: 22, paddingHorizontal: 14, paddingVertical: 2 }, memberRow: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomColor: 'rgba(150,150,160,0.16)', borderBottomWidth: StyleSheet.hairlineWidth }, memberAvatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: mobileTheme.accent, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, memberAvatarImage: { width: '100%', height: '100%' }, memberInitial: { color: '#fff', fontSize: 16, fontWeight: '800' }, memberCopy: { flex: 1, gap: 3 }, memberName: { color: mobileTheme.text, fontSize: 15, fontWeight: '600' }, memberRoleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, padding: 12 }, genericList: { paddingHorizontal: 14, paddingVertical: 2, borderRadius: 22 }, genericRow: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 10 }, inviteIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: '#31313a', alignItems: 'center', justifyContent: 'center' }, inviteGlyph: { color: '#9fa8ff', fontSize: 20, fontWeight: '700' }, auditRow: { paddingVertical: 12, gap: 4 },
  editorContent: { paddingHorizontal: 18, paddingBottom: 48, gap: 8 }, input: { minHeight: 46, borderRadius: 14, paddingHorizontal: 13, color: '#fff', backgroundColor: '#1a1a20', borderWidth: 1, borderColor: '#33333a' }, colors: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingVertical: 5 }, colorChoice: { width: 31, height: 31, borderRadius: 16, borderWidth: 2, borderColor: 'transparent' }, colorChosen: { borderColor: '#fff', transform: [{ scale: 1.12 }] }, permissionList: { paddingVertical: 2 }, permissionRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, permissionName: { color: '#e2e2e7', fontSize: 14 }, segment: { flexDirection: 'row', gap: 6 }, segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 13, backgroundColor: mobileTheme.raised }, segmentActive: { backgroundColor: '#4e59bd' }, segmentText: { color: '#c7c7cf', fontSize: 12, fontWeight: '600' }, segmentTextActive: { color: '#fff', fontSize: 12, fontWeight: '700' }, categoryChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 }, categoryChoice: { borderRadius: 12, backgroundColor: mobileTheme.raised, paddingHorizontal: 12, paddingVertical: 9 }, selectedMember: { borderRadius: 14, backgroundColor: mobileTheme.raised, padding: 13, gap: 4 }, memberPick: { borderRadius: 13, backgroundColor: mobileTheme.raised, padding: 12, marginTop: 5, gap: 3 },
});
