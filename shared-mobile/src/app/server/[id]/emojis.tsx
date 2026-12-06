import { useCallback, useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Header, InlineError, PrimaryButton, ScreenFrame, SectionTitle, Surface, mobileTheme } from '../../../components/AppChrome';
import { OrbyteImage } from '../../../components/OrbyteImage';
import { api } from '../../../core/api/client';
import { useApp } from '../../../core/state/app-context';

type Emoji = { id: string; name: string; image_url: string };
export default function ServerEmojis() {
  const { id: rawID } = useLocalSearchParams<{ id: string }>();
  const id = String(rawID || '');
  const { token, bootstrap } = useApp();
  const server = bootstrap?.servers.find(item => item.id === id);
  const [emojis, setEmojis] = useState<Emoji[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !id) return;
    setLoading(true); setError(null);
    try { const result = await api.get<{ emojis: Emoji[]; can_manage: boolean }>(`/api/servers/${encodeURIComponent(id)}/emojis`, token); setEmojis(result.emojis || []); setCanManage(Boolean(result.can_manage)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load custom emojis.'); }
    finally { setLoading(false); }
  }, [id, token]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function addEmoji() {
    if (!token || !canManage || busy) return;
    const normalized = name.trim();
    if (!/^[a-z0-9_]{2,32}$/.test(normalized)) { setError('Use 2–32 lowercase letters, numbers, or underscores for the emoji name.'); return; }
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { setError('Allow photo access to choose an emoji image.'); return; }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
      const asset = result.assets?.[0];
      if (result.canceled || !asset) return;
      if (asset.fileSize && asset.fileSize > 512 * 1024) { setError('Choose an image smaller than 512 KB.'); return; }
      setBusy(true); setError(null);
      await api.uploadRaw(`/api/servers/${encodeURIComponent(id)}/emojis?name=${encodeURIComponent(normalized)}`, asset.uri, asset.mimeType || 'image/jpeg', token);
      setName(''); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not upload this emoji.'); }
    finally { setBusy(false); }
  }
  function remove(emoji: Emoji) {
    if (!token || !canManage || busy) return;
    Alert.alert('Delete custom emoji?', `:${emoji.name}: will be removed from this server.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { setBusy(true); setError(null); void api.delete(`/api/servers/${encodeURIComponent(id)}/emojis/${encodeURIComponent(emoji.id)}`, token).then(load).catch(cause => setError(cause instanceof Error ? cause.message : 'Could not delete this emoji.')).finally(() => setBusy(false)); } },
    ]);
  }

  return <ScreenFrame>
    <Header title="Custom Emojis" subtitle={server?.name} onBack/>
    <ScrollView contentContainerStyle={s.content}>
      {error ? <InlineError message={error} retry={() => void load()}/> : null}
      <SectionTitle>{emojis.length} custom {emojis.length === 1 ? 'emoji' : 'emojis'}</SectionTitle>
      {loading ? <Surface contentStyle={s.empty}><Text style={s.muted}>Loading emojis…</Text></Surface> : emojis.length ? <Surface contentStyle={s.list}>{emojis.map((emoji, index) => <View key={emoji.id} style={[s.row, index < emojis.length - 1 && s.divider]}>
        <OrbyteImage uri={emoji.image_url} style={s.image} resizeMode="contain"/><View style={s.copy}><Text style={s.name}>:{emoji.name}:</Text><Text style={s.muted}>Use this emoji in server conversations.</Text></View>
        {canManage ? <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${emoji.name}`} disabled={busy} onPress={() => remove(emoji)} style={s.delete}><Text style={s.deleteText}>Delete</Text></Pressable> : null}
      </View>)}</Surface> : <Surface contentStyle={s.empty}><Text style={s.emptyTitle}>No custom emojis yet</Text><Text style={s.muted}>Custom server emojis will appear here.</Text></Surface>}
      {canManage ? <><SectionTitle>Add an emoji</SectionTitle><Surface contentStyle={s.form}>
        <Text style={s.muted}>Choose a short name and image. Names use lowercase letters, numbers, and underscores. Images must be 512 KB or smaller.</Text>
        <TextInput value={name} onChangeText={value => setName(value.toLowerCase().replace(/[^a-z0-9_]/g, ''))} maxLength={32} autoCapitalize="none" autoCorrect={false} placeholder="emoji_name" placeholderTextColor={mobileTheme.muted} style={s.input}/>
        <PrimaryButton title={busy ? 'Uploading…' : 'Choose image and add'} disabled={busy || !/^[a-z0-9_]{2,32}$/.test(name.trim())} onPress={() => void addEmoji()}/>
      </Surface></> : null}
    </ScrollView>
  </ScreenFrame>;
}
const s = StyleSheet.create({ content: { paddingHorizontal: 14, paddingBottom: 100 }, list: { paddingVertical: 2 }, row: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 13, paddingVertical: 9 }, divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: mobileTheme.border }, image: { width: 42, height: 42, borderRadius: 10, backgroundColor: mobileTheme.raised }, copy: { flex: 1, gap: 4 }, name: { color: mobileTheme.text, fontSize: 14, fontWeight: '700' }, muted: { color: mobileTheme.muted, fontSize: 12, lineHeight: 17 }, delete: { borderRadius: 9, backgroundColor: mobileTheme.raised, paddingVertical: 8, paddingHorizontal: 10 }, deleteText: { color: mobileTheme.danger, fontSize: 12, fontWeight: '700' }, empty: { padding: 18, alignItems: 'center', gap: 7 }, emptyTitle: { color: mobileTheme.text, fontSize: 16, fontWeight: '700' }, form: { padding: 14, gap: 12 }, input: { minHeight: 44, borderRadius: 11, borderWidth: 1, borderColor: mobileTheme.border, backgroundColor: mobileTheme.background, color: mobileTheme.text, paddingHorizontal: 12, fontSize: 15 } });
