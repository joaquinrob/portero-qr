'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { BlockDeviceForm } from '@/components/security/BlockDeviceForm';
import { Modal, PageHead } from '@/components/Shell';
import { api } from '@/lib/api';
import {
  AdminVisitDetail,
  CALL_TYPE_LABEL,
  deviceLabel,
  formatDate,
  REPORT_STATUS_LABEL,
  VISIT_STATUS_BADGE,
  VISIT_STATUS_LABEL,
} from '@/lib/types';
import { useApi } from '@/lib/useApi';

const DOOR_SOURCE: Record<string, string> = {
  RESIDENT_CALL: 'Desde la llamada',
  RESIDENT_APP: 'Desde la app',
  GUEST_PASS: 'Pase de invitado',
  ADMIN: 'Administración',
};

function duration(from: string | null, to: string | null) {
  if (!from || !to) return '—';
  const secs = Math.max(0, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 1000));
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')} min`;
}

/** Ficha de una visita del registro, con acceso a bloquear el dispositivo. */
export default function AdminVisitPage() {
  const { id } = useParams<{ id: string }>();
  const { data: v, error, reload } = useApi<AdminVisitDetail>(`/admin/visits/${id}`);
  const [blocking, setBlocking] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (error) return <p className="error">{error}</p>;
  if (!v) return <p className="muted">Cargando…</p>;

  async function unblock() {
    if (!confirm('¿Levantar el bloqueo? El dispositivo vuelve a poder llamar.')) return;
    try {
      await api(`/admin/devices/${v!.deviceId}/block`, { method: 'DELETE' });
      setMsg({ ok: true, text: 'Bloqueo levantado' });
      reload();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
  }

  const field = (label: string, value: string) => (
    <label>
      {label}
      <input value={value} readOnly />
    </label>
  );

  return (
    <>
      <Link href="/admin/historial" className="small" style={{ display: 'inline-block', marginBottom: 8 }}>
        ← Volver al historial
      </Link>
      <PageHead
        title={`Visita a ${v.unitLabel}`}
        subtitle={
          <>
            {formatDate(v.startedAt)} · <span className={`badge ${VISIT_STATUS_BADGE[v.status]}`}>{VISIT_STATUS_LABEL[v.status]}</span>
          </>
        }
        actions={
          v.deviceBlock ? (
            <button className="btn" onClick={unblock}>
              Levantar bloqueo
            </button>
          ) : (
            <button className="btn danger" onClick={() => setBlocking(true)}>
              Bloquear dispositivo
            </button>
          )
        }
      />
      {msg && <p className={msg.ok ? 'success' : 'error'}>{msg.text}</p>}

      <div className="stack" style={{ gap: 16 }}>
        <section className="card stack">
          <h2 style={{ margin: 0 }}>Llamada</h2>
          <div className="field-grid">
            {field('ID', v.id)}
            {field('Unidad', v.unitLabel)}
            {field('Tipo', CALL_TYPE_LABEL[v.type])}
            {field('Estado', VISIT_STATUS_LABEL[v.status])}
            {field('Inicio', formatDate(v.startedAt))}
            {field('Atendida', formatDate(v.answeredAt))}
            {field('Fin', formatDate(v.endedAt))}
            {field('Duración', duration(v.answeredAt, v.endedAt))}
            {field('Atendió', v.answeredBy?.name ?? '—')}
            {field('Distancia a la entrada', v.distanceMeters === null ? '—' : `${Math.round(v.distanceMeters)} m`)}
            {field('Puerta', v.doorOpened ? 'Se abrió' : 'No se abrió')}
          </div>
          {v.messages.length > 0 && (
            <div className="stack">
              <h3 style={{ margin: 0 }}>Mensajes</h3>
              {v.messages.map((m) => (
                <div key={m.id} className="message-item">
                  <b>{m.sender === 'VISITOR' ? 'Visitante' : 'Residente'}:</b> “{m.text}”
                  <div className="small muted">{formatDate(m.createdAt)}</div>
                </div>
              ))}
            </div>
          )}
          {v.doorEvents.length > 0 && (
            <div className="stack">
              <h3 style={{ margin: 0 }}>Aperturas de puerta</h3>
              {v.doorEvents.map((d) => (
                <div key={d.id} className="small">
                  {formatDate(d.createdAt)} · {DOOR_SOURCE[d.source] ?? d.source} · {d.confirmed ? 'confirmada por la cerradura' : 'sin confirmar'}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card stack">
          <div className="row between">
            <h2 style={{ margin: 0 }}>Dispositivo del visitante</h2>
            {v.deviceBlock && <span className="badge danger">Bloqueado</span>}
          </div>
          <div className="field-grid">
            {field('Identificador', v.deviceId)}
            {field('Equipo', deviceLabel(v.deviceId, v.device.userAgent))}
            {field('Llamadas al edificio', String(v.deviceVisits))}
            {field('Visto por última vez', formatDate(v.device.lastSeenAt))}
          </div>
          {v.deviceBlock && (
            <p className="small" style={{ margin: 0 }}>
              Bloqueado el {formatDate(v.deviceBlock.createdAt)}: “{v.deviceBlock.reason}”.{' '}
              {v.deviceBlock.expiresAt ? `Vence el ${formatDate(v.deviceBlock.expiresAt)}.` : 'Sin vencimiento.'}
            </p>
          )}
        </section>

        {v.reports.length > 0 && (
          <section className="card stack">
            <h2 style={{ margin: 0 }}>Reportes de residentes</h2>
            {v.reports.map((r) => (
              <div key={r.id} className="message-item">
                “{r.reason}”
                <div className="small muted">
                  {r.reportedBy?.name ?? 'Residente'} · {formatDate(r.createdAt)} · {REPORT_STATUS_LABEL[r.status]}
                </div>
              </div>
            ))}
          </section>
        )}
      </div>

      {blocking && (
        <Modal title="Bloquear dispositivo" onClose={() => setBlocking(false)}>
          <BlockDeviceForm
            deviceId={v.deviceId}
            onDone={() => {
              setBlocking(false);
              setMsg({ ok: true, text: 'Dispositivo bloqueado: ya no puede llamar al edificio' });
              reload();
            }}
          />
        </Modal>
      )}
    </>
  );
}
