'use client';

// Ficha de una puerta: datos, estado de la cerradura, estadísticas, últimas aperturas,
// editar, probar la apertura y eliminar.

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { DoorFormDialog } from '@/components/doors/DoorFormDialog';
import { PageHead } from '@/components/Shell';
import { api } from '@/lib/api';
import { DOOR_SOURCE_LABEL, DOOR_STATE_LABEL, DoorDetail, DoorOpenSource, simulatorUrl } from '@/lib/doors';
import { formatDate } from '@/lib/types';
import { useApi } from '@/lib/useApi';

export default function DoorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: door, error, reload, setData } = useApi<DoorDetail>(`/admin/doors/${id}`);
  const [editing, setEditing] = useState(false);
  const [testing, setTesting] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (error) {
    return (
      <>
        <Link href="/admin/puertas" className="small">
          ← Volver a puertas
        </Link>
        <p className="error">{error}</p>
      </>
    );
  }
  if (!door) return <p className="muted">Cargando…</p>;

  async function testOpen() {
    setTesting(true);
    setMsg(null);
    try {
      const res = await api<{ seconds: number }>(`/admin/doors/${door!.id}/open`, { body: {} });
      setMsg({ ok: true, text: `Orden enviada: la puerta se libera ${res.seconds} s si la cerradura está conectada` });
      // La confirmación de la cerradura llega en un instante: se refresca el estado
      setTimeout(reload, 1200);
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setTesting(false);
    }
  }

  async function remove() {
    if (!confirm(`¿Eliminar la puerta "${door!.name}"? Las aperturas quedan en el historial.`)) return;
    try {
      await api(`/admin/doors/${door!.id}`, { method: 'DELETE' });
      router.replace('/admin/puertas');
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
  const sources = Object.keys(DOOR_SOURCE_LABEL) as DoorOpenSource[];

  return (
    <>
      <Link href="/admin/puertas" className="small" style={{ display: 'inline-block', marginBottom: 8 }}>
        ← Volver a puertas
      </Link>
      <PageHead
        title={door.name}
        subtitle={
          <>
            {door.isMain && <span className="badge ok">Principal</span>}{' '}
            <span className={`badge ${door.active ? '' : 'danger'}`}>{door.active ? 'Activa' : 'Desactivada'}</span>
            {door.location && <> · {door.location}</>}
          </>
        }
        actions={
          <>
            <button className="btn" onClick={() => setEditing(true)}>
              Editar
            </button>
            <button className="btn primary" disabled={testing} onClick={testOpen}>
              {testing ? 'Enviando…' : 'Probar apertura'}
            </button>
            <button className="btn danger" onClick={remove}>
              Eliminar
            </button>
          </>
        }
      />
      {msg && (
        <p className={msg.ok ? 'success' : 'error'} role="status">
          {msg.text}
        </p>
      )}

      <div className="stack" style={{ gap: 16 }}>
        <section className="card stack">
          <h2 style={{ margin: 0 }}>Datos</h2>
          <div className="field-grid">
            {field('Nombre', door.name)}
            {field('Ubicación', door.location ?? '—')}
            {field('Tiempo de apertura', `${door.openSeconds} s`)}
            {field('Principal', door.isMain ? 'Sí, se abre desde las llamadas' : 'No')}
            {field('Alta', formatDate(door.createdAt))}
            {field('Última modificación', formatDate(door.updatedAt))}
          </div>
          <label>
            Tópico MQTT
            <input value={door.mqttTopic} readOnly style={{ fontFamily: 'ui-monospace, monospace' }} />
          </label>
        </section>

        <div className="detail-grid">
          <section className="card stack">
            <h2 style={{ margin: 0 }}>Cerradura</h2>
            <p style={{ margin: 0 }}>
              {door.lastState ? (
                <span className={`badge ${door.lastState === 'OPEN' ? 'warn' : 'ok'}`}>{DOOR_STATE_LABEL[door.lastState]}</span>
              ) : (
                <span className="badge">Sin datos</span>
              )}{' '}
              <span className="small muted">
                {door.lastSeenAt ? `Último aviso: ${formatDate(door.lastSeenAt)}` : 'La cerradura todavía no se comunicó.'}
              </span>
            </p>
            <p className="small muted" style={{ margin: 0 }}>
              La cerradura recibe <code>{`{ "cmd": "open", "seconds": ${door.openSeconds} }`}</code> y responde por{' '}
              <code style={{ wordBreak: 'break-all' }}>{door.mqttTopic}/estado</code>.
            </p>
            <a className="btn small" href={simulatorUrl(door.mqttTopic)} target="_blank" rel="noopener">
              Abrir simulador de esta puerta
            </a>
          </section>

          <section className="card stack">
            <h2 style={{ margin: 0 }}>Aperturas</h2>
            <div className="stat-row">
              <div>
                <b>{door.stats.total}</b>
                <span>En total</span>
              </div>
              <div>
                <b>{door.stats.last30Days}</b>
                <span>Últimos 30 días</span>
              </div>
              <div>
                <b>{door.stats.total ? Math.round((door.stats.confirmed / door.stats.total) * 100) : 0}%</b>
                <span>Confirmadas</span>
              </div>
            </div>
            <div className="small">
              {sources.map((s) => (
                <div key={s} className="row between">
                  <span className="muted">{DOOR_SOURCE_LABEL[s]}</span>
                  <b>{door.stats.bySource[s]}</b>
                </div>
              ))}
            </div>
          </section>
        </div>

        <section className="card table-wrap" style={{ padding: 0 }}>
          <h2 style={{ margin: 0, padding: '16px 16px 8px' }}>Últimas aperturas</h2>
          <table>
            <thead>
              <tr>
                <th style={{ paddingLeft: 16 }}>Fecha</th>
                <th>Quién</th>
                <th>Origen</th>
                <th>Visita</th>
                <th>Cerradura</th>
              </tr>
            </thead>
            <tbody>
              {door.recentOpens.length === 0 && (
                <tr>
                  <td colSpan={5} className="muted" style={{ padding: 24, textAlign: 'center' }}>
                    Esta puerta todavía no se abrió desde la app.
                  </td>
                </tr>
              )}
              {door.recentOpens.map((e) => (
                <tr key={e.id}>
                  <td className="small" style={{ paddingLeft: 16 }}>
                    {formatDate(e.createdAt)}
                  </td>
                  <td className="small">{e.user?.name ?? <span className="muted">Cuenta eliminada</span>}</td>
                  <td className="small">{DOOR_SOURCE_LABEL[e.source]}</td>
                  <td className="small">
                    {e.visit ? <Link href={`/admin/historial/${e.visit.id}`}>{e.visit.unitLabel}</Link> : '—'}
                  </td>
                  <td>
                    <span className={`badge ${e.confirmed ? 'ok' : 'warn'}`}>{e.confirmed ? 'Confirmó' : 'Sin respuesta'}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      {editing && (
        <DoorFormDialog
          door={door}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            setEditing(false);
            setData(saved);
            setMsg({ ok: true, text: 'Puerta actualizada' });
          }}
        />
      )}
    </>
  );
}
