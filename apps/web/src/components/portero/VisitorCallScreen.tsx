'use client';

import { useState } from 'react';
import { CallTimer, LocalPreview, RemoteMedia } from '@/components/calls/CallParts';
import { useRingtone } from '@/lib/calls/ringtone';
import { endedText } from '@/lib/calls/socket';
import { useVisitorCall } from '@/lib/calls/useVisitorCall';
import { PublicUnit } from '@/lib/types';

const TYPE_TEXT = { VOICE: 'Llamada de voz', VIDEO: 'Videollamada', RING: 'Timbre' } as const;

/** Pantalla completa de la llamada del visitante: sonando, en curso y cómo terminó. */
export function VisitorCallScreen({
  unit,
  visitorCall,
  onClose,
}: {
  unit: PublicUnit;
  visitorCall: ReturnType<typeof useVisitorCall>;
  onClose: () => void;
}) {
  const { state, hangUp, toggleMute, toggleCamera, leaveMessage } = visitorCall;
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [sending, setSending] = useState(false);
  useRingtone(state.phase === 'ringing' && !!state.visitId, 'outgoing');

  const ended = state.phase === 'ended';
  const answered = state.phase === 'connecting' || state.phase === 'in-call';
  const canLeaveMessage = ended && state.endedStatus !== 'ANSWERED' && !state.messageLeft;

  async function leave(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setNoteError('');
    try {
      await leaveMessage(note);
      setNote('');
    } catch (err) {
      setNoteError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="call-screen" role="dialog" aria-modal="true" aria-label={`Llamada a ${unit.label}`}>
      <RemoteMedia stream={state.remoteStream} />

      <header className="call-head">
        <p className="call-eyebrow">{state.type ? TYPE_TEXT[state.type] : 'Portero'}</p>
        <h1>{unit.label}</h1>
        {unit.displayText && <p style={{ margin: 0, opacity: 0.8 }}>{unit.displayText}</p>}
        {state.phase === 'in-call' && state.type !== 'RING' && <CallTimer since={state.connectedAt} />}
      </header>

      {state.type === 'VIDEO' && !ended && state.localStream ? (
        <div className="self-view">
          <LocalPreview stream={state.localStream} />
          {state.cameraOff && <span className="small">Cámara apagada</span>}
        </div>
      ) : (
        <div className={`call-avatar${state.phase === 'ringing' ? ' pulsing' : ''}`} aria-hidden="true">
          {state.doorOpened?.confirmed ? '🔓' : ended ? '🚪' : state.type === 'RING' ? '🔔' : '📞'}
        </div>
      )}

      <div className="call-bottom">
        <p style={{ margin: 0, fontSize: '1.1rem' }}>
          {state.phase === 'ringing' && (state.visitId ? 'Llamando…' : 'Preparando la llamada…')}
          {state.phase === 'connecting' && `Atendió ${state.answeredBy} · conectando…`}
          {state.phase === 'in-call' &&
            (state.type === 'RING' ? `${state.answeredBy} vio tu timbre` : `Hablando con ${state.answeredBy}`)}
          {ended && endedText(state.endedStatus ?? 'ANSWERED')}
        </p>
        {state.doorOpened && (
          <p className={`call-door${state.doorOpened.confirmed ? ' ok' : ''}`} role="status">
            {state.doorOpened.confirmed
              ? `Te abrieron la puerta · empujá ahora (${state.doorOpened.seconds} s)`
              : 'Te están abriendo la puerta…'}
          </p>
        )}

        {state.messages.map((m, i) => (
          <p key={i} className="call-bubble">
            “{m.text}”
          </p>
        ))}

        {canLeaveMessage && (
          <form className="call-reply" onSubmit={leave}>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              placeholder="Dejale un mensaje"
              aria-label="Mensaje para la unidad"
              required
            />
            <button className="chip" disabled={sending || !note.trim()}>
              Enviar
            </button>
          </form>
        )}
        {ended && state.messageLeft && <p className="call-sent">Mensaje enviado.</p>}
        {noteError && <p className="call-error">{noteError}</p>}
        {state.error && <p className="call-error">{state.error}</p>}

        <div className="call-actions">
          {ended ? (
            <button className="round-btn" onClick={onClose}>
              <span className="round-icon">←</span>
              Volver
            </button>
          ) : (
            <>
              {answered && state.type !== 'RING' && (
                <button className={`round-btn${state.muted ? ' active' : ''}`} onClick={toggleMute} aria-pressed={state.muted}>
                  <span className="round-icon">{state.muted ? '🔇' : '🎙️'}</span>
                  {state.muted ? 'Activar' : 'Silenciar'}
                </button>
              )}
              {answered && state.type === 'VIDEO' && (
                <button className={`round-btn${state.cameraOff ? ' active' : ''}`} onClick={toggleCamera} aria-pressed={state.cameraOff}>
                  <span className="round-icon">📷</span>
                  {state.cameraOff ? 'Prender' : 'Apagar'}
                </button>
              )}
              <button className="round-btn hang" onClick={hangUp}>
                <span className="round-icon">✕</span>
                {state.phase === 'ringing' ? 'Cancelar' : 'Cortar'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
