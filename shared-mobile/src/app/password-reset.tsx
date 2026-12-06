import { mobileTheme } from '../components/AppChrome';
import { useState } from 'react';
import { router } from 'expo-router';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { GlassSurface } from '../components/GlassSurface';
import { api } from '../core/api/client';
import { authStyles as s } from './login';

type Challenge = { challenge_id: string; prompt?: string; choices: { value: string; accessibility_label?: string }[] };

export default function PasswordResetRoute() {
  const [email, setEmail] = useState(''); const [code, setCode] = useState(''); const [password, setPassword] = useState('');
  const [challenge, setChallenge] = useState<Challenge | null>(null); const [busy, setBusy] = useState(false); const [message, setMessage] = useState(''); const [error, setError] = useState('');
  async function start() {
    if (busy || !email.trim()) return; setBusy(true); setError(''); setMessage('');
    try { setChallenge(await api.get<Challenge>('/api/captcha/challenge?action=password_reset')); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load verification.'); }
    finally { setBusy(false); }
  }
  async function sendReset(choice: string) {
    if (!challenge || busy) return; setBusy(true); setError('');
    try {
      const verified = await api.post<{ token: string }>('/api/captcha/verify', { challenge_id: challenge.challenge_id, choice });
      await api.post('/api/auth/password-reset/request', { email: email.trim(), captcha_token: verified.token });
      setChallenge(null); setMessage('If an account matches that email, a six-digit reset code has been sent. Check your inbox.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not request a reset code.'); setChallenge(null); }
    finally { setBusy(false); }
  }
  async function confirm() {
    if (busy || !email.trim() || !code.trim() || !password) return; setBusy(true); setError('');
    try { await api.post('/api/auth/password-reset/confirm', { email: email.trim(), code: code.trim(), password }); setMessage('Password changed. You can sign in with your new password.'); setCode(''); setPassword(''); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not reset password.'); }
    finally { setBusy(false); }
  }
  return <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.scroll}>
    <View style={s.hero}><Text style={s.brand}>Orbyte</Text><Text style={s.heroTitle}>Reset your password</Text><Text style={s.heroSub}>We’ll send a short-lived code to your account email.</Text></View>
    <GlassSurface style={s.card} contentStyle={s.cardContent} fallbackColor={mobileTheme.background}><Text style={s.cardTitle}>Account recovery</Text><TextInput style={s.input} placeholder="Account email" placeholderTextColor={mobileTheme.muted} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address"/>
      {!challenge ? <Pressable accessibilityRole="button" style={[s.button, (!email.trim() || busy) && s.disabled]} disabled={!email.trim() || busy} onPress={() => void start()}><Text style={s.buttonText}>{busy ? 'Loading…' : 'Send reset code'}</Text></Pressable> : <><Text style={s.cardSub}>{challenge.prompt || 'Choose the matching symbol to request a reset code.'}</Text><View style={styles.choices}>{challenge.choices.map(item => <Pressable key={item.value} accessibilityRole="button" accessibilityLabel={item.accessibility_label || item.value} disabled={busy} onPress={() => void sendReset(item.value)} style={styles.choice}><Text style={styles.emoji}>{item.value}</Text></Pressable>)}</View></>}
      {message ? <Text style={styles.message}>{message}</Text> : null}
      <TextInput style={s.input} placeholder="Six-digit email code" placeholderTextColor={mobileTheme.muted} value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6}/><TextInput style={s.input} placeholder="New password" placeholderTextColor={mobileTheme.muted} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password"/>
      <Pressable accessibilityRole="button" style={[s.button, (!code || !password || busy) && s.disabled]} disabled={!code || !password || busy} onPress={() => void confirm()}><Text style={s.buttonText}>{busy ? 'Updating…' : 'Change password'}</Text></Pressable>
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    </GlassSurface><View style={s.links}><Text onPress={() => router.replace('/login')} style={s.link}>Back to sign in</Text></View>
  </ScrollView></KeyboardAvoidingView>;
}

const styles = StyleSheet.create({ choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 }, choice: { flexGrow: 1, flexBasis: '28%', minHeight: 56, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2a2a31' }, emoji: { color: '#fff', fontSize: 26 }, message: { color: '#91dca8', lineHeight: 19, marginTop: 12 } });
