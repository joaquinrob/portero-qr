'use client';

// SOLO DESARROLLO: simula al visitante para probar llamadas sin el Módulo 02.
// Pegá el enlace o el token del cartel (Administración → Cartel QR), elegí una unidad y llamá.
// El residente atiende en otra ventana/navegador logueado en /residente.
// Para forzar el TURN: localStorage.setItem('portero.forceRelay', '1') en las dos ventanas.

import { useState } from 'react';
import { CallTimer, LocalPreview, RemoteMedia } from '@/components/calls/CallParts';
import { api } from '@/lib/api';
import { useRingtone } from '@/lib/calls/ringtone';
import { CallType, endedText } from '@/lib/calls/socket';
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

  async function enter(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const qrToken = qr.trim().split('/q/').pop()!.trim();
      setVisitor(await api<DevVisitor>('/dev/visitor-token', { body: { qrToken, deviceId: getDeviceId() }, token: null }));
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
        {!visitor ? (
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
        ) : (
          <Doorbell visitor={visitor} />
        )}
      </div>
    </main>
  );
}

function Doorbell({ visitor }: { visitor: DevVisitor }) {
  const { state, connected, call, hangUp, toggleMute, toggleCamera, leaveMessage, reset } = useVisitorCall(
    visitor.visitorToken,
  );
  const [unitId, setUnitId] = useState(visitor.units[0]?.id ?? '');
  const [ringText, setRingText] = useState('');
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  useRingtone(state.phase === 'ringing' && !!state.visitId, 'outgoing');

  const unitLabel = visitor.units.find((u) => u.id === (state.unitId ?? unitId))?.label;
  const start = (type: CallType) => call(unitId, type, ringText);
  const canLeaveMessage =
    state.phase === 'ended' && state.endedStatus !== 'ANSWERED' && state.type !== 'RING' && !state.messageLeft;

  return (
    <>
      <div>
        <h1 style={{ marginBottom: 0 }}>{visitor.building.name}</h1>
        <p className="muted small" style={{ margin: 0 }}>
          {visitor.building.address} ·{' '}
          {connected ? <span className="badge ok">conectado</span> : <span className="badge warn">conectando…</span>}
        </p>
      </div>

      {state.phase === 'idle' && (
        <div className="stack">
          <label>
            Unidad
            <select value={unitId} onChange={(e) => setUnitId(e.target.value)}>
              {visitor.units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Texto para el timbre (opcional)
            <input
              value={ringText}
              onChange={(e) => setRingText(e.target.value)}
              maxLength={280}
              placeholder="Ej.: Soy el delivery de la farmacia"
            />
          </label>
          <div className="visitor-actions">
            <button className="btn" disabled={!connected} onClick={() => start('RING')}>
              🔔 Timbre
            </button>
            <button className="btn primary" disabled={!connected} onClick={() => start('VOICE')}>
              📞 Llamar
            </button>
            <button className="btn primary" disabled={!connected} onClick={() => start('VIDEO')}>
              🎥 Videollamada
            </button>
          </div>
          {state.messageLeft && <p className="success">Mensaje enviado.</p>}
        </div>
      )}

      {state.phase !== 'idle' && (
        <div className="stack" style={{ textAlign: 'center' }}>
          <RemoteMedia stream={state.remoteStream} />
          {state.type === 'VIDEO' && state.phase !== 'ended' && (
            <div className="visitor-stage">
              <LocalPreview stream={state.localStream} />
            </div>
          )}
          <h2>
            {state.phase === 'ringing' && `Llamando a ${unitLabel}…`}
            {state.phase === 'connecting' && `Atendió ${state.answeredBy} · conectando…`}
            {state.phase === 'in-call' &&
              (state.type === 'RING' ? `${state.answeredBy} vio tu timbre` : `En llamada con ${state.answeredBy}`)}
            {state.phase === 'ended' && endedText(state.endedStatus ?? 'ANSWERED')}
          </h2>
          {state.phase === 'in-call' && state.type !== 'RING' && <CallTimer since={state.connectedAt} />}
          {state.doorOpened && (
            <p className="success" style={{ fontSize: '1.1rem' }} role="status">
              🔓 {state.doorOpened.confirmed
                ? `Te abrieron la puerta · empujá ahora (${state.doorOpened.seconds} s)`
                : 'Te están abriendo la puerta…'}
            </p>
          )}
          {state.messages.map((m, i) => (
            <p key={i} className="call-text">
              “{m.text}”
            </p>
          ))}

          {canLeaveMessage && (
            <form
              className="stack"
              style={{ textAlign: 'left' }}
              onSubmit={async (e) => {
                e.preventDefault();
                setNoteError('');
                try {
                  await leaveMessage(note);
                  setNote('');
                } catch (err) {
                  setNoteError((err as Error).message);
                }
              }}
            >
              <label>
                Dejale un mensaje a {unitLabel}
                <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} required />
              </label>
              <button className="btn primary">Dejar mensaje</button>
              {noteError && <p className="error">{noteError}</p>}
            </form>
          )}
          {state.phase === 'ended' && state.messageLeft && <p className="success">Mensaje enviado.</p>}

          <div className="visitor-actions">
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
                {state.type === 'VIDEO' && state.phase !== 'ringing' && (
                  <button className="btn call-btn" onClick={toggleCamera} aria-pressed={state.cameraOff}>
                    {state.cameraOff ? 'Prender cámara' : 'Apagar cámara'}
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
  );
}
