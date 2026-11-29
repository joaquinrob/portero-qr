'use client';

// Lado residente: escucha llamadas de sus unidades, atiende, rechaza, corta y manda respuestas rápidas.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import {
  CallAccepted,
  CallEnded,
  connectCalls,
  emitAck,
  fetchIceServers,
  IncomingCall,
  VisitStatus,
} from './socket';
import { getMicrophone, stopStream, VoicePeer } from './voice-peer';

export type ResidentPhase = 'idle' | 'ringing' | 'connecting' | 'in-call' | 'ended';

export interface ResidentCallState {
  phase: ResidentPhase;
  call?: IncomingCall;
  remoteStream?: MediaStream;
  connectedAt?: number;
  muted: boolean;
  /** Cómo terminó (o quién atendió desde otro teléfono). */
  endedStatus?: VisitStatus;
  answeredByOther?: string;
  error?: string;
  sentReplies: string[];
}

const IDLE: ResidentCallState = { phase: 'idle', muted: false, sentReplies: [] };
const ENDED_VISIBLE_MS = 4000;

export function useResidentCalls(token: string | null) {
  const [state, setState] = useState<ResidentCallState>(IDLE);
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const peerRef = useRef<VoicePeer | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const currentRef = useRef<string | null>(null); // visitId que se muestra
  const acceptingRef = useRef<string | null>(null); // visitId que atendí yo
  const dismissTimer = useRef<number | undefined>(undefined);

  const releaseMedia = useCallback(() => {
    peerRef.current?.close();
    peerRef.current = null;
    stopStream(streamRef.current);
    streamRef.current = null;
  }, []);

  const showEnded = useCallback(
    (patch: Partial<ResidentCallState>) => {
      releaseMedia();
      acceptingRef.current = null;
      setState((s) => ({ ...s, ...patch, phase: 'ended', remoteStream: undefined }));
      window.clearTimeout(dismissTimer.current);
      dismissTimer.current = window.setTimeout(() => {
        currentRef.current = null;
        setState(IDLE);
      }, ENDED_VISIBLE_MS);
    },
    [releaseMedia],
  );

  useEffect(() => {
    if (!token) return;
    const socket = connectCalls(token);
    socketRef.current = socket;

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    socket.on('call:incoming', (call: IncomingCall) => {
      // Con una llamada en curso no se interrumpe: la nueva la ve otro teléfono o queda perdida
      if (currentRef.current && acceptingRef.current) return;
      window.clearTimeout(dismissTimer.current);
      currentRef.current = call.visitId;
      setState({ ...IDLE, phase: 'ringing', call });
    });

    socket.on('call:accepted', (msg: CallAccepted) => {
      if (msg.visitId !== currentRef.current || acceptingRef.current === msg.visitId) return;
      showEnded({ answeredByOther: msg.answeredBy.name });
    });

    socket.on('call:ended', (msg: CallEnded) => {
      if (msg.visitId !== currentRef.current) return;
      showEnded({ endedStatus: msg.status });
    });

    return () => {
      window.clearTimeout(dismissTimer.current);
      releaseMedia();
      socket.disconnect();
      socketRef.current = null;
      currentRef.current = null;
      acceptingRef.current = null;
    };
  }, [token, releaseMedia, showEnded]);

  const accept = useCallback(async () => {
    const socket = socketRef.current;
    const call = state.call;
    if (!socket || !call || !token || state.phase !== 'ringing') return;
    const visitId = call.visitId;
    setState((s) => ({ ...s, phase: 'connecting', error: undefined }));

    try {
      // Un timbre (RING) no lleva audio: atender es solo "lo vi" + respuestas rápidas
      if (call.type !== 'RING') {
        const [stream, iceServers] = await Promise.all([getMicrophone(), fetchIceServers(token)]);
        if (currentRef.current !== visitId) return stopStream(stream); // se cortó mientras tanto
        streamRef.current = stream;
        peerRef.current = new VoicePeer({
          socket,
          visitId,
          iceServers,
          localStream: stream,
          onRemoteStream: (remote) => setState((s) => ({ ...s, remoteStream: remote })),
          onState: (st) => {
            if (st === 'connected') {
              setState((s) => (s.phase === 'connecting' ? { ...s, phase: 'in-call', connectedAt: Date.now() } : s));
            } else if (st === 'failed') {
              setState((s) => ({ ...s, error: 'Se perdió la conexión de audio' }));
            }
          },
        });
      }
      acceptingRef.current = visitId;
      await emitAck(socket, 'call:accept', { visitId });
      if (call.type === 'RING') setState((s) => ({ ...s, phase: 'in-call', connectedAt: Date.now() }));
    } catch (err) {
      if (currentRef.current === visitId) showEnded({ error: (err as Error).message });
    }
  }, [state.call, state.phase, token, showEnded]);

  const reject = useCallback(async () => {
    const socket = socketRef.current;
    const visitId = state.call?.visitId;
    if (!socket || !visitId) return;
    try {
      await emitAck(socket, 'call:reject', { visitId });
    } catch (err) {
      showEnded({ error: (err as Error).message });
    }
  }, [state.call, showEnded]);

  const hangUp = useCallback(async () => {
    const socket = socketRef.current;
    const visitId = state.call?.visitId;
    if (!socket || !visitId) return;
    releaseMedia();
    try {
      await emitAck(socket, 'call:end', { visitId });
    } catch {
      showEnded({ endedStatus: 'ANSWERED' });
    }
  }, [state.call, releaseMedia, showEnded]);

  const toggleMute = useCallback(() => {
    setState((s) => {
      peerRef.current?.setMuted(!s.muted);
      return { ...s, muted: !s.muted };
    });
  }, []);

  const sendQuick = useCallback(
    async (text: string) => {
      const socket = socketRef.current;
      const visitId = state.call?.visitId;
      if (!socket || !visitId) return;
      try {
        await emitAck(socket, 'message:quick', { visitId, text });
        setState((s) => ({ ...s, sentReplies: [...s.sentReplies, text] }));
      } catch (err) {
        setState((s) => ({ ...s, error: (err as Error).message }));
      }
    },
    [state.call],
  );

  const dismiss = useCallback(() => {
    window.clearTimeout(dismissTimer.current);
    currentRef.current = null;
    setState(IDLE);
  }, []);

  return { state, connected, accept, reject, hangUp, toggleMute, sendQuick, dismiss };
}
