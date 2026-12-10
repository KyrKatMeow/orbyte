import { mobileTheme } from '../components/AppChrome';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GlassSurface } from '../components/GlassSurface';
import { useApp } from '../core/state/app-context';
import { authStyles as s } from './login';
import { safeReturnTo } from '../core/navigation/deep-links';

export default function CaptchaRoute() {
  const { captcha, pendingAuth, answerCaptcha, refreshCaptcha, cancelAuth, token, mfa, error, clearError } = useApp();
  const { returnTo: rawReturnTo } = useLocalSearchParams<{ returnTo?: string | string[] }>();
  const returnTo = safeReturnTo(rawReturnTo);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (token) router.replace((returnTo || '/(main)/servers') as never); else if (mfa) router.replace({ pathname: '/mfa', ...(returnTo ? { params: { returnTo } } : {}) }); else if (!pendingAuth) router.replace('/login'); }, [token, mfa, pendingAuth, returnTo]);
  async function answer(value: string) { if (busy) return; setBusy(true); clearError(); await answerCaptcha(value); setBusy(false); }
  return <ScrollView style={{ backgroundColor: mobileTheme.background }} contentContainerStyle={s.scroll}>
    <View style={s.hero}><Text style={s.brand}>Orbyte</Text><Text style={s.heroTitle}>One quick check</Text><Text style={s.heroSub}>Confirm you’re human to continue.</Text></View>
    <GlassSurface style={s.card} contentStyle={s.cardContent} fallbackColor={mobileTheme.background}>
      <Text style={s.cardTitle}>Confirm you’re human</Text><Text style={s.cardSub}>{captcha?.prompt || 'Choose the matching symbol.'}</Text>
      {captcha ? <View style={x.choices}>{captcha.choices.map((choice) => <Pressable key={choice.value} accessibilityRole="button" accessibilityLabel={choice.accessibility_label || choice.value} disabled={busy} onPress={() => answer(choice.value)} style={x.choice}><Text style={x.emoji}>{choice.value}</Text></Pressable>)}</View> : <ActivityIndicator color="#8991ff" style={{ marginTop: 20 }}/>}
      {busy ? <ActivityIndicator color="#8991ff" style={{ marginTop: 18 }}/> : null}
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      <Pressable disabled={busy} style={x.retry} onPress={() => { setBusy(true); void refreshCaptcha().finally(() => setBusy(false)); }}><Text style={s.link}>{captcha ? 'Get a new check' : 'Retry loading check'}</Text></Pressable>
      <Pressable style={x.retry} onPress={() => { cancelAuth(); router.replace('/login'); }}><Text style={s.link}>Cancel sign in</Text></Pressable>
    </GlassSurface>
  </ScrollView>;
}

const x = StyleSheet.create({ choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 18 }, choice: { flexGrow: 1, flexBasis: '27%', minHeight: 76, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: mobileTheme.raised }, emoji: { fontSize: 29 }, retry: { alignItems: 'center', paddingTop: 18 } });
