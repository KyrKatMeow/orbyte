import { mobileTheme } from '../components/AppChrome';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../core/state/app-context';

export default function IndexRoute() {
  const { ready, token, bootstrap } = useApp();
  const params = useLocalSearchParams<Record<string, string | string[]>>();
  const routed = useRef(false);
  const destination = resolveDestination(params, bootstrap);
  useEffect(() => {
    if (!ready || !token || routed.current) return;
    router.replace(destination as never);
    routed.current = true;
  }, [destination, ready, token]);
  if (!ready) return <View style={styles.loading}><ActivityIndicator color="#8790ff" size="large"/><Text style={styles.text}>Opening Orbyte…</Text></View>;
  if (!token) return <Redirect href={{ pathname: '/login', params: { returnTo: destination } }} />;
  return <View style={styles.loading}><ActivityIndicator color="#8790ff" size="large"/><Text style={styles.text}>Opening Orbyte…</Text></View>;
}

function resolveDestination(params: Record<string, string | string[]>, bootstrap: ReturnType<typeof useApp>['bootstrap']): string {
  const value = (...keys: string[]) => keys.map(key => params[key]).find(item => typeof item === 'string') as string | undefined;
  const dm = value('open_dm', 'dm_id', 'dm');
  const channelID = value('channel_id', 'channel');
  const post = value('open_post', 'post_id', 'post');
  const wrapped = value('wrapped');
  const addFriend = value('add_friend');
  const tab = value('tab');
  if (dm) {
    const conversation = bootstrap?.dms.find(item => item.id === dm);
    const title = conversation?.display_name || conversation?.username || 'Direct Message';
    return `/conversation/dm/${encodeURIComponent(dm)}?title=${encodeURIComponent(title)}`;
  }
  if (channelID) {
    const channel = bootstrap?.channels.find(item => item.id === channelID);
    const title = channel?.name || 'Channel';
    const server = channel?.server_id ? `&serverId=${encodeURIComponent(channel.server_id)}` : '';
    return `/conversation/channel/${encodeURIComponent(channelID)}?title=${encodeURIComponent(title)}${server}`;
  }
  if (post) return `/(main)/feed?open_post=${encodeURIComponent(post)}`;
  if (wrapped || tab === 'wrapped') return '/wrapped';
  if (value('compose')) return '/new-message';
  if (addFriend) return `/(main)/friends?add_friend=${encodeURIComponent(addFriend)}`;
  if (tab === 'messages') return '/(main)/dms';
  if (tab === 'map' || tab === 'friends' || tab === 'feed' || tab === 'profile') return `/(main)/${tab}`;
  // Keep old invite and notification links useful when they identify a channel
  // before the full account bootstrap has finished.
  const serverID = value('server_id', 'server');
  if (serverID && bootstrap?.servers.some(server => server.id === serverID)) return '/(main)/servers';
  return '/(main)/servers';
}

const styles = StyleSheet.create({ loading: { flex: 1, backgroundColor: mobileTheme.background, alignItems: 'center', justifyContent: 'center', gap: 14 }, text: { color: mobileTheme.muted } });
