'use client';

// Pantalla de llamada del residente (pantalla completa) + avisos de mensajes dejados.
// Va montada en el layout de /residente, así suena en cualquier página del residente.

import { useState } from 'react';
import { getToken } from '@/lib/api';
import { hasVideo } from '@/lib/calls/media-peer';
import { useRingtone } from '@/lib/calls/ringtone';
import { endedText, LeftMessage, QUICK_REPLIES } from '@/lib/calls/socket';
import { DoorState, useResidentCalls } from '@/lib/calls/useResidentCalls';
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
      {state.phase !== 'idle' && state.call && (
        <CallScreen calls={calls} hasLock={!!user?.building && user.building.lockType !== 'NONE'} />
      )}
    </>
  );
}

function CallScreen({ calls, hasLock }: { calls: ReturnType<typeof useResidentCalls>; hasLock: boolean }) {
  const { state, accept, reject, hangUp, toggleMute, sendQuick, openDoor, dismiss } = calls;
  const call = state.call!;
  const live = state.phase === 'connecting' || state.phase === 'in-call';
  // Se puede abrir durante la llamada o al ratito de cortar, si la atendí yo
  const answeredByMe =
    live || (state.phase === 'ended' && state.endedStatus === 'ANSWERED' && !state.answeredByOther && !state.error);
  const canOpen = hasLock && answeredByMe;
  const door = state.door;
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
        {door.status === 'sent' && <p className="call-door">🔓 Orden enviada · esperando la cerradura…</p>}
        {door.status === 'confirmed' && (
          <p className="call-door ok">🔓 Puerta abierta por {door.seconds} s</p>
        )}
        {door.status === 'error' && <p className="call-error">{door.message}</p>}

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
              {canOpen && <DoorRoundButton status={door.status} onClick={openDoor} />}
              <RoundButton
                kind="hang"
                icon={call.type === 'RING' ? '✓' : '✕'}
                label={call.type === 'RING' ? 'Listo' : 'Cortar'}
                onClick={hangUp}
              />
            </>
          )}
          {state.phase === 'ended' && (
            <>
              {canOpen && <DoorRoundButton status={door.status} onClick={openDoor} />}
              <RoundButton kind="neutral" icon="←" label="Cerrar" onClick={dismiss} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function DoorRoundButton({ status, onClick }: { status: DoorState['status']; onClick: () => void }) {
  const done = status === 'sent' || status === 'confirmed';
  return (
    <RoundButton
      kind="door"
      icon="🔓"
      label={status === 'sending' ? 'Abriendo…' : done ? 'Abrir de nuevo' : 'Abrir puerta'}
      onClick={onClick}
      disabled={status === 'sending'}
    />
  );
}

function RoundButton({
  kind,
  icon,
  label,
  onClick,
  pressed,
  disabled,
}: {
  kind: 'answer' | 'hang' | 'neutral' | 'active' | 'door';
  icon: string;
  label: string;
  onClick: () => void;
  pressed?: boolean;
  disabled?: boolean;
}) {
  return (
    <button className={`round-btn ${kind}`} onClick={onClick} aria-pressed={pressed} disabled={disabled}>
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
