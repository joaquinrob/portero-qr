'use client';

import { useEffect, useState } from 'react';
import { PageHead } from '@/components/Shell';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { DisplayMode, formatDate, MyUnit, UnitMembers, unitText } from '@/lib/types';
import { useApi } from '@/lib/useApi';

type Msg = { ok: boolean; text: string } | null;

export default function MyUnitPage() {
  const { user } = useSession();
  const [unitId, setUnitId] = useState(user?.units[0]?.id ?? '');
  const scope = unitId ? `?unitId=${unitId}` : '';
  const { data: unit, error, reload } = useApi<MyUnit>(`/me/unit${scope}`);
  const members = useApi<UnitMembers>(`/me/unit/members${scope}`);

  return (
    <>
      <PageHead
        title="Mi unidad"
        subtitle={unit ? `${unit.label} · ${unit.myRole === 'TITULAR' ? 'Titular' : 'Conviviente'}` : undefined}
        actions={
          user && user.units.length > 1 ? (
            <select value={unitId} onChange={(e) => setUnitId(e.target.value)} aria-label="Unidad">
              {user.units.map((u) => (
                <option key={u.id} value={u.id}>
                  {unitText(u)}
                </option>
              ))}
            </select>
          ) : undefined
        }
      />
      {error && <p className="error">{error}</p>}
      {unit && (
        <div className="stack" style={{ gap: 20 }}>
          <DisplaySettings key={`d-${unit.id}`} unit={unit} scope={scope} onSaved={reload} />
          <DndSettings key={`n-${unit.id}`} unit={unit} scope={scope} onSaved={reload} />
          {members.data && <Housemates data={members.data} scope={scope} onChange={members.reload} />}
        </div>
      )}
    </>
  );
}

const MODES: { value: DisplayMode; label: string; help: string }[] = [
  { value: 'UNIT_ONLY', label: 'Solo la unidad', help: 'El visitante ve únicamente el piso y el departamento.' },
  { value: 'NAME', label: 'Nombre', help: 'Para que te encuentren por tu nombre (ej. delivery).' },
  { value: 'ALIAS', label: 'Alias', help: 'Un nombre a elección, sin revelar el tuyo (ej. “Familia G.”).' },
];

function DisplaySettings({ unit, scope, onSaved }: { unit: MyUnit; scope: string; onSaved: () => void }) {
  const [mode, setMode] = useState<DisplayMode>(unit.displayMode);
  const [displayName, setDisplayName] = useState(unit.displayName ?? '');
  const [alias, setAlias] = useState(unit.alias ?? '');
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const preview = mode === 'NAME' ? displayName.trim() : mode === 'ALIAS' ? alias.trim() : '';

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await api(`/me/unit${scope}`, { method: 'PATCH', body: { displayMode: mode, displayName, alias } });
      setMsg({ ok: true, text: 'Guardado' });
      onSaved();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card stack" onSubmit={save}>
      <h2 style={{ margin: 0 }}>Cómo aparecés en el portero</h2>
      <div className="grid-2">
        <div className="stack">
          {MODES.map((m) => (
            <label key={m.value} className="checkbox" style={{ alignItems: 'flex-start' }}>
              <input type="radio" name="displayMode" checked={mode === m.value} onChange={() => setMode(m.value)} />
              <span>
                <b>{m.label}</b>
                <span className="small muted" style={{ display: 'block' }}>{m.help}</span>
              </span>
            </label>
          ))}
          {mode === 'NAME' && (
            <label>
              Nombre visible
              <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={40} placeholder="Si lo dejás vacío se usa el de tu cuenta" />
            </label>
          )}
          {mode === 'ALIAS' && (
            <label>
              Alias
              <input value={alias} onChange={(e) => setAlias(e.target.value)} maxLength={40} placeholder="Ej.: Familia G." required />
            </label>
          )}
        </div>
        <div>
          <p className="small muted" style={{ marginBottom: 6 }}>Vista previa del listado</p>
          <div className="preview-box">
            <div className="unit-item" style={{ cursor: 'default' }}>
              <span className="unit-label">{unit.label}</span>
              <span className="unit-name">{preview || ' '}</span>
            </div>
          </div>
          <p className="small muted" style={{ marginTop: 6 }}>Nunca se muestran tu correo ni tu teléfono.</p>
        </div>
      </div>
      <div className="row">
        <button className="btn primary" disabled={busy}>Guardar</button>
        {msg && <span className={msg.ok ? 'success' : 'error'}>{msg.text}</span>}
      </div>
    </form>
  );
}

function DndSettings({ unit, scope, onSaved }: { unit: MyUnit; scope: string; onSaved: () => void }) {
  const [enabled, setEnabled] = useState(unit.dndEnabled);
  const [allDay, setAllDay] = useState(!unit.dndStart && !unit.dndEnd);
  const [start, setStart] = useState(unit.dndStart ?? '22:00');
  const [end, setEnd] = useState(unit.dndEnd ?? '08:00');
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => setMsg(null), [enabled, allDay, start, end]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api(`/me/unit${scope}`, {
        method: 'PATCH',
        body: { dndEnabled: enabled, dndStart: allDay ? null : start, dndEnd: allDay ? null : end },
      });
      setMsg({ ok: true, text: 'Guardado' });
      onSaved();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card stack" onSubmit={save}>
      <div className="row between">
        <h2 style={{ margin: 0 }}>No molestar</h2>
        {unit.dndActive ? <span className="badge warn">Activo ahora</span> : <span className="badge">Inactivo ahora</span>}
      </div>
      <p className="muted" style={{ margin: 0 }}>
        En ese horario el portero no te llama: el visitante ve que no recibís llamadas y puede dejarte un mensaje.
      </p>
      <label className="checkbox">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        Activar “no molestar”
      </label>
      {enabled && (
        <>
          <label className="checkbox">
            <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
            Todo el día (hasta que lo desactive)
          </label>
          {!allDay && (
            <div className="row">
              <label>
                Desde
                <input type="time" value={start} onChange={(e) => setStart(e.target.value)} required />
              </label>
              <label>
                Hasta
                <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} required />
              </label>
              <p className="small muted" style={{ margin: 0, alignSelf: 'flex-end' }}>
                Hora de Argentina. Si “hasta” es menor, sigue al día siguiente.
              </p>
            </div>
          )}
        </>
      )}
      <div className="row">
        <button className="btn primary" disabled={busy}>Guardar</button>
        {msg && <span className={msg.ok ? 'success' : 'error'}>{msg.text}</span>}
      </div>
    </form>
  );
}

function Housemates({ data, scope, onChange }: { data: UnitMembers; scope: string; onChange: () => void }) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>, ok: string) {
    setBusy(true);
    setMsg(null);
    try {
      await action();
      setMsg({ ok: true, text: ok });
      onChange();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card stack">
      <h2 style={{ margin: 0 }}>Convivientes</h2>
      <p className="muted" style={{ margin: 0 }}>Todos los que viven en la unidad reciben las llamadas del portero en su celular.</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Rol</th>
              <th>Último ingreso</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data.members.map((m) => (
              <tr key={m.user.id}>
                <td>
                  <b>{m.user.name}</b> {m.isMe && <span className="badge">vos</span>}
                  <div className="small muted">{m.user.email}</div>
                </td>
                <td className="small">{m.role === 'TITULAR' ? 'Titular' : 'Conviviente'}</td>
                <td className="small">{formatDate(m.user.lastLoginAt)}</td>
                <td>
                  {data.canManage && !m.isMe && m.role === 'CONVIVIENTE' && (
                    <button
                      className="btn small danger"
                      disabled={busy}
                      onClick={() => {
                        if (confirm(`¿Quitar a ${m.user.name} de la unidad? Deja de recibir las llamadas.`)) {
                          run(() => api(`/me/unit/members/${m.user.id}${scope}`, { method: 'DELETE' }), `${m.user.name} ya no está en la unidad`);
                        }
                      }}
                    >
                      Quitar
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {data.invitations.map((inv) => (
              <tr key={inv.id}>
                <td>
                  {inv.name}
                  <div className="small muted">{inv.email}</div>
                </td>
                <td>
                  <span className="badge warn">Invitación pendiente</span>
                </td>
                <td className="small muted">Vence {formatDate(inv.expiresAt, false)}</td>
                <td>
                  {data.canManage && (
                    <button className="btn small" disabled={busy} onClick={() => run(() => api(`/me/unit/invitations/${inv.id}${scope}`, { method: 'DELETE' }), 'Invitación anulada')}>
                      Anular
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data.canManage ? (
        <form
          className="row"
          style={{ alignItems: 'flex-end' }}
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await api(`/me/unit/members${scope}`, { body: { email, name } });
              setEmail('');
              setName('');
            }, `Le mandamos la invitación a ${email}`);
          }}
        >
          <label style={{ flex: 1, minWidth: 180 }}>
            Nombre
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
          </label>
          <label style={{ flex: 1, minWidth: 200 }}>
            Correo
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <button className="btn primary" disabled={busy}>Invitar conviviente</button>
        </form>
      ) : (
        <p className="small muted" style={{ margin: 0 }}>Solo el titular de la unidad puede invitar o quitar convivientes.</p>
      )}
      {msg && <p className={msg.ok ? 'success' : 'error'} style={{ margin: 0 }}>{msg.text}</p>}
    </section>
  );
}
