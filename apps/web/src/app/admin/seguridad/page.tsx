'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PageHead } from '@/components/Shell';
import { api } from '@/lib/api';
import { BuildingOverview, DeviceBlock, deviceLabel, formatDate } from '@/lib/types';
import { useApi } from '@/lib/useApi';

/** Límite de llamadas y dispositivos bloqueados del edificio. */
export default function SecurityPage() {
  const { data: building, reload: reloadBuilding } = useApi<BuildingOverview>('/admin/building');
  const { data: blocks, error, reload } = useApi<DeviceBlock[]>('/admin/devices/blocked');
  const [limit, setLimit] = useState(5);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (building) setLimit(building.callLimitPerHour);
  }, [building]);

  async function saveLimit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await api('/admin/building/limits', { method: 'PATCH', body: { callLimitPerHour: limit } });
      setMsg({ ok: true, text: 'Límite actualizado' });
      reloadBuilding();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function unblock(b: DeviceBlock) {
    if (!confirm('¿Levantar el bloqueo? El dispositivo vuelve a poder llamar.')) return;
    try {
      await api(`/admin/devices/${encodeURIComponent(b.deviceId)}/block`, { method: 'DELETE' });
      setMsg({ ok: true, text: 'Bloqueo levantado' });
      reload();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
  }

  return (
    <>
      <PageHead title="Seguridad" subtitle="Cómo se evita el uso abusivo del portero." />

      <div className="grid-2" style={{ marginBottom: 20 }}>
        <form className="card stack" onSubmit={saveLimit}>
          <h2 style={{ margin: 0 }}>Límite de llamadas</h2>
          <p className="muted" style={{ margin: 0 }}>
            Cuántas llamadas por hora puede hacer un mismo celular a todo el edificio. Al superarlo, tiene que esperar.
          </p>
          <label>
            Llamadas por hora por dispositivo
            <input type="number" min={1} max={60} value={limit} onChange={(e) => setLimit(Number(e.target.value))} required />
          </label>
          <div className="row">
            <button className="btn primary" disabled={busy || !building}>
              Guardar
            </button>
            {msg && <span className={msg.ok ? 'success' : 'error'}>{msg.text}</span>}
          </div>
        </form>
        <div className="card stack">
          <h2 style={{ margin: 0 }}>Otras protecciones</h2>
          <ul className="muted" style={{ margin: 0, paddingLeft: 18 }}>
            <li>
              Solo se puede llamar a menos de <b>{building?.radiusMeters ?? '…'} m</b> de la entrada (<Link href="/admin/ubicacion">cambiar</Link>).
            </li>
            <li>
              Si el cartel se usa para molestar, <Link href="/admin/cartel">regenerá el QR</Link> y el anterior deja de funcionar.
            </li>
            <li>
              Para bloquear un dispositivo, abrí la visita en el <Link href="/admin/historial">historial</Link>.
            </li>
          </ul>
        </div>
      </div>

      <h2>Dispositivos bloqueados</h2>
      {error && <p className="error">{error}</p>}
      <div className="card table-wrap" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <th style={{ paddingLeft: 16 }}>Dispositivo</th>
              <th>Motivo</th>
              <th>Bloqueado</th>
              <th>Vence</th>
              <th>Llamadas</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {blocks?.length === 0 && (
              <tr>
                <td colSpan={6} className="muted" style={{ padding: 24, textAlign: 'center' }}>
                  No hay dispositivos bloqueados.
                </td>
              </tr>
            )}
            {blocks?.map((b) => (
              <tr key={b.id}>
                <td style={{ paddingLeft: 16 }}>
                  <code>{deviceLabel(b.deviceId, b.device.userAgent)}</code>
                </td>
                <td>{b.reason}</td>
                <td className="small">
                  {formatDate(b.createdAt)}
                  {b.createdBy && <div className="muted">por {b.createdBy.name}</div>}
                </td>
                <td className="small">{b.expiresAt ? formatDate(b.expiresAt) : 'Sin vencimiento'}</td>
                <td className="small">{b.visits ?? 0}</td>
                <td>
                  <button className="btn small" onClick={() => unblock(b)}>
                    Desbloquear
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
