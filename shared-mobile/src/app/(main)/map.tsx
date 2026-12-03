import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { api } from '../../core/api/client';
import { useApp } from '../../core/state/app-context';
import { EmptyState, Header, InlineError, NativeRow, PrimaryButton, ScreenFrame, SectionTitle, Surface } from '../../components/AppChrome';
import { showOperationNotice } from '../../core/ui/operation-activity';
import { NativePlaceMap } from '../../components/NativePlaceMap';
import { OrbyteImage } from '../../components/OrbyteImage';

type Place = { place_id: string; name: string; address?: string; lat: number; lng: number; type?: string; category?: string; image_url?: string; distance_km?: number; suggested_count?: number; friends_visited?: number; photo_url?: string };
type Photo = { id: string; photo_url: string; display_name?: string; created_at: number };
type FriendLocation = { user_id: string; username: string; display_name?: string; avatar_url?: string; lat: number; lng: number; updated_at: number; expires_at: number };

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

  return <ScreenFrame><Header title="Map" subtitle="Places and friends who share their location" action={() => void loadNearby()} actionLabel="↻"/><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
    {error ? <InlineError message={error} retry={() => selected ? void openPlace(selected) : void loadNearby()}/> : null}
    <Surface contentStyle={styles.searchCard}><Text style={styles.searchHeading}>Find something fun to do</Text><Text style={styles.muted}>Search for nearby restaurants, cafes, parks, and other places.</Text><View style={styles.searchRow}><TextInput value={query} onChangeText={setQuery} onSubmitEditing={() => void search()} returnKeyType="search" placeholder="Search nearby places" placeholderTextColor="#898991" style={styles.input}/><Pressable disabled={loading || query.trim().length < 2} onPress={() => void search()} style={styles.searchButton}><Text style={styles.searchButtonText}>{loading ? '…' : 'Search'}</Text></Pressable></View>{status ? <Text style={styles.status}>{status}</Text> : null}</Surface>
    {location ? <NativePlaceMap latitude={location.latitude} longitude={location.longitude} places={[...places, ...suggestions]} onSelect={place => void openPlace(place)}/> : null}
    {friends.length ? <><SectionTitle trailing={`${friends.length}`}>Friends sharing live location</SectionTitle><Surface contentStyle={{ paddingVertical: 2 }}>{friends.map(friend => <NativeRow key={friend.user_id} title={friend.display_name || friend.username} subtitle={`Updated ${relativeTime(friend.updated_at)}`} avatarURL={friend.avatar_url} symbol={(friend.display_name || friend.username || '?').slice(0,1).toUpperCase()}/>)}</Surface></> : null}
    {places.length ? <><SectionTitle>Search results · nearest first</SectionTitle><Surface contentStyle={{ paddingVertical: 2 }}>{places.map(place => <PlaceRow key={place.place_id} place={place} onPress={() => void openPlace(place)}/>)}</Surface></> : null}
    <SectionTitle trailing={loading ? 'Finding…' : location ? 'Nearby · nearest first' : undefined}>Community places</SectionTitle>
    {communityNearby.length ? <Surface contentStyle={{ paddingVertical: 2 }}>{communityNearby.map(place => <PlaceRow key={place.place_id} place={place} onPress={() => void openPlace(place)}/>)}</Surface> : <EmptyState title="No community places nearby yet" detail="There are no community suggested places near you yet. Search or suggest a place like a restaurant, cafe, or park." symbol="⌖"/>}
  </ScrollView>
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
const styles = StyleSheet.create({ content: { paddingBottom: 120, gap: 4 }, searchCard: { gap: 8, marginTop: 8 }, searchHeading: { color: '#f6f6f8', fontSize: 18, fontWeight: '800' }, muted: { color: '#a1a1ab', fontSize: 13, lineHeight: 18 }, searchRow: { flexDirection: 'row', gap: 8, marginTop: 6 }, input: { flex: 1, minHeight: 48, borderRadius: 15, paddingHorizontal: 14, borderWidth: 1, borderColor: '#3a3a42', backgroundColor: '#202025', color: '#fff' }, searchButton: { minWidth: 76, paddingHorizontal: 14, borderRadius: 15, backgroundColor: '#5865f2', alignItems: 'center', justifyContent: 'center' }, searchButtonText: { color: '#fff', fontWeight: '700' }, status: { color: '#9ae1b2', fontSize: 13, marginTop: 4 }, chevron: { color: '#898994', fontSize: 24, marginHorizontal: 12 }, modal: { flex: 1, paddingTop: 12, backgroundColor: '#151519' }, modalHeader: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18 }, modalTitle: { flex: 1, color: '#fff', fontSize: 18, fontWeight: '800', marginRight: 12 }, close: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#29292f', alignItems: 'center', justifyContent: 'center' }, closeText: { color: '#fff', fontSize: 25, lineHeight: 28 }, modalContent: { padding: 18, paddingBottom: 44, gap: 12 }, heroPhoto: { width: '100%', height: 210, borderRadius: 20, backgroundColor: '#27272d' }, address: { color: '#f4f4f6', fontSize: 15, lineHeight: 22 }, actions: { gap: 8, marginVertical: 6 }, photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, photo: { width: '31%', aspectRatio: 1, borderRadius: 12, backgroundColor: '#27272d' } });
