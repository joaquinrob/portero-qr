'use client';

// Lado visitante: llama a una unidad con el visitorToken y arma el audio cuando atienden.
// Lo usa el portero (/q/[token], Módulo 02) una vez que tiene el visitorToken de /public/validate.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import {
  CallAccepted,
  CallEnded,
  CallType,
  connectCalls,
  emitAck,
  fetchIceServers,
  QuickMessage,
  VisitStatus,
} from './socket';
import { getMicrophone, stopStream, VoicePeer } from './voice-peer';

export type VisitorPhase = 'idle' | 'ringing' | 'connecting' | 'in-call' | 'ended';

export interface VisitorCallState {
  phase: VisitorPhase;
  visitId?: string;
  type?: CallType;
  answeredBy?: string;
  remoteStream?: MediaStream;
  connectedAt?: number;
  muted: boolean;
  endedStatus?: VisitStatus;
  error?: string;
  messages: QuickMessage[];
}

const IDLE: VisitorCallState = { phase: 'idle', muted: false, messages: [] };

export function useVisitorCall(visitorToken: string | null) {
  const [state, setState] = useState<VisitorCallState>(IDLE);
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const peerRef = useRef<VoicePeer | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const iceRef = useRef<RTCIceServer[] | null>(null);
  const visitRef = useRef<string | null>(null);

  const releaseMedia = useCallback(() => {
    peerRef.current?.close();
    peerRef.current = null;
    stopStream(streamRef.current);
    streamRef.current = null;
  }, []);

  useEffect(() => {
    if (!visitorToken) return;
    const socket = connectCalls(visitorToken);
    socketRef.current = socket;
    fetchIceServers(visitorToken).then((s) => (iceRef.current = s));

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('auth:error', (e: { message: string }) => setState((s) => ({ ...s, error: e.message })));

    socket.on('call:accepted', async (msg: CallAccepted) => {
      if (msg.visitId !== visitRef.current) return;
      setState((s) => ({ ...s, phase: 'connecting', answeredBy: msg.answeredBy.name }));
      const stream = streamRef.current;
      if (!stream) {
        // Timbre sin audio: ya está "atendido"
        setState((s) => ({ ...s, phase: 'in-call', connectedAt: Date.now() }));
        return;
      }
      const peer = new VoicePeer({
        socket,
        visitId: msg.visitId,
        iceServers: iceRef.current ?? [{ urls: 'stun:stun.l.google.com:19302' }],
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
      peerRef.current = peer;
      await peer.start().catch(() => setState((s) => ({ ...s, error: 'No se pudo iniciar el audio' })));
    });

    socket.on('call:ended', (msg: CallEnded) => {
      if (msg.visitId !== visitRef.current) return;
      visitRef.current = null;
      releaseMedia();
      setState((s) => ({ ...s, phase: 'ended', endedStatus: msg.status, remoteStream: undefined }));
    });

    socket.on('message:quick', (msg: QuickMessage) => {
      if (msg.visitId !== visitRef.current) return;
      setState((s) => ({ ...s, messages: [...s.messages, msg] }));
    });

    return () => {
      releaseMedia();
      socket.disconnect();
      socketRef.current = null;
      visitRef.current = null;
    };
  }, [visitorToken, releaseMedia]);

  /** Llama a la unidad. Para VOICE pide el micrófono antes, así el permiso no demora la conexión. */
  const call = useCallback(
    async (unitId: string, type: CallType = 'VOICE', text?: string) => {
      const socket = socketRef.current;
      if (!socket || visitRef.current) return;
      setState({ ...IDLE, phase: 'ringing', type });
      try {
        if (type !== 'RING') streamRef.current = await getMicrophone();
        const { visitId } = await emitAck<{ visitId: string }>(socket, 'call:start', { unitId, type, text });
        visitRef.current = visitId;
        setState((s) => ({ ...s, visitId }));
      } catch (err) {
        releaseMedia();
        setState({ ...IDLE, phase: 'idle', error: (err as Error).message });
      }
    },
    [releaseMedia],
  );

  /** Cancela si todavía suena o corta si ya atendieron. */
  const hangUp = useCallback(async () => {
    const socket = socketRef.current;
    const visitId = visitRef.current;
    releaseMedia();
    if (!socket || !visitId) return setState(IDLE);
    const event = state.phase === 'ringing' ? 'call:cancel' : 'call:end';
    await emitAck(socket, event, { visitId }).catch(() => {
      visitRef.current = null;
      setState(IDLE);
    });
  }, [state.phase, releaseMedia]);

  const toggleMute = useCallback(() => {
    setState((s) => {
      peerRef.current?.setMuted(!s.muted);
      return { ...s, muted: !s.muted };
    });
  }, []);

  const reset = useCallback(() => setState(IDLE), []);

  return { state, connected, call, hangUp, toggleMute, reset };
}
