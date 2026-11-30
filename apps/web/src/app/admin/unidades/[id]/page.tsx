'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { InviteResidentDialog } from '@/components/InviteResidentDialog';
import { PageHead } from '@/components/Shell';
import { api } from '@/lib/api';
import { formatDate, Unit } from '@/lib/types';
import { useApi } from '@/lib/useApi';

type VisitStatus = 'RINGING' | 'ANSWERED' | 'MISSED' | 'REJECTED' | 'CANCELLED';
type CallType = 'VOICE' | 'VIDEO' | 'RING';

interface UnitDetail extends Unit {
  dndEnabled: boolean;
  dndStart: string | null;
  dndEnd: string | null;
  createdAt: string;
  members: (Unit['members'][number] & { createdAt: string })[];
  stats: { totalVisits: number; last30Days: { total: number; answered: number; missed: number } };
  recentVisits: {
    id: string;
    type: CallType;
    status: VisitStatus;
    startedAt: string;
    answeredAt: string | null;
    endedAt: string | null;
    doorOpened: boolean;
  }[];
}

const STATUS: Record<VisitStatus, { text: string; badge: string }> = {
  RINGING: { text: 'Sonando', badge: 'warn' },
  ANSWERED: { text: 'Atendida', badge: 'ok' },
  MISSED: { text: 'Perdida', badge: 'danger' },
  REJECTED: { text: 'Rechazada', badge: '' },
  CANCELLED: { text: 'Cancelada', badge: '' },
};
const TYPE: Record<CallType, string> = { VOICE: 'Voz', VIDEO: 'Video', RING: 'Timbre' };

function shownAs(u: UnitDetail) {
  if (u.displayMode === 'NAME') return u.displayName ? `Nombre: ${u.displayName}` : 'Nombre (sin cargar)';
  if (u.displayMode === 'ALIAS') return u.alias ? `Alias: ${u.alias}` : 'Alias (sin cargar)';
  return 'Solo la unidad';
}

export default function UnitDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: unit, error, reload } = useApi<UnitDetail>(`/admin/units/${id}`);
  const [inviting, setInviting] = useState(false);
  const [notice, setNotice] = useState('');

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

  async function removeUnit() {
    if (!unit) return;
    if (!confirm(`¿Eliminar la unidad ${unit.label}? Sus residentes pierden el acceso y se borra el historial de la unidad.`)) return;
    try {
      await api(`/admin/units/${unit.id}`, { method: 'DELETE' });
      router.replace('/admin/unidades');
    } catch (err) {
      alert((err as Error).message);
    }
  }

  if (error) {
    return (
      <>
        <p className="error">{error}</p>
        <Link href="/admin/unidades" className="btn">Volver a unidades</Link>
      </>
    );
  }
  if (!unit) return <p className="muted">Cargando…</p>;

  const { stats } = unit;

  return (
    <>
      <p className="small" style={{ marginBottom: 8 }}>
        <Link href="/admin/unidades" className="muted">← Unidades</Link>
      </p>
      <PageHead
        title={`Unidad ${unit.label}`}
        subtitle={`Cargada el ${formatDate(unit.createdAt, false)}`}
        actions={
          <>
            <button className="btn danger" onClick={removeUnit}>Eliminar</button>
            <button className="btn primary" onClick={() => setInviting(true)}>Invitar residente</button>
          </>
        }
      />
      {notice && <p className="success">{notice}</p>}

      <div className="detail-grid">
        <section className="card stack">
          <h2>Datos</h2>
          <dl className="facts-list">
            <div><dt>Piso</dt><dd>{unit.floor}</dd></div>
            <div><dt>Departamento</dt><dd>{unit.number}</dd></div>
            <div><dt>Cómo aparece en el portero</dt><dd>{shownAs(unit)}</dd></div>
            <div>
              <dt>No molestar</dt>
              <dd>
                {unit.dndEnabled
                  ? `Activado${unit.dndStart && unit.dndEnd ? ` de ${unit.dndStart} a ${unit.dndEnd}` : ''}`
                  : 'Desactivado'}
              </dd>
            </div>
          </dl>
          <p className="muted small" style={{ margin: 0 }}>El nombre visible y el horario de no molestar los elige cada residente.</p>
        </section>

        <section className="card stack">
          <h2>Llamadas</h2>
          <div className="stat-row">
            <div><b>{stats.totalVisits}</b><span>en total</span></div>
            <div><b>{stats.last30Days.total}</b><span>últimos 30 días</span></div>
            <div><b>{stats.last30Days.answered}</b><span>atendidas</span></div>
            <div><b>{stats.last30Days.missed}</b><span>perdidas</span></div>
          </div>
        </section>
      </div>

      <section className="card" style={{ marginTop: 16 }}>
        <h2>Residentes</h2>
        {unit.members.length === 0 && <p className="muted">Todavía no hay residentes. Invitá al primero.</p>}
        {unit.members.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Último ingreso</th><th style={{ width: 1 }} /></tr>
              </thead>
              <tbody>
                {unit.members.map((m) => (
                  <tr key={m.user.id}>
                    <td>
                      {m.user.name} {!m.user.active && <span className="badge danger">inactivo</span>}
                    </td>
                    <td className="muted">{m.user.email}</td>
                    <td>{m.role === 'TITULAR' ? 'Titular' : 'Conviviente'}</td>
                    <td className="muted">{m.user.lastLoginAt ? formatDate(m.user.lastLoginAt) : 'Nunca'}</td>
                    <td>
                      <button
                        className="link-btn small"
                        onClick={() =>
                          confirm(`¿Quitar a ${m.user.name} de ${unit.label}?`) &&
                          run(() => api(`/admin/units/${unit.id}/members/${m.user.id}`, { method: 'DELETE' }), 'Residente quitado')
                        }
                      >
                        quitar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {unit.invitations.length > 0 && (
          <>
            <h3 style={{ marginTop: 20 }}>Invitaciones pendientes</h3>
            <ul className="plain-list">
              {unit.invitations.map((i) => {
                const expired = new Date(i.expiresAt) < new Date();
                return (
                  <li key={i.id} className="row" style={{ gap: 8 }}>
                    <span>{i.name}</span>
                    <span className="muted small">{i.email}</span>
                    <span className={`badge ${expired ? 'danger' : 'warn'}`}>
                      {expired ? 'vencida' : `vence ${formatDate(i.expiresAt, false)}`}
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
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      <section className="card" style={{ marginTop: 16 }}>
        <h2>Últimas llamadas</h2>
        {unit.recentVisits.length === 0 ? (
          <p className="muted">Todavía no recibió llamadas.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Fecha</th><th>Tipo</th><th>Estado</th><th>Puerta</th></tr>
              </thead>
              <tbody>
                {unit.recentVisits.map((v) => (
                  <tr key={v.id}>
                    <td>{formatDate(v.startedAt)}</td>
                    <td>{TYPE[v.type]}</td>
                    <td><span className={`badge ${STATUS[v.status].badge}`}>{STATUS[v.status].text}</span></td>
                    <td className="muted">{v.doorOpened ? 'Abierta' : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {inviting && (
        <InviteResidentDialog
          unit={unit}
          onClose={() => setInviting(false)}
          onDone={(msg) => {
            setInviting(false);
            setNotice(msg);
            reload();
          }}
        />
      )}
    </>
  );
}
