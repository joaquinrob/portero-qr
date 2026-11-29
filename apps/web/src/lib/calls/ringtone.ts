'use client';

import { useEffect } from 'react';

/**
 * Tono de llamada generado con Web Audio (no hace falta un archivo de sonido).
 * Si el navegador bloquea el audio porque no hubo interacción todavía, simplemente no suena.
 */
export function useRingtone(active: boolean, pattern: 'incoming' | 'outgoing' = 'incoming') {
  useEffect(() => {
    if (!active || typeof window === 'undefined') return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;

    const ctx = new Ctx();
    const beep = () => {
      const now = ctx.currentTime;
      const tones = pattern === 'incoming' ? [0, 0.25] : [0];
      for (const offset of tones) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = pattern === 'incoming' ? 880 : 440;
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.2, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.2);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.22);
      }
    };
    ctx.resume().catch(() => undefined);
    beep();
    const id = window.setInterval(beep, pattern === 'incoming' ? 1500 : 3000);
    return () => {
      window.clearInterval(id);
      ctx.close().catch(() => undefined);
    };
  }, [active, pattern]);
}
