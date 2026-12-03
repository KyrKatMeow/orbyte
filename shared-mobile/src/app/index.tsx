import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../core/state/app-context';

export default function IndexRoute() {
  const { ready, token } = useApp();
  if (!ready) return <View style={styles.loading}><ActivityIndicator color="#8790ff" size="large"/><Text style={styles.text}>Opening Orbyte…</Text></View>;
  return <Redirect href={token ? '/(main)/servers' : '/login'} />;
}

const styles = StyleSheet.create({ loading: { flex: 1, backgroundColor: '#111116', alignItems: 'center', justifyContent: 'center', gap: 14 }, text: { color: '#a0a0aa' } });
