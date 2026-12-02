import { Link, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GlassSurface } from '../components/GlassSurface';
import { useApp } from '../core/state/app-context';

export default function LoginRoute() {
  const { beginAuth, error, clearError } = useApp();
  const [identity, setIdentity] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { router.prefetch('/signup'); }, []);
  async function submit() {
    if (busy || !identity.trim() || !password) return;
    setBusy(true); clearError();
    try { await beginAuth({ mode: 'login', identity: identity.trim(), password }); router.push('/captcha'); }
    catch {} finally { setBusy(false); }
  }
  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <StatusBar style="light" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.scroll}>
        <View style={s.hero}>
          <Text style={s.brand}>Orbyte</Text><Text style={s.heroTitle}>Sign in</Text>
          <Text style={s.heroSub}>Open your conversations, friends, and communities.</Text>
        </View>
        <GlassSurface style={s.segment} contentStyle={s.segmentContent} fallbackColor="#232325" glassColorScheme="dark" interactive>
          <View style={[s.segmentChoice, s.segmentSelected]}><Text style={s.segmentSelectedText}>Sign in</Text></View>
          <Link href="/signup" asChild><Pressable style={s.segmentChoice}><Text style={s.segmentText}>Create Account</Text></Pressable></Link>
        </GlassSurface>
        <GlassSurface style={s.card} contentStyle={s.cardContent} fallbackColor="#19191b" glassColorScheme="dark">
          <Text style={s.cardTitle}>Your account</Text><Text style={s.cardSub}>Enter your username or verified email.</Text>
          <TextInput style={s.input} placeholder="Username or email" placeholderTextColor="#85858d" value={identity} onChangeText={setIdentity} autoCapitalize="none" autoComplete="username" returnKeyType="next"/>
          <View style={s.passwordField}><TextInput style={s.passwordInput} placeholder="Password" placeholderTextColor="#aaaab2" value={password} onChangeText={setPassword} secureTextEntry={!showPassword} autoComplete="current-password" onSubmitEditing={submit}/><Pressable accessibilityRole="button" accessibilityLabel={showPassword ? 'Hide password' : 'Show password'} onPress={() => setShowPassword(value => !value)} hitSlop={10}><Text style={s.eye}>{showPassword ? '◉' : '◎'}</Text></Pressable></View>
          {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
          <Pressable accessibilityRole="button" style={[s.button, (!identity.trim() || !password || busy) && s.disabled]} disabled={!identity.trim() || !password || busy} onPress={submit}><Text style={s.buttonText}>{busy ? 'Preparing verification…' : 'Continue'}</Text></Pressable>
        </GlassSurface>
        <View style={s.links}><Link href="/password-reset" style={s.link}>Forgot password?</Link></View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#141415' }, scroll: { flexGrow: 1, justifyContent: 'center', gap: 16, paddingHorizontal: 24, paddingTop: 24, paddingBottom: 36, width: '100%', maxWidth: 520, alignSelf: 'center' },
  hero: { gap: 7, paddingVertical: 8 }, brand: { color: '#a1a1a6', fontSize: 14, fontWeight: '600' }, heroTitle: { color: '#ededed', fontSize: 32, fontWeight: '600' }, heroSub: { color: '#a1a1a6', fontSize: 14, lineHeight: 20, maxWidth: 360 },
  segment: { borderRadius: 12, borderWidth: 1, borderColor: '#ffffff14' }, segmentContent: { flexDirection: 'row', padding: 4, backgroundColor: '#19191b' }, segmentChoice: { flex: 1, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 8 }, segmentSelected: { backgroundColor: '#303034' }, segmentText: { color: '#a1a1a6', fontWeight: '500' }, segmentSelectedText: { color: '#ededed', fontWeight: '600' },
  card: { borderRadius: 16, borderWidth: 1, borderColor: '#ffffff14' }, cardContent: { padding: 20, backgroundColor: '#19191b' }, cardTitle: { color: '#ededed', fontWeight: '600', fontSize: 18 }, cardSub: { color: '#a1a1a6', marginTop: 5, marginBottom: 8, fontSize: 14 }, input: { height: 48, borderRadius: 9, paddingHorizontal: 14, borderWidth: 1, borderColor: '#3a3a3e', backgroundColor: '#232325', color: '#ededed', marginTop: 10, fontSize: 15 }, passwordField: { height: 48, borderRadius: 9, paddingHorizontal: 14, borderWidth: 1, borderColor: '#3a3a3e', backgroundColor: '#232325', flexDirection: 'row', alignItems: 'center', marginTop: 10 }, passwordInput: { flex: 1, height: '100%', color: '#ededed', fontSize: 15 }, eye: { color: '#a1a1a6', fontSize: 18, paddingLeft: 8 },
  button: { minHeight: 48, borderRadius: 9, backgroundColor: '#5865f2', alignItems: 'center', justifyContent: 'center', marginTop: 14, paddingHorizontal: 20 }, disabled: { opacity: 0.45 }, buttonText: { color: '#fff', fontWeight: '600', fontSize: 15 }, error: { color: '#f08c90', marginTop: 12, padding: 12, backgroundColor: '#e5484d14', borderRadius: 9 }, links: { alignItems: 'flex-start', paddingHorizontal: 2 }, link: { color: '#aeb4ff', fontWeight: '500' },
});

export const authStyles = s;
