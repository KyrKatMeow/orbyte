import { AppleMaps, GoogleMaps } from 'expo-maps';
import { Platform, StyleSheet, Text, View } from 'react-native';

type MapPlace = { place_id: string; name: string; lat: number; lng: number };

export function NativePlaceMap({ latitude, longitude, places, onSelect }: {
  latitude: number;
  longitude: number;
  places: MapPlace[];
  onSelect: (place: MapPlace) => void;
}) {
  const visible = places.filter(place => Number.isFinite(place.lat) && Number.isFinite(place.lng));
  const markers = visible.map(place => ({
    id: place.place_id,
    coordinates: { latitude: place.lat, longitude: place.lng },
    title: place.name,
    tintColor: '#5865f2',
  }));
  const select = (id?: string) => {
    const place = visible.find(item => item.place_id === id);
    if (place) onSelect(place);
  };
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
  map: { height: 230, width: '100%', borderRadius: 22, overflow: 'hidden' },
  unavailable: { height: 100, borderRadius: 22, backgroundColor: '#202025', alignItems: 'center', justifyContent: 'center' },
  unavailableText: { color: '#a1a1ab', fontSize: 13 },
});
