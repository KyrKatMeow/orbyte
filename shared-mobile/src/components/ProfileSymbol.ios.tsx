import { Host, Image as NativeSymbol } from '@expo/ui/swift-ui';
import { StyleSheet } from 'react-native';

export default function ProfileSymbol({ name, tint }: { name: string; tint: string }) {
  return <Host style={styles.host}><NativeSymbol systemName={name as never} size={21} color={tint} /></Host>;
}

const styles = StyleSheet.create({ host: { width: 28, height: 28 } });
