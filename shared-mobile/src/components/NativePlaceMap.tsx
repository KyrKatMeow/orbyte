import { AppleMaps, GoogleMaps } from 'expo-maps';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { mobileTheme } from './AppChrome';

type MapPlace = { place_id: string; name: string; lat: number; lng: number };
type MapFriend = { user_id: string; username: string; display_name?: string; lat: number; lng: number };

export function NativePlaceMap({ latitude, longitude, places, friends = [], onSelect, onSelectFriend }: {
  latitude: number;
  longitude: number;
  places: MapPlace[];
  friends?: MapFriend[];
  onSelect: (place: MapPlace) => void;
  onSelectFriend?: (friend: MapFriend) => void;
}) {
  const visible = places.filter(place => Number.isFinite(place.lat) && Number.isFinite(place.lng));
  const placeMarkers = visible.map(place => ({
    id: place.place_id,
    coordinates: { latitude: place.lat, longitude: place.lng },
    title: place.name,
    tintColor: mobileTheme.accent,
  }));
  const friendMarkers = friends.filter(friend => Number.isFinite(friend.lat) && Number.isFinite(friend.lng)).map(friend => ({
    id: `friend:${friend.user_id}`,
    coordinates: { latitude: friend.lat, longitude: friend.lng },
    title: friend.display_name || friend.username,
    tintColor: '#43c986',
  }));
  const select = (id?: string) => {
    if (id?.startsWith('friend:')) {
      const friend = friends.find(item => item.user_id === id.slice('friend:'.length));
      if (friend) onSelectFriend?.(friend);
      return;
    }
    const place = visible.find(item => item.place_id === id);
    if (place) onSelect(place);
  };
  const markers = [...placeMarkers, ...friendMarkers];
  if (Platform.OS === 'ios') {
    return <AppleMaps.View
      style={styles.map}
      cameraPosition={{ coordinates: { latitude, longitude }, zoom: 13 }}
      markers={markers}
      onMarkerClick={event => select(event.id)}
      uiSettings={{ compassEnabled: true, myLocationButtonEnabled: true }}
    />;
  }
  if (Platform.OS === 'android' && process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY) {
    return <GoogleMaps.View
      style={styles.map}
      cameraPosition={{ coordinates: { latitude, longitude }, zoom: 13 }}
      markers={markers}
      onMarkerClick={event => select(event.id)}
      uiSettings={{ compassEnabled: true, myLocationButtonEnabled: true }}
    />;
  }
  return <View style={styles.unavailable}><Text style={styles.unavailableText}>Nearby places appear below</Text></View>;
}

const styles = StyleSheet.create({
  map: { height: 310, width: '100%', borderRadius: 22, overflow: 'hidden' },
  unavailable: { height: 100, borderRadius: 22, backgroundColor: mobileTheme.surface, alignItems: 'center', justifyContent: 'center' },
  unavailableText: { color: mobileTheme.muted, fontSize: 13 },
});
