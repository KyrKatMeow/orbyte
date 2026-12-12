import { useCallback, useState } from 'react';
import { Alert, Linking, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { mobileTheme, InlineError, NativeRow, PrimaryButton, ScreenFrame, SectionTitle, Surface} from '../../components/AppChrome';
import { OrbyteImage } from '../../components/OrbyteImage';
import { MobileIcon } from '../../components/MobileIcon';
import { NativeGradient } from '../../components/NativeGradient';
import { api, resolveMediaURL } from '../../core/api/client';
import { useApp, User } from '../../core/state/app-context';

type ProfileLink = { id: string; type: string; label: string; url: string; display_text?: string };
type Profile = User & {
  display_name_style?: string; discriminator?: string; previous_username_tag?: string; username_migrated?: boolean;
  banner_image_url?: string; profile_gradient_angle?: number; profile_theme_enabled?: boolean;
  profile_background_url?: string; profile_background_dim?: number; profile_background_effect?: string;
  equipped_decoration?: string; created_at?: number; activity_name?: string; activity_type?: string;
  server_name?: string; server_roles?: { id: string; name: string; color?: string }[];
  profile_links?: ProfileLink[]; mutual_servers?: { id: string; name: string; icon_url?: string }[];
  mutual_friends?: { id: string; username: string; display_name: string; avatar_url?: string }[];
  relationship?: { friendship_id?: string; status?: string; is_friend?: boolean; request_sent?: boolean; request_received?: boolean; blocked_by_me?: boolean; blocked_me?: boolean };
};
type Post = { id: string; user_id: string; display_name?: string; username?: string; avatar_url?: string; content?: string; media_url?: string; media_type?: string; created_at?: number; like_count?: number; comment_count?: number; viewer_liked?: boolean; visibility?: string };
type Story = { id: string; user_id: string; media_url: string; media_type?: string; caption?: string; created_at?: number; viewed?: boolean };
type Social = { posts?: Post[]; stories?: Story[]; is_self?: boolean; is_friend?: boolean };
type Comment = { id: string; content: string; display_name?: string; username?: string; created_at?: number };

export default function UserProfileRoute() {
  const { id = '', view, serverId } = useLocalSearchParams<{ id: string; view?: string; serverId?: string }>();
  const postsView = view === 'posts';
  const [mutualOpen, setMutualOpen] = useState(false);
  const { token, me, refresh } = useApp();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [social, setSocial] = useState<Social | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selectedStory, setSelectedStory] = useState<Story | null>(null);
  const [commentPost, setCommentPost] = useState<Post | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentDraft, setCommentDraft] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportText, setReportText] = useState('');
  const isSelf = profile?.id === me?.id;
  const relationship = profile?.relationship;

  const load = useCallback(async (quiet = false) => {
    if (!token || !id) return;
    if (quiet) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const encoded = encodeURIComponent(id);
      const [profileResponse, socialResponse] = await Promise.allSettled([
        api.get<{ user?: Profile; profile?: Profile } | Profile>(`/api/users/${encoded}/profile${serverId ? `?server_id=${encodeURIComponent(serverId)}` : ''}`, token),
        api.get<Social>(`/api/users/${encoded}/social`, token),
      ]);
      if (profileResponse.status === 'rejected') throw profileResponse.reason;
      const result = profileResponse.value;
      setProfile(('user' in result && result.user) || ('profile' in result && result.profile) || result as Profile);
      if (socialResponse.status === 'fulfilled') setSocial(socialResponse.value);
      else if (postsView) throw socialResponse.reason;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load this profile.');
    } finally { setLoading(false); setRefreshing(false); }
  }, [id, token, serverId, postsView]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function message() {
    if (!token || !profile) return;
    setBusy(true);
    try {
      const result = await api.post<{ conversation_id: string }>('/api/dms', { user_id: profile.id }, token);
      router.push({ pathname: '/conversation/[kind]/[id]', params: { kind: 'dm', id: result.conversation_id, title: profile.display_name || profile.username } });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not open a direct message.'); }
    finally { setBusy(false); }
  }

  async function addFriend() {
    if (!token || !profile) return;
    setBusy(true);
    try { await api.post('/api/friends/requests', { tag: profile.username }, token); await load(true); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not send a friend request.'); }
    finally { setBusy(false); }
  }

  async function answerRequest(accept: boolean) {
    if (!token || !profile) return;
    setBusy(true);
    try { await api.post(`/api/friends/requests/${encodeURIComponent(relationship?.friendship_id || profile.id)}/${accept ? 'accept' : 'decline'}`, {}, token); await load(true); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update this friend request.'); }
    finally { setBusy(false); }
  }

  async function removeFriend() {
    if (!token || !profile) return;
    setBusy(true);
    try { await api.delete(`/api/friends/${encodeURIComponent(relationship?.friendship_id || profile.id)}`, token); await load(true); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not remove this friend.'); }
    finally { setBusy(false); }
  }

  async function toggleBlock() {
    if (!token || !profile) return;
    const blocked = !!relationship?.blocked_by_me;
    setBusy(true);
    try {
      if (blocked) await api.delete(`/api/blocks/${encodeURIComponent(profile.id)}`, token);
      else await api.put(`/api/blocks/${encodeURIComponent(profile.id)}`, {}, token);
      await load(true); await refresh(); setMenuOpen(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update the block.'); }
    finally { setBusy(false); }
  }

  async function submitReport() {
    if (!token || !profile) return;
    setBusy(true);
    try {
      await api.post('/api/reports', { target_type: 'user', target_id: profile.id, reason: 'Something else', subcategory: 'Something else', details: reportText.trim() }, token);
      setReportOpen(false); setReportText(''); Alert.alert('Report sent', 'Thanks for helping keep Orbyte safe.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not send this report.'); }
    finally { setBusy(false); }
  }

  async function showComments(post: Post) {
    if (!token) return;
    setCommentPost(post);
    try { const result = await api.get<{ comments?: Comment[] }>(`/api/posts/${encodeURIComponent(post.id)}/comments`, token); setComments(result.comments || []); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load comments.'); }
  }

  async function like(post: Post) {
    if (!token) return;
    try {
      const result = await api.post<any>(`/api/posts/${encodeURIComponent(post.id)}/like`, {}, token);
      const engagement = result.engagement || result;
      setSocial(current => current ? { ...current, posts: current.posts?.map(item => item.id === post.id ? { ...item, ...engagement } : item) } : current);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update this like.'); }
  }

  async function openStory(story: Story) {
    setSelectedStory(story);
    if (!token || story.viewed) return;
    try { await api.post(`/api/stories/${encodeURIComponent(story.id)}/view`, {}, token); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not mark story viewed.'); }
  }

  const name = profile?.display_name || profile?.username || 'Profile';
  const banner = profile?.banner_image_url || profile?.banner_url;
  const gradientColors = [profile?.banner_color_1 || mobileTheme.accent, profile?.banner_color_2 || '#3b3f8f'];

  const close = () => router.canGoBack() ? router.back() : router.replace('/(main)/friends');
  const compose = (kind: 'post' | 'story') => router.push({ pathname: '/(main)/feed', params: { compose: kind } });
  const showPosts = () => router.push({ pathname: '/user/[id]', params: { id, view: 'posts', ...(serverId ? { serverId } : {}) } });

  return <ScreenFrame padded={false}><View style={[styles.sheet, !postsView && styles.profileSheet]}>
    <View style={styles.grabber}/>
    <View style={styles.sheetBar}>
      <Pressable accessibilityRole="button" accessibilityLabel={postsView ? 'Back' : 'Done'} onPress={close} style={styles.sheetButton}>{postsView ? <MobileIcon name="back" color="#f4f4f5" size={18}/> : <Text style={styles.sheetAction}>Done</Text>}</Pressable>
      <Text accessibilityRole="header" numberOfLines={1} style={styles.sheetTitle}>{postsView ? name : 'Profile'}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={postsView && isSelf ? 'Create a post or story' : 'Profile actions'} onPress={() => setMenuOpen(true)} style={styles.sheetButton}><MobileIcon name={postsView && isSelf ? 'plus' : 'more'} color="#83dfa9" size={22} /></Pressable>
    </View>
    {loading && !profile ? <View style={styles.center}><Text style={styles.muted}>Loading profile…</Text></View> : null}
    {error ? <View style={styles.errorWrap}><InlineError message={error} retry={() => void load()}/></View> : null}
    {profile ? <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor="#aeb4ff"/>} contentContainerStyle={styles.content}>
      {!postsView ? <><Surface style={styles.profileCard} contentStyle={styles.profileCardContent}>
        <View style={styles.banner}>
          {banner && resolveMediaURL(banner) ? <OrbyteImage uri={banner} style={StyleSheet.absoluteFill} resizeMode="cover"/> : profile.profile_theme_enabled === false ? <View style={[StyleSheet.absoluteFill, { backgroundColor: '#292b34' }]}/> : <NativeGradient colors={gradientColors} startPoint={{x:0,y:0}} endPoint={{x:1,y:1}}/>}
          <View style={styles.bannerShade}/>
        </View>
        <View style={styles.identity}>
          <View style={styles.avatar}>
            <Text style={styles.avatarInitial}>{name.slice(0, 1).toUpperCase()}</Text>
            <OrbyteImage uri={profile.avatar_url} style={[StyleSheet.absoluteFill, { borderRadius: 50 }]} resizeMode="cover"/>
            <View style={[styles.presence, presenceStyle(profile.presence_status || (profile.online ? 'online' : 'offline'))]}/>
          </View>
          </View>
        <View style={styles.identityCopy}>
            <Text style={styles.name}>{name}</Text>
            <Text style={styles.handle}>@{profile.username}{profile.discriminator && profile.discriminator !== '0000' ? `#${profile.discriminator}` : ''}</Text>
            {profile.username_migrated && profile.previous_username_tag ? <Text style={styles.previousName}>Previously {profile.previous_username_tag}</Text> : null}
            {profile.status_text ? <Text style={styles.status}>{profile.status_text}</Text> : null}
          {profile.about || profile.bio ? <Text style={styles.about}>{profile.about || profile.bio}</Text> : null}
        </View>
        {profile.activity_name && profile.presence_status !== 'offline' ? <View style={styles.activity}><Text style={styles.activityGlyph}>◉</Text><Text style={styles.activityText}>Playing {profile.activity_name}</Text></View> : null}
        {profile.badges?.length ? <View style={styles.badges}>{profile.badges.map((badge, index) => <Badge key={`${badge}-${index}`} value={badge}/>)}</View> : null}
        {profile.equipped_decoration ? <View style={styles.decoration}><Text style={styles.decorationGlyph}>✦</Text><Text style={styles.decorationText}>Profile decoration equipped</Text></View> : null}
      </Surface>
      {profile.server_roles?.length ? <View style={styles.mutualCard}><View style={styles.roleHeading}><MobileIcon name="friends" color="#f0eeeb" size={20}/><Text style={styles.storyHeading}>Roles in {profile.server_name || 'this server'}</Text></View><View style={styles.chipRow}>{profile.server_roles.map(role => <View key={role.id} style={[styles.roleChip, role.color && { borderColor: role.color }]}><Text style={styles.roleText}>{role.name}</Text></View>)}</View></View> : null}
      {profile.profile_links?.length ? <><SectionTitle>Links</SectionTitle><Surface contentStyle={styles.linkList}>{profile.profile_links.map(link => <Pressable key={link.id} accessibilityRole="link" onPress={() => { const url = /^https?:\/\//i.test(link.url) ? link.url : `https://${link.url}`; void Linking.openURL(url); }} style={styles.linkRow}><View style={styles.linkIcon}><Text style={styles.linkGlyph}>{linkGlyph(link.type)}</Text></View><View style={{flex:1}}><Text style={styles.linkLabel}>{link.display_text || link.label}</Text><Text style={styles.linkURL} numberOfLines={1}>{link.url}</Text></View><Text style={styles.chevron}>↗</Text></Pressable>)}</Surface></> : null}

      {profile.mutual_servers?.length ? <View style={styles.mutualCard}><Pressable accessibilityRole="button" accessibilityState={{ expanded: mutualOpen }} onPress={() => setMutualOpen(value => !value)} style={styles.sectionLink}><MobileIcon name="friends" color="#83dfa9" size={21}/><Text style={styles.sheetAction}>Mutual Servers</Text><Text style={[styles.muted, { marginLeft: 'auto' }]}>{profile.mutual_servers.length}</Text><Text style={styles.chevron}>{mutualOpen ? '⌄' : '›'}</Text></Pressable>{mutualOpen && profile.mutual_servers.map(server => <NativeRow key={server.id} title={server.name} avatarURL={server.icon_url} symbol={server.name.slice(0,1)} onPress={() => router.push({ pathname: '/(main)/servers', params: { server_id: server.id } })}/>)}</View> : null}
      {profile.mutual_friends?.length ? <><SectionTitle trailing={`${profile.mutual_friends.length}`}>Mutual friends</SectionTitle><Surface contentStyle={styles.people}>{profile.mutual_friends.map(friend => <NativeRow key={friend.id} title={friend.display_name || friend.username} subtitle={`@${friend.username}`} avatarURL={friend.avatar_url} symbol={(friend.display_name || friend.username).slice(0,1)} onPress={() => router.push({pathname:'/user/[id]',params:{id:friend.id}})}/>)}</Surface></> : null}

        <View style={styles.actions}>
          {isSelf ? <PrimaryButton title="Edit profile" onPress={() => router.push('/profile/edit')}/> : <>
            {!relationship?.blocked_by_me && !relationship?.blocked_me ? <PrimaryButton title={busy ? 'Opening…' : 'Message'} disabled={busy} onPress={() => void message()}/> : null}
            {relationship?.request_received ? <PrimaryButton title={busy ? 'Working…' : 'Accept request'} disabled={busy} onPress={() => void answerRequest(true)}/> : null}
            {!relationship?.is_friend && !relationship?.request_sent && !relationship?.request_received && !relationship?.blocked_by_me && !relationship?.blocked_me ? <PrimaryButton title={busy ? 'Sending…' : 'Add friend'} disabled={busy} secondary onPress={() => void addFriend()}/> : null}
            {relationship?.request_sent ? <View style={styles.statePill}><Text style={styles.stateText}>Request sent</Text></View> : null}
            {relationship?.is_friend ? <View style={styles.statePill}><Text style={styles.stateText}>Friends</Text></View> : null}
            {relationship?.blocked_me ? <Text style={styles.blockedNote}>This person has blocked you.</Text> : null}
          </>}
          <Pressable accessibilityRole="button" onPress={showPosts} style={styles.sectionLink}><MobileIcon name="feed" color="#83dfa9" size={19}/><Text style={styles.sheetAction}>Posts &amp; Stories</Text><Text style={styles.chevron}>›</Text></Pressable>
        </View>

      {profile.created_at ? <Text style={styles.memberSince}>On Orbyte since {new Date(profile.created_at < 10_000_000_000 ? profile.created_at * 1000 : profile.created_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text> : null}

      </> : <>
      <View style={styles.storyCard}>
        <View style={styles.sectionHeader}><Text style={styles.storyHeading}>Stories</Text>{isSelf ? <Pressable accessibilityRole="button" onPress={() => compose('story')} style={styles.inlineAction}><MobileIcon name="plus" color="#83dfa9" size={16}/><Text style={styles.sheetAction}>Add</Text></Pressable> : null}</View>
      {!!social?.stories?.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.storyRow}>{social.stories.map(story => <Pressable key={story.id} onPress={() => void openStory(story)} style={styles.storyTile}><View style={[styles.storyThumb, !story.viewed && styles.storyUnread]}>{story.media_type?.startsWith('video/') ? <View style={styles.storyVideo}><Text style={styles.storyVideoGlyph}>▶</Text></View> : <OrbyteImage uri={story.media_url} style={StyleSheet.absoluteFill} resizeMode="cover"/>}</View><Text numberOfLines={1} style={styles.storyCaption}>{story.caption || 'Story'}</Text></Pressable>)}</ScrollView> : <View style={styles.storyEmpty}><View style={styles.storyRing}/><Text style={styles.emptyTitle}>No active stories</Text><Text style={styles.emptyDetail}>{isSelf ? 'Share a photo or video with your friends.' : 'This user has no active stories.'}</Text></View>}
      </View>
      <View style={styles.postsHeading}><Text style={styles.emptyTitle}>Posts</Text>{isSelf ? <Pressable accessibilityRole="button" onPress={() => compose('post')} style={styles.newPost}><MobileIcon name="edit" color="#102c1c" size={16}/><Text style={styles.newPostLabel}>New Post</Text></Pressable> : null}</View>
      {social?.posts?.length ? social.posts.map(post => <Surface key={post.id} style={styles.postCard} contentStyle={styles.post}>
        <View style={styles.postHead}><View style={styles.postAvatar}>{post.avatar_url ? <OrbyteImage uri={post.avatar_url} style={StyleSheet.absoluteFill} resizeMode="cover"/> : <Text style={styles.avatarInitial}>{(post.display_name || post.username || '?').slice(0,1)}</Text>}</View><View style={{flex:1}}><Text style={styles.postName}>{post.display_name || post.username || name}</Text><Text style={styles.postMeta}>@{post.username || profile.username} · {relative(post.created_at)}</Text></View></View>
        {post.content ? <Text style={styles.postText}>{post.content}</Text> : null}
        {post.media_url ? <OrbyteImage uri={post.media_url} style={styles.postMedia} resizeMode="cover"/> : null}
        <View style={styles.postActions}><Pressable onPress={() => void like(post)} style={styles.postAction}><Text style={[styles.postActionText, post.viewer_liked && { color: '#ff5379' }]}>{post.viewer_liked ? '♥' : '♡'} {post.like_count || 0}</Text></Pressable><Pressable onPress={() => void showComments(post)} style={styles.postAction}><Text style={styles.postActionText}>Comments {post.comment_count || 0}</Text></Pressable>{post.visibility ? <Text style={styles.audience}>{post.visibility === 'everyone' ? 'Everyone' : post.visibility === 'friends' ? 'Friends' : 'Selected people'}</Text> : null}</View>
      </Surface>) : <Surface contentStyle={styles.emptyInline}><Text style={styles.muted}>{isSelf ? 'Your posts will show up here.' : 'No posts visible to you yet.'}</Text></Surface>}
      </>}
    </ScrollView> : null}

    <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}><Pressable style={styles.scrim} onPress={() => setMenuOpen(false)}><Pressable style={styles.menu} onPress={event => event.stopPropagation()}><View style={styles.menuHead}><Text style={styles.menuTitle}>Profile</Text><Pressable accessibilityRole="button" accessibilityLabel="Close profile menu" onPress={() => setMenuOpen(false)} style={styles.menuClose}><Text style={styles.closeText}>×</Text></Pressable></View>
      {postsView && isSelf ? <><MenuAction title="New Post" onPress={() => { setMenuOpen(false); compose('post'); }}/><MenuAction title="Add to Story" onPress={() => { setMenuOpen(false); compose('story'); }}/></> : null}
      {isSelf ? <MenuAction title="Edit profile" onPress={() => { setMenuOpen(false); router.push('/profile/edit'); }}/> : <>
        {relationship?.is_friend ? <MenuAction title="Remove friend" destructive onPress={() => Alert.alert('Remove friend?', `Remove ${name} from your friends?`, [{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:()=>void removeFriend()}])}/> : null}
        <MenuAction title={relationship?.blocked_by_me ? 'Unblock user' : 'Block user'} destructive={!relationship?.blocked_by_me} onPress={() => relationship?.blocked_by_me ? void toggleBlock() : Alert.alert('Block this user?', 'Blocking removes your friendship and stops direct contact.', [{text:'Cancel',style:'cancel'},{text:'Block',style:'destructive',onPress:()=>void toggleBlock()}])}/>
        <MenuAction title="Report user" destructive onPress={() => { setMenuOpen(false); setReportOpen(true); }}/>
      </>}
      {!postsView ? <MenuAction title="View posts" onPress={() => { setMenuOpen(false); showPosts(); }}/> : null}
      <Text style={styles.profileID}>User ID · {profile?.id}</Text>
    </Pressable></Pressable></Modal>

    <Modal visible={reportOpen} transparent animationType="slide" onRequestClose={() => setReportOpen(false)}><View style={styles.modalScrim}><View style={styles.formModal}><View style={styles.menuHead}><Text style={styles.menuTitle}>Report user</Text><Pressable onPress={() => setReportOpen(false)} style={styles.menuClose}><Text style={styles.closeText}>×</Text></Pressable></View><Text style={styles.muted}>Add context for the safety team. Reports are private.</Text><TextInput value={reportText} onChangeText={setReportText} multiline maxLength={1000} placeholder="What should we know?" placeholderTextColor="#888894" style={styles.reportInput}/><PrimaryButton title={busy ? 'Sending…' : 'Send report'} disabled={busy} onPress={() => void submitReport()}/></View></View></Modal>

    <Modal visible={!!commentPost} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setCommentPost(null)}><View style={styles.commentModal}><View style={styles.menuHead}><Text style={styles.menuTitle}>Comments</Text><Pressable onPress={() => setCommentPost(null)} style={styles.menuClose}><Text style={styles.closeText}>×</Text></Pressable></View><ScrollView style={{flex:1}}>{comments.map(comment => <View key={comment.id} style={styles.comment}><Text style={styles.postName}>{comment.display_name || comment.username || 'Member'}</Text><Text style={styles.postText}>{comment.content}</Text></View>)}</ScrollView><View style={styles.commentComposer}><TextInput value={commentDraft} onChangeText={setCommentDraft} placeholder="Write a comment" placeholderTextColor="#888894" style={styles.commentInput}/><Pressable onPress={async()=>{if(!token||!commentPost||!commentDraft.trim())return;try{await api.post(`/api/posts/${encodeURIComponent(commentPost.id)}/comments`,{content:commentDraft.trim()},token);setCommentDraft('');const result=await api.get<{comments?:Comment[]}>(`/api/posts/${encodeURIComponent(commentPost.id)}/comments`,token);setComments(result.comments||[]);}catch(cause){setError(cause instanceof Error?cause.message:'Could not add comment.');}}}><Text style={styles.feedLink}>Send</Text></Pressable></View></View></Modal>

    <Modal visible={!!selectedStory} transparent animationType="fade" onRequestClose={() => setSelectedStory(null)}><View style={styles.storyModal}><Pressable style={styles.storyClose} onPress={() => setSelectedStory(null)}><Text style={styles.closeText}>×</Text></Pressable>{selectedStory?.media_type?.startsWith('video/') ? <View style={styles.videoPlaceholder}><Text style={styles.videoGlyph}>▶</Text><Text style={styles.muted}>Open this story in Feed to play its video.</Text></View> : <OrbyteImage uri={selectedStory?.media_url} style={styles.storyMedia} resizeMode="contain"/>}<Text style={styles.storyCaptionLarge}>{selectedStory?.caption || name}</Text></View></Modal>
  </View></ScreenFrame>;
}

function MenuAction({title,onPress,destructive=false}:{title:string;onPress:()=>void;destructive?:boolean}){return <Pressable onPress={onPress} style={styles.menuAction}><Text style={[styles.menuActionText,destructive&&styles.destructive]}>{title}</Text><Text style={styles.chevron}>›</Text></Pressable>}
function Badge({value}:{value:string}) { const normalized=value.trim().toLowerCase().replace(/[- ]/g,'_'); const info=badgeInfo(normalized); return <View style={[styles.badge,{borderColor:`${info.color}88`,backgroundColor:`${info.color}22`}]} accessibilityLabel={info.label}><Text style={[styles.badgeGlyph,{color:info.color}]}>{info.glyph}</Text><Text style={styles.badgeLabel}>{info.label}</Text></View>; }
function badgeInfo(value:string){if(['plus','orbyte_plus'].includes(value))return{glyph:'✦',label:'Orbyte Plus',color:'#ca82ff'};if(['staff','admin','moderator'].includes(value))return{glyph:'✚',label:value==='staff'?'Staff':value[0].toUpperCase()+value.slice(1),color:'#ffb45c'};if(value.includes('verified'))return{glyph:'✓',label:value==='verified_creator'?'Verified Creator':'Verified',color:'#62a9ff'};if(value==='support')return{glyph:'♥',label:'Support',color:'#56d7e8'};if(value==='community_builder')return{glyph:'⌂',label:'Community Builder',color:'#73d68b'};if(['anniversary','veteran'].includes(value))return{glyph:'◷',label:value==='veteran'?'Veteran':'Anniversary',color:'#ffd45b'};if(value==='early_supporter')return{glyph:'★',label:'Early Supporter',color:'#ffd45b'};if(['contributor','creator'].includes(value))return{glyph:'✎',label:value==='creator'?'Creator':'Contributor',color:'#73d68b'};if(value==='beta_tester')return{glyph:'β',label:'Beta Tester',color:'#6bdab4'};if(value==='bug_hunter')return{glyph:'♧',label:'Bug Hunter',color:'#ff7171'};if(value==='reporter')return{glyph:'⚑',label:'Reporter',color:'#ffad62'};if(value==='diamonds')return{glyph:'◇',label:'Diamonds',color:'#63daee'};if(['game','gamer'].includes(value))return{glyph:'🎮',label:'Gamer',color:'#9785ff'};if(value==='previous_name')return{glyph:'↺',label:'Previous Name',color:'#ec89cc'};if(value==='ai')return{glyph:'✧',label:'AI',color:'#c390ff'};return{glyph:'✿',label:value.replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase()),color:'#9b9eff'};}
function linkGlyph(type:string){const value=type.toLowerCase();if(value.includes('github'))return'<>';if(value.includes('youtube'))return'▶';if(value.includes('twitch'))return'◉';if(value.includes('twitter')||value==='x')return'𝕏';return'↗';}
function presenceStyle(value:string){switch(value.toLowerCase()){case'online':return{backgroundColor:'#36c77b'};case'idle':return{backgroundColor:'#f2ad45'};case'dnd':case'do_not_disturb':return{backgroundColor:'#ef5964'};default:return{backgroundColor:'#777986'};}}
function relative(timestamp?:number){if(!timestamp)return'now';const seconds=Math.max(0,Math.floor((Date.now()-(timestamp<10_000_000_000?timestamp*1000:timestamp))/1000));if(seconds<60)return'now';if(seconds<3600)return`${Math.floor(seconds/60)}m`;if(seconds<86400)return`${Math.floor(seconds/3600)}h`;return`${Math.floor(seconds/86400)}d`;}

const styles = StyleSheet.create({
  sheet:{flex:1,minHeight:0,alignSelf:'center',width:'100%',maxWidth:600,marginTop:8,borderTopLeftRadius:32,borderTopRightRadius:32,backgroundColor:'#1c1c1e',overflow:'hidden'},
  profileSheet:{backgroundColor:'#252219'},
  grabber:{width:58,height:4,borderRadius:2,alignSelf:'center',marginTop:7,backgroundColor:'#ffffff55'},
  sheetBar:{minHeight:54,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,paddingHorizontal:15,paddingBottom:5},
  sheetButton:{minWidth:43,minHeight:43,paddingHorizontal:9,borderRadius:24,backgroundColor:'#ffffff13',alignItems:'center',justifyContent:'center'},
  sheetTitle:{flex:1,textAlign:'center',color:'#f5f5f7',fontSize:16,fontWeight:'700'},sheetAction:{color:'#83dfa9',fontSize:15,fontWeight:'600'},
  storyCard:{padding:17,borderRadius:24,backgroundColor:'#29292b'},storyHeading:{color:'#f1f1f4',fontSize:16,fontWeight:'700'},
  inlineAction:{flexDirection:'row',alignItems:'center',gap:5,minHeight:34},
  storyEmpty:{minHeight:209,alignItems:'center',justifyContent:'center',gap:6},
  storyRing:{width:41,height:41,borderRadius:21,borderWidth:3,borderStyle:'dashed',borderColor:'#a5a5a9',marginBottom:15},
  emptyTitle:{color:'#fff',fontSize:19,fontWeight:'800'},emptyDetail:{maxWidth:245,color:'#b3b3b7',textAlign:'center',fontSize:16,lineHeight:22},
  postsHeading:{marginTop:15,marginBottom:6,flexDirection:'row',justifyContent:'space-between',alignItems:'center'},newPost:{minHeight:38,borderRadius:20,paddingHorizontal:13,gap:7,flexDirection:'row',alignItems:'center',backgroundColor:'#7bd89f'},
  newPostLabel:{color:'#102c1c',fontWeight:'700',fontSize:14},postCard:{backgroundColor:'#29292b',borderWidth:0,borderRadius:22,marginTop:12},audience:{marginLeft:'auto',fontSize:11,color:'#dddde0',paddingHorizontal:9,paddingVertical:4,backgroundColor:'#ffffff22',borderRadius:13,overflow:'hidden'},
  mutualCard:{backgroundColor:'#ffffff0d',borderRadius:18,marginTop:12,paddingHorizontal:12},
  roleHeading:{flexDirection:'row',alignItems:'center',gap:8,paddingTop:14,paddingBottom:8},
  sectionLink:{minHeight:54,flexDirection:'row',alignItems:'center',gap:8},
  content:{paddingHorizontal:15,paddingBottom:36},profileCard:{borderWidth:0,borderRadius:26,overflow:'visible',backgroundColor:'transparent'},profileCardContent:{padding:0},
  banner:{height:207,borderTopLeftRadius:26,borderTopRightRadius:26,overflow:'hidden',backgroundColor:'#383528'},bannerShade:{...StyleSheet.absoluteFill,backgroundColor:'transparent'},
  identity:{paddingHorizontal:16,marginTop:-54},avatar:{width:103,height:103,borderRadius:52,borderWidth:5,borderColor:'#232016',backgroundColor:mobileTheme.accent,alignItems:'center',justifyContent:'center',overflow:'visible'},avatarInitial:{color:'#fff',fontSize:28,fontWeight:'800'},presence:{position:'absolute',right:-1,bottom:0,width:18,height:18,borderRadius:9,borderWidth:3,borderColor:mobileTheme.sidebar},identityCopy:{marginTop:12,marginHorizontal:12,borderRadius:24,padding:18,backgroundColor:'#ffffff0d'},name:{color:'#f8f8fb',fontWeight:'800',fontSize:20},handle:{color:'#b2b4c2',fontSize:13,marginTop:3},previousName:{color:'#8d91a3',fontSize:11,marginTop:2},status:{color:'#d2d3dc',fontSize:12,marginTop:4},about:{color:'#e4e5eb',fontSize:14,lineHeight:21,paddingTop:10},activity:{flexDirection:'row',alignItems:'center',gap:8,marginTop:12,marginHorizontal:18,padding:10,borderRadius:13,backgroundColor:'#ffffff0d'},activityGlyph:{color:'#8b91ff',fontSize:14},activityText:{color:'#c4c6d2',fontSize:12},badges:{flexDirection:'row',flexWrap:'wrap',gap:7,marginHorizontal:12,marginTop:15,padding:10,borderRadius:21,backgroundColor:'#ffffff0d'},badge:{minWidth:65,flexGrow:1,alignItems:'center',gap:5,borderWidth:0,borderRadius:13,paddingHorizontal:7,paddingVertical:9},badgeGlyph:{fontSize:24,fontWeight:'900'},badgeLabel:{color:'#e8e8ee',fontSize:10,fontWeight:'700'},decoration:{flexDirection:'row',alignItems:'center',gap:7,paddingHorizontal:18,paddingTop:12},decorationGlyph:{color:'#cf81ff',fontSize:15},decorationText:{color:'#b0a4c6',fontSize:11},actions:{flexDirection:'row',alignItems:'center',gap:9,paddingVertical:12,flexWrap:'wrap'},statePill:{paddingVertical:12,paddingHorizontal:15,borderRadius:15,backgroundColor:mobileTheme.border},stateText:{color:'#d4d5df',fontSize:13,fontWeight:'700'},blockedNote:{color:'#e0a4a8',fontSize:12,flex:1},chipRow:{flexDirection:'row',flexWrap:'wrap',gap:8,paddingBottom:13},roleChip:{paddingHorizontal:11,paddingVertical:4,borderRadius:15,borderWidth:1,borderColor:'#a18e5755',backgroundColor:'#a18e5733'},roleText:{color:'#e0e1ed',fontSize:12,fontWeight:'600'},linkList:{paddingVertical:4},linkRow:{minHeight:54,flexDirection:'row',alignItems:'center',gap:11,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:mobileTheme.border},linkIcon:{width:33,height:33,borderRadius:11,backgroundColor:'#33354b',alignItems:'center',justifyContent:'center'},linkGlyph:{color:'#b1b8ff',fontSize:17,fontWeight:'800'},linkLabel:{color:'#f1f1f5',fontWeight:'700',fontSize:13},linkURL:{color:'#9194a4',fontSize:11,marginTop:2},chevron:{color:'#888b99',fontSize:23},people:{paddingVertical:2},memberSince:{color:'#858998',fontSize:11,textAlign:'center',paddingTop:15},sectionHeader:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},feedLink:{color:'#aab1ff',fontWeight:'700',fontSize:13,padding:8},storyRow:{gap:10,paddingVertical:7},storyTile:{width:81,alignItems:'center',gap:5},storyThumb:{width:72,height:72,borderRadius:23,overflow:'hidden',backgroundColor:'#34364a',borderWidth:2,borderColor:'#595dff'},storyUnread:{borderColor:'#eb73c2'},storyVideo:{flex:1,alignItems:'center',justifyContent:'center'},storyVideoGlyph:{color:'#fff',fontSize:18},storyCaption:{color:'#c7c8d1',fontSize:11},post:{padding:15},postHead:{flexDirection:'row',alignItems:'center',gap:10},postAvatar:{width:40,height:40,borderRadius:20,backgroundColor:'#454b83',overflow:'hidden',alignItems:'center',justifyContent:'center'},postName:{color:'#f3f4f8',fontWeight:'700',fontSize:13},postMeta:{color:'#9093a2',fontSize:11,marginTop:3},postText:{color:'#e7e8ee',fontSize:14,lineHeight:21,marginTop:13},postMedia:{width:'100%',height:300,borderRadius:16,marginTop:12,backgroundColor:'#101116'},postActions:{flexDirection:'row',gap:16,paddingTop:13,alignItems:'center',marginTop:2},postAction:{paddingVertical:3},postActionText:{color:'#adb2ce',fontSize:12,fontWeight:'700'},emptyInline:{padding:14,alignItems:'center'},muted:{color:'#999ba8',fontSize:13,lineHeight:19},center:{flex:1,justifyContent:'center',alignItems:'center'},errorWrap:{paddingHorizontal:16},closeButton:{position:'absolute',right:15,top:9,width:38,height:38,zIndex:9,borderRadius:19,alignItems:'center',justifyContent:'center',backgroundColor:'#292a32'},closeText:{color:'#f5f5f8',fontSize:25,lineHeight:28},scrim:{flex:1,backgroundColor:'#0009',alignItems:'flex-end',paddingTop:57,paddingRight:14},menu:{width:260,borderRadius:18,padding:12,backgroundColor:mobileTheme.surface,borderWidth:1,borderColor:'#454754'},menuHead:{minHeight:38,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},menuTitle:{color:'#f7f7fa',fontWeight:'800',fontSize:16},menuClose:{width:32,height:32,borderRadius:16,alignItems:'center',justifyContent:'center',backgroundColor:'#343640'},menuAction:{minHeight:45,flexDirection:'row',alignItems:'center',justifyContent:'space-between',borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:mobileTheme.border},menuActionText:{color:'#e9e9ef',fontSize:13,fontWeight:'600'},destructive:{color:'#ff888d'},profileID:{color:'#858795',fontSize:9,paddingTop:12},modalScrim:{flex:1,justifyContent:'flex-end',backgroundColor:'#0009'},formModal:{backgroundColor:mobileTheme.surface,borderTopLeftRadius:24,borderTopRightRadius:24,padding:20,gap:12,paddingBottom:36},reportInput:{height:110,borderRadius:14,backgroundColor:'#131419',color:mobileTheme.text,padding:12,textAlignVertical:'top'},commentModal:{flex:1,backgroundColor:'#17181e',padding:16,paddingTop:28},comment:{paddingVertical:12,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:mobileTheme.border},commentComposer:{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:10},commentInput:{flex:1,minHeight:44,borderRadius:14,backgroundColor:'#2b2c35',paddingHorizontal:12,color:'#fff'},storyModal:{flex:1,backgroundColor:'#07080b',justifyContent:'center',alignItems:'center',padding:20},storyMedia:{width:'100%',height:'82%'},storyClose:{position:'absolute',top:60,right:20,zIndex:2,width:38,height:38,borderRadius:19,alignItems:'center',justifyContent:'center',backgroundColor:mobileTheme.border},storyCaptionLarge:{position:'absolute',bottom:35,color:'#fff',fontWeight:'700',fontSize:15},videoPlaceholder:{alignItems:'center',gap:12},videoGlyph:{fontSize:38,color:'#fff'},
});
