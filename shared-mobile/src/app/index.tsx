import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../core/state/app-context';

export default function IndexRoute() {
  const { ready, token } = useApp();
  const params = useLocalSearchParams<Record<string, string | string[]>>();
  const routed = useRef(false);
  useEffect(() => {
    if (!ready || !token || routed.current) return;
    const value = (...keys: string[]) => keys.map(key => params[key]).find(item => typeof item === 'string') as string | undefined;
    const dm = value('open_dm', 'dm_id', 'dm');
    const channel = value('channel_id', 'channel');
    const server = value('server_id', 'server');
    const post = value('open_post', 'post_id', 'post');
    const wrapped = value('wrapped');
    const addFriend = value('add_friend');
    if (dm) router.replace({ pathname: '/conversation/[kind]/[id]', params: { kind: 'dm', id: dm } });
    else if (channel) router.replace({ pathname: '/conversation/[kind]/[id]', params: { kind: 'channel', id: channel, ...(server ? { serverId: server } : {}) } });
    else if (post) router.replace('/(main)/feed');
    else if (wrapped) router.replace('/wrapped');
    else if (addFriend) router.replace({ pathname: '/(main)/friends', params: { add_friend: addFriend } });
    else router.replace('/(main)/servers');
    routed.current = true;
  }, [params, ready, token]);
  if (!ready) return <View style={styles.loading}><ActivityIndicator color="#8790ff" size="large"/><Text style={styles.text}>Opening Orbyte…</Text></View>;
  if (!token) return <Redirect href="/login" />;
  return <View style={styles.loading}><ActivityIndicator color="#8790ff" size="large"/><Text style={styles.text}>Opening Orbyte…</Text></View>;
}

const styles = StyleSheet.create({ loading: { flex: 1, backgroundColor: '#111116', alignItems: 'center', justifyContent: 'center', gap: 14 }, text: { color: '#a0a0aa' } });
