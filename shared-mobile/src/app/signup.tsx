import { mobileTheme } from '../components/AppChrome';
import { Link, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GlassSurface } from '../components/GlassSurface';
import { useApp } from '../core/state/app-context';
import { betaBuild } from '../core/auth/beta-build';
import { authStyles as s } from './login';

export default function SignupRoute() {
  const { beginAuth, error, clearError } = useApp();
  const [username, setUsername] = useState(''); const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState('');
  const [birthDate, setBirthDate] = useState(''); const [accepted, setAccepted] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => { router.prefetch('/login'); }, []);
  const validUsername = /^[A-Za-z0-9_.-]{2,24}$/.test(username.trim());
  async function submit() {
    if (busy || !validUsername || password.length < 8 || password.length > 128 || password !== confirm || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || !accepted) return;
    setBusy(true); clearError();
    try { await beginAuth({ mode: 'signup', identity: username.trim(), username: username.trim(), displayName: displayName.trim() || username.trim(), password, birthDate }); router.push('/captcha'); }
    catch {} finally { setBusy(false); }
  }
  return <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}><StatusBar style="light"/><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.scroll}>
    <View style={s.hero}><Text style={s.brand}>Orbyte</Text><Text style={s.heroTitle}>Join Orbyte</Text><Text style={s.heroSub}>Create an account to find your conversations and communities.</Text></View>
    <GlassSurface style={s.segment} contentStyle={s.segmentContent} fallbackColor={mobileTheme.surface} glassColorScheme="dark" interactive><Link href="/login" asChild><Pressable style={s.segmentChoice}><Text style={s.segmentText}>Sign in</Text></Pressable></Link><View style={[s.segmentChoice, s.segmentSelected]}><Text style={s.segmentSelectedText}>Create account</Text></View></GlassSurface>
    <GlassSurface style={s.card} contentStyle={s.cardContent} fallbackColor={mobileTheme.background} glassColorScheme="dark">
      <Text style={s.cardTitle}>Account details</Text><Text style={s.cardSub}>Choose a username and password.</Text>
      <TextInput style={s.input} placeholder="Username" placeholderTextColor={mobileTheme.secondary} value={username} onChangeText={setUsername} autoCapitalize="none" autoComplete="username"/>
      {username.length > 0 && !validUsername ? <Text style={x.validation}>Use 2–24 letters, numbers, underscores, dots, or hyphens.</Text> : null}
      <TextInput style={s.input} placeholder="Display name" placeholderTextColor={mobileTheme.secondary} value={displayName} onChangeText={setDisplayName} autoComplete="name"/>
      <TextInput style={s.input} placeholder="Password" placeholderTextColor={mobileTheme.secondary} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password"/>
      <TextInput style={s.input} placeholder="Confirm password" placeholderTextColor={mobileTheme.secondary} value={confirm} onChangeText={setConfirm} secureTextEntry autoComplete="new-password"/>
      {confirm.length > 0 && password !== confirm ? <Text style={x.validation}>Passwords do not match.</Text> : null}
      <View style={x.birthdayRow}><Text style={x.birthdayTitle}>Birthday</Text><TextInput style={x.birthdayInput} placeholder="YYYY-MM-DD" placeholderTextColor="#77777f" value={birthDate} onChangeText={setBirthDate} keyboardType="numbers-and-punctuation" accessibilityLabel="Birthday, year month day"/></View>
      <View style={x.termsRow}><Text style={x.termsText}>I accept the Terms of Service and Community Guidelines</Text><Switch value={accepted} onValueChange={setAccepted} trackColor={{ false: '#b8b8ba', true: '#6572ef' }} thumbColor="#fff" accessibilityLabel="Accept Terms of Service and Community Guidelines"/></View>
      <Pressable style={x.termsLink} onPress={() => Linking.openURL(`${betaBuild ? 'https://beta.orbyte.fun' : 'https://orbyte.fun'}/terms`)}><Text style={x.inlineLink}>Read the Terms and Community Guidelines</Text></Pressable>
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      <Pressable accessibilityRole="button" style={[s.button, (!validUsername || password.length < 8 || password.length > 128 || password !== confirm || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || !accepted || busy) && s.disabled]} disabled={!validUsername || password.length < 8 || password.length > 128 || password !== confirm || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || !accepted || busy} onPress={submit}><Text style={s.buttonText}>{busy ? 'Preparing verification…' : 'Create Account'}</Text></Pressable>
    </GlassSurface>
  </ScrollView></KeyboardAvoidingView>;
}

const x = StyleSheet.create({ validation: { color: '#f08c90', marginTop: 8, fontSize: 12 }, birthdayRow: { minHeight: 48, marginTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, birthdayTitle: { color: mobileTheme.text, fontSize: 15 }, birthdayInput: { minWidth: 138, height: 42, borderRadius: 9, paddingHorizontal: 14, backgroundColor: mobileTheme.surface, color: mobileTheme.text, textAlign: 'center' }, termsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }, termsText: { color: mobileTheme.text, flex: 1, lineHeight: 20, fontSize: 14 }, termsLink: { paddingVertical: 10, paddingHorizontal: 2 }, inlineLink: { color: mobileTheme.accent, fontSize: 14, lineHeight: 20 } });
