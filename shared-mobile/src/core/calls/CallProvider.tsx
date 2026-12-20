import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { api } from '../api/client';
import { useApp } from '../state/app-context';
import { getRTC, requestCallMedia } from './rtc';
import { getStartMuted } from './preferences';

type Participant = { user_id: string; display_name: string; avatar_url?: string | null; muted?: boolean };
type Incoming = { id: string; room_id: string; display_name: string; avatar_url?: string | null };
type Phase = 'idle' | 'ringing' | 'connecting' | 'connected' | 'reconnecting' | 'failed';
type CallActions = { startDMCall: (id: string, title: string) => Promise<void>; joinVoiceChannel: (id: string, title: string) => Promise<void>; setIncomingMonitoring: (enabled: boolean) => void };
const CallContext = createContext<CallActions | null>(null);
export const useCalls = () => { const value = useContext(CallContext); if (!value) throw new Error('useCalls must be inside CallProvider'); return value; };

const rtc = getRTC() as any;
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const enc = (value: string) => encodeURIComponent(value);

export function CallProvider({ children }: React.PropsWithChildren) {
  const { token } = useApp();
  const [phase, setPhase] = useState<Phase>('idle');
  const [title, setTitle] = useState('');
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  const [presented, setPresented] = useState(false);
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [hasRetryTarget, setHasRetryTarget] = useState(false);
  const [error, setError] = useState('');
  const [incomingMonitoring, setIncomingMonitoring] = useState(false);
  const callRef = useRef({ room: '', session: '', self: '', cursor: 0, stream: null as any, peers: new Map<string, any>(), tracks: new Map<string, any>(), leaving: false, seen: new Set<string>() });
  const retryRef = useRef<{ kind: 'dm' | 'voice'; id: string; title: string } | null>(null);
  const activeRef = useRef(false);
  const incomingPollBusyRef = useRef(false);
  const tokenRef = useRef(token);
  useEffect(() => { tokenRef.current = token; }, [token]);

  const signal = useCallback(async (payload: Record<string, unknown>) => {
    const room = callRef.current.room;
    if (room && tokenRef.current) await api.post(`/api/calls/rooms/${enc(room)}/signal`, payload, tokenRef.current);
  }, []);

  const closeMedia = useCallback(() => {
    const current = callRef.current;
    current.leaving = true;
    current.peers.forEach(pc => pc.close?.()); current.peers.clear();
    current.tracks.clear(); current.stream?.getTracks?.().forEach((track: any) => track.stop());
    current.stream = null; current.room = ''; current.session = ''; current.self = ''; current.cursor = 0; current.seen.clear();
    activeRef.current = false;
  }, []);

  const endCall = useCallback(async (reject = false) => {
    const current = callRef.current; const session = current.session; const room = current.room;
    closeMedia();
    if (tokenRef.current && room) { try { await api.delete(`/api/calls/rooms/${enc(room)}/leave`, tokenRef.current); } catch {} }
    if (tokenRef.current && session) { try { await api.post(`/api/calls/${enc(session)}/${reject ? 'reject' : 'end'}`, {}, tokenRef.current); } catch {} }
    setIncoming(null); setPresented(false); setPhase('idle'); setTitle(''); setParticipants([]); setMuted(false); setDeafened(false); setError('');
  }, [closeMedia]);

  const makePeer = useCallback((id: string, iceServers: unknown[]) => {
    const current = callRef.current;
    if (current.peers.has(id)) return current.peers.get(id);
    const pc = new rtc.RTCPeerConnection({ iceServers });
    current.peers.set(id, pc);
    for (const track of current.stream?.getAudioTracks?.() || []) pc.addTrack(track, current.stream);
    pc.onicecandidate = (event: any) => { if (event.candidate) void signal({ type: 'ice', to: id, candidate: { candidate: event.candidate.candidate, sdpMid: event.candidate.sdpMid, sdpMLineIndex: event.candidate.sdpMLineIndex } }); };
    pc.ontrack = (event: any) => { if (event.track) current.tracks.set(id, event.track); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'connected') setPhase('connected'); else if (pc.connectionState === 'failed') { setPhase('failed'); setError('Call connection failed. Check your network and try again.'); } };
    return pc;
  }, [signal]);

  const reconcile = useCallback(async (people: Participant[], iceServers: unknown[]) => {
    const current = callRef.current; setParticipants(people);
    for (const person of people) {
      if (person.user_id === current.self) continue;
      const pc = makePeer(person.user_id, iceServers);
      if (!pc._orbyteNegotiated && current.self < person.user_id) {
        pc._orbyteNegotiated = true;
        const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
        await signal({ type: 'offer', to: person.user_id, description: { type: offer.type, sdp: offer.sdp } });
      }
    }
    const liveIDs = new Set(people.map(person => person.user_id));
    for (const [id, pc] of current.peers) if (!liveIDs.has(id)) { pc.close?.(); current.peers.delete(id); current.tracks.delete(id); }
  }, [makePeer, signal]);

  const startRoom = useCallback(async (room: string, callTitle: string, session = '', ringing = false) => {
    const current = callRef.current;
    current.leaving = false; current.room = room; current.session = session;
    setTitle(callTitle); setPhase(ringing ? 'ringing' : 'connecting'); setPresented(true); activeRef.current = true;
    try {
      const media = await requestCallMedia(); current.stream = media;
      const startMuted = await getStartMuted();
      media.getAudioTracks?.().forEach((track: any) => { track.enabled = !startMuted; });
      setMuted(startMuted);
      const ice = await api.get<{ iceServers?: unknown[] }>('/api/calls/ice', tokenRef.current);
      const joined = await api.post<{ self_id: string; cursor: number; participants: Participant[] }>(`/api/calls/rooms/${enc(room)}/join`, {}, tokenRef.current);
      current.self = joined.self_id; current.cursor = joined.cursor;
      if (startMuted) await api.post(`/api/calls/rooms/${enc(room)}/state`, { muted: true, camera: false, screen: false }, tokenRef.current);
      await reconcile(joined.participants || [], ice.iceServers || []);
      while (activeRef.current && !current.leaving) {
        try {
          if (current.session && ringing) {
            const status = await api.get<{ call: { status: string } }>(`/api/calls/${enc(current.session)}/status`, tokenRef.current);
            if (!['ringing', 'active'].includes(status.call.status)) { await endCall(); return; }
            if (status.call.status === 'active') { ringing = false; setPhase('connecting'); }
          }
          const poll = await api.get<{ cursor: number; participants: Participant[]; signals: { type: string; from: string; description?: { type: string; sdp: string }; candidate?: any }[] }>(`/api/calls/rooms/${enc(room)}/poll?after=${current.cursor}`, tokenRef.current);
          if (!activeRef.current || current.leaving) return;
          current.cursor = Math.max(current.cursor, poll.cursor || 0);
          await reconcile(poll.participants || [], ice.iceServers || []);
          for (const item of poll.signals || []) {
            const pc = current.peers.get(item.from); if (!pc) continue;
            const key = `${item.from}:${item.type}:${item.description?.sdp || item.candidate?.candidate || ''}`;
            if (current.seen.has(key)) continue; current.seen.add(key);
            if (item.type === 'ice' && item.candidate) { try { await pc.addIceCandidate(new rtc.RTCIceCandidate(item.candidate)); } catch {} }
            else if (item.description) {
              await pc.setRemoteDescription(new rtc.RTCSessionDescription(item.description));
              if (item.type === 'offer') { const answer = await pc.createAnswer(); await pc.setLocalDescription(answer); await signal({ type: 'answer', to: item.from, description: { type: answer.type, sdp: answer.sdp } }); }
            }
          }
          if ([...current.peers.values()].some(pc => pc.connectionState === 'connected')) setPhase('connected');
          else if (!ringing) setPhase('connecting');
        } catch { if (!ringing) setPhase('reconnecting'); }
        await pause(current.peers.size ? 800 : 1200);
      }
    } catch (cause) {
      const message = cause instanceof Error && /permission|denied|not allowed/i.test(`${cause.name} ${cause.message}`)
        ? 'Allow microphone access in Settings, then try the call again.'
        : cause instanceof Error ? cause.message : 'Could not join this call.';
      const failedRoom = current.room; const failedSession = current.session;
      for (const pc of current.peers.values()) pc.close?.();
      current.peers.clear(); current.tracks.clear(); current.stream?.getTracks?.().forEach((track: any) => track.stop());
      if (tokenRef.current && failedRoom) { try { await api.delete(`/api/calls/rooms/${enc(failedRoom)}/leave`, tokenRef.current); } catch {} }
      closeMedia();
      setPhase('failed'); setError(message);
      if (failedSession && tokenRef.current) { try { await api.post(`/api/calls/${enc(failedSession)}/end`, {}, tokenRef.current); } catch {} }
    }
  }, [closeMedia, endCall, reconcile, signal]);

  const startDMCall = useCallback(async (id: string, callTitle: string) => {
    if (!token || activeRef.current) return;
    retryRef.current = { kind: 'dm', id, title: callTitle };
    setHasRetryTarget(true);
    setError('');
    try {
      const result = await api.post<{ call: { id: string; room_id: string } }>(`/api/calls/dms/${enc(id)}/start`, {}, token);
      void startRoom(result.call.room_id, callTitle, result.call.id, true);
    } catch (cause) { setTitle(callTitle); setPhase('failed'); setPresented(true); setError(cause instanceof Error ? cause.message : 'Could not start this call.'); }
  }, [startRoom, token]);

  const joinVoiceChannel = useCallback(async (id: string, callTitle: string) => {
    if (!token || activeRef.current) return;
    retryRef.current = { kind: 'voice', id, title: callTitle };
    setHasRetryTarget(true);
    setError('');
    try { const result = await api.post<{ room_id: string }>('/api/calls/ticket', { kind: 'voice', target_id: id }, token); void startRoom(result.room_id, callTitle); }
    catch (cause) { setTitle(callTitle); setPhase('failed'); setPresented(true); setError(cause instanceof Error ? cause.message : 'Could not join voice.'); }
  }, [startRoom, token]);

  const acceptIncoming = useCallback(async () => {
    if (!incoming || !token) return;
    try { await api.post(`/api/calls/${enc(incoming.id)}/accept`, {}, token); const call = incoming; setIncoming(null); void startRoom(call.room_id, call.display_name, call.id); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not answer the call.'); setPhase('failed'); setPresented(true); setIncoming(null); }
  }, [incoming, startRoom, token]);
  const rejectIncoming = useCallback(async () => { if (incoming && token) { try { await api.post(`/api/calls/${enc(incoming.id)}/reject`, {}, token); } catch {} } setIncoming(null); }, [incoming, token]);

  const retryCall = useCallback(async () => {
    const target = retryRef.current;
    if (!target) return;
    await endCall();
    if (target.kind === 'dm') await startDMCall(target.id, target.title);
    else await joinVoiceChannel(target.id, target.title);
  }, [endCall, joinVoiceChannel, startDMCall]);

  useEffect(() => {
    if (!token) { if (activeRef.current) void endCall(); return; }
    if (!incomingMonitoring) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const pollIncoming = async () => {
      if (!active) return;
      const foreground = AppState.currentState === 'active' && (Platform.OS !== 'web' || document.visibilityState === 'visible');
      if (!foreground) return;
      if (activeRef.current || incomingPollBusyRef.current || !tokenRef.current) {
        if (!incomingPollBusyRef.current) timer = setTimeout(() => { void pollIncoming(); }, 8000);
        return;
      }
      incomingPollBusyRef.current = true;
      try {
        const result = await api.get<{ calls?: Incoming[] }>('/api/calls/incoming', tokenRef.current);
        if (active) {
          const next = result.calls?.[0] || null;
          setIncoming(previous => previous?.id === next?.id ? previous : next);
        }
      } catch { /* Incoming-call polling is best-effort; try again on the next tick. */ }
      finally {
        incomingPollBusyRef.current = false;
        const foreground = AppState.currentState === 'active' && (Platform.OS !== 'web' || document.visibilityState === 'visible');
        if (active && foreground) timer = setTimeout(() => { void pollIncoming(); }, 8000);
      }
    };
    void pollIncoming();
    const appStateSubscription = AppState.addEventListener('change', state => {
      if (state !== 'active' || !active) return;
      if (timer) clearTimeout(timer);
      timer = null;
      void pollIncoming();
    });
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible' || !active) return;
      if (timer) clearTimeout(timer);
      timer = null;
      void pollIncoming();
    };
    if (Platform.OS === 'web') document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      appStateSubscription.remove();
      if (Platform.OS === 'web') document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [endCall, incomingMonitoring, token]);

  const toggleMute = () => { const value = !muted; setMuted(value); callRef.current.stream?.getAudioTracks?.().forEach((track: any) => { track.enabled = !value; }); if (callRef.current.room && token) void api.post(`/api/calls/rooms/${enc(callRef.current.room)}/state`, { muted: value, camera: false, screen: false }, token); };
  const toggleDeafen = () => { const value = !deafened; setDeafened(value); callRef.current.tracks.forEach(track => { track.enabled = !value; }); };
  const actions = useMemo(() => ({ startDMCall, joinVoiceChannel, setIncomingMonitoring }), [startDMCall, joinVoiceChannel, setIncomingMonitoring]);
  return <CallContext.Provider value={actions}>{children}
    <Modal visible={presented} transparent animationType="fade" onRequestClose={() => void endCall()}>
      <View style={styles.scrim}><View style={styles.card}><Text style={styles.eyebrow}>ORBYTE CALL</Text><Text style={styles.title}>{title || 'Call'}</Text><Text style={styles.status}>{phase === 'connected' ? 'Connected' : phase === 'ringing' ? 'Calling…' : phase === 'reconnecting' ? 'Reconnecting…' : phase === 'failed' ? 'Call failed' : 'Connecting…'}</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Text style={styles.people}>{participants.map(person => person.display_name).join(' · ') || (phase === 'ringing' ? 'Waiting for them to answer' : 'You’re the first one here')}</Text>
        <View style={styles.controls}>{phase === 'failed' && hasRetryTarget ? <Pressable onPress={() => void retryCall()} style={styles.answer}><Text style={styles.controlText}>Try again</Text></Pressable> : null}<Pressable onPress={toggleMute} style={[styles.control, muted && styles.selected]}><Text style={styles.controlText}>{muted ? 'Unmute' : 'Mute'}</Text></Pressable><Pressable onPress={toggleDeafen} style={[styles.control, deafened && styles.selected]}><Text style={styles.controlText}>{deafened ? 'Undeafen' : 'Deafen'}</Text></Pressable><Pressable onPress={() => void endCall()} style={styles.hangup}><Text style={styles.controlText}>Leave</Text></Pressable></View>
      </View></View>
    </Modal>
    <Modal visible={Boolean(token && incoming)} transparent animationType="slide" onRequestClose={() => void rejectIncoming()}><View style={styles.scrim}><View style={styles.card}><Text style={styles.eyebrow}>INCOMING ORBYTE CALL</Text><Text style={styles.title}>{incoming?.display_name || 'Someone'}</Text><Text style={styles.status}>is calling you</Text><View style={styles.controls}><Pressable onPress={() => void rejectIncoming()} style={styles.hangup}><Text style={styles.controlText}>Decline</Text></Pressable><Pressable onPress={() => void acceptIncoming()} style={styles.answer}><Text style={styles.controlText}>Answer</Text></Pressable></View></View></View></Modal>
  </CallContext.Provider>;
}

const styles = StyleSheet.create({ scrim: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 22, backgroundColor: '#080a11dc' }, card: { width: '100%', maxWidth: 430, borderRadius: 24, padding: 26, backgroundColor: '#191c26', borderWidth: 1, borderColor: '#343847', alignItems: 'center', gap: 10 }, eyebrow: { color: '#9098ad', fontWeight: '800', letterSpacing: 1.8, fontSize: 10 }, title: { color: '#f4f5fb', fontSize: 25, fontWeight: '800', textAlign: 'center' }, status: { color: '#abb1c2', fontSize: 15 }, error: { color: '#ff848a', textAlign: 'center', fontSize: 13 }, people: { color: '#abb1c2', textAlign: 'center', fontSize: 13, marginTop: 16, minHeight: 28 }, controls: { flexDirection: 'row', justifyContent: 'center', gap: 9, marginTop: 19, flexWrap: 'wrap' }, control: { backgroundColor: '#2a2e3a', borderRadius: 14, paddingVertical: 13, paddingHorizontal: 17 }, selected: { backgroundColor: '#4856e8' }, controlText: { color: '#fff', fontWeight: '700' }, hangup: { backgroundColor: '#c83e51', borderRadius: 14, paddingVertical: 13, paddingHorizontal: 20 }, answer: { backgroundColor: '#31a36b', borderRadius: 14, paddingVertical: 13, paddingHorizontal: 20 } });
