import { useCallback, useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { Header, InlineError, PrimaryButton, ScreenFrame, SectionTitle, Surface, mobileTheme } from '../../../components/AppChrome';
import { api } from '../../../core/api/client';
import { useApp } from '../../../core/state/app-context';

type Resource = { id: string; title: string; content: string };
type GuideResponse = { resources?: Resource[]; can_manage?: boolean };

export default function ServerGuide() {
  const { id: rawID } = useLocalSearchParams<{ id: string }>();
  const id = String(rawID || '');
  const { token, bootstrap, me } = useApp();
  const server = bootstrap?.servers.find(item => item.id === id);
  const isOwner = server?.owner_id === me?.id;
  const [resources, setResources] = useState<Resource[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !id) return;
    setError(null);
    try {
      const result = await api.get<GuideResponse>(`/api/servers/${encodeURIComponent(id)}/resources`, token);
      setResources((result.resources || []).map((item, index) => ({ id: item.id || `${index}`, title: item.title || '', content: item.content || '' })));
      setCanManage(Boolean(isOwner || result.can_manage));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load this server guide.'); }
    finally { setLoading(false); }
  }, [id, isOwner, token]);

  useEffect(() => {
    if (!token || !id) return;
    let active = true;
    api.get<GuideResponse>(`/api/servers/${encodeURIComponent(id)}/resources`, token)
      .then(result => {
        if (!active) return;
        setResources((result.resources || []).map((item, index) => ({ id: item.id || `${index}`, title: item.title || '', content: item.content || '' })));
        setCanManage(Boolean(isOwner || result.can_manage));
      })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load this server guide.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, isOwner, token]);

  function update(idToUpdate: string, key: 'title' | 'content', value: string) {
    setResources(current => current.map(item => item.id === idToUpdate ? { ...item, [key]: value } : item));
  }

  async function save() {
    if (!token || busy || !canManage) return;
    setBusy(true); setError(null);
    try {
      await api.put(`/api/servers/${encodeURIComponent(id)}/resources`, { resources: resources.filter(item => item.title.trim()).map(({ title, content }) => ({ title: title.trim(), content: content.trim() })) }, token);
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save this server guide.'); }
    finally { setBusy(false); }
  }

  return <ScreenFrame>
    <Header title="Server Guide" subtitle={server?.name} onBack action={canManage ? () => void save() : undefined} actionLabel={busy ? 'Saving…' : 'Save'} />
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {error ? <InlineError message={error} retry={() => void load()} /> : null}
      {loading ? <Text style={styles.muted}>Loading server guide…</Text> : resources.length ? resources.map(resource => <Surface key={resource.id} contentStyle={styles.card}>
        {canManage ? <>
          <TextInput value={resource.title} onChangeText={value => update(resource.id, 'title', value)} placeholder="Guide title" placeholderTextColor={mobileTheme.muted} style={styles.titleInput} />
          <TextInput value={resource.content} onChangeText={value => update(resource.id, 'content', value)} placeholder="Helpful information, rules, or links" placeholderTextColor={mobileTheme.muted} multiline textAlignVertical="top" style={styles.contentInput} />
          <Pressable accessibilityRole="button" onPress={() => setResources(current => current.filter(item => item.id !== resource.id))}><Text style={styles.remove}>Remove entry</Text></Pressable>
        </> : <><Text style={styles.heading}>{resource.title}</Text><Text selectable style={styles.body}>{resource.content}</Text></>}
      </Surface>) : <Surface contentStyle={styles.empty}><Text style={styles.heading}>No Server Guide</Text><Text style={styles.muted}>The server owner can publish rules and useful links here.</Text></Surface>}
      {canManage ? <><SectionTitle>Manage guide</SectionTitle><PrimaryButton title="＋ Add Guide Entry" secondary disabled={busy} onPress={() => setResources(current => [...current, { id: `new-${Date.now()}`, title: '', content: '' }])} /><Text style={styles.muted}>Entries without a title are skipped when you save.</Text></> : null}
    </ScrollView>
  </ScreenFrame>;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 15, paddingBottom: 110, gap: 12 },
  card: { gap: 10, paddingHorizontal: 15, paddingVertical: 14 },
  empty: { alignItems: 'center', padding: 28, gap: 8 },
  heading: { color: mobileTheme.text, fontSize: 17, fontWeight: '700' },
  body: { color: mobileTheme.secondary, fontSize: 14, lineHeight: 21 },
  muted: { color: mobileTheme.muted, fontSize: 12, lineHeight: 18 },
  titleInput: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: mobileTheme.border, backgroundColor: mobileTheme.background, color: mobileTheme.text, paddingHorizontal: 12, fontWeight: '700' },
  contentInput: { minHeight: 100, borderRadius: 12, borderWidth: 1, borderColor: mobileTheme.border, backgroundColor: mobileTheme.background, color: mobileTheme.text, padding: 12, lineHeight: 20 },
  remove: { color: '#f0777d', fontSize: 12, fontWeight: '700', paddingVertical: 4 },
});
