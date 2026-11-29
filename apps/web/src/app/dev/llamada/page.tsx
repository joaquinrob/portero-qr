'use client';

// SOLO DESARROLLO: simula al visitante para probar llamadas sin el Módulo 02.
// Pegá el enlace o el token del cartel (Administración → Cartel QR), elegí una unidad y llamá.
// El residente atiende en otra ventana/navegador logueado en /residente.

import { useState } from 'react';
import { CallTimer, RemoteAudio } from '@/components/calls/CallParts';
import { api } from '@/lib/api';
import { useRingtone } from '@/lib/calls/ringtone';
import { endedText } from '@/lib/calls/socket';
import { useVisitorCall } from '@/lib/calls/useVisitorCall';
import { getDeviceId } from '@/lib/device';

interface DevVisitor {
  visitorToken: string;
  building: { id: string; name: string; address: string };
  units: { id: string; label: string }[];
}

export default function DevCallPage() {
  const [qr, setQr] = useState('');
  const [visitor, setVisitor] = useState<DevVisitor | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { state, connected, call, hangUp, toggleMute, reset } = useVisitorCall(visitor?.visitorToken ?? null);
  useRingtone(state.phase === 'ringing' && !!state.visitId, 'outgoing');

  async function enter(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const qrToken = qr.trim().split('/q/').pop()!.trim();
      setVisitor(
        await api<DevVisitor>('/dev/visitor-token', {
          body: { qrToken, deviceId: getDeviceId() },
          token: null,
        }),
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="center-page">
      <div className="card narrow stack">
        <p className="eyebrow">Prueba de llamadas · solo desarrollo</p>

        {!visitor && (
          <form className="stack" onSubmit={enter}>
            <h1>Visitante simulado</h1>
            <label>
              Enlace o token del cartel QR
              <input value={qr} onChange={(e) => setQr(e.target.value)} placeholder="http://localhost:3000/q/..." required />
            </label>
            <button className="btn primary" disabled={busy}>
              Entrar
            </button>
            {error && <p className="error">{error}</p>}
          </form>
        )}

        {visitor && (
          <>
            <div>
              <h1 style={{ marginBottom: 0 }}>{visitor.building.name}</h1>
              <p className="muted small" style={{ margin: 0 }}>
                {visitor.building.address} · {connected ? <span className="badge ok">conectado</span> : <span className="badge warn">conectando…</span>}
              </p>
            </div>
            <RemoteAudio stream={state.remoteStream} />

            {state.phase === 'idle' && (
              <div className="stack">
                {visitor.units.map((u) => (
                  <div key={u.id} className="row between">
                    <strong>{u.label}</strong>
                    <div className="row" style={{ gap: 6 }}>
                      <button className="btn small" disabled={!connected} onClick={() => call(u.id, 'RING', 'Hola, soy el delivery')}>
                        Timbre
                      </button>
                      <button className="btn small primary" disabled={!connected} onClick={() => call(u.id, 'VOICE')}>
                        Llamar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {state.phase !== 'idle' && (
              <div className="stack" style={{ textAlign: 'center' }}>
                <h2>
                  {state.phase === 'ringing' && 'Llamando…'}
                  {state.phase === 'connecting' && `Atendió ${state.answeredBy} · conectando…`}
                  {state.phase === 'in-call' && `En llamada con ${state.answeredBy}`}
                  {state.phase === 'ended' && endedText(state.endedStatus ?? 'ANSWERED')}
                </h2>
                {state.phase === 'in-call' && <CallTimer since={state.connectedAt} />}
                {state.messages.map((m, i) => (
                  <p key={i} className="call-text">
                    “{m.text}”
                  </p>
                ))}
                <div className="call-actions">
                  {state.phase === 'ended' ? (
                    <button className="btn" onClick={reset}>
                      Volver
                    </button>
                  ) : (
                    <>
                      {state.type !== 'RING' && state.phase !== 'ringing' && (
                        <button className="btn call-btn" onClick={toggleMute} aria-pressed={state.muted}>
                          {state.muted ? 'Activar micrófono' : 'Silenciar'}
                        </button>
                      )}
                      <button className="btn call-btn hang" onClick={hangUp}>
                        {state.phase === 'ringing' ? 'Cancelar' : 'Cortar'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {state.error && <p className="error">{state.error}</p>}
          </>
        )}
      </div>
    </main>
  );
}
