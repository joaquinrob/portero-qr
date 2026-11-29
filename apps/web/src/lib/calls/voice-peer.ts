// Conexión WebRTC de audio entre visitante y residente. La señalización viaja por Socket.IO.
//
// Quién ofrece: el visitante, apenas recibe `call:accepted`. El residente prepara su VoicePeer
// ANTES de mandar `call:accept`, así la oferta nunca llega sin alguien escuchando.

import type { Socket } from 'socket.io-client';

export type PeerState = RTCPeerConnectionState;

interface Options {
  socket: Socket;
  visitId: string;
  iceServers: RTCIceServer[];
  localStream: MediaStream;
  onRemoteStream: (stream: MediaStream) => void;
  onState?: (state: PeerState) => void;
}

export class VoicePeer {
  private readonly pc: RTCPeerConnection;
  private readonly pendingIce: RTCIceCandidateInit[] = [];
  private closed = false;

  constructor(private readonly opts: Options) {
    this.pc = new RTCPeerConnection({ iceServers: opts.iceServers });
    for (const track of opts.localStream.getTracks()) this.pc.addTrack(track, opts.localStream);

    this.pc.onicecandidate = (e) => {
      if (e.candidate) this.signal('webrtc:ice', { candidate: e.candidate.toJSON() });
    };
    this.pc.ontrack = (e) => {
      opts.onRemoteStream(e.streams[0] ?? new MediaStream([e.track]));
    };
    this.pc.onconnectionstatechange = () => opts.onState?.(this.pc.connectionState);

    opts.socket.on('webrtc:offer', this.onOffer);
    opts.socket.on('webrtc:answer', this.onAnswer);
    opts.socket.on('webrtc:ice', this.onIce);
  }

  /** Lado que llama (visitante): crea y manda la oferta. */
  async start() {
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    this.signal('webrtc:offer', { sdp: this.pc.localDescription?.toJSON() });
  }

  setMuted(muted: boolean) {
    for (const t of this.opts.localStream.getAudioTracks()) t.enabled = !muted;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    const { socket } = this.opts;
    socket.off('webrtc:offer', this.onOffer);
    socket.off('webrtc:answer', this.onAnswer);
    socket.off('webrtc:ice', this.onIce);
    this.pc.onicecandidate = null;
    this.pc.ontrack = null;
    this.pc.onconnectionstatechange = null;
    this.pc.close();
  }

  private signal(event: string, data: Record<string, unknown>) {
    if (!this.closed) this.opts.socket.emit(event, { visitId: this.opts.visitId, ...data });
  }

  private onOffer = async (msg: { visitId: string; sdp: RTCSessionDescriptionInit }) => {
    if (msg.visitId !== this.opts.visitId || this.closed) return;
    await this.pc.setRemoteDescription(msg.sdp);
    await this.flushIce();
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    this.signal('webrtc:answer', { sdp: this.pc.localDescription?.toJSON() });
  };

  private onAnswer = async (msg: { visitId: string; sdp: RTCSessionDescriptionInit }) => {
    if (msg.visitId !== this.opts.visitId || this.closed) return;
    await this.pc.setRemoteDescription(msg.sdp);
    await this.flushIce();
  };

  /** Los candidatos que llegan antes de la descripción remota se guardan y se agregan después. */
  private onIce = async (msg: { visitId: string; candidate: RTCIceCandidateInit }) => {
    if (msg.visitId !== this.opts.visitId || this.closed) return;
    if (!this.pc.remoteDescription) {
      this.pendingIce.push(msg.candidate);
      return;
    }
    await this.pc.addIceCandidate(msg.candidate).catch(() => undefined);
  };

  private async flushIce() {
    while (this.pendingIce.length) {
      await this.pc.addIceCandidate(this.pendingIce.shift()!).catch(() => undefined);
    }
  }
}

/** Pide el micrófono con cancelación de eco (clave en altavoz de celular). */
export async function getMicrophone(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Este navegador no permite usar el micrófono (hace falta HTTPS)');
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    });
  } catch (err) {
    const name = (err as DOMException).name;
    if (name === 'NotAllowedError') throw new Error('Tenés que permitir el uso del micrófono');
    if (name === 'NotFoundError') throw new Error('No se encontró un micrófono');
    throw new Error('No se pudo acceder al micrófono');
  }
}

export function stopStream(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach((t) => t.stop());
}
