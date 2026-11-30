'use client';

// Lado visitante: llama a una unidad con el visitorToken (voz, video o timbre con texto),
// arma la conexión cuando atienden, recibe respuestas rápidas y puede dejar un mensaje.
// Lo usa el portero (/q/[token], Módulo 02) una vez que tiene el visitorToken de /public/validate.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { api } from '../api';
import { getLocalMedia, MediaPeer, stopStream } from './media-peer';
import {
  CallAccepted,
  CallEnded,
  CallType,
  connectCalls,
  DoorOpened,
  emitAck,
  fetchIceServers,
  QuickMessage,
  VisitStatus,
} from './socket';

export type VisitorPhase = 'idle' | 'ringing' | 'connecting' | 'in-call' | 'ended';

export interface VisitorCallState {
  phase: VisitorPhase;
  visitId?: string;
  unitId?: string;
  type?: CallType;
  answeredBy?: string;
  /** Cámara/micrófono propios (para la vista previa en videollamada). */
  localStream?: MediaStream;
  remoteStream?: MediaStream;
  connectedAt?: number;
  muted: boolean;
  cameraOff: boolean;
  endedStatus?: VisitStatus;
  error?: string;
  messages: QuickMessage[];
  /** Ya dejó mensaje para esta visita. */
  messageLeft?: boolean;
  /** El residente abrió la puerta (confirmed: la cerradura avisó que abrió). */
  doorOpened?: { seconds: number; confirmed: boolean };
}

const IDLE: VisitorCallState = { phase: 'idle', muted: false, cameraOff: false, messages: [] };
const FALLBACK_ICE: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];

export function useVisitorCall(visitorToken: string | null) {
  const [state, setState] = useState<VisitorCallState>(IDLE);
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const peerRef = useRef<MediaPeer | null>(null);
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
      const peer = new MediaPeer({
        socket,
        visitId: msg.visitId,
        iceServers: iceRef.current ?? FALLBACK_ICE,
        localStream: stream,
        onRemoteStream: (remote) => setState((s) => ({ ...s, remoteStream: remote })),
        onState: (st) => {
          if (st === 'connected') {
            setState((s) =>
              s.phase === 'connecting' ? { ...s, phase: 'in-call', connectedAt: Date.now(), error: undefined } : s,
            );
          } else if (st === 'failed') {
            setState((s) => ({ ...s, error: 'No se pudo conectar el audio' }));
          }
        },
      });
      peerRef.current = peer;
      await peer.start().catch(() => setState((s) => ({ ...s, error: 'No se pudo iniciar la llamada' })));
    });

    socket.on('call:ended', (msg: CallEnded) => {
      if (msg.visitId !== visitRef.current) return;
      visitRef.current = null;
      releaseMedia();
      setState((s) => ({
        ...s,
        phase: 'ended',
        endedStatus: msg.status,
        localStream: undefined,
        remoteStream: undefined,
      }));
    });

    socket.on('door:opened', (msg: DoorOpened) => {
      // Puede llegar después de cortar: se compara con la visita que se muestra, no con la activa
      setState((s) =>
        !msg.visitId || msg.visitId !== s.visitId
          ? s
          : { ...s, doorOpened: { seconds: msg.seconds, confirmed: msg.confirmed || !!s.doorOpened?.confirmed } },
      );
    });

    socket.on('message:quick', (msg: QuickMessage) => {
      if (msg.visitId !== visitRef.current) return;
      setState((s) => ({ ...s, messages: [...s.messages, msg] }));
      navigator.vibrate?.(150);
    });

    return () => {
      releaseMedia();
      socket.disconnect();
      socketRef.current = null;
      visitRef.current = null;
    };
  }, [visitorToken, releaseMedia]);

  /**
   * Llama a la unidad. VOICE/VIDEO piden micrófono (y cámara) antes de empezar a sonar,
   * así el permiso no demora la conexión. RING es un timbre con texto, sin audio.
   */
  const call = useCallback(
    async (unitId: string, type: CallType = 'VOICE', text?: string) => {
      const socket = socketRef.current;
      if (!socket || visitRef.current) return;
      setState({ ...IDLE, phase: 'ringing', type, unitId });
      try {
        if (type !== 'RING') {
          const stream = await getLocalMedia(type);
          streamRef.current = stream;
          setState((s) => ({ ...s, localStream: stream }));
        }
        const { visitId } = await emitAck<{ visitId: string }>(socket, 'call:start', {
          unitId,
          type,
          text: text?.trim() || undefined,
        });
        visitRef.current = visitId;
        setState((s) => ({ ...s, visitId }));
      } catch (err) {
        releaseMedia();
        setState({ ...IDLE, error: (err as Error).message });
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
      streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = s.muted));
      return { ...s, muted: !s.muted };
    });
  }, []);

  const toggleCamera = useCallback(() => {
    setState((s) => {
      peerRef.current?.setCameraOff(!s.cameraOff);
      streamRef.current?.getVideoTracks().forEach((t) => (t.enabled = s.cameraOff));
      return { ...s, cameraOff: !s.cameraOff };
    });
  }, []);

  /**
   * Deja un mensaje a la unidad (POST /public/messages). Después de una llamada sin atender
   * se asocia a esa visita; también se puede dejar sin llamar pasando solo la unidad.
   */
  const leaveMessage = useCallback(
    async (text: string, unitId = state.unitId, visitId = state.visitId) => {
      if (!visitorToken || !unitId) throw new Error('Elegí una unidad');
      await api('/public/messages', { body: { unitId, visitId, text }, token: visitorToken });
      setState((s) => ({ ...s, messageLeft: true }));
    },
    [visitorToken, state.unitId, state.visitId],
  );

  const reset = useCallback(() => setState(IDLE), []);

  return { state, connected, call, hangUp, toggleMute, toggleCamera, leaveMessage, reset };
}
