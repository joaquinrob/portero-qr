'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { CallType } from '@/lib/calls/socket';
import { useVisitorCall } from '@/lib/calls/useVisitorCall';
import { PublicBuilding, PublicUnit } from '@/lib/types';
import { GuestPassEntry } from './GuestPassEntry';
import { VisitorCallScreen } from './VisitorCallScreen';

/** El visitorToken dura 15 min: se renueva un poco antes, solo si no hay una llamada en curso. */
const RENEW_AFTER_MS = 13 * 60 * 1000;

interface Props {
  building: PublicBuilding & { distanceMeters: number };
  visitorToken: string;
  validatedAt: number;
  onRenew: () => void;
}

export function Doorbell({ building, visitorToken, validatedAt, onRenew }: Props) {
  const visitorCall = useVisitorCall(visitorToken);
  const { state, connected, call } = visitorCall;
  const [units, setUnits] = useState<PublicUnit[] | null>(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<PublicUnit | null>(null);
  const [passMode, setPassMode] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      const q = search.trim();
      api<PublicUnit[]>(`/public/units${q ? `?q=${encodeURIComponent(q)}` : ''}`, { token: visitorToken })
        .then((list) => {
          setUnits(list);
          setError('');
        })
        .catch((err) => setError((err as Error).message));
    }, 200);
    return () => clearTimeout(t);
  }, [search, visitorToken]);

  const idle = state.phase === 'idle' || state.phase === 'ended';
  useEffect(() => {
    if (!idle) return;
    const id = window.setInterval(() => {
      if (Date.now() - validatedAt > RENEW_AFTER_MS) onRenew();
    }, 30_000);
    return () => window.clearInterval(id);
  }, [idle, validatedAt, onRenew]);

  if (state.phase !== 'idle' && selected) {
    return <VisitorCallScreen unit={selected} visitorCall={visitorCall} onClose={() => visitorCall.reset()} />;
  }

  return (
    <main className="portero">
      <div className="portero-card stack">
        <div className="row between" style={{ alignItems: 'flex-start' }}>
          <div>
            <p className="eyebrow">Portero virtual</p>
            <h1 style={{ margin: 0 }}>{building.name}</h1>
            <p className="small muted" style={{ margin: 0 }}>
              {building.address} · estás a {building.distanceMeters} m
            </p>
          </div>
          <span className={`badge ${connected ? 'ok' : 'warn'}`}>{connected ? 'Listo' : 'Conectando…'}</span>
        </div>

        {passMode ? (
          <GuestPassEntry visitorToken={visitorToken} onBack={() => setPassMode(false)} />
        ) : selected ? (
          <UnitPanel
            unit={selected}
            connected={connected}
            visitorCall={visitorCall}
            onBack={() => setSelected(null)}
            onCall={(type, text) => call(selected.id, type, text)}
          />
        ) : (
          <>
            <label>
              Buscá el departamento
              <input
                type="search"
                inputMode="search"
                placeholder="Piso, departamento o nombre (ej. 3B)"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoComplete="off"
              />
            </label>
            {error && <p className="error">{error}</p>}
            {!units && !error && <p className="muted">Cargando unidades…</p>}
            {units?.length === 0 && <p className="muted">No hay unidades que coincidan con “{search}”.</p>}
            <ul className="unit-list">
              {units?.map((u) => (
                <li key={u.id}>
                  <button className="unit-item" onClick={() => setSelected(u)}>
                    <span className="unit-label">{u.label}</span>
                    <span className="unit-name">{u.displayText ?? ' '}</span>
                    {u.dnd && <span className="badge warn">No molestar</span>}
                    {!u.hasResidents && <span className="badge">Sin residentes</span>}
                  </button>
                </li>
              ))}
            </ul>
            <button className="link-btn" onClick={() => setPassMode(true)}>
              Tengo un pase de invitado
            </button>
          </>
        )}
        {state.error && <p className="error">{state.error}</p>}
      </div>
    </main>
  );
}

function UnitPanel({
  unit,
  connected,
  visitorCall,
  onBack,
  onCall,
}: {
  unit: PublicUnit;
  connected: boolean;
  visitorCall: ReturnType<typeof useVisitorCall>;
  onBack: () => void;
  onCall: (type: CallType, text?: string) => void;
}) {
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(false);
  const [noteError, setNoteError] = useState('');
  const [busy, setBusy] = useState(false);
  const canCall = connected && !unit.dnd && unit.hasResidents;

  async function leave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNoteError('');
    try {
      await visitorCall.leaveMessage(note, unit.id, undefined);
      setNote('');
      setSent(true);
    } catch (err) {
      setNoteError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <button className="link-btn" style={{ alignSelf: 'flex-start' }} onClick={onBack}>
        ← Elegir otra unidad
      </button>
      <div>
        <h2 style={{ margin: 0, fontSize: '2rem' }}>{unit.label}</h2>
        {unit.displayText && <p className="muted" style={{ margin: 0 }}>{unit.displayText}</p>}
      </div>

      {unit.dnd && (
        <p className="call-text">Esta unidad está en “no molestar”. No recibe llamadas ahora, pero podés dejarle un mensaje.</p>
      )}
      {!unit.hasResidents && <p className="call-text">Nadie usa el portero en esta unidad todavía.</p>}

      {canCall && (
        <>
          <label>
            Aviso para acompañar la llamada (opcional)
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={280} placeholder="Ej.: Delivery de la farmacia" />
          </label>
          <div className="visitor-actions">
            <button className="btn primary call-btn" onClick={() => onCall('VOICE', text)}>
              📞 Llamar
            </button>
            <button className="btn primary call-btn" onClick={() => onCall('VIDEO', text)}>
              🎥 Video
            </button>
            <button className="btn call-btn" onClick={() => onCall('RING', text)}>
              🔔 Timbre
            </button>
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            En la videollamada te ven a vos; del otro lado solo se escucha la voz.
          </p>
        </>
      )}

      {unit.hasResidents && (
        <form className="stack" onSubmit={leave}>
          <label>
            {canCall ? 'O dejale un mensaje' : 'Dejale un mensaje'}
            <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} placeholder="Ej.: Paquete para el 3° B, lo dejé en portería" required />
          </label>
          <button className="btn" disabled={busy || !note.trim()}>
            Enviar mensaje
          </button>
          {sent && <p className="success">Mensaje enviado. Le llega una notificación al celular.</p>}
          {noteError && <p className="error">{noteError}</p>}
        </form>
      )}
    </div>
  );
}
