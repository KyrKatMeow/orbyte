import { request } from './api.js';

const pathID = value => encodeURIComponent(value);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

// Room signaling is shared with the desktop and native clients. Each pair uses
// one deterministic offerer; candidates may arrive before the description.
export class CallService extends EventTarget {
  constructor({ api = request, media = navigator.mediaDevices, Peer = globalThis.RTCPeerConnection, makeAudio = () => document.createElement('audio') } = {}) {
    super();
    this.api = api; this.media = media; this.Peer = Peer; this.makeAudio = makeAudio;
    this.current = null; this.incoming = null; this.monitoring = false; this.monitorGeneration = 0; this.starting = false;
  }
  changed() { this.dispatchEvent(new Event('change')); }
  async microphone() {
    if (!this.Peer) throw new Error('Voice calls are not supported by this browser.');
    if (!this.media?.getUserMedia) throw new Error('Microphone access requires a secure connection and a supported browser.');
    return this.media.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
  }
  async startDM(dm) {
    if (this.current || this.starting) throw new Error('You are already in a call.');
    this.starting = true; let stream, sessionID;
    try {
      stream = await this.microphone();
      const { call } = await this.api(`/api/calls/dms/${pathID(dm.id)}/start`, { method: 'POST' });
      sessionID = call.id;
      await this.join({ roomID: call.room_id, sessionID, title: dm.display_name || dm.name || 'Direct call', outgoing: true, stream });
      stream = null;
    } catch (error) {
      if (sessionID) await this.api(`/api/calls/${pathID(sessionID)}/end`, { method:'POST' }).catch(() => {});
      throw error;
    } finally { stream?.getTracks().forEach(track => track.stop()); this.starting = false; }
  }
  async startVoice(channel) {
    if (this.current || this.starting) throw new Error('Leave the current call first.');
    this.starting = true; let stream;
    try {
      stream = await this.microphone();
      const ticket = await this.api('/api/calls/ticket', { method:'POST', body:{ kind:'voice', target_id:channel.id } });
      await this.join({ roomID:ticket.room_id, title:channel.name, outgoing:false, stream });
      stream = null;
    } finally { stream?.getTracks().forEach(track => track.stop()); this.starting = false; }
  }
  async accept() {
    if (!this.incoming || this.current || this.starting) return;
    const call = this.incoming; this.starting = true; let stream, accepted = false;
    try {
      stream = await this.microphone();
      const result = await this.api(`/api/calls/${pathID(call.id)}/accept`, { method:'POST' }); accepted = true;
      await this.join({ roomID:result.room_id || call.room_id, sessionID:call.id, title:call.display_name || 'Direct call', outgoing:false, stream });
      stream = null; this.incoming = null; this.changed();
    } catch (error) {
      if (accepted) await this.api(`/api/calls/${pathID(call.id)}/end`, { method:'POST' }).catch(() => {});
      throw error;
    } finally { stream?.getTracks().forEach(track => track.stop()); this.starting = false; }
  }
  async reject() {
    const call = this.incoming; if (!call) return;
    await this.api(`/api/calls/${pathID(call.id)}/reject`, { method:'POST' });
    this.incoming = null; this.changed();
  }
  async join({ roomID, sessionID = null, title, outgoing, stream }) {
    if (!roomID) throw new Error('The server did not return a call room.');
    const ice = await this.api('/api/calls/ice');
    const joined = await this.api(`/api/calls/rooms/${pathID(roomID)}/join`, { method:'POST' });
    const call = { roomID, sessionID, title, outgoing, stream, selfID:joined.self_id, cursor:Number(joined.cursor || 0), iceServers:ice.iceServers || [], relayAvailable:!!ice.relay_available, participants:joined.participants || [], peers:new Map(), muted:false, deafened:false, status:outgoing?'Ringing…':'Connecting…', closed:false };
    this.current = call; this.changed();
    try {
      await this.reconcile(call, call.participants);
      await this.api(`/api/calls/rooms/${pathID(roomID)}/state`, { method:'POST', body:{ muted:false, camera:false, screen:false } });
      this.poll(call);
    } catch (error) { await this.end(false); throw error; }
  }
  async signal(call, to, payload) {
    if (this.current !== call || call.closed) return;
    await this.api(`/api/calls/rooms/${pathID(call.roomID)}/signal`, { method:'POST', body:{ ...payload, to } });
  }
  async reconcile(call, participants) {
    if (this.current !== call) return;
    call.participants = participants;
    const present = new Set(participants.map(person => person.user_id));
    for (const [peerID, peer] of call.peers) if (!present.has(peerID)) { peer.pc.close(); peer.audio.remove(); call.peers.delete(peerID); }
    for (const person of participants) {
      const peerID = person.user_id;
      if (!peerID || peerID === call.selfID || call.peers.has(peerID)) continue;
      const peer = this.createPeer(call, peerID);
      if (String(call.selfID) < String(peerID)) {
        await peer.pc.setLocalDescription(await peer.pc.createOffer());
        await this.signal(call, peerID, { type:'offer', description:peer.pc.localDescription });
      }
    }
    if (participants.some(person => person.user_id !== call.selfID)) call.outgoing = false;
  }
  createPeer(call, peerID) {
    const pc = new this.Peer({ iceServers:call.iceServers, bundlePolicy:'max-bundle' });
    const audio = this.makeAudio(); audio.autoplay = true; audio.playsInline = true; audio.muted = call.deafened;
    audio.hidden = true; document.body.append(audio);
    const peer = { pc, audio, candidates:[] }; call.peers.set(peerID, peer);
    for (const track of call.stream.getTracks()) pc.addTrack(track, call.stream);
    pc.onicecandidate = event => { if (event.candidate) this.signal(call, peerID, { type:'ice', candidate:event.candidate.toJSON ? event.candidate.toJSON() : event.candidate }).catch(() => {}); };
    pc.ontrack = event => { audio.srcObject = event.streams[0] || new MediaStream([event.track]); audio.play().catch(() => { call.audioBlocked=true; this.changed(); }); };
    pc.onconnectionstatechange = () => { if (this.current !== call) return; if (pc.connectionState === 'connected') call.status='Connected'; else if (['failed','disconnected'].includes(pc.connectionState)) call.status='Connection interrupted'; this.changed(); };
    return peer;
  }
  async receive(call, signal) {
    if (!signal?.from || signal.from === call.selfID) return;
    const peer = call.peers.get(signal.from) || this.createPeer(call, signal.from);
    if (signal.type === 'ice' && signal.candidate) {
      if (!peer.pc.remoteDescription) peer.candidates.push(signal.candidate);
      else await peer.pc.addIceCandidate(signal.candidate);
      return;
    }
    if (!['offer','answer'].includes(signal.type) || !signal.description) return;
    await peer.pc.setRemoteDescription(signal.description);
    for (const candidate of peer.candidates.splice(0)) await peer.pc.addIceCandidate(candidate);
    if (signal.type === 'offer') {
      await peer.pc.setLocalDescription(await peer.pc.createAnswer());
      await this.signal(call, signal.from, { type:'answer', description:peer.pc.localDescription });
    }
  }
  async poll(call) {
    while (this.current === call && !call.closed) {
      try {
        if (call.sessionID) {
          const result = await this.api(`/api/calls/${pathID(call.sessionID)}/status`);
          if (this.current !== call) return;
          if (['rejected','missed','ended'].includes(result.call?.status)) { await this.end(false); return; }
          if (result.call?.status === 'active') call.outgoing = false;
        }
        const result = await this.api(`/api/calls/rooms/${pathID(call.roomID)}/poll?after=${call.cursor}`);
        if (this.current !== call) return;
        await this.reconcile(call, result.participants || []);
        for (const signal of result.signals || []) await this.receive(call, typeof signal === 'string' ? JSON.parse(signal) : signal);
        call.cursor = Math.max(call.cursor, Number(result.cursor || 0));
        if (![...call.peers.values()].some(peer => peer.pc.connectionState === 'connected')) call.status = call.outgoing ? 'Ringing…' : 'Connecting…';
        this.changed();
      } catch (error) {
        if (this.current === call) {
          call.status = 'Reconnecting…'; this.changed();
          if (error.status === 409) {
            try {
              const joined = await this.api(`/api/calls/rooms/${pathID(call.roomID)}/join`, { method:'POST' });
              if (this.current !== call) return;
              for (const peer of call.peers.values()) { peer.pc.close(); peer.audio.remove(); }
              call.peers.clear(); call.selfID=joined.self_id; call.cursor=Number(joined.cursor || 0);
              await this.reconcile(call, joined.participants || []);
              await this.api(`/api/calls/rooms/${pathID(call.roomID)}/state`, { method:'POST', body:{ muted:call.muted, camera:false, screen:false } });
            } catch {}
          }
        }
      }
      await delay(1200);
    }
  }
  async toggleMute() {
    const call = this.current; if (!call) return;
    call.muted = !call.muted; call.stream.getAudioTracks().forEach(track => { track.enabled = !call.muted; }); this.changed();
    await this.api(`/api/calls/rooms/${pathID(call.roomID)}/state`, { method:'POST', body:{ muted:call.muted, camera:false, screen:false } });
  }
  toggleAudio() { const call=this.current; if (!call) return; call.deafened=!call.deafened; for (const peer of call.peers.values()) peer.audio.muted=call.deafened; this.changed(); }
  async unlockAudio() { const call=this.current; if (!call) return; await Promise.all([...call.peers.values()].map(peer => peer.audio.play())); call.audioBlocked=false; this.changed(); }
  async end(notify = true) {
    const call=this.current; if (!call) return;
    this.current=null; call.closed=true;
    for (const peer of call.peers.values()) { peer.pc.close(); peer.audio.remove(); }
    call.stream.getTracks().forEach(track => track.stop()); this.changed();
    await Promise.allSettled([this.api(`/api/calls/rooms/${pathID(call.roomID)}/leave`,{method:'DELETE'}), ...(notify && call.sessionID ? [this.api(`/api/calls/${pathID(call.sessionID)}/end`,{method:'POST'})] : [])]);
  }
  async monitor() {
    if (this.monitoring) return; this.monitoring=true; const generation=++this.monitorGeneration;
    while (this.monitoring && this.monitorGeneration === generation) {
      try {
        if (!this.current && !this.starting) {
          const result=await this.api('/api/calls/incoming');
          if (!this.monitoring || this.monitorGeneration !== generation) break;
          const next=(result.calls || [])[0] || null;
          if (next?.id !== this.incoming?.id) { this.incoming=next; this.changed(); }
        }
      } catch {}
      await delay(10000);
    }
  }
  stopMonitor() { this.monitoring=false; this.monitorGeneration++; this.incoming=null; this.changed(); }
}
