'use client';

import { useState } from 'react';
import { Pager, SortTh, Tabs } from '@/components/ListControls';
import { PageHead } from '@/components/Shell';
import { api } from '@/lib/api';
import {
  AbuseReport,
  CALL_TYPE_LABEL,
  DeviceBlock,
  deviceLabel,
  formatDate,
  Paginated,
  REPORT_STATUS_LABEL,
  ReportStatus,
} from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useListQuery } from '@/lib/useListQuery';

const STATUS_BADGE: Record<ReportStatus, string> = { OPEN: 'warn', REVIEWED: 'ok', DISMISSED: '' };

/** Módulo 08 · Reportes de abuso y bloqueos de toda la plataforma. */
export default function PlatformReportsPage() {
  const [view, setView] = useState<'reportes' | 'bloqueos'>('reportes');
  return (
    <>
      <PageHead title="Reportes y bloqueos" subtitle="Lo que reportan los residentes y los dispositivos bloqueados por cada edificio." />
      <Tabs
        value={view}
        onChange={setView}
        options={[
          { value: 'reportes', label: 'Reportes de abuso' },
          { value: 'bloqueos', label: 'Dispositivos bloqueados' },
        ]}
      />
      {view === 'reportes' ? <Reports /> : <Blocks />}
    </>
  );
}

function Reports() {
  const list = useListQuery<'createdAt' | 'status'>({ sortBy: 'createdAt', filters: { status: 'OPEN' } });
  const { data, error, reload } = useApi<Paginated<AbuseReport>>(`/platform/reports?${list.query}`);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const th = { sortBy: list.sortBy, order: list.order, onSort: list.toggleSort };

  async function setStatus(r: AbuseReport, status: ReportStatus) {
    setMsg(null);
    try {
      await api(`/platform/reports/${r.id}`, { method: 'PATCH', body: { status } });
      setMsg({ ok: true, text: `Reporte marcado como ${REPORT_STATUS_LABEL[status].toLowerCase()}` });
      reload();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
  }

  return (
    <>
      <div className="toolbar">
        <input type="search" placeholder="Buscar por motivo, edificio o residente" value={list.search} onChange={(e) => list.setSearch(e.target.value)} />
        <select value={list.filters.status ?? ''} onChange={(e) => list.setFilter('status', e.target.value)} aria-label="Estado">
          <option value="">Todos</option>
          {(Object.keys(REPORT_STATUS_LABEL) as ReportStatus[]).map((s) => (
            <option key={s} value={s}>
              {REPORT_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        {msg && <span className={msg.ok ? 'success' : 'error'}>{msg.text}</span>}
      </div>
      {error && <p className="error">{error}</p>}

      <div className="card table-wrap" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <SortTh field="createdAt" label="Fecha" {...th} style={{ paddingLeft: 16 }} />
              <th>Edificio</th>
              <th>Visita</th>
              <th>Motivo</th>
              <th>Dispositivo</th>
              <SortTh field="status" label="Estado" {...th} />
              <th />
            </tr>
          </thead>
          <tbody>
            {data?.items.length === 0 && (
              <tr>
                <td colSpan={7} className="muted" style={{ padding: 24, textAlign: 'center' }}>
                  No hay reportes para revisar.
                </td>
              </tr>
            )}
            {data?.items.map((r) => (
              <tr key={r.id}>
                <td style={{ paddingLeft: 16 }} className="small">
                  {formatDate(r.createdAt)}
                </td>
                <td className="small">{r.building.name}</td>
                <td className="small">
                  {r.visit ? (
                    <>
                      {CALL_TYPE_LABEL[r.visit.type]} a {r.visit.unitLabel}
                      <div className="muted">{formatDate(r.visit.startedAt)}</div>
                    </>
                  ) : (
                    '—'
                  )}
                </td>
                <td>
                  “{r.reason}”<div className="small muted">{r.reportedBy?.name ?? 'Residente'}</div>
                </td>
                <td className="small">
                  {r.deviceId ? <code>{r.deviceId.slice(0, 8)}</code> : '—'}
                  {r.deviceReports > 1 && <div className="muted">{r.deviceReports} reportes</div>}
                  {r.deviceBlocked && <span className="badge danger">Bloqueado</span>}
                </td>
                <td>
                  <span className={`badge ${STATUS_BADGE[r.status]}`}>{REPORT_STATUS_LABEL[r.status]}</span>
                  {r.reviewedBy && <div className="small muted">{r.reviewedBy.name}</div>}
                </td>
                <td>
                  <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                    {r.status === 'OPEN' ? (
                      <>
                        <button className="btn small" onClick={() => setStatus(r, 'REVIEWED')}>
                          Revisado
                        </button>
                        <button className="btn small" onClick={() => setStatus(r, 'DISMISSED')}>
                          Descartar
                        </button>
                      </>
                    ) : (
                      <button className="btn small" onClick={() => setStatus(r, 'OPEN')}>
                        Reabrir
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && <Pager page={list.page} limit={list.limit} total={data.total} noun="reportes" onPage={list.setPage} onLimit={list.setLimit} />}
      </div>
    </>
  );
}

function Blocks() {
  const list = useListQuery<'createdAt' | 'expiresAt'>({ sortBy: 'createdAt' });
  const { data, error } = useApi<Paginated<DeviceBlock>>(`/platform/devices/blocked?${list.query}`);
  const th = { sortBy: list.sortBy, order: list.order, onSort: list.toggleSort };

  return (
    <>
      <div className="toolbar">
        <input type="search" placeholder="Buscar por motivo, edificio o dispositivo" value={list.search} onChange={(e) => list.setSearch(e.target.value)} />
      </div>
      {error && <p className="error">{error}</p>}
      <div className="card table-wrap" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <th style={{ paddingLeft: 16 }}>Dispositivo</th>
              <th>Edificio</th>
              <th>Motivo</th>
              <SortTh field="createdAt" label="Bloqueado" {...th} />
              <SortTh field="expiresAt" label="Vence" {...th} />
            </tr>
          </thead>
          <tbody>
            {data?.items.length === 0 && (
              <tr>
                <td colSpan={5} className="muted" style={{ padding: 24, textAlign: 'center' }}>
                  No hay dispositivos bloqueados.
                </td>
              </tr>
            )}
            {data?.items.map((b) => (
              <tr key={b.id}>
                <td style={{ paddingLeft: 16 }}>
                  <code>{deviceLabel(b.deviceId, b.device.userAgent)}</code>
                </td>
                <td className="small">{b.building.name}</td>
                <td>{b.reason}</td>
                <td className="small">
                  {formatDate(b.createdAt)}
                  {b.createdBy && <div className="muted">por {b.createdBy.name}</div>}
                </td>
                <td className="small">{b.expiresAt ? formatDate(b.expiresAt) : 'Sin vencimiento'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && <Pager page={list.page} limit={list.limit} total={data.total} noun="bloqueos" onPage={list.setPage} onLimit={list.setLimit} />}
      </div>
    </>
  );
}
