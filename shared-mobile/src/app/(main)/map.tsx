import { Component, useCallback, useEffect, useMemo, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Alert, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { api } from '../../core/api/client';
import { useApp } from '../../core/state/app-context';
import { mobileTheme, EmptyState, Header, InlineError, NativeRow, PrimaryButton, ScreenFrame, SectionTitle, Surface, SegmentedControl} from '../../components/AppChrome';
import { showOperationNotice } from '../../core/ui/operation-activity';
import { NativePlaceMap } from '../../components/NativePlaceMap';
import { OrbyteImage } from '../../components/OrbyteImage';

type Place = { place_id: string; name: string; address?: string; lat: number; lng: number; type?: string; category?: string; image_url?: string; distance_km?: number; suggested_count?: number; friends_visited?: number; photo_url?: string };
type Photo = { id: string; photo_url: string; display_name?: string; created_at: number };
type FriendLocation = { user_id: string; username: string; display_name?: string; avatar_url?: string; lat: number; lng: number; updated_at: number; expires_at: number };
type Echo = { id: string; kind: 'note' | 'drawing' | 'object'; title: string; content: string; drawing_data?: string; lat: number; lng: number; distance_m: number; found: boolean; discovered: boolean; mine: boolean; author_name: string; avatar_url?: string; expires_at: number };
type DrawPoint = { x: number; y: number };
type DrawStroke = DrawPoint[];

export default function MapRoute() {
  const { token } = useApp();
  const { width: screenWidth } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const [places, setPlaces] = useState<Place[]>([]);
  const [suggestions, setSuggestions] = useState<Place[]>([]);
  const [friends, setFriends] = useState<FriendLocation[]>([]);
  const [location, setLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [selected, setSelected] = useState<Place | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [mode, setMode] = useState<'map' | 'echoes'>('map');
  const [echoes, setEchoes] = useState<Echo[]>([]);
  const [echoComposerOpen, setEchoComposerOpen] = useState(false);
  const [echoTitle, setEchoTitle] = useState('A little note');
  const [echoContent, setEchoContent] = useState('');
  const [echoKind, setEchoKind] = useState<'note' | 'object' | 'drawing'>('note');
  const [echoRadius, setEchoRadius] = useState(50);
  const [echoStrokes, setEchoStrokes] = useState<DrawStroke[]>([]);
  const [selectedEcho, setSelectedEcho] = useState<Echo | null>(null);
  const [finderOpen, setFinderOpen] = useState(false);
  const [heading, setHeading] = useState(0);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const cameraAllowed = Platform.OS !== 'web' && Boolean(cameraPermission?.granted);
  const cameraDenied = Platform.OS !== 'web' && Boolean(cameraPermission && !cameraPermission.granted && !cameraPermission.canAskAgain);

  function showFinder() {
    setFinderOpen(true);
    if (Platform.OS !== 'web' && !cameraPermission?.granted && cameraPermission?.canAskAgain !== false) void requestCameraPermission();
  }

  const loadEchoes = useCallback(async () => {
    if (!token || !location) return;
    setError(null);
    try {
      const result = await api.get<{ echoes?: Echo[] }>(`/api/echoes?lat=${location.latitude}&lng=${location.longitude}`, token);
      setEchoes((result.echoes || []).sort((a, b) => a.distance_m - b.distance_m));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load nearby Echoes.'); }
  }, [location, token]);

  useEffect(() => {
    if (mode !== 'echoes') return;
    const timer = setTimeout(() => { void loadEchoes(); }, 0);
    return () => clearTimeout(timer);
  }, [loadEchoes, mode]);

  useEffect(() => {
    if (!finderOpen) return;
    let active = true;
    let subscription: Location.LocationSubscription | null = null;
    void Location.watchHeadingAsync(result => { if (active) setHeading(result.trueHeading >= 0 ? result.trueHeading : result.magHeading); })
      .then(value => { if (active) subscription = value; else value.remove(); })
      .catch(() => undefined);
    return () => { active = false; subscription?.remove(); };
  }, [finderOpen]);

  const loadNearby = useCallback(async () => {
    if (!token) return;
    setLoading(true); setError(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.granted) {
        const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        const nextLocation = { latitude: position.coords.latitude, longitude: position.coords.longitude };
        setLocation(nextLocation);
        const [suggested, live] = await Promise.all([
          api.get<{ suggestions?: Place[] }>(`/api/map/suggestions?lat=${nextLocation.latitude}&lng=${nextLocation.longitude}`, token),
          api.get<{ friends?: FriendLocation[] }>('/api/map/friends', token),
        ]);
        setSuggestions((suggested.suggestions || []).sort((a, b) => (a.distance_km || Infinity) - (b.distance_km || Infinity)));
        setFriends(live.friends || []);
      } else { setStatus('Location access is off. You can still search by place name.'); showOperationNotice('Location access is off. Search by place name or enable location in Settings.', 'info', 'lock.shield'); }
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not find nearby places.'); }
    finally { setLoading(false); }
  }, [token]);

  useFocusEffect(useCallback(() => { void loadNearby(); }, [loadNearby]));

  const communityNearby = useMemo(() => suggestions, [suggestions]);
  async function search() {
    if (!token || query.trim().length < 2) return;
    setLoading(true); setError(null); setStatus('');
    try {
      const params = new URLSearchParams({ q: query.trim() });
      if (location) { params.set('lat', String(location.latitude)); params.set('lng', String(location.longitude)); }
      const result = await api.get<{ places?: Place[] }>(`/api/map/places/search?${params.toString()}`, token);
      const sorted = (result.places || []).map(place => ({ ...place, distance_km: location ? distance(location.latitude, location.longitude, place.lat, place.lng) : undefined })).sort((a, b) => (a.distance_km ?? Infinity) - (b.distance_km ?? Infinity));
      setPlaces(sorted);
      if (!sorted.length) setStatus('No matching places found nearby. Try a broader search.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Search failed.'); }
    finally { setLoading(false); }
  }

  async function openPlace(place: Place) {
    setSelected(place); setPhotos([]); setError(null); setStatus('');
    try { const result = await api.get<{ photos?: Photo[] }>(`/api/map/places/${encodeURIComponent(place.place_id)}/photos`, token); setPhotos(result.photos || []); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load place photos.'); }
  }

  async function suggest(place: Place, visited = false) {
    if (!token) return;
    setError(null); setStatus('');
    try {
      const result = await api.post<{ suggested_count?: number; friends_visited?: number }>('/api/map/suggestions', { place_id: place.place_id, place_name: place.name, lat: place.lat, lng: place.lng, suggested: !visited, visited }, token);
      setStatus(visited ? 'Added to places you’ve visited.' : 'Suggested to the Orbyte community.');
      setSuggestions(prev => [{ ...place, suggested_count: result.suggested_count, friends_visited: result.friends_visited, distance_km: location ? distance(location.latitude, location.longitude, place.lat, place.lng) : undefined }, ...prev.filter(item => item.place_id !== place.place_id)].sort((a,b)=>(a.distance_km??Infinity)-(b.distance_km??Infinity)));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not update this place.'); }
  }

  async function addPhoto(place: Place) {
    if (!token) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { showOperationNotice('Photo access needed to add a place photo.', 'info', 'lock.shield'); return; }
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.84 });
    if (picked.canceled || !picked.assets[0]) return;
    try {
      const asset = picked.assets[0];
      const contentType = asset.mimeType || 'image/jpeg';
      await api.uploadRaw(`/api/map/places/${encodeURIComponent(place.place_id)}/photos`, asset.uri, contentType, token);
      const result = await api.get<{ photos?: Photo[] }>(`/api/map/places/${encodeURIComponent(place.place_id)}/photos`, token);
      setPhotos(result.photos || []); setStatus('Photo added to this place.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not upload this photo.'); }
  }

  async function leaveEcho() {
    const hasDrawing = echoStrokes.some(stroke => stroke.length > 1);
    if (!token || !location || (!echoContent.trim() && !(echoKind === 'drawing' && hasDrawing))) return;
    setLoading(true); setError(null);
    try {
      const drawingData = echoKind === 'drawing' && hasDrawing ? JSON.stringify({ version: 1, strokes: echoStrokes }) : '';
      await api.post('/api/echoes', { kind: echoKind, title: echoTitle.trim() || (echoKind === 'object' ? 'A tiny treasure' : 'A little note'), content: echoContent.trim(), drawing_data: drawingData, lat: location.latitude, lng: location.longitude, radius_m: echoRadius }, token);
      setEchoComposerOpen(false); setEchoContent(''); setEchoTitle('A little note'); setEchoKind('note'); setEchoRadius(50); setEchoStrokes([]);
      await loadEchoes(); setStatus('Your Echo is waiting here for a friend.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not leave this Echo.'); }
    finally { setLoading(false); }
  }

  async function openEcho(echo: Echo) {
    if (!token || !location) return;
    if (!echo.mine && !echo.found) { setError(`Move closer to reveal this Echo. It is about ${echo.distance_m} m away.`); return; }
    try {
      let selected = echo;
      if (!echo.mine) {
        await api.post(`/api/echoes/${encodeURIComponent(echo.id)}/discover`, { lat: location.latitude, lng: location.longitude }, token);
        const latest = await api.get<{ echoes?: Echo[] }>(`/api/echoes?lat=${location.latitude}&lng=${location.longitude}`, token);
        setEchoes((latest.echoes || []).sort((a, b) => a.distance_m - b.distance_m));
        selected = latest.echoes?.find(item => item.id === echo.id) || { ...echo, discovered: true };
      }
      setSelectedEcho(selected);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not open this Echo.'); }
  }

  function removeEcho(echo: Echo) {
    Alert.alert('Remove this Echo?', 'It will disappear for everyone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => { void api.delete(`/api/echoes/${encodeURIComponent(echo.id)}`, token).then(() => setEchoes(current => current.filter(item => item.id !== echo.id))).catch(e => setError(e instanceof Error ? e.message : 'Could not remove this Echo.')); } },
    ]);
  }

  return <ScreenFrame><Header title={mode === 'map' ? 'Map' : 'Echoes'} subtitle={mode === 'map' ? 'Places and friends who share their location' : 'Leave a note for a friend to find nearby'} accessory={mode === 'map' ? <Pressable accessibilityRole="button" onPress={() => router.push('/(main)/location-sharing')} style={styles.shareLocation}><Text style={styles.shareLocationText}>⌖  Share</Text></Pressable> : undefined} action={() => mode === 'map' ? void loadNearby() : void loadEchoes()} actionLabel="↻"/>
  <SegmentedControl<'map' | 'echoes'> value={mode} onChange={setMode} style={{ alignSelf: 'center', marginVertical: 5 }} options={[{ value: 'map', label: 'Map' }, { value: 'echoes', label: 'Echoes' }]}/>
  <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
    {error ? <InlineError message={error} retry={() => mode === 'echoes' ? void loadEchoes() : selected ? void openPlace(selected) : void loadNearby()}/> : null}
    {status && mode === 'echoes' ? <Text style={styles.status}>{status}</Text> : null}
    {mode === 'echoes' ? <>
      <Surface contentStyle={styles.echoHero}><Text style={styles.echoSpark}>✦</Text><Text style={styles.searchHeading}>Leave a little magic behind</Text><Text style={styles.muted}>Notes and tiny treasures, waiting in real places. Pins fade after 90 days.</Text><View style={styles.echoActions}><View style={styles.echoPrimary}><PrimaryButton title="＋  Leave an Echo" disabled={!token||!location||loading} onPress={()=>setEchoComposerOpen(true)}/></View><Pressable accessibilityRole="button" disabled={!location} onPress={showFinder} style={[styles.findButton,!location&&styles.disabled]}><Text style={styles.findButtonText}>Find</Text></Pressable></View>{!location ? <Text style={styles.muted}>Allow location while using Orbyte to find and place Echoes.</Text> : null}</Surface>
      <SectionTitle trailing={loading?'Finding…':`${echoes.length}`}>Around you</SectionTitle>
      {echoes.length ? <Surface contentStyle={{paddingVertical:3}}>{echoes.map(echo=><NativeRow key={echo.id} title={echo.mine||echo.found?echo.title:'A hidden Echo'} subtitle={`${echo.mine?'Your Echo':`From ${echo.author_name}`} · ${formatDistance(echo.distance_m/1000)} away`} avatarURL={echo.avatar_url} symbol="✦" onPress={()=>void openEcho(echo)} onLongPress={()=>echo.mine&&removeEcho(echo)} trailing={<Text style={styles.chevron}>›</Text>}/>)}</Surface> : <EmptyState title="Nothing nearby yet" detail="Leave a little note for a friend to discover, or check back when you visit somewhere new." symbol="✦"/>}
      <Surface contentStyle={styles.privacy}><Text style={styles.muted}>⌖  Echoes are shared with accepted Orbyte friends nearby. Hidden notes open when you get close. Long press your own Echo to remove it.</Text></Surface>
    </> : <>
    <Surface contentStyle={styles.searchCard}><Text style={styles.searchHeading}>Find something fun to do</Text><Text style={styles.muted}>Search for nearby restaurants, cafes, parks, and other places.</Text><View style={styles.searchRow}><TextInput value={query} onChangeText={setQuery} onSubmitEditing={() => void search()} returnKeyType="search" placeholder="Search nearby places" placeholderTextColor={mobileTheme.muted} style={styles.input}/><Pressable disabled={loading || query.trim().length < 2} onPress={() => void search()} style={styles.searchButton}><Text style={styles.searchButtonText}>{loading ? '…' : 'Search'}</Text></Pressable></View>{status ? <Text style={styles.status}>{status}</Text> : null}</Surface>
    {location ? <NativePlaceMap latitude={location.latitude} longitude={location.longitude} places={[...places, ...suggestions]} friends={friends} onSelect={place => void openPlace(place)} onSelectFriend={friend => router.push({ pathname: '/user/[id]', params: { id: friend.user_id } })}/> : <Surface contentStyle={styles.locationPrompt}><Text style={styles.locationPromptTitle}>See what’s around you</Text><Text style={styles.muted}>Turn on location to place yourself on the map and see friends who are sharing with you.</Text><PrimaryButton title={loading ? 'Finding your location…' : 'Use my location'} disabled={loading} onPress={() => void loadNearby()}/></Surface>}
    {location && friends.length ? <><SectionTitle trailing={`${friends.length}`}>Friends on the map</SectionTitle><Surface contentStyle={{ paddingVertical: 2 }}>{friends.map(friend => <NativeRow key={friend.user_id} title={friend.display_name || friend.username} subtitle={`Updated ${relativeTime(friend.updated_at)}`} avatarURL={friend.avatar_url} symbol={(friend.display_name || friend.username || '?').slice(0,1).toUpperCase()} onPress={() => router.push({ pathname: '/user/[id]', params: { id: friend.user_id } })}/>)}</Surface></> : null}
    {places.length ? <><SectionTitle>Search results · nearest first</SectionTitle><Surface contentStyle={{ paddingVertical: 2 }}>{places.map(place => <PlaceRow key={place.place_id} place={place} onPress={() => void openPlace(place)}/>)}</Surface></> : null}
    <SectionTitle trailing={loading ? 'Finding…' : location ? 'Nearby · nearest first' : undefined}>Community places</SectionTitle>
    {communityNearby.length ? <Surface contentStyle={{ paddingVertical: 2 }}>{communityNearby.map(place => <PlaceRow key={place.place_id} place={place} onPress={() => void openPlace(place)}/>)}</Surface> : <EmptyState title="No community places nearby yet" detail="There are no community suggested places near you yet. Search or suggest a place like a restaurant, cafe, or park." symbol="⌖"/>}
    </>}</ScrollView>
  <Modal visible={echoComposerOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={()=>setEchoComposerOpen(false)}><View style={styles.modal}><View style={styles.modalHeader}><Text style={styles.modalTitle}>Leave an Echo</Text><Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={()=>setEchoComposerOpen(false)} style={styles.close}><Text style={styles.closeText}>×</Text></Pressable></View><ScrollView contentContainerStyle={styles.composer} keyboardShouldPersistTaps="handled"><Text style={styles.muted}>Leave something for a friend to find when they visit this spot.</Text><SegmentedControl<'note'|'object'|'drawing'> value={echoKind} onChange={kind=>{setEchoKind(kind);if(echoTitle==='A little note')setEchoTitle(kind==='object'?'A tiny treasure':'A little note');}} options={[{value:'note',label:'Note'},{value:'object',label:'Hidden'},{value:'drawing',label:'Drawing'}]}/><TextInput value={echoTitle} onChangeText={setEchoTitle} maxLength={80} placeholder={echoKind==='object'?'Treasure name':'Title'} placeholderTextColor={mobileTheme.muted} style={styles.input}/>{echoKind==='drawing' ? <><TextInput value={echoContent} onChangeText={setEchoContent} maxLength={700} multiline placeholder="Add a clue or message (optional)" placeholderTextColor={mobileTheme.muted} style={styles.echoInput}/><Text style={styles.fieldLabel}>Draw a little something</Text><EchoDrawingPad strokes={echoStrokes} onChange={setEchoStrokes}/><Pressable accessibilityRole="button" disabled={!echoStrokes.length} onPress={()=>setEchoStrokes([])}><Text style={[styles.findButtonText,!echoStrokes.length&&styles.disabledText]}>Clear drawing</Text></Pressable></> : <TextInput value={echoContent} onChangeText={setEchoContent} maxLength={700} multiline placeholder={echoKind==='object'?'A clue for your friend…':'Write your message…'} placeholderTextColor={mobileTheme.muted} style={styles.echoInput}/>}<View style={styles.radiusWrap}><Text style={styles.fieldLabel}>Discovery radius</Text><View style={styles.radiusOptions}>{[25,50,80].map(radius=><Pressable key={radius} accessibilityRole="radio" accessibilityState={{selected:echoRadius===radius}} onPress={()=>setEchoRadius(radius)} style={[styles.radiusChip,echoRadius===radius&&styles.radiusChipSelected]}><Text style={[styles.radiusText,echoRadius===radius&&styles.radiusTextSelected]}>{radius} m</Text></Pressable>)}</View><Text style={styles.muted}>Only accepted Orbyte friends can see this Echo.</Text></View><PrimaryButton title={loading?'Leaving…':'Leave Echo here'} disabled={loading||(!echoContent.trim()&&(echoKind!=='drawing'||!echoStrokes.some(stroke=>stroke.length>1)))} onPress={()=>void leaveEcho()}/></ScrollView></View></Modal>
  <Modal visible={!!selectedEcho} animationType="fade" transparent onRequestClose={()=>setSelectedEcho(null)}><View style={styles.echoOverlay}><Surface style={styles.echoDetail} contentStyle={styles.echoDetailContent}><Pressable accessibilityRole="button" accessibilityLabel="Close Echo" onPress={()=>setSelectedEcho(null)} style={styles.echoDismiss}><Text style={styles.closeText}>×</Text></Pressable><Text style={styles.echoSpark}>{selectedEcho?.kind==='object'?'◇':selectedEcho?.kind==='drawing'?'〰':'✦'}</Text><Text style={styles.modalTitle}>{selectedEcho?.title}</Text>{selectedEcho?.kind==='drawing'&&selectedEcho.drawing_data ? <EchoDrawingPreview data={selectedEcho.drawing_data}/> : null}{selectedEcho?.content ? <Text selectable style={styles.echoBody}>{selectedEcho.content}</Text> : null}<Text style={styles.muted}>From {selectedEcho?.author_name} · disappears after 90 days</Text></Surface></View></Modal>
  <Modal visible={finderOpen} animationType="slide" presentationStyle="fullScreen" onRequestClose={()=>setFinderOpen(false)}><View style={styles.finder}>{cameraAllowed ? <CameraView facing="back" style={StyleSheet.absoluteFill} /> : null}<View pointerEvents="none" style={styles.finderScrim}/><View style={styles.finderHeader}><Pressable accessibilityRole="button" accessibilityLabel="Close Echo Finder" onPress={()=>setFinderOpen(false)} style={styles.echoDismiss}><Text style={styles.closeText}>×</Text></Pressable><Text style={styles.finderTitle}>✧  ECHO FINDER</Text><Pressable accessibilityRole="button" accessibilityLabel={cameraAllowed?'Camera enabled':'Enable camera view'} onPress={()=>{if(!cameraAllowed)void requestCameraPermission();}} style={styles.echoDismiss}><Text style={styles.cameraGlyph}>{cameraAllowed?'◉':'◎'}</Text></Pressable></View><View style={styles.finderCenter}>{cameraAllowed ? <><View style={[styles.cameraHud,{width:screenWidth}]}>{echoes.filter(echo=>echo.distance_m<=150).map(echo=>{const relativeAngle=wrapAngle(nearestBearing([echo],location)-heading);if(Math.abs(relativeAngle)>58)return null;const left=Math.max(8,Math.min(screenWidth-112,screenWidth/2+relativeAngle/58*(screenWidth/2)-52));const top=32+Math.min(126,echo.distance_m/150*126);return <Pressable key={echo.id} accessibilityRole="button" accessibilityLabel={`${echo.mine||echo.found?echo.title:'Hidden Echo'}, ${Math.round(echo.distance_m)} meters away`} onPress={()=>{setFinderOpen(false);void openEcho(echo);}} style={[styles.arMarker,{left,top}]}><View style={[styles.arMarkerDot,(echo.mine||echo.found)&&styles.arMarkerFound]}><Text style={styles.targetGlyph}>{echo.kind==='object'?'◇':echo.kind==='drawing'?'〰':'✦'}</Text></View><Text numberOfLines={1} style={styles.arMarkerLabel}>{echo.mine||echo.found?echo.title:'Hidden Echo'}</Text><Text style={styles.arMarkerDistance}>{Math.round(echo.distance_m)} m</Text></Pressable>;})}<View style={styles.targetRing}><Text style={styles.targetGlyph}>⌖</Text></View></View><Text style={styles.finderHeading}>Look around for nearby Echoes</Text><Text style={styles.finderHint}>Camera markers follow your direction. Tap a nearby Echo to discover it.</Text></> : <><View style={styles.compass}><View style={[styles.compassArrow,{transform:[{rotate:`${nearestBearing(echoes,location)-heading}deg`}]}]}><Text style={styles.compassArrowGlyph}>↑</Text></View><Text style={styles.compassNorth}>N</Text></View><Text style={styles.finderHeading}>{cameraDenied?'Camera access is off':'Point your phone toward an Echo'}</Text><Text style={styles.finderHint}>Follow the arrow and distance cards. Hidden Echoes appear when you get close.</Text></>}</View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.finderCards}>{echoes.slice().sort((a,b)=>a.distance_m-b.distance_m).map(echo=><Pressable key={echo.id} disabled={!echo.mine&&!echo.found} onPress={()=>{setFinderOpen(false);void openEcho(echo);}} style={styles.finderCard}><Text style={styles.echoSpark}>{echo.kind==='object'?'◇':echo.kind==='drawing'?'〰':'✦'}</Text><Text numberOfLines={1} style={styles.finderCardTitle}>{echo.mine||echo.found?echo.title:'Hidden Echo'}</Text><Text style={styles.muted}>{Math.round(echo.distance_m)} m away · {Math.round(wrapAngle(nearestBearing([echo],location)-heading))}°</Text></Pressable>)}</ScrollView><Text style={styles.finderFooter}>Echo pins are shared with accepted friends nearby</Text></View></Modal>
  <Modal visible={!!selected} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setSelected(null)}><View style={styles.modal}><View style={styles.modalHeader}><Text style={styles.modalTitle} numberOfLines={1}>{selected?.name || 'Place'}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close place details" onPress={() => setSelected(null)} style={styles.close}><Text style={styles.closeText}>×</Text></Pressable></View><ScrollView contentContainerStyle={styles.modalContent}>
    {selected?.image_url ? <OrbyteImage uri={selected.image_url} style={styles.heroPhoto}/> : null}
    <Text style={styles.address}>{selected?.address || 'Address unavailable'}</Text>
    {selected?.distance_km !== undefined ? <Text style={styles.muted}>{formatDistance(selected.distance_km)} away</Text> : null}
    {selected ? <View style={styles.actions}><PrimaryButton title="Suggest to community" onPress={() => void suggest(selected)}/><PrimaryButton title="I’ve been here" onPress={() => void suggest(selected, true)}/><PrimaryButton title="Add a photo" onPress={() => void addPhoto(selected)}/></View> : null}
    <SectionTitle trailing={`${photos.length}`}>Community photos</SectionTitle>
    {photos.length ? <View style={styles.photoGrid}>{photos.map(photo => <OrbyteImage key={photo.id} uri={photo.photo_url} style={styles.photo}/>)}</View> : <Text style={styles.muted}>No community photos yet. Add the first one.</Text>}
  </ScrollView></View></Modal>
  </ScreenFrame>;
}

function PlaceRow({ place, onPress }: { place: Place; onPress: () => void }) { return <NativeRow title={place.name} subtitle={[place.category || place.type, place.distance_km === undefined ? '' : formatDistance(place.distance_km), place.suggested_count ? `${place.suggested_count} suggestions` : ''].filter(Boolean).join(' · ') || place.address} symbol="⌖" onPress={onPress} trailing={<Text style={styles.chevron}>›</Text>}/>; }
function normalizedPoint(x: number, y: number, width: number, height: number): DrawPoint { return { x: Math.max(0, Math.min(1, x / Math.max(width, 1))), y: Math.max(0, Math.min(1, y / Math.max(height, 1))) }; }
function wrapAngle(value: number) { return ((value + 540) % 360) - 180; }
function parseDrawing(data?: string): DrawStroke[] {
  if (!data) return [];
  try { const parsed = JSON.parse(data); return Array.isArray(parsed.strokes) ? parsed.strokes.filter((stroke: unknown) => Array.isArray(stroke) && stroke.every((point: any) => typeof point?.x === 'number' && typeof point?.y === 'number')) : []; }
  catch { return []; }
}
function DrawingMarks({ strokes, width, height }: { strokes: DrawStroke[]; width: number; height: number }) {
  return <>{strokes.flatMap((stroke, strokeIndex) => stroke.length === 1 ? [<View key={`${strokeIndex}-dot`} pointerEvents="none" style={[styles.drawDot, { left: stroke[0].x * width - 5, top: stroke[0].y * height - 5 }]}/>] : stroke.slice(1).map((point, index) => {
    const previous = stroke[index]; const dx = (point.x - previous.x) * width; const dy = (point.y - previous.y) * height;
    const length = Math.max(2, Math.hypot(dx, dy)); const angle = `${Math.atan2(dy, dx) * 180 / Math.PI}deg`;
    return <View key={`${strokeIndex}-${index}`} pointerEvents="none" style={[styles.drawLine, { width: length, left: (previous.x * width + point.x * width) / 2 - length / 2, top: (previous.y * height + point.y * height) / 2 - 2, transform: [{ rotate: angle }] }]}/>;
  }))}</>;
}
type EchoDrawingPadProps = { strokes: DrawStroke[]; onChange: (value: DrawStroke[] | ((previous: DrawStroke[]) => DrawStroke[])) => void };
class EchoDrawingPad extends Component<EchoDrawingPadProps> {
  private width = 1;
  private height = 1;
  private responder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: event => { const point = normalizedPoint(event.nativeEvent.locationX, event.nativeEvent.locationY, this.width, this.height); this.props.onChange([...this.props.strokes, [point]]); },
    onPanResponderMove: event => { const point = normalizedPoint(event.nativeEvent.locationX, event.nativeEvent.locationY, this.width, this.height); this.props.onChange(current => { const next = current.map(stroke => stroke.slice()); const last = next[next.length - 1]; if (last && (Math.abs(last[last.length - 1].x - point.x) + Math.abs(last[last.length - 1].y - point.y) > 0.003)) last.push(point); return next; }); },
  });
  render() {
    const { strokes } = this.props;
    return <View onLayout={event => { this.width = event.nativeEvent.layout.width; this.height = event.nativeEvent.layout.height; }} {...this.responder.panHandlers} style={styles.drawingPad}><DrawingMarks strokes={strokes} width={this.width} height={this.height}/>{!strokes.length ? <Text pointerEvents="none" style={styles.drawHint}>Draw with your finger</Text> : null}</View>;
  }
}
function EchoDrawingPreview({ data }: { data: string }) {
  const [size, setSize] = useState({ width: 1, height: 1 }); const strokes = useMemo(() => parseDrawing(data), [data]);
  return <View onLayout={event => setSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })} style={[styles.drawingPad, styles.drawingPreview]}><DrawingMarks strokes={strokes} width={size.width} height={size.height}/></View>;
}
function distance(lat1: number, lon1: number, lat2: number, lon2: number) { const r = (n: number) => n * Math.PI / 180; const a = Math.sin(r(lat2-lat1)/2)**2 + Math.cos(r(lat1))*Math.cos(r(lat2))*Math.sin(r(lon2-lon1)/2)**2; return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)); }
function bearingDegrees(lat1: number, lon1: number, lat2: number, lon2: number) { const r = (n: number) => n * Math.PI / 180; const y = Math.sin(r(lon2-lon1)) * Math.cos(r(lat2)); const x = Math.cos(r(lat1)) * Math.sin(r(lat2)) - Math.sin(r(lat1)) * Math.cos(r(lat2)) * Math.cos(r(lon2-lon1)); return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360; }
function nearestBearing(echoes: Echo[], location: { latitude: number; longitude: number } | null) { if (!location || !echoes.length) return 0; const nearest = echoes.reduce((a, b) => a.distance_m <= b.distance_m ? a : b); return bearingDegrees(location.latitude, location.longitude, nearest.lat, nearest.lng); }
function formatDistance(km: number) { return km < 1 ? `${Math.max(50, Math.round(km * 1000 / 50) * 50)} m` : `${km.toFixed(1)} km`; }
function relativeTime(timestamp: number) { const mins = Math.max(0, Math.floor((Date.now()-timestamp)/60000)); return mins < 1 ? 'just now' : mins < 60 ? `${mins} min ago` : `${Math.floor(mins/60)} hr ago`; }
const styles = StyleSheet.create({ content: { paddingBottom: 120, gap: 4 }, locationPrompt: { gap: 10, padding: 18, marginTop: 10 }, locationPromptTitle: { color: '#f6f6f8', fontSize: 18, fontWeight: '800' }, shareLocation: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 11, backgroundColor: mobileTheme.raised }, shareLocationText: { color: mobileTheme.accent, fontWeight: "700", fontSize: 12 }, modeTabs: { flexDirection: 'row', alignSelf: 'center', gap: 5, padding: 4, marginTop: 3, marginBottom: 4, borderRadius: 18, backgroundColor: mobileTheme.surface }, modeTab: { minWidth: 84, alignItems: 'center', paddingHorizontal: 17, paddingVertical: 8, borderRadius: 14 }, modeTabActive: { backgroundColor: mobileTheme.accent }, modeTabText: { color: mobileTheme.muted, fontSize: 13, fontWeight: '700' }, modeTabTextActive: { color: '#fff' }, echoHero: { gap: 10, marginTop: 8 }, echoSpark: { color: mobileTheme.accent, fontSize: 26, fontWeight: '900' }, echoBody: { color: mobileTheme.text, fontSize: 16, lineHeight: 24, marginVertical: 9 }, privacy: { marginTop: 14, backgroundColor: '#1b1c22', borderLeftWidth: 2, borderLeftColor: '#777cff' }, composer: { gap: 14, padding: 18, paddingBottom: 34 }, echoInput: { minHeight: 120, padding: 13, borderRadius: 15, borderWidth: 1, borderColor: '#383941', backgroundColor: mobileTheme.surface, color: '#fff', textAlignVertical: 'top' }, echoOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 22, backgroundColor: '#000a' }, echoDetail: { width: '100%', maxWidth: 480, backgroundColor: mobileTheme.surface }, echoDetailContent: { gap: 9, padding: 23, alignItems: 'flex-start' }, echoDismiss: { alignSelf: 'flex-end', width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: '#353640' }, searchCard: { gap: 8, marginTop: 8 }, searchHeading: { color: '#f6f6f8', fontSize: 18, fontWeight: '800' }, muted: { color: mobileTheme.muted, fontSize: 13, lineHeight: 18 }, searchRow: { flexDirection: 'row', gap: 8, marginTop: 6 }, input: { flex: 1, minHeight: 48, borderRadius: 15, paddingHorizontal: 14, borderWidth: 1, borderColor: mobileTheme.raised, backgroundColor: mobileTheme.surface, color: '#fff' }, searchButton: { minWidth: 76, paddingHorizontal: 14, borderRadius: 15, backgroundColor: mobileTheme.accent, alignItems: 'center', justifyContent: 'center' }, searchButtonText: { color: '#fff', fontWeight: '700' }, status: { color: '#9ae1b2', fontSize: 13, marginTop: 4 }, chevron: { color: mobileTheme.muted, fontSize: 24, marginHorizontal: 12 }, modal: { flex: 1, paddingTop: 12, backgroundColor: mobileTheme.background }, modalHeader: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18 }, modalTitle: { flex: 1, color: '#fff', fontSize: 18, fontWeight: '800', marginRight: 12 }, close: { width: 36, height: 36, borderRadius: 18, backgroundColor: mobileTheme.raised, alignItems: 'center', justifyContent: 'center' }, closeText: { color: '#fff', fontSize: 25, lineHeight: 28 }, modalContent: { padding: 18, paddingBottom: 44, gap: 12 }, heroPhoto: { width: '100%', height: 210, borderRadius: 20, backgroundColor: mobileTheme.raised }, address: { color: mobileTheme.text, fontSize: 15, lineHeight: 22 }, actions: { gap: 8, marginVertical: 6 }, photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, photo: { width: '31%', aspectRatio: 1, borderRadius: 12, backgroundColor: mobileTheme.raised }, echoActions: { flexDirection: 'row', alignItems: 'center', gap: 9 }, echoPrimary: { flex: 1 }, findButton: { minWidth: 64, minHeight: 43, borderRadius: 13, backgroundColor: mobileTheme.raised, alignItems: 'center', justifyContent: 'center' }, findButtonText: { color: mobileTheme.accent, fontWeight: '700' }, disabled: { opacity: 0.45 }, disabledText: { opacity: 0.5 }, fieldLabel: { color: mobileTheme.secondary, fontSize: 13, fontWeight: '700' }, radiusWrap: { gap: 8 }, radiusOptions: { flexDirection: 'row', gap: 8 }, radiusChip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 12, backgroundColor: mobileTheme.raised }, radiusChipSelected: { backgroundColor: '#4d56bd' }, radiusText: { color: mobileTheme.secondary, fontWeight: '600', fontSize: 12 }, radiusTextSelected: { color: '#fff' }, drawingPad: { height: 190, borderRadius: 16, overflow: 'hidden', backgroundColor: '#f5f5f8', borderWidth: 1, borderColor: mobileTheme.border }, drawingPreview: { width: '100%', maxWidth: 380, height: 220, backgroundColor: '#f5f5f8' }, drawLine: { position: 'absolute', height: 4, borderRadius: 3, backgroundColor: '#5667e9' }, drawDot: { position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: '#5667e9' }, drawHint: { position: 'absolute', alignSelf: 'center', top: '45%', color: '#747785', fontSize: 13, fontWeight: '600' }, finder: { flex: 1, padding: 18, paddingTop: 12, paddingBottom: 24, justifyContent: 'space-between', backgroundColor: '#17121f' }, finderScrim: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: '#08071166' }, cameraGlyph: { color: '#fff', fontSize: 18 }, cameraHud: { height: 240, position: 'relative', alignItems: 'center', justifyContent: 'center' }, arMarker: { position: 'absolute', width: 104, alignItems: 'center', gap: 2 }, arMarkerDot: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: '#ffffffbb', alignItems: 'center', justifyContent: 'center', backgroundColor: '#5d4ac4aa', shadowColor: '#fff', shadowOpacity: 0.38, shadowRadius: 10 }, arMarkerFound: { backgroundColor: '#4bdbcfaa', borderColor: '#c4fff9' }, arMarkerLabel: { maxWidth: 104, color: '#fff', fontSize: 11, fontWeight: '800', textShadowColor: '#000', textShadowRadius: 4 }, arMarkerDistance: { color: '#fff', fontSize: 10, fontWeight: '700', textShadowColor: '#000', textShadowRadius: 4 }, viewfinder: { width: 220, height: 220, borderWidth: 1, borderColor: '#ffffff88', borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff0a' }, targetRing: { width: 74, height: 74, borderRadius: 37, borderWidth: 1, borderColor: '#ffffffaa', alignItems: 'center', justifyContent: 'center' }, targetGlyph: { color: '#fff', fontSize: 36, textShadowColor: '#8b70ff', textShadowRadius: 12 }, finderHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, finderTitle: { color: '#fff', fontSize: 12, fontWeight: '900', letterSpacing: 1.4 }, finderCenter: { alignItems: 'center', gap: 12 }, compass: { width: 194, height: 194, borderRadius: 97, borderWidth: 1, borderColor: '#ffffff55', alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff0c' }, compassArrow: { width: 100, height: 100, alignItems: 'center', justifyContent: 'flex-start' }, compassArrowGlyph: { color: '#9a82ff', fontSize: 66, lineHeight: 78, fontWeight: '300' }, compassNorth: { position: 'absolute', top: 13, color: '#fff9', fontSize: 11, fontWeight: '800' }, finderHeading: { color: '#fff', fontSize: 17, fontWeight: '700', textAlign: 'center' }, finderHint: { maxWidth: 300, color: '#c4bed0', fontSize: 13, textAlign: 'center', lineHeight: 19 }, finderCards: { gap: 10, paddingVertical: 8 }, finderCard: { width: 175, minHeight: 104, justifyContent: 'center', gap: 4, padding: 12, borderRadius: 17, backgroundColor: '#ffffff14', borderWidth: 1, borderColor: '#ffffff20' }, finderCardTitle: { color: '#fff', fontWeight: '700', fontSize: 13 }, finderFooter: { color: '#c4bed0', fontSize: 11, textAlign: 'center' } });
