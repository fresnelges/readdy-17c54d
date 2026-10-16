import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// ZCall — visioconférence WebRTC NATIVE (sans Jitsi).
//
// Topologie « maillage » (mesh) : chaque participant est connecté
// directement aux autres. La SIGNALISATION (échange des offres/réponses/ICE)
// passe par le temps réel du Backend (canal broadcast), le média circule en
// peer-to-peer. Aucun serveur tiers, aucune page Jitsi : tout est chez nous.
//
// Structure pensée pour évoluer : lorsqu'un serveur média (SFU) sera ajouté
// pour les lives à grande échelle, seul le transport changera — la salle, le
// bloc-notes et les fichiers partagés restent identiques.
// ─────────────────────────────────────────────────────────────

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

export interface RemotePeer {
  id: string;
  name: string;
  stream: MediaStream | null;
}

interface SignalPayload {
  from: string;
  to?: string;
  name?: string;
  sdp?: unknown;
  candidate?: unknown;
}

interface ChannelLike {
  on: (
    type: 'broadcast',
    filter: { event: string },
    cb: (arg: { payload: SignalPayload }) => void,
  ) => ChannelLike;
  subscribe: (cb?: (status: string) => void) => ChannelLike;
  send: (args: { type: 'broadcast'; event: string; payload: SignalPayload }) => Promise<unknown>;
  unsubscribe: () => Promise<unknown>;
}

// Types paramètres des APIs WebRTC (évite de dépendre de types DOM globaux).
type RemoteDescArg = Parameters<RTCPeerConnection['setRemoteDescription']>[0];
type IceArg = Parameters<RTCPeerConnection['addIceCandidate']>[0];

interface PeerEntry {
  pc: RTCPeerConnection;
  name: string;
}

function randomId(): string {
  try {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID().slice(0, 12);
  } catch {
    /* fallback */
  }
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export interface UseZCallResult {
  clientId: string;
  localStream: MediaStream | null;
  remotes: RemotePeer[];
  micOn: boolean;
  camOn: boolean;
  screenSharing: boolean;
  status: 'idle' | 'connecting' | 'connected' | 'error';
  error: string | null;
  toggleMic: () => void;
  toggleCam: () => void;
  setMicEnabled: (on: boolean) => void;
  setCamEnabled: (on: boolean) => void;
  startScreenShare: () => Promise<void>;
  stopScreenShare: () => Promise<void>;
}

export function useZCallWebRTC(
  roomId: string,
  userName: string,
  active: boolean,
  publish = true,
): UseZCallResult {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remotes, setRemotes] = useState<RemotePeer[]>([]);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [screenSharing, setScreenSharing] = useState(false);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  const clientIdRef = useRef<string>('');
  const localStreamRef = useRef<MediaStream | null>(null);
  const cameraTrackRef = useRef<MediaStreamTrack | null>(null);
  const peersRef = useRef<Map<string, PeerEntry>>(new Map());
  const remoteStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const pendingCandidatesRef = useRef<Map<string, unknown[]>>(new Map());
  const channelRef = useRef<ChannelLike | null>(null);

  const pushRemotes = useCallback(() => {
    const list: RemotePeer[] = [];
    peersRef.current.forEach((entry, id) => {
      list.push({ id, name: entry.name, stream: remoteStreamsRef.current.get(id) || null });
    });
    setRemotes(list);
  }, []);

  const removePeer = useCallback((peerId: string) => {
    const entry = peersRef.current.get(peerId);
    if (entry) {
      try { entry.pc.close(); } catch { /* déjà fermé */ }
      peersRef.current.delete(peerId);
    }
    remoteStreamsRef.current.delete(peerId);
    pendingCandidatesRef.current.delete(peerId);
    pushRemotes();
  }, [pushRemotes]);

  const getOrCreatePeer = useCallback((peerId: string, name: string): RTCPeerConnection => {
    const existing = peersRef.current.get(peerId);
    if (existing) return existing.pc;

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const ls = localStreamRef.current;
    if (ls) ls.getTracks().forEach((t) => { try { pc.addTrack(t, ls); } catch { /* ignore */ } });

    pc.onicecandidate = (e) => {
      if (e.candidate && channelRef.current) {
        void channelRef.current.send({
          type: 'broadcast',
          event: 'ice',
          payload: { from: clientIdRef.current, to: peerId, candidate: e.candidate.toJSON() },
        });
      }
    };
    pc.ontrack = (e) => {
      let stream = remoteStreamsRef.current.get(peerId);
      if (!stream) { stream = new MediaStream(); remoteStreamsRef.current.set(peerId, stream); }
      stream.addTrack(e.track);
      pushRemotes();
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') removePeer(peerId);
    };

    peersRef.current.set(peerId, { pc, name });
    pushRemotes();
    return pc;
  }, [pushRemotes, removePeer]);

  const flushPending = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
    const pend = pendingCandidatesRef.current.get(peerId);
    if (!pend) return;
    for (const c of pend) { try { await pc.addIceCandidate(c as IceArg); } catch { /* ignore */ } }
    pendingCandidatesRef.current.delete(peerId);
  }, []);

  const createOffer = useCallback(async (peerId: string, name: string) => {
    const pc = getOrCreatePeer(peerId, name);
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await channelRef.current?.send({
        type: 'broadcast',
        event: 'offer',
        payload: { from: clientIdRef.current, to: peerId, name: userName, sdp: pc.localDescription },
      });
    } catch (e) {
      console.error('[zcall] createOffer', e);
    }
  }, [getOrCreatePeer, userName]);

  const handleOffer = useCallback(async (p: SignalPayload) => {
    if (!p.from || !p.sdp) return;
    const pc = getOrCreatePeer(p.from, p.name || 'Participant');
    try {
      await pc.setRemoteDescription(p.sdp as RemoteDescArg);
      await flushPending(p.from, pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await channelRef.current?.send({
        type: 'broadcast',
        event: 'answer',
        payload: { from: clientIdRef.current, to: p.from, sdp: pc.localDescription },
      });
    } catch (e) {
      console.error('[zcall] handleOffer', e);
    }
  }, [getOrCreatePeer, flushPending]);

  const handleAnswer = useCallback(async (p: SignalPayload) => {
    if (!p.from || !p.sdp) return;
    const entry = peersRef.current.get(p.from);
    if (!entry) return;
    try {
      await entry.pc.setRemoteDescription(p.sdp as RemoteDescArg);
      await flushPending(p.from, entry.pc);
    } catch (e) {
      console.error('[zcall] handleAnswer', e);
    }
  }, [flushPending]);

  const handleIce = useCallback(async (p: SignalPayload) => {
    if (!p.from || !p.candidate) return;
    const entry = peersRef.current.get(p.from);
    if (entry && entry.pc.remoteDescription) {
      try { await entry.pc.addIceCandidate(p.candidate as IceArg); } catch { /* ignore */ }
    } else {
      const arr = pendingCandidatesRef.current.get(p.from) || [];
      arr.push(p.candidate);
      pendingCandidatesRef.current.set(p.from, arr);
    }
  }, []);

  const replaceVideoTrack = useCallback(async (track: MediaStreamTrack | null) => {
    const senders: RTCRtpSender[] = [];
    peersRef.current.forEach((e) => {
      const s = e.pc.getSenders().find((x) => x.track && x.track.kind === 'video');
      if (s) senders.push(s);
    });
    for (const s of senders) { try { await s.replaceTrack(track); } catch { /* ignore */ } }
  }, []);

  const stopScreenShare = useCallback(async () => {
    const cam = cameraTrackRef.current;
    const audio = localStreamRef.current?.getAudioTracks() || [];
    const combined = new MediaStream([...(cam ? [cam] : []), ...audio]);
    localStreamRef.current = combined;
    setLocalStream(combined);
    await replaceVideoTrack(cam);
    setScreenSharing(false);
  }, [replaceVideoTrack]);

  const startScreenShare = useCallback(async () => {
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = display.getVideoTracks()[0];
      if (!track) return;
      const audio = localStreamRef.current?.getAudioTracks() || [];
      const combined = new MediaStream([track, ...audio]);
      localStreamRef.current = combined;
      setLocalStream(combined);
      await replaceVideoTrack(track);
      setScreenSharing(true);
      track.onended = () => { void stopScreenShare(); };
    } catch {
      /* partage d'écran annulé */
    }
  }, [replaceVideoTrack, stopScreenShare]);

  const toggleMic = useCallback(() => {
    setMicOn((v) => {
      const next = !v;
      localStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = next; });
      return next;
    });
  }, []);

  const toggleCam = useCallback(() => {
    setCamOn((v) => {
      const next = !v;
      if (!screenSharing) localStreamRef.current?.getVideoTracks().forEach((t) => { t.enabled = next; });
      return next;
    });
  }, [screenSharing]);

  /** Force l'état du micro (utilisé par « couper tout le monde » de l'hôte). */
  const setMicEnabled = useCallback((on: boolean) => {
    localStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = on; });
    setMicOn(on);
  }, []);

  /** Force l'état de la caméra. */
  const setCamEnabled = useCallback((on: boolean) => {
    if (!screenSharing) localStreamRef.current?.getVideoTracks().forEach((t) => { t.enabled = on; });
    setCamOn(on);
  }, [screenSharing]);

  // ── Cycle de vie : média local + signalisation + nettoyage ──
  useEffect(() => {
    if (!active || !roomId) return;
    let cancelled = false;
    if (!clientIdRef.current) clientIdRef.current = randomId();

    const setupMedia = async (): Promise<MediaStream | null> => {
      // Mode SPECTATEUR (live) : on ne publie rien, on ne fait que recevoir.
      if (!publish) {
        setCamOn(false);
        setMicOn(false);
        return null;
      }
      try {
        return await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      } catch {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
          setCamOn(false);
          return audioOnly;
        } catch {
          setMicOn(false);
          setCamOn(false);
          setError('Caméra et micro indisponibles — vous rejoignez en mode consultation.');
          return null;
        }
      }
    };

    const start = async () => {
      setStatus('connecting');
      const stream = await setupMedia();
      if (cancelled) { stream?.getTracks().forEach((t) => t.stop()); return; }
      if (stream) {
        localStreamRef.current = stream;
        cameraTrackRef.current = stream.getVideoTracks()[0] || null;
        setLocalStream(stream);
      }

      const ch = supabase.channel(`zcall:${roomId}`, {
        config: { broadcast: { self: false } },
      }) as unknown as ChannelLike;
      channelRef.current = ch;

      ch.on('broadcast', { event: 'hello' }, ({ payload }) => {
        if (payload.from && payload.from !== clientIdRef.current) void createOffer(payload.from, payload.name || 'Participant');
      })
        .on('broadcast', { event: 'offer' }, ({ payload }) => { if (payload.to === clientIdRef.current) void handleOffer(payload); })
        .on('broadcast', { event: 'answer' }, ({ payload }) => { if (payload.to === clientIdRef.current) void handleAnswer(payload); })
        .on('broadcast', { event: 'ice' }, ({ payload }) => { if (payload.to === clientIdRef.current) void handleIce(payload); })
        .on('broadcast', { event: 'bye' }, ({ payload }) => { if (payload.from && payload.from !== clientIdRef.current) removePeer(payload.from); })
        .subscribe((st: string) => {
          if (st === 'SUBSCRIBED') {
            setStatus('connected');
            void ch.send({ type: 'broadcast', event: 'hello', payload: { from: clientIdRef.current, name: userName } });
          }
        });
    };

    void start();

    return () => {
      cancelled = true;
      try { void channelRef.current?.send({ type: 'broadcast', event: 'bye', payload: { from: clientIdRef.current } }); } catch { /* ignore */ }
      peersRef.current.forEach((e) => { try { e.pc.close(); } catch { /* ignore */ } });
      peersRef.current.clear();
      remoteStreamsRef.current.clear();
      pendingCandidatesRef.current.clear();
      try { void channelRef.current?.unsubscribe(); } catch { /* ignore */ }
      channelRef.current = null;
      localStreamRef.current?.getTracks().forEach((t) => { try { t.stop(); } catch { /* ignore */ } });
      localStreamRef.current = null;
      cameraTrackRef.current = null;
      setLocalStream(null);
      setRemotes([]);
      setScreenSharing(false);
    };
  }, [active, roomId, userName, publish, createOffer, handleOffer, handleAnswer, handleIce, removePeer]);

  return {
    clientId: clientIdRef.current,
    localStream,
    remotes,
    micOn,
    camOn,
    screenSharing,
    status,
    error,
    toggleMic,
    toggleCam,
    setMicEnabled,
    setCamEnabled,
    startScreenShare,
    stopScreenShare,
  };
}