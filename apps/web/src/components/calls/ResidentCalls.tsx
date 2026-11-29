'use client';

// Pantalla de llamada del residente. Va montada en el layout de /residente, así suena en cualquier página.

import { getToken } from '@/lib/api';
import { useRingtone } from '@/lib/calls/ringtone';
import { endedText, QUICK_REPLIES } from '@/lib/calls/socket';
import { useResidentCalls } from '@/lib/calls/useResidentCalls';
import { useSession } from '@/lib/session';
import { CallTimer, RemoteAudio } from './CallParts';

const TYPE_LABEL = { VOICE: 'Llamada de voz', VIDEO: 'Videollamada', RING: 'Timbre' } as const;

export function ResidentCalls() {
  const { user } = useSession();
  const token = user?.role === 'RESIDENT' ? getToken() : null;
  const { state, accept, reject, hangUp, toggleMute, sendQuick, dismiss } = useResidentCalls(token);
  useRingtone(state.phase === 'ringing');

  if (state.phase === 'idle' || !state.call) return null;
  const { call } = state;
  const live = state.phase === 'connecting' || state.phase === 'in-call';

  return (
    <div className="call-overlay" role="dialog" aria-live="assertive" aria-label="Llamada del portero">
      <div className="call-card">
        <RemoteAudio stream={state.remoteStream} />
        <p className="eyebrow">Portero · {call.unitLabel}</p>

        {state.phase === 'ringing' && (
          <>
            <h2>{TYPE_LABEL[call.type]} en la entrada</h2>
            {call.text && <p className="call-text">“{call.text}”</p>}
            <div className="call-actions">
              <button className="btn call-btn hang" onClick={reject}>
                Rechazar
              </button>
              <button className="btn call-btn answer" onClick={accept}>
                Atender
              </button>
            </div>
          </>
        )}

        {live && (
          <>
            <h2>{state.phase === 'connecting' ? 'Conectando…' : 'En llamada'}</h2>
            <p className="muted">
              <CallTimer since={state.connectedAt} />
            </p>
            <div className="quick-replies">
              {QUICK_REPLIES.map((r) => (
                <button
                  key={r}
                  className="btn small"
                  disabled={state.sentReplies.includes(r)}
                  onClick={() => sendQuick(r)}
                >
                  {r}
                </button>
              ))}
            </div>
            <div className="call-actions">
              {call.type !== 'RING' && (
                <button className="btn call-btn" onClick={toggleMute} aria-pressed={state.muted}>
                  {state.muted ? 'Activar micrófono' : 'Silenciar'}
                </button>
              )}
              <button className="btn call-btn hang" onClick={hangUp}>
                {call.type === 'RING' ? 'Listo' : 'Cortar'}
              </button>
            </div>
          </>
        )}

        {state.phase === 'ended' && (
          <>
            <h2>
              {state.answeredByOther
                ? `Atendió ${state.answeredByOther}`
                : state.error
                  ? 'No se pudo atender'
                  : endedText(state.endedStatus ?? 'ANSWERED')}
            </h2>
            <button className="btn" onClick={dismiss}>
              Cerrar
            </button>
          </>
        )}

        {state.error && <p className="error">{state.error}</p>}
      </div>
    </div>
  );
}
