'use client';

// "Abrir puerta" del residente fuera de una llamada (POST /door/open, origen RESIDENT_APP).
// Un botón por puerta activa del edificio (entrada, cochera…), la principal primero.
// Pide confirmar para que un toque sin querer no abra el edificio. La confirmación de la cerradura
// llega por el socket de ResidentCalls (evento DOOR_OPENED_EVENT).

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { DOOR_OPENED_EVENT, DoorOpened } from '@/lib/calls/socket';
import { ResidentDoor } from '@/lib/doors';
import { useSession } from '@/lib/session';
import { useApi } from '@/lib/useApi';

type Status =
  | { s: 'idle' }
  | { s: 'confirm' }
  | { s: 'sending' }
  | { s: 'sent' | 'confirmed'; seconds: number; eventId: string }
  | { s: 'error'; message: string };

const CONFIRM_MS = 5000;
const RESULT_MS = 8000;

export function DoorButton() {
  const { user } = useSession();
  const hasLock = user?.role === 'RESIDENT' && !!user.building && user.building.lockType !== 'NONE';
  const { data: doors } = useApi<ResidentDoor[]>(hasLock ? '/doors' : null);

  if (!hasLock || !doors?.length) return null;

  return (
    <section className="card stack door-card-list" aria-label="Abrir puertas">
      <div>
        <h2 style={{ margin: 0 }}>{doors.length === 1 ? 'Puerta de entrada' : 'Puertas'}</h2>
        <p className="muted small" style={{ margin: 0 }}>
          Abrilas a distancia, por ejemplo cuando llega alguien que esperabas.
        </p>
      </div>
      {doors.map((d) => (
        <DoorRow key={d.id} door={d} />
      ))}
    </section>
  );
}

function DoorRow({ door }: { door: ResidentDoor }) {
  const [status, setStatus] = useState<Status>({ s: 'idle' });
  const timer = useRef<number | undefined>(undefined);
  const eventRef = useRef<string | null>(null);
  // La confirmación puede llegar por el socket antes que la respuesta del POST
  const confirmedRef = useRef(new Set<string>());

  const later = (ms: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setStatus({ s: 'idle' }), ms);
  };

  useEffect(() => {
    const onOpened = (e: Event) => {
      const msg = (e as CustomEvent<DoorOpened>).detail;
      if (!msg.confirmed) return;
      confirmedRef.current.add(msg.eventId);
      if (msg.eventId !== eventRef.current) return;
      setStatus((st) => (st.s === 'sent' ? { ...st, s: 'confirmed' } : st));
      later(RESULT_MS);
    };
    window.addEventListener(DOOR_OPENED_EVENT, onOpened);
    return () => {
      window.removeEventListener(DOOR_OPENED_EVENT, onOpened);
      window.clearTimeout(timer.current);
    };
  }, []);

  async function open() {
    window.clearTimeout(timer.current);
    setStatus({ s: 'sending' });
    try {
      const res = await api<{ eventId: string; seconds: number; confirmed: boolean }>('/door/open', {
        body: { doorId: door.id },
      });
      eventRef.current = res.eventId;
      const confirmed = res.confirmed || confirmedRef.current.has(res.eventId);
      setStatus({ s: confirmed ? 'confirmed' : 'sent', seconds: res.seconds, eventId: res.eventId });
    } catch (err) {
      setStatus({ s: 'error', message: (err as Error).message });
    }
    later(RESULT_MS);
  }

  return (
    <div className="door-card" aria-live="polite">
      <div>
        <b>{door.name}</b>
        {door.isMain && <span className="badge" style={{ marginLeft: 6 }}>Principal</span>}
        <p className="muted small" style={{ margin: 0 }}>
          {status.s === 'idle' && `Queda liberada ${door.openSeconds} s`}
          {status.s === 'confirm' && `¿Abrir ${door.name.toLowerCase()}?`}
          {status.s === 'sending' && 'Enviando la orden…'}
          {status.s === 'sent' && 'Orden enviada. Esperando que la cerradura responda…'}
          {status.s === 'error' && <span className="error">{status.message}</span>}
        </p>
        {status.s === 'confirmed' && (
          <p className="success" style={{ margin: 0 }}>
            🔓 Abierta por {status.seconds} s
          </p>
        )}
      </div>
      <div className="row" style={{ gap: 8 }}>
        {status.s === 'confirm' ? (
          <>
            <button className="btn" onClick={() => setStatus({ s: 'idle' })}>
              Cancelar
            </button>
            <button className="btn door" onClick={open}>
              Sí, abrir
            </button>
          </>
        ) : (
          <button
            className="btn door"
            disabled={status.s === 'sending'}
            aria-label={`Abrir ${door.name}`}
            onClick={() => {
              setStatus({ s: 'confirm' });
              later(CONFIRM_MS);
            }}
          >
            🔓 Abrir
          </button>
        )}
      </div>
    </div>
  );
}
