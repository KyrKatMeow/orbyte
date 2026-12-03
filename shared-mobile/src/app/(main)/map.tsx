import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { api } from '../../core/api/client';
import { useApp } from '../../core/state/app-context';
import { EmptyState, Header, InlineError, NativeRow, PrimaryButton, ScreenFrame, SectionTitle, Surface } from '../../components/AppChrome';
import { showOperationNotice } from '../../core/ui/operation-activity';
import { NativePlaceMap } from '../../components/NativePlaceMap';
import { OrbyteImage } from '../../components/OrbyteImage';

type Place = { place_id: string; name: string; address?: string; lat: number; lng: number; type?: string; category?: string; image_url?: string; distance_km?: number; suggested_count?: number; friends_visited?: number; photo_url?: string };
type Photo = { id: string; photo_url: string; display_name?: string; created_at: number };
type FriendLocation = { user_id: string; username: string; display_name?: string; avatar_url?: string; lat: number; lng: number; updated_at: number; expires_at: number };
type Echo = { id: string; kind: 'note' | 'drawing' | 'object'; title: string; content: string; lat: number; lng: number; distance_m: number; found: boolean; discovered: boolean; mine: boolean; author_name: string; avatar_url?: string; expires_at: number };

export default function MapRoute() {
  const { token } = useApp();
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
  const [selectedEcho, setSelectedEcho] = useState<Echo | null>(null);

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
    if (!token || !location || !echoContent.trim()) return;
    setLoading(true); setError(null);
    try {
      await api.post('/api/echoes', { kind: 'note', title: echoTitle.trim() || 'A little note', content: echoContent.trim(), lat: location.latitude, lng: location.longitude, radius_m: 25 }, token);
      setEchoComposerOpen(false); setEchoContent(''); setEchoTitle('A little note');
      await loadEchoes(); setStatus('Your Echo is waiting here for a friend.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not leave this Echo.'); }
    finally { setLoading(false); }
  }

  async function openEcho(echo: Echo) {
    if (!token || !location) return;
    if (!echo.mine && !echo.found) { setError(`Move closer to reveal this Echo. It is about ${echo.distance_m} m away.`); return; }
    try {
      if (!echo.mine) await api.post(`/api/echoes/${encodeURIComponent(echo.id)}/discover`, { lat: location.latitude, lng: location.longitude }, token);
      setSelectedEcho(echo);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not open this Echo.'); }
  }

  function removeEcho(echo: Echo) {
    Alert.alert('Remove this Echo?', 'It will disappear for everyone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => { void api.delete(`/api/echoes/${encodeURIComponent(echo.id)}`, token).then(() => setEchoes(current => current.filter(item => item.id !== echo.id))).catch(e => setError(e instanceof Error ? e.message : 'Could not remove this Echo.')); } },
    ]);
  }

  return <ScreenFrame><Header title={mode === 'map' ? 'Map' : 'Echoes'} subtitle={mode === 'map' ? 'Places and friends who share their location' : 'Leave a note for a friend to find nearby'} action={() => mode === 'map' ? void loadNearby() : void loadEchoes()} actionLabel="↻"/>
  <View style={styles.modeTabs} accessibilityRole="tablist">{(['map','echoes'] as const).map(item=><Pressable key={item} accessibilityRole="tab" accessibilityState={{selected:mode===item}} onPress={()=>setMode(item)} style={[styles.modeTab,mode===item&&styles.modeTabActive]}><Text style={[styles.modeTabText,mode===item&&styles.modeTabTextActive]}>{item==='map'?'Map':'Echoes'}</Text></Pressable>)}</View>
  <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
    {error ? <InlineError message={error} retry={() => mode === 'echoes' ? void loadEchoes() : selected ? void openPlace(selected) : void loadNearby()}/> : null}
    {status && mode === 'echoes' ? <Text style={styles.status}>{status}</Text> : null}
    {mode === 'echoes' ? <>
      <Surface contentStyle={styles.echoHero}><Text style={styles.echoSpark}>✦</Text><Text style={styles.searchHeading}>Leave a little magic behind</Text><Text style={styles.muted}>Notes are only visible to your Orbyte friends. They fade after 90 days.</Text><PrimaryButton title="＋  Leave an Echo" disabled={!token||!location||loading} onPress={()=>setEchoComposerOpen(true)}/>{!location ? <Text style={styles.muted}>Allow location while using Orbyte to find and place Echoes.</Text> : null}</Surface>
      <SectionTitle trailing={loading?'Finding…':`${echoes.length}`}>Around you</SectionTitle>
      {echoes.length ? <Surface contentStyle={{paddingVertical:3}}>{echoes.map(echo=><NativeRow key={echo.id} title={echo.mine||echo.found?echo.title:'A hidden Echo'} subtitle={`${echo.mine?'Your Echo':`From ${echo.author_name}`} · ${formatDistance(echo.distance_m/1000)} away`} avatarURL={echo.avatar_url} symbol="✦" onPress={()=>void openEcho(echo)} onLongPress={()=>echo.mine&&removeEcho(echo)} trailing={<Text style={styles.chevron}>›</Text>}/>)}</Surface> : <EmptyState title="Nothing nearby yet" detail="Leave a little note for a friend to discover, or check back when you visit somewhere new." symbol="✦"/>}
      <Surface contentStyle={styles.privacy}><Text style={styles.muted}>⌖  Echoes are shared with accepted Orbyte friends nearby. Hidden notes open when you get close. Long press your own Echo to remove it.</Text></Surface>
    </> : <>
    <Surface contentStyle={styles.searchCard}><Text style={styles.searchHeading}>Find something fun to do</Text><Text style={styles.muted}>Search for nearby restaurants, cafes, parks, and other places.</Text><View style={styles.searchRow}><TextInput value={query} onChangeText={setQuery} onSubmitEditing={() => void search()} returnKeyType="search" placeholder="Search nearby places" placeholderTextColor="#898991" style={styles.input}/><Pressable disabled={loading || query.trim().length < 2} onPress={() => void search()} style={styles.searchButton}><Text style={styles.searchButtonText}>{loading ? '…' : 'Search'}</Text></Pressable></View>{status ? <Text style={styles.status}>{status}</Text> : null}</Surface>
    {location ? <NativePlaceMap latitude={location.latitude} longitude={location.longitude} places={[...places, ...suggestions]} onSelect={place => void openPlace(place)}/> : null}
    {friends.length ? <><SectionTitle trailing={`${friends.length}`}>Friends sharing live location</SectionTitle><Surface contentStyle={{ paddingVertical: 2 }}>{friends.map(friend => <NativeRow key={friend.user_id} title={friend.display_name || friend.username} subtitle={`Updated ${relativeTime(friend.updated_at)}`} avatarURL={friend.avatar_url} symbol={(friend.display_name || friend.username || '?').slice(0,1).toUpperCase()}/>)}</Surface></> : null}
    {places.length ? <><SectionTitle>Search results · nearest first</SectionTitle><Surface contentStyle={{ paddingVertical: 2 }}>{places.map(place => <PlaceRow key={place.place_id} place={place} onPress={() => void openPlace(place)}/>)}</Surface></> : null}
    <SectionTitle trailing={loading ? 'Finding…' : location ? 'Nearby · nearest first' : undefined}>Community places</SectionTitle>
    {communityNearby.length ? <Surface contentStyle={{ paddingVertical: 2 }}>{communityNearby.map(place => <PlaceRow key={place.place_id} place={place} onPress={() => void openPlace(place)}/>)}</Surface> : <EmptyState title="No community places nearby yet" detail="There are no community suggested places near you yet. Search or suggest a place like a restaurant, cafe, or park." symbol="⌖"/>}
    </>}</ScrollView>
  <Modal visible={echoComposerOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={()=>setEchoComposerOpen(false)}><View style={styles.modal}><View style={styles.modalHeader}><Text style={styles.modalTitle}>Leave an Echo</Text><Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={()=>setEchoComposerOpen(false)} style={styles.close}><Text style={styles.closeText}>×</Text></Pressable></View><View style={styles.composer}><Text style={styles.muted}>A friend nearby will find this note when they visit this spot.</Text><TextInput value={echoTitle} onChangeText={setEchoTitle} maxLength={80} placeholder="A little note" placeholderTextColor="#898991" style={styles.input}/><TextInput value={echoContent} onChangeText={setEchoContent} maxLength={700} multiline placeholder="Write your note…" placeholderTextColor="#898991" style={styles.echoInput}/><PrimaryButton title={loading?'Leaving…':'Leave Echo here'} disabled={loading||!echoContent.trim()} onPress={()=>void leaveEcho()}/></View></View></Modal>
  <Modal visible={!!selectedEcho} animationType="fade" transparent onRequestClose={()=>setSelectedEcho(null)}><View style={styles.echoOverlay}><Surface style={styles.echoDetail} contentStyle={styles.echoDetailContent}><Pressable accessibilityRole="button" accessibilityLabel="Close Echo" onPress={()=>setSelectedEcho(null)} style={styles.echoDismiss}><Text style={styles.closeText}>×</Text></Pressable><Text style={styles.echoSpark}>✦</Text><Text style={styles.modalTitle}>{selectedEcho?.title}</Text><Text style={styles.echoBody}>{selectedEcho?.content}</Text><Text style={styles.muted}>From {selectedEcho?.author_name} · disappears after 90 days</Text></Surface></View></Modal>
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
function distance(lat1: number, lon1: number, lat2: number, lon2: number) { const r = (n: number) => n * Math.PI / 180; const a = Math.sin(r(lat2-lat1)/2)**2 + Math.cos(r(lat1))*Math.cos(r(lat2))*Math.sin(r(lon2-lon1)/2)**2; return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)); }
function formatDistance(km: number) { return km < 1 ? `${Math.max(50, Math.round(km * 1000 / 50) * 50)} m` : `${km.toFixed(1)} km`; }
function relativeTime(timestamp: number) { const mins = Math.max(0, Math.floor((Date.now()-timestamp)/60000)); return mins < 1 ? 'just now' : mins < 60 ? `${mins} min ago` : `${Math.floor(mins/60)} hr ago`; }
const styles = StyleSheet.create({ content: { paddingBottom: 120, gap: 4 }, modeTabs: { flexDirection: 'row', alignSelf: 'center', gap: 5, padding: 4, marginTop: 3, marginBottom: 4, borderRadius: 18, backgroundColor: '#222228' }, modeTab: { minWidth: 84, alignItems: 'center', paddingHorizontal: 17, paddingVertical: 8, borderRadius: 14 }, modeTabActive: { backgroundColor: '#5865f2' }, modeTabText: { color: '#a1a1ab', fontSize: 13, fontWeight: '700' }, modeTabTextActive: { color: '#fff' }, echoHero: { gap: 10, marginTop: 8 }, echoSpark: { color: '#9da6ff', fontSize: 26, fontWeight: '900' }, echoBody: { color: '#f4f4f7', fontSize: 16, lineHeight: 24, marginVertical: 9 }, privacy: { marginTop: 14, backgroundColor: '#1b1c22', borderLeftWidth: 2, borderLeftColor: '#777cff' }, composer: { flex: 1, gap: 14, padding: 18 }, echoInput: { minHeight: 160, padding: 13, borderRadius: 15, borderWidth: 1, borderColor: '#383941', backgroundColor: '#202025', color: '#fff', textAlignVertical: 'top' }, echoOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 22, backgroundColor: '#000a' }, echoDetail: { width: '100%', maxWidth: 480, backgroundColor: '#202129' }, echoDetailContent: { gap: 9, padding: 23, alignItems: 'flex-start' }, echoDismiss: { alignSelf: 'flex-end', width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: '#353640' }, searchCard: { gap: 8, marginTop: 8 }, searchHeading: { color: '#f6f6f8', fontSize: 18, fontWeight: '800' }, muted: { color: '#a1a1ab', fontSize: 13, lineHeight: 18 }, searchRow: { flexDirection: 'row', gap: 8, marginTop: 6 }, input: { flex: 1, minHeight: 48, borderRadius: 15, paddingHorizontal: 14, borderWidth: 1, borderColor: '#3a3a42', backgroundColor: '#202025', color: '#fff' }, searchButton: { minWidth: 76, paddingHorizontal: 14, borderRadius: 15, backgroundColor: '#5865f2', alignItems: 'center', justifyContent: 'center' }, searchButtonText: { color: '#fff', fontWeight: '700' }, status: { color: '#9ae1b2', fontSize: 13, marginTop: 4 }, chevron: { color: '#898994', fontSize: 24, marginHorizontal: 12 }, modal: { flex: 1, paddingTop: 12, backgroundColor: '#151519' }, modalHeader: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18 }, modalTitle: { flex: 1, color: '#fff', fontSize: 18, fontWeight: '800', marginRight: 12 }, close: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#29292f', alignItems: 'center', justifyContent: 'center' }, closeText: { color: '#fff', fontSize: 25, lineHeight: 28 }, modalContent: { padding: 18, paddingBottom: 44, gap: 12 }, heroPhoto: { width: '100%', height: 210, borderRadius: 20, backgroundColor: '#27272d' }, address: { color: '#f4f4f6', fontSize: 15, lineHeight: 22 }, actions: { gap: 8, marginVertical: 6 }, photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, photo: { width: '31%', aspectRatio: 1, borderRadius: 12, backgroundColor: '#27272d' } });
