'use client';

import { useEffect, useRef, useState } from 'react';
import { hasVideo } from '@/lib/calls/media-peer';

/**
 * Reproduce lo que llega del otro lado. Con video usa <video> (que también trae el audio);
 * sin video, un <audio> invisible.
 */
export function RemoteMedia({ stream, className }: { stream?: MediaStream; className?: string }) {
  const video = hasVideo(stream);
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream ?? null;
    if (stream) el.play().catch(() => undefined);
  }, [stream, video]);
  return video ? (
    <video ref={ref} className={className} autoPlay playsInline />
  ) : (
    <audio ref={ref} autoPlay playsInline />
  );
}

/** Vista previa de la cámara propia (sin audio para no acoplarse). */
export function LocalPreview({ stream, className }: { stream?: MediaStream; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream ?? null;
  }, [stream]);
  if (!hasVideo(stream)) return null;
  return <video ref={ref} className={className} autoPlay playsInline muted />;
}

/** Duración de la llamada (mm:ss). */
export function CallTimer({ since }: { since?: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!since) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [since]);
  if (!since) return null;
  const secs = Math.max(0, Math.floor((now - since) / 1000));
  const mm = String(Math.floor(secs / 60)).padStart(2, '0');
  const ss = String(secs % 60).padStart(2, '0');
  return <span className="call-timer">{`${mm}:${ss}`}</span>;
}

/** Vibración de llamada entrante en celulares (Android; iOS la ignora). */
export function useVibrate(active: boolean) {
  useEffect(() => {
    if (!active || !('vibrate' in navigator)) return;
    navigator.vibrate([400, 200, 400]);
    const id = window.setInterval(() => navigator.vibrate([400, 200, 400]), 1500);
    return () => {
      window.clearInterval(id);
      navigator.vibrate(0);
    };
  }, [active]);
}
