import { StyleSheet, View } from 'react-native';
import { mobileTheme } from './AppChrome';

type MapPlace = { place_id: string; name: string; lat: number; lng: number };

export function NativePlaceMap({ latitude, longitude }: {
  latitude: number;
  longitude: number;
  places: MapPlace[];
  onSelect: (place: MapPlace) => void;
}) {
  const span = 0.025;
  const bounds = `${longitude - span}%2C${latitude - span}%2C${longitude + span}%2C${latitude + span}`;
  const source = `https://www.openstreetmap.org/export/embed.html?bbox=${bounds}&layer=mapnik&marker=${latitude}%2C${longitude}`;
  return (
    <View style={styles.frame}>
      <iframe title="Map of nearby places" src={source} style={styles.map as never} loading="lazy" referrerPolicy="no-referrer" />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { height: 310, width: '100%', borderRadius: 22, overflow: 'hidden', backgroundColor: mobileTheme.surface },
  map: { display: 'flex', height: '100%', width: '100%', borderWidth: 0 },
});
