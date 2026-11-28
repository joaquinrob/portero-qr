'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Modal, PageHead } from '@/components/Shell';
import { api } from '@/lib/api';
import { formatDate, MemberRole, Unit } from '@/lib/types';
import { useApi } from '@/lib/useApi';

type Dialog = { kind: 'add' } | { kind: 'bulk' } | { kind: 'invite'; unit: Unit } | null;

export default function UnitsPage() {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 250);
    return () => clearTimeout(t);
  }, [q]);

  const { data: units, error, reload } = useApi<Unit[]>(
    `/admin/units${debounced ? `?q=${encodeURIComponent(debounced)}` : ''}`,
  );

  async function run(action: () => Promise<unknown>, ok: string) {
    try {
      await action();
      setNotice(ok);
      reload();
    } catch (err) {
      setNotice('');
      alert((err as Error).message);
    }
  }

  return (
    <>
      <PageHead
        title="Unidades y residentes"
        subtitle="Cargá las unidades e invitá a cada residente por correo."
        actions={
          <>
            <button className="btn" onClick={() => setDialog({ kind: 'bulk' })}>Carga rápida</button>
            <button className="btn primary" onClick={() => setDialog({ kind: 'add' })}>Agregar unidad</button>
          </>
        }
      />

      <div className="row" style={{ marginBottom: 16 }}>
        <input
          placeholder="Buscar por piso, departamento, nombre o correo"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ maxWidth: 420 }}
        />
        {notice && <span className="success">{notice}</span>}
      </div>

      {error && <p className="error">{error}</p>}

      <div className="card table-wrap" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <th style={{ width: 90, paddingLeft: 16 }}>Unidad</th>
              <th>Residentes</th>
              <th>Invitaciones pendientes</th>
              <th style={{ width: 1 }} />
            </tr>
          </thead>
          <tbody>
            {units?.length === 0 && (
              <tr>
                <td colSpan={4} className="muted" style={{ padding: 24, textAlign: 'center' }}>
                  {debounced ? 'No hay unidades que coincidan.' : 'Todavía no cargaste unidades. Probá la carga rápida.'}
                </td>
              </tr>
            )}
            {units?.map((u) => (
              <tr key={u.id}>
                <td style={{ paddingLeft: 16 }}><b>{u.label}</b></td>
                <td>
                  {u.members.length === 0 && <span className="muted small">Sin residentes</span>}
                  {u.members.map((m) => (
                    <div key={m.user.id} className="row" style={{ gap: 6, marginBottom: 4 }}>
                      <span>{m.user.name}</span>
                      <span className="muted small">{m.user.email}</span>
                      {m.role === 'CONVIVIENTE' && <span className="badge">conviviente</span>}
                      <button
                        className="link-btn small"
                        onClick={() =>
                          confirm(`¿Quitar a ${m.user.name} de ${u.label}?`) &&
                          run(() => api(`/admin/units/${u.id}/members/${m.user.id}`, { method: 'DELETE' }), 'Residente quitado')
                        }
                      >
                        quitar
                      </button>
                    </div>
                  ))}
                </td>
                <td>
                  {u.invitations.map((i) => (
                    <div key={i.id} className="row" style={{ gap: 6, marginBottom: 4 }}>
                      <span className="small">{i.email}</span>
                      <span className={`badge ${new Date(i.expiresAt) < new Date() ? 'danger' : 'warn'}`}>
                        {new Date(i.expiresAt) < new Date() ? 'vencida' : `vence ${formatDate(i.expiresAt, false)}`}
                      </span>
                      <button
                        className="link-btn small"
                        onClick={() => run(() => api(`/admin/invitations/${i.id}/resend`, { method: 'POST' }), `Invitación reenviada a ${i.email}`)}
                      >
                        reenviar
                      </button>
                      <button
                        className="link-btn small"
                        onClick={() => run(() => api(`/admin/invitations/${i.id}`, { method: 'DELETE' }), 'Invitación anulada')}
                      >
                        anular
                      </button>
                    </div>
                  ))}
                </td>
                <td>
                  <div className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
                    <button className="btn small" onClick={() => setDialog({ kind: 'invite', unit: u })}>Invitar</button>
                    <button
                      className="btn small danger"
                      onClick={() =>
                        confirm(`¿Eliminar la unidad ${u.label}? Sus residentes pierden el acceso y se borra el historial de la unidad.`) &&
                        run(() => api(`/admin/units/${u.id}`, { method: 'DELETE' }), `Unidad ${u.label} eliminada`)
                      }
                    >
                      Eliminar
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {dialog?.kind === 'add' && (
        <AddUnitDialog onClose={() => setDialog(null)} onDone={(msg) => { setDialog(null); setNotice(msg); reload(); }} />
      )}
      {dialog?.kind === 'bulk' && (
        <BulkDialog onClose={() => setDialog(null)} onDone={(msg) => { setDialog(null); setNotice(msg); reload(); }} />
      )}
      {dialog?.kind === 'invite' && (
        <InviteDialog unit={dialog.unit} onClose={() => setDialog(null)} onDone={(msg) => { setDialog(null); setNotice(msg); reload(); }} />
      )}
    </>
  );
}

function useSubmit(onDone: (msg: string) => void) {
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  async function submit(e: FormEvent, action: () => Promise<string>) {
    e.preventDefault();
    setError('');
    setSending(true);
    try {
      onDone(await action());
    } catch (err) {
      setError((err as Error).message);
      setSending(false);
    }
  }
  return { error, sending, submit };
}

function AddUnitDialog({ onClose, onDone }: { onClose: () => void; onDone: (m: string) => void }) {
  const [floor, setFloor] = useState('');
  const [number, setNumber] = useState('');
  const { error, sending, submit } = useSubmit(onDone);
  return (
    <Modal title="Agregar unidad" onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) =>
          submit(e, async () => {
            const u = await api<{ label: string }>('/admin/units', { body: { floor, number } });
            return `Unidad ${u.label} creada`;
          })
        }
      >
        <div className="grid-2">
          <label>Piso<input required placeholder="PB, 1, 2…" value={floor} onChange={(e) => setFloor(e.target.value)} /></label>
          <label>Departamento<input required placeholder="A, B, 1…" value={number} onChange={(e) => setNumber(e.target.value)} /></label>
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={sending}>Crear</button>
      </form>
    </Modal>
  );
}

function BulkDialog({ onClose, onDone }: { onClose: () => void; onDone: (m: string) => void }) {
  const [floors, setFloors] = useState('PB, 1, 2, 3');
  const [numbers, setNumbers] = useState('A, B');
  const { error, sending, submit } = useSubmit(onDone);
  const split = (s: string) => s.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);
  const total = split(floors).length * split(numbers).length;

  return (
    <Modal title="Carga rápida de unidades" onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) =>
          submit(e, async () => {
            const r = await api<{ created: number; skipped: number }>('/admin/units/bulk', {
              body: { floors: split(floors), numbers: split(numbers) },
            });
            return `${r.created} unidades creadas${r.skipped ? ` (${r.skipped} ya existían)` : ''}`;
          })
        }
      >
        <label>Pisos (separados por coma)<input value={floors} onChange={(e) => setFloors(e.target.value)} /></label>
        <label>Departamentos por piso<input value={numbers} onChange={(e) => setNumbers(e.target.value)} /></label>
        <p className="muted small" style={{ margin: 0 }}>Se van a crear hasta {total} unidades. Las que ya existen se saltean.</p>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={sending || total === 0}>Crear unidades</button>
      </form>
    </Modal>
  );
}

function InviteDialog({ unit, onClose, onDone }: { unit: Unit; onClose: () => void; onDone: (m: string) => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [memberRole, setMemberRole] = useState<MemberRole>(unit.members.length ? 'CONVIVIENTE' : 'TITULAR');
  const { error, sending, submit } = useSubmit(onDone);

  return (
    <Modal title={`Invitar residente · ${unit.label}`} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) =>
          submit(e, async () => {
            await api(`/admin/units/${unit.id}/invitations`, { body: { name, email, memberRole } });
            return `Invitación enviada a ${email}`;
          })
        }
      >
        <label>Nombre<input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Correo<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>
          Rol en la unidad
          <select value={memberRole} onChange={(e) => setMemberRole(e.target.value as MemberRole)}>
            <option value="TITULAR">Titular</option>
            <option value="CONVIVIENTE">Conviviente</option>
          </select>
        </label>
        <p className="muted small" style={{ margin: 0 }}>Le llega un correo para crear su contraseña. La invitación vence en 7 días.</p>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={sending}>{sending ? 'Enviando…' : 'Enviar invitación'}</button>
      </form>
    </Modal>
  );
}
