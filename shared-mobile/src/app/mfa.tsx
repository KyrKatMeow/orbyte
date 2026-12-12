import { mobileTheme } from '../components/AppChrome';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { GlassSurface } from '../components/GlassSurface';
import { useApp } from '../core/state/app-context';
import { authStyles as s } from './login';
import { safeReturnTo } from '../core/navigation/deep-links';

export default function MfaRoute() {
  const { mfa, token, verifyMfa, cancelAuth, error, clearError } = useApp();
  const { returnTo: rawReturnTo } = useLocalSearchParams<{ returnTo?: string | string[] }>();
  const returnTo = safeReturnTo(rawReturnTo);
  const [code, setCode] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { if (token) router.replace((returnTo || '/(main)/servers') as never); else if (!mfa) router.replace('/login'); }, [token, mfa, returnTo]);
  async function submit() { if (!code.trim() || busy) return; setBusy(true); clearError(); await verifyMfa(code.trim()); setBusy(false); }
  return <ScrollView style={{ backgroundColor: mobileTheme.background }} keyboardShouldPersistTaps="handled" contentContainerStyle={s.scroll}>
    <View style={s.hero}><Text style={s.brand}>Orbyte</Text><Text style={s.heroTitle}>Verify your sign in</Text><Text style={s.heroSub}>Enter the code sent to your account.</Text></View>
    <GlassSurface style={s.card} contentStyle={s.cardContent} fallbackColor={mobileTheme.background}>
      <Text style={s.cardTitle}>Check {mfa?.masked_email || 'your email'}</Text><Text style={s.cardSub}>Enter the email verification code or a backup code.</Text>
      <TextInput style={s.input} placeholder="Verification or backup code" placeholderTextColor={mobileTheme.muted} value={code} onChangeText={setCode} autoComplete="one-time-code" autoCapitalize="characters" onSubmitEditing={submit}/>
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      <Pressable style={[s.button, (!code.trim() || busy) && s.disabled]} disabled={!code.trim() || busy} onPress={submit}><Text style={s.buttonText}>{busy ? 'Verifying…' : 'Verify'}</Text></Pressable>
      <Pressable style={x.cancel} onPress={() => { cancelAuth(); router.replace('/login'); }}><Text style={s.link}>Cancel sign in</Text></Pressable>
    </GlassSurface>
  </ScrollView>;
}

const x = StyleSheet.create({ cancel: { alignItems: 'center', paddingTop: 18 } });
