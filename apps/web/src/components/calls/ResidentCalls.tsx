'use client';

// Pantalla de llamada del residente (pantalla completa) + avisos de mensajes dejados.
// Va montada en el layout de /residente, así suena en cualquier página del residente.

import { useState } from 'react';
import { getToken } from '@/lib/api';
import { hasVideo } from '@/lib/calls/media-peer';
import { useRingtone } from '@/lib/calls/ringtone';
import { endedText, LeftMessage, QUICK_REPLIES } from '@/lib/calls/socket';
import { useResidentCalls } from '@/lib/calls/useResidentCalls';
import { useSession } from '@/lib/session';
import { formatDate } from '@/lib/types';
import { CallTimer, RemoteMedia, useVibrate } from './CallParts';

const TYPE_LABEL = { VOICE: 'Llamada de voz', VIDEO: 'Videollamada', RING: 'Timbre' } as const;

export function ResidentCalls() {
  const { user } = useSession();
  const token = user?.role === 'RESIDENT' ? getToken() : null;
  const calls = useResidentCalls(token);
  const { state } = calls;
  const ringing = state.phase === 'ringing';
  useRingtone(ringing);
  useVibrate(ringing);

  return (
    <>
      <LeftMessages messages={calls.leftMessages} onDismiss={calls.dismissLeftMessage} />
      {state.phase !== 'idle' && state.call && <CallScreen calls={calls} />}
    </>
  );
}

function CallScreen({ calls }: { calls: ReturnType<typeof useResidentCalls> }) {
  const { state, accept, reject, hangUp, toggleMute, sendQuick, dismiss } = calls;
  const call = state.call!;
  const live = state.phase === 'connecting' || state.phase === 'in-call';
  const showVideo = live && hasVideo(state.remoteStream);
  const [custom, setCustom] = useState('');

  return (
    <div className={`call-screen${showVideo ? ' with-video' : ''}`} role="dialog" aria-modal="true" aria-label="Llamada del portero">
      {showVideo ? (
        <RemoteMedia stream={state.remoteStream} className="call-video" />
      ) : (
        <RemoteMedia stream={state.remoteStream} />
      )}

      <header className="call-head">
        <p className="call-eyebrow">Portero · {call.unitLabel}</p>
        <h1>
          {state.phase === 'ringing' && `${TYPE_LABEL[call.type]} en la entrada`}
          {state.phase === 'connecting' && 'Conectando…'}
          {state.phase === 'in-call' && (call.type === 'RING' ? 'Timbre atendido' : 'En llamada')}
          {state.phase === 'ended' &&
            (state.answeredByOther
              ? `Atendió ${state.answeredByOther}`
              : state.error
                ? 'No se pudo atender'
                : endedText(state.endedStatus ?? 'ANSWERED'))}
        </h1>
        {live && <CallTimer since={state.connectedAt} />}
      </header>

      {!showVideo && (
        <div className={`call-avatar${state.phase === 'ringing' ? ' pulsing' : ''}`} aria-hidden>
          {call.type === 'VIDEO' ? '🎥' : call.type === 'RING' ? '🔔' : '📞'}
        </div>
      )}

      {call.text && <p className="call-bubble">“{call.text}”</p>}

      <div className="call-bottom">
        {live && (
          <>
            <div className="quick-replies">
              {QUICK_REPLIES.map((r) => (
                <button key={r} className="chip" disabled={state.sentReplies.includes(r)} onClick={() => sendQuick(r)}>
                  {r}
                </button>
              ))}
            </div>
            <form
              className="call-reply"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await sendQuick(custom)) setCustom('');
              }}
            >
              <input
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                placeholder="Escribile al visitante…"
                maxLength={280}
                aria-label="Mensaje para el visitante"
              />
              <button className="chip" disabled={!custom.trim()}>
                Enviar
              </button>
            </form>
            {state.sentReplies.length > 0 && (
              <p className="call-sent">Enviado: {state.sentReplies.at(-1)}</p>
            )}
          </>
        )}

        {state.error && <p className="call-error">{state.error}</p>}

        <div className="call-actions">
          {state.phase === 'ringing' && (
            <>
              <RoundButton kind="hang" icon="✕" label="Rechazar" onClick={reject} />
              <RoundButton kind="answer" icon="📞" label="Atender" onClick={accept} />
            </>
          )}
          {live && (
            <>
              {call.type !== 'RING' && (
                <RoundButton
                  kind={state.muted ? 'active' : 'neutral'}
                  icon={state.muted ? '🔇' : '🎙'}
                  label={state.muted ? 'Activar micrófono' : 'Silenciar'}
                  onClick={toggleMute}
                  pressed={state.muted}
                />
              )}
              <RoundButton
                kind="hang"
                icon={call.type === 'RING' ? '✓' : '✕'}
                label={call.type === 'RING' ? 'Listo' : 'Cortar'}
                onClick={hangUp}
              />
            </>
          )}
          {state.phase === 'ended' && <RoundButton kind="neutral" icon="←" label="Cerrar" onClick={dismiss} />}
        </div>
      </div>
    </div>
  );
}

function RoundButton({
  kind,
  icon,
  label,
  onClick,
  pressed,
}: {
  kind: 'answer' | 'hang' | 'neutral' | 'active';
  icon: string;
  label: string;
  onClick: () => void;
  pressed?: boolean;
}) {
  return (
    <button className={`round-btn ${kind}`} onClick={onClick} aria-pressed={pressed}>
      <span className="round-icon" aria-hidden>
        {icon}
      </span>
      <span className="round-label">{label}</span>
    </button>
  );
}

function LeftMessages({ messages, onDismiss }: { messages: LeftMessage[]; onDismiss: (id: string) => void }) {
  if (!messages.length) return null;
  return (
    <div className="left-messages" aria-live="polite">
      {messages.map((m) => (
        <div key={m.id} className="left-message" role="status">
          <div>
            <p className="small muted" style={{ margin: 0 }}>
              Mensaje en la entrada · {m.unitLabel} · {formatDate(m.createdAt)}
            </p>
            <p style={{ margin: 0 }}>{m.text}</p>
          </div>
          <button className="btn small" onClick={() => onDismiss(m.id)}>
            Listo
          </button>
        </div>
      ))}
    </div>
  );
}
