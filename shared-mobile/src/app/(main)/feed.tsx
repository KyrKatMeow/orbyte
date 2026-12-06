import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { VideoView, useVideoPlayer } from 'expo-video';
import { mobileTheme, Header, InlineError, PrimaryButton, ScreenFrame, SectionTitle, Surface, EmptyState } from '../../components/AppChrome';
import { OrbyteImage } from '../../components/OrbyteImage';
import { api, resolveMediaURL } from '../../core/api/client';
import { useApp } from '../../core/state/app-context';
import { showOperationNotice } from '../../core/ui/operation-activity';

type Post = { id: string; user_id: string; username?: string; display_name?: string; avatar_url?: string; content?: string; media_url?: string; media_type?: string; created_at: number; visibility?: string };
type Story = { id: string; user_id: string; display_name?: string; username?: string; avatar_url?: string; media_url: string; media_type: string; caption?: string; viewed: boolean; created_at: number };
type FeedMessage = { id: string; content: string; channel_name: string; server_name: string; server_icon_url?: string; display_name?: string; created_at: number };
type ServerSummary = { server_id: string; server_name: string; icon_url?: string; summary: string; generated_at: number };
type Feed = { posts?: Post[]; stories?: Story[]; channel_messages?: FeedMessage[]; server_summaries?: ServerSummary[] };
type Comment = { id: string; content: string; display_name?: string; username?: string };
type Engagement = { like_count: number; comment_count: number; viewer_liked: boolean };
type ServerSource = { id: string; name: string; icon_url?: string; followed: boolean };
type ChannelSource = { id: string; server_id: string; name: string; server_name: string; icon_url?: string; followed: boolean };
type Sources = { servers: ServerSource[]; channels: ChannelSource[] };
type FeedEntry = { key: string; timestamp: number; type: 'post'; post: Post } | { key: string; timestamp: number; type: 'message'; message: FeedMessage } | { key: string; timestamp: number; type: 'summary'; summary: ServerSummary };

const storyExpiries = [[3600, '1h'], [21600, '6h'], [43200, '12h'], [86400, '24h'], [259200, '3d'], [604800, '7d'], [1209600, '14d'], [0, 'Never']] as const;

export default function FeedRoute() {
  const { open_post: rawOpenPost, compose } = useLocalSearchParams<{ open_post?: string | string[]; compose?: string }>();
  const openPostID = Array.isArray(rawOpenPost) ? rawOpenPost[0] : rawOpenPost;
  const { token, me } = useApp();
  const feedListRef = useRef<FlatList<FeedEntry>>(null);
  const lastScrolledPost = useRef<string | null>(null);
  const [feed, setFeed] = useState<Feed | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [composer, setComposer] = useState(false);
  const [content, setContent] = useState('');
  const [visibility, setVisibility] = useState<'everyone' | 'friends' | 'selected'>('friends');
  const [allowedUsers, setAllowedUsers] = useState('');
  const [media, setMedia] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [story, setStory] = useState<Story | null>(null);
  const [commentPost, setCommentPost] = useState<Post | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentDraft, setCommentDraft] = useState('');
  const [engagement, setEngagement] = useState<Record<string, Engagement>>({});
  const [actionsOpen, setActionsOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [storyComposerOpen, setStoryComposerOpen] = useState(false);
  useFocusEffect(useCallback(() => {
    if (compose === 'post') setComposer(true);
    if (compose === 'story') setStoryComposerOpen(true);
  }, [compose]));
  const [sources, setSources] = useState<Sources | null>(null);
  const [sourcesLoading, setSourcesLoading] = useState(false);
  const [sourceBusy, setSourceBusy] = useState<string | null>(null);
  const [storyCaption, setStoryCaption] = useState('');
  const [storyExpiry, setStoryExpiry] = useState<number>(86400);
  const entries = useMemo<FeedEntry[]>(() => [
    ...(feed?.posts || []).map(post => ({ key: `post:${post.id}`, timestamp: post.created_at, type: 'post' as const, post })),
    ...(feed?.channel_messages || []).map(message => ({ key: `message:${message.id}`, timestamp: message.created_at, type: 'message' as const, message })),
    ...(feed?.server_summaries || []).map(summary => ({ key: `summary:${summary.server_id}`, timestamp: summary.generated_at, type: 'summary' as const, summary })),
  ].sort((a, b) => b.timestamp - a.timestamp), [feed]);
  const openPostMissing = Boolean(openPostID && feed && !entries.some(entry => entry.type === 'post' && entry.post.id === openPostID));
  useEffect(() => {
    if (!openPostID || !feed || lastScrolledPost.current === openPostID) return;
    const index = entries.findIndex(entry => entry.type === 'post' && entry.post.id === openPostID);
    if (index < 0) {
      lastScrolledPost.current = openPostID;
      return;
    }
    lastScrolledPost.current = openPostID;
    requestAnimationFrame(() => {
      try { feedListRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.08 }); }
      catch { /* The list can retry after measuring the target row. */ }
    });
  }, [entries, feed, openPostID]);
  const updateEngagement = useCallback((postID: string, value: Engagement) => {
    setEngagement(previous => ({ ...previous, [postID]: value }));
  }, []);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try { setFeed(await api.get<Feed>('/api/feed', token)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load feed.'); }
    finally { setLoading(false); }
  }, [token]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function chooseMedia() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { showOperationNotice('Photo access is needed to attach media to a post.', 'info', 'lock.shield'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.86, videoMaxDuration: 120 });
    if (!result.canceled && result.assets[0]) {
      const item = result.assets[0];
      setMedia({ uri: item.uri, name: item.fileName || `upload.${item.mimeType?.split('/')[1] || 'jpg'}`, type: item.mimeType || 'image/jpeg' });
    }
  }

  async function publish() {
    const clean = content.trim();
    const recipients = allowedUsers.split(/[\n,]/).map(value => value.trim()).filter(Boolean);
    if (!token || (!clean && !media) || (visibility === 'selected' && !recipients.length)) return;
    setBusy(true); setError(null);
    try {
      await api.uploadSocial('/api/posts', { content: clean, visibility, ...(visibility === 'selected' ? { allowed_users: JSON.stringify(recipients) } : {}) }, media, token);
      setContent(''); setAllowedUsers(''); setMedia(null); setComposer(false); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not publish this post.'); }
    finally { setBusy(false); }
  }

  async function createStory() {
    if (!token) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { showOperationNotice('Photo access is needed to create a story.', 'info', 'lock.shield'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.86, videoMaxDuration: 60 });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setBusy(true); setError(null);
    try {
      await api.uploadSocial('/api/stories', { caption: storyCaption.trim().slice(0, 240), expires_in: String(storyExpiry) }, { uri: asset.uri, name: asset.fileName || 'story', type: asset.mimeType || 'image/jpeg' }, token);
      setStoryCaption(''); setStoryComposerOpen(false); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not create this story.'); }
    finally { setBusy(false); }
  }

  async function loadSources() {
    if (!token) return;
    setSourcesLoading(true);
    try { setSources(await api.get<Sources>('/api/feed/sources', token)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load feed sources.'); }
    finally { setSourcesLoading(false); }
  }

  async function toggleSource(type: 'server' | 'channel', source: ServerSource | ChannelSource) {
    if (!token || sourceBusy) return;
    const key = `${type}:${source.id}`;
    setSourceBusy(key);
    try {
      const path = `/api/feed/follows/${type}/${encodeURIComponent(source.id)}`;
      if (source.followed) await api.delete(path, token);
      else await api.put(path, {}, token);
      setSources(previous => previous ? {
        servers: previous.servers.map(item => type === 'server' && item.id === source.id ? { ...item, followed: !source.followed } : item),
        channels: previous.channels.map(item => type === 'channel' && item.id === source.id ? { ...item, followed: !source.followed } : item),
      } : previous);
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update this feed source.'); }
    finally { setSourceBusy(null); }
  }

  async function loadComments(post: Post) {
    if (!token) return;
    setCommentPost(post); setComments([]); setCommentDraft('');
    try {
      const result = await api.get<{ comments?: Comment[] }>(`/api/posts/${encodeURIComponent(post.id)}/comments`, token);
      setComments(result.comments || []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load comments.'); }
  }

  async function addComment() {
    const clean = commentDraft.trim();
    if (!token || !commentPost || !clean || busy) return;
    setBusy(true);
    try {
      await api.post(`/api/posts/${encodeURIComponent(commentPost.id)}/comments`, { content: clean.slice(0, 500) }, token);
      setComments(previous => [...previous, { id: `local:${Date.now()}`, content: clean.slice(0, 500), display_name: me?.display_name || me?.username }]);
      setCommentDraft('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not add comment.'); }
    finally { setBusy(false); }
  }

  async function markStoryViewed(item: Story) {
    if (token && !item.viewed) {
      try {
        await api.post(`/api/stories/${encodeURIComponent(item.id)}/view`, {}, token);
        setFeed(previous => previous ? { ...previous, stories: previous.stories?.map(value => value.id === item.id ? { ...value, viewed: true } : value) } : previous);
      } catch { /* Story playback should still open if the view receipt fails. */ }
    }
    setStory(item);
  }

  function deletePost(post: Post) {
    if (!token) return;
    Alert.alert('Delete post?', 'This removes the post and its comments and reactions.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete Post', style: 'destructive', onPress: () => { void api.delete(`/api/posts/${encodeURIComponent(post.id)}`, token).then(() => { setEngagement(previous => { const next = { ...previous }; delete next[post.id]; return next; }); return load(); }).catch(cause => setError(cause instanceof Error ? cause.message : 'Could not delete post.')); } },
    ]);
  }

  function deleteStory(item: Story) {
    if (!token) return;
    Alert.alert('Delete story?', 'This removes your story for everyone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete Story', style: 'destructive', onPress: () => { void api.delete(`/api/stories/${encodeURIComponent(item.id)}`, token).then(() => { setStory(null); return load(); }).catch(cause => setError(cause instanceof Error ? cause.message : 'Could not delete story.')); } },
    ]);
  }

  const header = <View>
    {composer ? <Surface contentStyle={styles.composer}>
      <View style={styles.composerHead}><Text style={styles.cardTitle}>Create a post</Text><Pressable accessibilityRole="button" onPress={() => setComposer(false)}><Text style={styles.actionLink}>Cancel</Text></Pressable></View>
      <TextInput multiline maxLength={2000} value={content} onChangeText={setContent} placeholder="Share something with your friends…" placeholderTextColor={mobileTheme.muted} style={styles.editor}/>
      <Text style={styles.counter}>{content.length}/2000</Text>
      <Text style={styles.fieldLabel}>Audience</Text>
      <View style={styles.chips}>{(['everyone', 'friends', 'selected'] as const).map(value => <Pressable key={value} onPress={() => setVisibility(value)} style={[styles.chip, visibility === value && styles.chipSelected]}><Text style={[styles.chipText, visibility === value && styles.chipTextSelected]}>{value === 'everyone' ? 'Everyone' : value === 'friends' ? 'Friends' : 'Selected people'}</Text></Pressable>)}</View>
      {visibility === 'selected' ? <><TextInput multiline maxLength={800} value={allowedUsers} onChangeText={setAllowedUsers} placeholder="Usernames or IDs, separated by commas" placeholderTextColor={mobileTheme.muted} style={styles.recipientInput}/><Text style={styles.subtle}>Only those Orbyte users can view this post.</Text></> : null}
      <View style={styles.controls}><Pressable onPress={() => void chooseMedia()} style={styles.control}><Text style={styles.controlText}>{media ? 'Change photo or video' : '＋ Photo or video'}</Text></Pressable>{media ? <Pressable onPress={() => setMedia(null)} style={styles.control}><Text style={styles.controlText}>Remove media</Text></Pressable> : null}</View>
      {media ? <Text numberOfLines={1} style={styles.subtle}>Attached: {media.name}</Text> : null}
      <PrimaryButton title={busy ? 'Publishing…' : 'Post'} onPress={() => void publish()} disabled={busy || (!content.trim() && !media) || (visibility === 'selected' && !allowedUsers.trim())}/>
    </Surface> : null}
    <View style={styles.storySection}>
      <View style={styles.sectionHeading}><Text style={styles.sectionHeadingText}>Stories</Text><Pressable accessibilityRole="button" onPress={() => setActionsOpen(true)}><Text style={styles.actionLink}>Feed actions</Text></Pressable></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stories}>
        <Pressable onPress={() => setActionsOpen(true)} style={styles.storyItem}><View style={styles.storyRing}><Text style={styles.plus}>＋</Text></View><Text numberOfLines={1} style={styles.storyName}>Add story</Text></Pressable>
        {(feed?.stories || []).map(item => <Pressable key={item.id} onPress={() => void markStoryViewed(item)} style={styles.storyItem} accessibilityLabel={`Story by ${item.display_name || item.username || 'member'}${item.viewed ? ', viewed' : ', new'}`}><View style={[styles.storyRing, item.viewed && styles.storyViewed]}><OrbyteImage uri={resolveMediaURL(item.media_url) || item.media_url} style={styles.storyAvatar}/></View><Text numberOfLines={1} style={styles.storyName}>{item.display_name || item.username || 'Story'}</Text></Pressable>)}
      </ScrollView>
      {!feed?.stories?.length ? <Text style={styles.subtle}>Stories from your friends appear here.</Text> : null}
    </View>
  </View>;

  return <ScreenFrame padded={false}>
    <Header title="Feed" subtitle="Posts, stories, and conversations from your community" action={() => setActionsOpen(true)} actionLabel="＋"/>
    {error ? <InlineError message={error} retry={() => void load()}/> : null}
    {openPostMissing ? <InlineError message="That post is not available in your current feed." retry={() => void load()}/> : null}
    <FlatList
      ref={feedListRef}
      data={entries}
      keyExtractor={item => item.key}
      renderItem={({ item }) => item.type === 'post'
        ? <PostCard post={item.post} meID={me?.id} engagement={engagement[item.post.id]} token={token} onEngagement={updateEngagement} onComments={() => void loadComments(item.post)} onDelete={() => deletePost(item.post)}/>
        : item.type === 'message' ? <Surface contentStyle={styles.timelineCard}><Text style={styles.eyebrow}>#{item.message.channel_name} · {item.message.server_name}</Text><Text style={styles.postText}>{item.message.content}</Text><Text style={styles.subtle}>{item.message.display_name || 'Member'} · {relative(item.message.created_at)}</Text></Surface>
        : <Surface contentStyle={styles.timelineCard}><View style={styles.summaryHead}>{item.summary.icon_url ? <OrbyteImage uri={item.summary.icon_url} style={styles.summaryIcon}/> : null}<View style={styles.flex}><Text style={styles.cardTitle}>{item.summary.server_name}</Text><Text style={styles.subtle}>12-hour server recap · {relative(item.summary.generated_at)}</Text></View></View><Text style={styles.postText}>{item.summary.summary}</Text></Surface>}
      ListHeaderComponent={header}
      ListEmptyComponent={feed && !loading ? <EmptyState title="Your feed is quiet" detail="Your friends’ posts and stories, followed channel messages, and server recaps appear here." symbol="▤"/> : undefined}
      ListFooterComponent={loading && !feed ? <Text style={styles.loading}>Loading your feed…</Text> : undefined}
      refreshControl={<RefreshControl refreshing={loading && !!feed} onRefresh={() => void load()} tintColor={mobileTheme.accent}/>}
      contentContainerStyle={styles.listContent}
      initialNumToRender={5}
      maxToRenderPerBatch={5}
      windowSize={7}
      onScrollToIndexFailed={({ index, averageItemLength }) => {
        setTimeout(() => feedListRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: true }), 120);
      }}
      removeClippedSubviews
    />

    <Modal visible={actionsOpen} transparent animationType="fade" onRequestClose={() => setActionsOpen(false)}><Pressable style={styles.scrim} onPress={() => setActionsOpen(false)}><View style={styles.actionSheet}><Text style={styles.sheetTitle}>Feed</Text><ActionRow title="New Post" subtitle="Share something with your friends" onPress={() => { setActionsOpen(false); setComposer(true); }}/><ActionRow title="Add to Story" subtitle="Photo or video, with an expiry you choose" onPress={() => { setActionsOpen(false); setStoryComposerOpen(true); }}/><ActionRow title="Following" subtitle="Choose servers and channels for your feed" onPress={() => { setActionsOpen(false); setSourcesOpen(true); void loadSources(); }}/><ActionRow title="Refresh Feed" subtitle="Get the latest posts and recaps" onPress={() => { setActionsOpen(false); void load(); }}/><Pressable style={styles.sheetClose} onPress={() => setActionsOpen(false)}><Text style={styles.controlText}>Done</Text></Pressable></View></Pressable></Modal>

    <Modal visible={storyComposerOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setStoryComposerOpen(false)}><View style={styles.modalPage}><View style={styles.modalHead}><View><Text style={styles.sheetTitle}>Add to Your Story</Text><Text style={styles.subtle}>Share a photo or video with your friends.</Text></View><Pressable onPress={() => setStoryComposerOpen(false)}><Text style={styles.actionLink}>Cancel</Text></Pressable></View><View style={styles.storyComposer}><TextInput multiline maxLength={240} value={storyCaption} onChangeText={setStoryCaption} placeholder="Add a caption…" placeholderTextColor={mobileTheme.muted} style={styles.recipientInput}/><Text style={styles.fieldLabel}>Expires after</Text><View style={styles.chips}>{storyExpiries.map(([seconds, label]) => <Pressable key={seconds} onPress={() => setStoryExpiry(seconds)} style={[styles.chip, storyExpiry === seconds && styles.chipSelected]}><Text style={[styles.chipText, storyExpiry === seconds && styles.chipTextSelected]}>{label}</Text></Pressable>)}</View><PrimaryButton title={busy ? 'Sharing…' : 'Choose photo or video'} disabled={busy} onPress={() => void createStory()}/></View></View></Modal>

    <Modal visible={sourcesOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setSourcesOpen(false)}><View style={styles.modalPage}><View style={styles.modalHead}><View><Text style={styles.sheetTitle}>Feed Following</Text><Text style={styles.subtle}>Choose what appears in your feed.</Text></View><Pressable onPress={() => setSourcesOpen(false)}><Text style={styles.actionLink}>Done</Text></Pressable></View><ScrollView contentContainerStyle={styles.sourceList}>
      {sourcesLoading ? <Text style={styles.loading}>Loading sources…</Text> : null}
      <SectionTitle>Server recaps</SectionTitle>
      {sources?.servers.length ? sources.servers.map(source => <SourceRow key={`server:${source.id}`} title={source.name} subtitle="12-hour activity recap" icon={source.icon_url} followed={source.followed} busy={sourceBusy === `server:${source.id}`} onPress={() => void toggleSource('server', source)}/>) : !sourcesLoading ? <Text style={styles.subtle}>Join a server to follow its recaps.</Text> : null}
      <SectionTitle>Channel messages</SectionTitle>
      {sources?.channels.length ? sources.channels.map(source => <SourceRow key={`channel:${source.id}`} title={`# ${source.name}`} subtitle={source.server_name} icon={source.icon_url} followed={source.followed} busy={sourceBusy === `channel:${source.id}`} onPress={() => void toggleSource('channel', source)}/>) : !sourcesLoading ? <Text style={styles.subtle}>Text channels you can view appear here.</Text> : null}
    </ScrollView></View></Modal>

    <Modal visible={!!story} animationType="fade" onRequestClose={() => setStory(null)}><View style={styles.storyModal}><View style={styles.storyToolbar}>{story?.user_id === me?.id ? <Pressable onPress={() => story && deleteStory(story)}><Text style={styles.deleteText}>Delete</Text></Pressable> : <View/>}<Pressable style={styles.modalClose} onPress={() => setStory(null)}><Text style={styles.modalCloseText}>×</Text></Pressable></View>{story?.media_type.startsWith('video/') ? <FeedVideo url={resolveMediaURL(story.media_url) || story.media_url}/> : story ? <OrbyteImage uri={resolveMediaURL(story.media_url) || story.media_url} style={styles.storyMedia} resizeMode="contain"/> : null}<Text style={styles.storyCaption}>{story?.caption || story?.display_name || story?.username}</Text></View></Modal>

    <Modal visible={!!commentPost} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setCommentPost(null)}><View style={styles.commentModal}><View style={styles.commentHead}><Text style={styles.cardTitle}>Comments</Text><Pressable onPress={() => setCommentPost(null)}><Text style={styles.actionLink}>Done</Text></Pressable></View><ScrollView style={styles.commentList}>{comments.map(comment => <View key={comment.id} style={styles.comment}><Text style={styles.cardTitle}>{comment.display_name || comment.username || 'Member'}</Text><Text style={styles.postText}>{comment.content}</Text></View>)}</ScrollView><View style={styles.commentComposer}><TextInput style={styles.commentInput} maxLength={500} value={commentDraft} onChangeText={setCommentDraft} placeholder="Write a comment" placeholderTextColor={mobileTheme.muted}/><Pressable disabled={busy || !commentDraft.trim()} onPress={() => void addComment()}><Text style={[styles.actionLink, (busy || !commentDraft.trim()) && styles.disabledText]}>Send</Text></Pressable></View></View></Modal>
  </ScreenFrame>;
}

function PostCard({ post, meID, engagement, token, onEngagement, onComments, onDelete }: { post: Post; meID?: string; engagement?: Engagement; token: string | null; onEngagement: (postID: string, value: Engagement) => void; onComments: () => void; onDelete: () => void }) {
  useFocusEffect(useCallback(() => {
    let active = true;
    if (token && !engagement) void api.get<Engagement>(`/api/posts/${encodeURIComponent(post.id)}/engagement`, token).then(value => { if (active) onEngagement(post.id, value); }).catch(() => undefined);
    return () => { active = false; };
  }, [engagement, onEngagement, post.id, token]));

  async function toggleLike() {
    if (!token) return;
    try { const result = await api.post<Engagement & { engagement?: Engagement }>(`/api/posts/${encodeURIComponent(post.id)}/like`, {}, token); onEngagement(post.id, result.engagement || result); }
    catch { /* A later refresh will recover current engagement. */ }
  }

  return <Surface contentStyle={styles.post}>
    <View style={styles.postHead}><Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/user/[id]', params: { id: post.user_id } })} style={styles.postIdentity}><View style={styles.postAvatar}>{post.avatar_url ? <OrbyteImage uri={post.avatar_url} style={styles.avatar}/> : <Text style={styles.avatarLetter}>{(post.display_name || post.username || '?')[0]}</Text>}</View><View style={styles.flex}><Text numberOfLines={1} style={styles.cardTitle}>{post.display_name || post.username || 'Orbyte user'}</Text><Text numberOfLines={1} style={styles.subtle}>@{post.username || 'member'} · {relative(post.created_at)}</Text></View></Pressable>{post.user_id === meID ? <Pressable accessibilityRole="button" accessibilityLabel="Post actions" onPress={onDelete} style={styles.more}><Text style={styles.moreText}>•••</Text></Pressable> : null}</View>
    {post.content ? <Text selectable style={styles.postText}>{post.content}</Text> : null}
    {post.media_url ? post.media_type?.startsWith('video/') ? <FeedVideo url={resolveMediaURL(post.media_url) || post.media_url}/> : <OrbyteImage uri={resolveMediaURL(post.media_url) || post.media_url} style={styles.postImage} resizeMode="cover"/> : null}
    <View style={styles.postActions}><Pressable accessibilityRole="button" onPress={() => void toggleLike()} style={styles.actionButton}><Text style={[styles.actionText, engagement?.viewer_liked && styles.liked]}>{engagement?.viewer_liked ? '♥' : '♡'} {engagement?.like_count ?? ''}</Text></Pressable><Pressable accessibilityRole="button" onPress={onComments} style={styles.actionButton}><Text style={styles.actionText}>▢ {engagement?.comment_count ?? ''}</Text></Pressable><View style={styles.flex}/><Text style={styles.visibility}>{(post.visibility || 'friends').replace('_', ' ')}</Text></View>
  </Surface>;
}

function ActionRow({ title, subtitle, onPress }: { title: string; subtitle: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={styles.actionRow}><View style={styles.flex}><Text style={styles.actionTitle}>{title}</Text><Text style={styles.subtle}>{subtitle}</Text></View><Text style={styles.chevron}>›</Text></Pressable>;
}

function SourceRow({ title, subtitle, icon, followed, busy, onPress }: { title: string; subtitle: string; icon?: string; followed: boolean; busy: boolean; onPress: () => void }) {
  return <View style={styles.sourceRow}>{icon ? <OrbyteImage uri={icon} style={styles.sourceIcon}/> : <View style={styles.sourceFallback}><Text style={styles.sourceFallbackText}>{title.startsWith('#') ? '#' : title.slice(0, 1).toUpperCase()}</Text></View>}<View style={styles.flex}><Text numberOfLines={1} style={styles.cardTitle}>{title}</Text><Text numberOfLines={1} style={styles.subtle}>{subtitle}</Text></View><Pressable accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={onPress} style={[styles.followButton, followed && styles.followingButton]}><Text style={styles.followText}>{busy ? '…' : followed ? 'Following' : 'Follow'}</Text></Pressable></View>;
}

function FeedVideo({ url }: { url: string }) {
  const player = useVideoPlayer(url, value => { value.loop = false; });
  return <VideoView player={player} style={styles.postImage} nativeControls/>;
}

function relative(timestamp?: number) {
  if (!timestamp) return 'recently';
  const seconds = timestamp > 1e12 ? timestamp / 1000 : timestamp;
  const hours = Math.max(1, Math.floor((Date.now() / 1000 - seconds) / 3600));
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}

const styles = StyleSheet.create({
  listContent: { paddingHorizontal: 16, paddingBottom: 116, gap: 12 },
  composer: { gap: 9 }, composerHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  editor: { minHeight: 86, maxHeight: 180, color: mobileTheme.text, backgroundColor: mobileTheme.sidebar, borderRadius: 12, padding: 12, textAlignVertical: 'top' },
  recipientInput: { minHeight: 56, color: mobileTheme.text, backgroundColor: mobileTheme.sidebar, borderRadius: 10, padding: 11, textAlignVertical: 'top' },
  counter: { color: mobileTheme.muted, fontSize: 11, textAlign: 'right', marginTop: -7 }, fieldLabel: { color: mobileTheme.secondary, fontSize: 12, fontWeight: '700', marginTop: 4 },
  chips: { flexDirection: 'row', gap: 7, flexWrap: 'wrap' }, chip: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 9, backgroundColor: mobileTheme.raised }, chipSelected: { backgroundColor: `${mobileTheme.accent}44`, borderColor: mobileTheme.accent, borderWidth: 1 }, chipText: { color: mobileTheme.secondary, fontSize: 12, fontWeight: '600' }, chipTextSelected: { color: mobileTheme.text },
  controls: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' }, control: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, backgroundColor: mobileTheme.raised }, controlText: { color: mobileTheme.text, fontWeight: '600', fontSize: 12 },
  storySection: { padding: 14, gap: 6, backgroundColor: mobileTheme.surface, borderRadius: 14, borderWidth: 1, borderColor: mobileTheme.border }, sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, sectionHeadingText: { color: mobileTheme.text, fontSize: 15, fontWeight: '700' }, actionLink: { color: mobileTheme.accent, fontSize: 13, fontWeight: '700' },
  stories: { gap: 12, paddingVertical: 6 }, storyItem: { width: 68, alignItems: 'center', gap: 5 }, storyRing: { width: 56, height: 56, borderRadius: 28, borderWidth: 2, borderColor: '#a35ff7', padding: 3, alignItems: 'center', justifyContent: 'center', backgroundColor: mobileTheme.raised }, storyViewed: { borderColor: mobileTheme.border }, storyAvatar: { width: '100%', height: '100%', borderRadius: 24 }, storyLetter: { color: mobileTheme.text, fontWeight: '700' }, storyName: { color: mobileTheme.secondary, fontSize: 11, maxWidth: 68 }, plus: { fontSize: 24, color: mobileTheme.accent, fontWeight: '700' },
  post: { gap: 11 }, postHead: { flexDirection: 'row', alignItems: 'center', gap: 8 }, postIdentity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }, postAvatar: { height: 40, width: 40, borderRadius: 13, backgroundColor: mobileTheme.accent, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, avatar: { height: '100%', width: '100%', borderRadius: 13 }, avatarLetter: { color: '#fff', fontWeight: '800' }, cardTitle: { fontWeight: '700', color: mobileTheme.text, fontSize: 14 }, subtle: { color: mobileTheme.muted, fontSize: 11 }, postText: { color: mobileTheme.text, fontSize: 14, lineHeight: 21 }, postImage: { width: '100%', height: 290, borderRadius: 12, backgroundColor: mobileTheme.background },
  postActions: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 2 }, actionButton: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 9, backgroundColor: mobileTheme.raised }, actionText: { color: mobileTheme.secondary, fontSize: 12, fontWeight: '600' }, liked: { color: '#f37eaa' }, visibility: { color: mobileTheme.muted, fontSize: 11, textTransform: 'capitalize' }, more: { paddingHorizontal: 8, paddingVertical: 4 }, moreText: { color: mobileTheme.muted, fontWeight: '800' },
  timelineCard: { gap: 8 }, eyebrow: { color: mobileTheme.muted, fontSize: 11, fontWeight: '700' }, summaryHead: { flexDirection: 'row', alignItems: 'center', gap: 9 }, summaryIcon: { width: 34, height: 34, borderRadius: 10 }, flex: { flex: 1 }, loading: { color: mobileTheme.muted, textAlign: 'center', padding: 20 },
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0009' }, actionSheet: { backgroundColor: mobileTheme.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 18, paddingTop: 20, paddingBottom: 30, borderWidth: 1, borderColor: mobileTheme.border }, sheetTitle: { color: mobileTheme.text, fontSize: 18, fontWeight: '800', marginBottom: 8 }, actionRow: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: mobileTheme.border }, actionTitle: { color: mobileTheme.text, fontWeight: '700', fontSize: 14 }, chevron: { color: mobileTheme.muted, fontSize: 24 }, sheetClose: { alignItems: 'center', paddingTop: 14 },
  modalPage: { flex: 1, backgroundColor: mobileTheme.background }, modalHead: { minHeight: 72, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: mobileTheme.border }, sourceList: { padding: 16, paddingBottom: 40, gap: 7 }, sourceRow: { minHeight: 62, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: mobileTheme.surface, borderRadius: 11, borderWidth: 1, borderColor: mobileTheme.border }, sourceIcon: { width: 36, height: 36, borderRadius: 10 }, sourceFallback: { width: 36, height: 36, borderRadius: 18, backgroundColor: mobileTheme.raised, alignItems: 'center', justifyContent: 'center' }, sourceFallbackText: { color: mobileTheme.accent, fontWeight: '800' }, followButton: { minWidth: 68, alignItems: 'center', paddingHorizontal: 9, paddingVertical: 8, borderRadius: 9, backgroundColor: mobileTheme.accent }, followingButton: { backgroundColor: mobileTheme.raised }, followText: { color: mobileTheme.text, fontWeight: '700', fontSize: 11 },
  storyModal: { flex: 1, backgroundColor: '#08080a', alignItems: 'center', justifyContent: 'center', padding: 20 }, storyMedia: { width: '100%', height: '78%' }, storyCaption: { color: '#fff', fontSize: 16, marginTop: 14 }, storyToolbar: { position: 'absolute', top: 54, left: 18, right: 18, zIndex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, deleteText: { color: '#ff8188', fontWeight: '700' }, modalClose: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#262832', alignItems: 'center', justifyContent: 'center' }, modalCloseText: { color: '#fff', fontSize: 25 }, storyComposer: { padding: 18, gap: 12 },
  commentModal: { flex: 1, backgroundColor: mobileTheme.background, padding: 18, paddingTop: 26 }, commentHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 13 }, commentList: { flex: 1 }, comment: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: mobileTheme.border, gap: 5 }, commentComposer: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 10 }, commentInput: { flex: 1, minHeight: 44, borderRadius: 10, backgroundColor: mobileTheme.raised, paddingHorizontal: 12, color: mobileTheme.text }, disabledText: { opacity: 0.45 },
});
