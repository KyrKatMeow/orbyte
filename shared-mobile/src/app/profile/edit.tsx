import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { mobileTheme, Header, InlineError, PrimaryButton, ScreenFrame, SectionTitle, Surface} from '../../components/AppChrome';
import { NativeGradient } from '../../components/NativeGradient';
import { OrbyteImage } from '../../components/OrbyteImage';
import { api } from '../../core/api/client';
import { useApp } from '../../core/state/app-context';
import { showOperationNotice } from '../../core/ui/operation-activity';

type Link = { id: string; type: string; label: string; url: string; display_text?: string; visible?: boolean };
type ProfileForm = { display_name: string; username: string; about: string; banner_color_1: string; banner_color_2: string; profile_gradient_angle: number; profile_theme_enabled: boolean };
const palettes = [
  { name: 'Orbit', colors: [mobileTheme.accent, '#9d4edd'] },
  { name: 'Tide', colors: ['#00a8cc', '#4957d5'] },
  { name: 'Sunset', colors: ['#f04c91', '#ff9c52'] },
  { name: 'Forest', colors: ['#237c71', '#7da84b'] },
];

export default function EditProfileRoute() {
  const { me, token, refresh } = useApp();
  const [form, setForm] = useState<ProfileForm>({ display_name: me?.display_name || '', username: me?.username || '', about: me?.about || me?.bio || '', banner_color_1: me?.banner_color_1 || mobileTheme.accent, banner_color_2: me?.banner_color_2 || '#3b3f8f', profile_gradient_angle: 135, profile_theme_enabled: true });
  const [links, setLinks] = useState<Link[]>([]);
  const [newLabel, setNewLabel] = useState('');
  const [newURL, setNewURL] = useState('');
  const [loadingLinks, setLoadingLinks] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    if (!token) return;
    setForm({ display_name: me?.display_name || '', username: me?.username || '', about: me?.about || me?.bio || '', banner_color_1: me?.banner_color_1 || mobileTheme.accent, banner_color_2: me?.banner_color_2 || '#3b3f8f', profile_gradient_angle: Number((me as any)?.profile_gradient_angle ?? 135), profile_theme_enabled: (me as any)?.profile_theme_enabled !== false });
    void api.get<{ links?: Link[] }>('/api/profile/links', token).then(result => setLinks(result.links || [])).catch(cause => setError(cause instanceof Error ? cause.message : 'Could not load profile links.')).finally(() => setLoadingLinks(false));
  }, [me, token]));

  function set<K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) { setForm(current => ({ ...current, [key]: value })); }

  async function pickImage(kind: 'avatar' | 'banner') {
    if (!token) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { showOperationNotice('Photo access is needed to change your profile image.', 'info', 'lock.shield'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.88, allowsEditing: true, aspect: kind === 'avatar' ? [1, 1] : [3, 1] });
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return;
    setBusy(true); setError(null);
    try { await api.uploadRaw('/api/profile/media?kind=' + kind, asset.uri, asset.mimeType || 'image/jpeg', token); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : `Could not upload your ${kind}.`); }
    finally { setBusy(false); }
  }

  async function save() {
    if (!token) return;
    const display = form.display_name.trim();
    const username = form.username.trim().replace(/^@/, '');
    if (!display) { setError('Add a display name before saving.'); return; }
    if (!/^[a-zA-Z0-9._]{2,32}$/.test(username)) { setError('Username must be 2–32 letters, numbers, dots, or underscores.'); return; }
    if (form.about.length > 190) { setError('Your bio must be 190 characters or fewer.'); return; }
    setBusy(true); setError(null);
    try {
      await api.patch('/api/profile', { ...form, display_name: display, username, migrate_username: username.toLowerCase() !== me?.username.toLowerCase() }, token);
      await refresh();
      showOperationNotice('Profile saved.', 'info', 'checkmark');
      router.back();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save your profile.'); }
    finally { setBusy(false); }
  }

  async function addLink() {
    if (!token || !newLabel.trim() || !newURL.trim()) return;
    setBusy(true); setError(null);
    try {
      const result = await api.post<{ link: Link }>('/api/profile/links', { label: newLabel.trim(), url: newURL.trim(), type: guessLinkType(newURL.trim()), display_text: newLabel.trim(), visible: true }, token);
      setLinks(current => [...current, result.link]); setNewLabel(''); setNewURL('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not add that link.'); }
    finally { setBusy(false); }
  }

  async function removeLink(link: Link) {
    if (!token) return;
    setBusy(true);
    try { await api.delete(`/api/profile/links/${encodeURIComponent(link.id)}`, token); setLinks(current => current.filter(item => item.id !== link.id)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not remove that link.'); }
    finally { setBusy(false); }
  }

  const name = form.display_name || form.username || 'Your profile';
  const gradient = [form.banner_color_1, form.banner_color_2];

  return <ScreenFrame>
    <Header title="Edit profile" onBack action={() => void save()} actionLabel={busy ? '…' : 'Save'} close />
    {error ? <InlineError message={error} retry={() => setError(null)}/> : null}
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Surface style={styles.previewCard} contentStyle={styles.previewContent}>
        <View style={styles.previewBanner}>
          {me?.banner_url ? <OrbyteImage uri={me.banner_url} style={StyleSheet.absoluteFill} resizeMode="cover"/> : <NativeGradient colors={gradient} startPoint={{x:0,y:0}} endPoint={{x:1,y:1}}/>}
          <View style={styles.previewShade}/>
          <Text style={styles.liveLabel}>LIVE PREVIEW</Text>
          <View style={styles.previewAvatar}><Text style={styles.initial}>{name.slice(0,1).toUpperCase()}</Text><OrbyteImage uri={me?.avatar_url} style={StyleSheet.absoluteFill} resizeMode="cover"/></View>
        </View>
        <View style={styles.previewIdentity}><Text style={styles.previewName}>{name}</Text><Text style={styles.previewHandle}>@{form.username || 'username'}</Text>{form.about ? <Text style={styles.previewBio}>{form.about}</Text> : null}
          {me?.badges?.length ? <View style={styles.badges}>{me.badges.map((badge,index)=><View key={`${badge}-${index}`} style={styles.badge}><Text style={styles.badgeText}>{badgeGlyph(badge)}</Text></View>)}</View> : null}
        </View>
      </Surface>

      <SectionTitle>Profile images</SectionTitle>
      <Surface contentStyle={styles.imageControls}>
        <View style={styles.imageRow}><View style={styles.avatarPreview}><Text style={styles.initial}>{name.slice(0,1).toUpperCase()}</Text><OrbyteImage uri={me?.avatar_url} style={StyleSheet.absoluteFill} resizeMode="cover"/></View><View style={styles.imageCopy}><Text style={styles.cardTitle}>Avatar</Text><Text style={styles.helper}>A square image works best.</Text></View><Pressable disabled={busy} onPress={() => void pickImage('avatar')} style={styles.smallButton}><Text style={styles.smallButtonText}>Change</Text></Pressable></View>
        <View style={styles.rule}/>
        <View style={styles.imageRow}><View style={styles.bannerSwatch}><NativeGradient colors={gradient} startPoint={{x:0,y:0}} endPoint={{x:1,y:1}}/></View><View style={styles.imageCopy}><Text style={styles.cardTitle}>Banner</Text><Text style={styles.helper}>A wide image gives your profile a personal touch.</Text></View><Pressable disabled={busy} onPress={() => void pickImage('banner')} style={styles.smallButton}><Text style={styles.smallButtonText}>Change</Text></Pressable></View>
      </Surface>

      <SectionTitle>Your identity</SectionTitle>
      <Surface contentStyle={styles.formCard}>
        <Text style={styles.label}>Display name</Text><TextInput value={form.display_name} onChangeText={value => set('display_name', value)} maxLength={64} placeholder="Name people see" placeholderTextColor={mobileTheme.muted} style={styles.input}/>
        <Text style={styles.label}>Username</Text><TextInput value={form.username} onChangeText={value => set('username', value)} autoCapitalize="none" autoCorrect={false} maxLength={32} placeholder="username" placeholderTextColor={mobileTheme.muted} style={styles.input}/>
        {me?.previous_username_tag ? <Text style={styles.helper}>Your old name, {me.previous_username_tag}, stays visible in places that need it for recognition.</Text> : <Text style={styles.helper}>Changing your username moves this account to Orbyte’s current username system.</Text>}
        <Text style={styles.label}>About me <Text style={styles.counter}>{form.about.length}/190</Text></Text><TextInput value={form.about} onChangeText={value => set('about', value.slice(0, 190))} multiline maxLength={190} placeholder="A little about yourself" placeholderTextColor={mobileTheme.muted} style={[styles.input, styles.bioInput]}/>
      </Surface>

      <SectionTitle>Profile style</SectionTitle>
      <Surface contentStyle={styles.formCard}>
        <View style={styles.switchRow}><View style={{flex:1}}><Text style={styles.cardTitle}>Color gradient</Text><Text style={styles.helper}>Use your colors on profile cards and headers.</Text></View><Switch value={form.profile_theme_enabled} onValueChange={value => set('profile_theme_enabled', value)} trackColor={{true:'#7379ff'}}/></View>
        {form.profile_theme_enabled ? <><Text style={styles.label}>Choose a palette</Text><View style={styles.paletteRow}>{palettes.map(item=><Pressable key={item.name} accessibilityRole="button" accessibilityLabel={`${item.name} gradient`} onPress={()=>{set('banner_color_1',item.colors[0]);set('banner_color_2',item.colors[1]);}} style={[styles.palette, gradient[0]===item.colors[0] && styles.paletteSelected]}><View style={styles.palettePreview}><NativeGradient colors={item.colors}/></View><Text style={styles.paletteName}>{item.name}</Text></Pressable>)}</View><Text style={styles.label}>Colors</Text><View style={styles.colorsRow}><View style={styles.colorField}><View style={[styles.colorDot,{backgroundColor:form.banner_color_1}]}/><TextInput value={form.banner_color_1} onChangeText={value=>set('banner_color_1',value)} autoCapitalize="none" style={styles.colorInput}/></View><View style={styles.colorField}><View style={[styles.colorDot,{backgroundColor:form.banner_color_2}]}/><TextInput value={form.banner_color_2} onChangeText={value=>set('banner_color_2',value)} autoCapitalize="none" style={styles.colorInput}/></View></View><Text style={styles.label}>Direction</Text><View style={styles.angleRow}>{[45,90,135,180].map(angle=><Pressable key={angle} onPress={()=>set('profile_gradient_angle',angle)} style={[styles.angleButton,form.profile_gradient_angle===angle&&styles.angleSelected]}><Text style={styles.angleText}>{angle}°</Text></Pressable>)}</View></> : null}
      </Surface>

      <SectionTitle trailing={`${links.length}/10`}>Profile links</SectionTitle>
      <Surface contentStyle={styles.linksCard}>
        {loadingLinks ? <Text style={styles.helper}>Loading links…</Text> : links.map(link=><View key={link.id} style={styles.linkRow}><View style={{flex:1}}><Text style={styles.cardTitle}>{link.display_text || link.label}</Text><Text style={styles.helper} numberOfLines={1}>{link.url}</Text></View><Pressable accessibilityRole="button" accessibilityLabel={`Remove ${link.label}`} disabled={busy} onPress={()=>Alert.alert('Remove this link?', link.label, [{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:()=>void removeLink(link)}])}><Text style={styles.removeLink}>×</Text></Pressable></View>)}
        {links.length < 10 ? <><TextInput value={newLabel} onChangeText={setNewLabel} maxLength={40} placeholder="Link title" placeholderTextColor={mobileTheme.muted} style={styles.input}/><TextInput value={newURL} onChangeText={setNewURL} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://example.com" placeholderTextColor={mobileTheme.muted} style={styles.input}/><Pressable disabled={busy||!newLabel.trim()||!newURL.trim()} onPress={()=>void addLink()} style={[styles.addLinkButton,(busy||!newLabel.trim()||!newURL.trim())&&styles.disabled]}><Text style={styles.smallButtonText}>Add link</Text></Pressable></> : null}
      </Surface>
      <View style={styles.bottomActions}><PrimaryButton title={busy?'Saving…':'Save profile'} disabled={busy} onPress={()=>void save()}/></View>
    </ScrollView>
  </ScreenFrame>;
}

function guessLinkType(url:string){const value=url.toLowerCase();if(value.includes('github'))return'github';if(value.includes('youtube')||value.includes('youtu.be'))return'youtube';if(value.includes('twitch'))return'twitch';if(value.includes('twitter')||value.includes('x.com'))return'twitter';return'website';}
function badgeGlyph(value:string){const name=value.toLowerCase();if(name.includes('verified'))return'✓';if(name.includes('plus'))return'✦';if(name.includes('creator')||name.includes('contributor'))return'▶';if(name.includes('staff')||name.includes('admin'))return'◆';if(name.includes('diamond'))return'◇';if(name.includes('beta'))return'β';if(name.includes('support'))return'♥';return'✿';}

const styles=StyleSheet.create({content:{paddingBottom:125},previewCard:{marginTop:8,borderRadius:24,overflow:'hidden',backgroundColor:'#1e1f26'},previewContent:{padding:0,overflow:'hidden'},previewBanner:{height:150,backgroundColor:'#393a55',overflow:'visible'},previewShade:{...StyleSheet.absoluteFill,backgroundColor:'#0002'},liveLabel:{position:'absolute',top:12,left:13,color:'#fff',fontSize:9,fontWeight:'900',letterSpacing:1,backgroundColor:'#1118',paddingHorizontal:9,paddingVertical:6,borderRadius:10},previewAvatar:{position:'absolute',left:18,bottom:-34,width:70,height:70,borderRadius:35,borderWidth:4,borderColor:'#1e1f26',backgroundColor:mobileTheme.accent,alignItems:'center',justifyContent:'center',overflow:'hidden'},initial:{color:'#fff',fontSize:25,fontWeight:'900'},previewIdentity:{paddingTop:42,paddingHorizontal:18,paddingBottom:16},previewName:{color:'#f5f5f8',fontSize:19,fontWeight:'800'},previewHandle:{color:'#a1a2ad',fontSize:12,marginTop:2},previewBio:{color:'#dedfe5',fontSize:13,lineHeight:19,marginTop:10},badges:{flexDirection:'row',flexWrap:'wrap',gap:6,marginTop:11},badge:{width:28,height:28,borderRadius:14,backgroundColor:'#36364a',alignItems:'center',justifyContent:'center'},badgeText:{color:'#bdc2ff',fontWeight:'900'},imageControls:{gap:14},imageRow:{flexDirection:'row',alignItems:'center',gap:12},avatarPreview:{width:52,height:52,borderRadius:26,backgroundColor:mobileTheme.accent,alignItems:'center',justifyContent:'center',overflow:'hidden'},bannerSwatch:{width:72,height:46,borderRadius:12,overflow:'hidden',backgroundColor:'#51568d'},imageCopy:{flex:1},cardTitle:{color:'#f2f2f6',fontWeight:'700',fontSize:13},helper:{color:'#9294a1',fontSize:11,lineHeight:16,marginTop:3},smallButton:{paddingHorizontal:12,paddingVertical:9,borderRadius:12,backgroundColor:'#333541'},smallButtonText:{color:'#c7caff',fontWeight:'700',fontSize:12},rule:{height:StyleSheet.hairlineWidth,backgroundColor:mobileTheme.border},formCard:{gap:10},label:{color:'#c4c5cf',fontSize:12,fontWeight:'700',marginTop:5},counter:{color:'#9294a1',fontWeight:'500'},input:{minHeight:45,paddingHorizontal:12,borderRadius:13,backgroundColor:'#15161b',borderWidth:1,borderColor:'#30313a',color:'#f2f3f8',fontSize:14},bioInput:{minHeight:92,textAlignVertical:'top',paddingTop:11},switchRow:{flexDirection:'row',alignItems:'center',gap:12},paletteRow:{flexDirection:'row',flexWrap:'wrap',gap:9},palette:{width:'47%',borderRadius:14,padding:7,borderWidth:1,borderColor:'#3c3d48',backgroundColor:'#181920'},paletteSelected:{borderColor:'#9298ff'},palettePreview:{height:40,borderRadius:9,overflow:'hidden'},paletteName:{color:'#dddfe8',fontSize:11,fontWeight:'700',marginTop:6,marginLeft:3},colorsRow:{flexDirection:'row',gap:9},colorField:{flex:1,flexDirection:'row',alignItems:'center',gap:8,backgroundColor:'#15161b',borderRadius:13,borderWidth:1,borderColor:'#30313a',paddingHorizontal:10},colorDot:{width:20,height:20,borderRadius:10},colorInput:{flex:1,minHeight:44,color:'#eeeef3',fontSize:12},angleRow:{flexDirection:'row',gap:8},angleButton:{paddingVertical:8,paddingHorizontal:13,borderRadius:11,backgroundColor:'#2b2c35'},angleSelected:{backgroundColor:'#5359c5'},angleText:{color:'#eeeef5',fontSize:12,fontWeight:'700'},linksCard:{gap:9},linkRow:{minHeight:46,flexDirection:'row',alignItems:'center',gap:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:mobileTheme.border,paddingBottom:8},removeLink:{color:'#ff8b91',fontSize:24,paddingHorizontal:7},addLinkButton:{alignSelf:'flex-start',paddingHorizontal:14,paddingVertical:10,borderRadius:12,backgroundColor:'#34364a'},disabled:{opacity:.4},bottomActions:{paddingTop:16,paddingBottom:18}});
