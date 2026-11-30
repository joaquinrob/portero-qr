'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ExportButtons, Pager, SortTh } from '@/components/ListControls';
import { PageHead } from '@/components/Shell';
import {
  AdminVisit,
  CALL_TYPE_LABEL,
  formatDate,
  Paginated,
  Unit,
  VISIT_STATUS_BADGE,
  VISIT_STATUS_LABEL,
} from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useListQuery } from '@/lib/useListQuery';

type SortField = 'startedAt' | 'status' | 'type' | 'distanceMeters';

/** Día elegido en el filtro → inicio de ese día en la hora del navegador, en ISO. */
const dayStart = (day: string) => (day ? new Date(`${day}T00:00`).toISOString() : '');
const dayEnd = (day: string) => (day ? new Date(new Date(`${day}T00:00`).getTime() + 86_400_000).toISOString() : '');

/** Registro de visitas del edificio. */
export default function AdminVisitsPage() {
  const router = useRouter();
  const list = useListQuery<SortField>({ sortBy: 'startedAt' });
  const { data: page, error } = useApi<Paginated<AdminVisit>>(`/admin/visits?${list.query}`);
  // /admin/units es paginado: para el filtro alcanza con las primeras 100 (el máximo por página)
  const { data: unitsPage } = useApi<Paginated<Unit>>('/admin/units?limit=100');
  const units = unitsPage?.items;
  const th = { sortBy: list.sortBy, order: list.order, onSort: list.toggleSort };
  const [fromDay, setFromDay] = useState('');
  const [toDay, setToDay] = useState('');

  return (
    <>
      <PageHead title="Historial de visitas" subtitle="Todas las llamadas del portero: quién atendió, cuánto duró y desde qué dispositivo." />

      <div className="toolbar">
        <input type="search" placeholder="Buscar por mensaje, quién atendió o dispositivo" value={list.search} onChange={(e) => list.setSearch(e.target.value)} />
        <select value={list.filters.unitId ?? ''} onChange={(e) => list.setFilter('unitId', e.target.value)} aria-label="Unidad">
          <option value="">Todas las unidades</option>
          {units?.map((u) => (
            <option key={u.id} value={u.id}>
              {u.label}
            </option>
          ))}
        </select>
        <select value={list.filters.status ?? ''} onChange={(e) => list.setFilter('status', e.target.value)} aria-label="Estado">
          <option value="">Todos los estados</option>
          {(['ANSWERED', 'MISSED', 'REJECTED', 'CANCELLED'] as const).map((s) => (
            <option key={s} value={s}>
              {VISIT_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <select value={list.filters.type ?? ''} onChange={(e) => list.setFilter('type', e.target.value)} aria-label="Tipo">
          <option value="">Todos los tipos</option>
          {(['VOICE', 'VIDEO', 'RING'] as const).map((t) => (
            <option key={t} value={t}>
              {CALL_TYPE_LABEL[t]}
            </option>
          ))}
        </select>
        <label className="pager-size">
          <span className="small muted">Desde</span>
          <input
            type="date"
            value={fromDay}
            onChange={(e) => {
              setFromDay(e.target.value);
              list.setFilter('from', dayStart(e.target.value));
            }}
          />
        </label>
        <label className="pager-size">
          <span className="small muted">Hasta</span>
          <input
            type="date"
            value={toDay}
            onChange={(e) => {
              setToDay(e.target.value);
              list.setFilter('to', dayEnd(e.target.value));
            }}
          />
        </label>
      </div>
      <div className="toolbar">
        <span className="spacer" />
        <ExportButtons path="/admin/visits/export" query={list.query} fileName="visitas" formats={['xlsx', 'pdf', 'csv']} />
      </div>
      {error && <p className="error">{error}</p>}

      <div className="card table-wrap" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <SortTh field="startedAt" label="Fecha" {...th} style={{ paddingLeft: 16 }} />
              <th>Unidad</th>
              <SortTh field="type" label="Tipo" {...th} />
              <SortTh field="status" label="Estado" {...th} />
              <th>Atendió</th>
              <SortTh field="distanceMeters" label="Distancia" {...th} />
              <th>Dispositivo</th>
            </tr>
          </thead>
          <tbody>
            {page?.items.length === 0 && (
              <tr>
                <td colSpan={7} className="muted" style={{ padding: 24, textAlign: 'center' }}>
                  No hay visitas para los filtros elegidos.
                </td>
              </tr>
            )}
            {page?.items.map((v) => (
              <tr key={v.id} className="clickable" onClick={() => router.push(`/admin/historial/${v.id}`)}>
                <td style={{ paddingLeft: 16 }} className="small">
                  <Link href={`/admin/historial/${v.id}`} onClick={(e) => e.stopPropagation()}>
                    {formatDate(v.startedAt)}
                  </Link>
                </td>
                <td className="small">{v.unitLabel}</td>
                <td className="small">{CALL_TYPE_LABEL[v.type]}</td>
                <td>
                  <span className={`badge ${VISIT_STATUS_BADGE[v.status]}`}>{VISIT_STATUS_LABEL[v.status]}</span>
                  {v.reports > 0 && <span className="badge danger" style={{ marginLeft: 4 }}>Reportada</span>}
                </td>
                <td className="small">{v.answeredBy?.name ?? <span className="muted">—</span>}</td>
                <td className="small">{v.distanceMeters === null ? '—' : `${Math.round(v.distanceMeters)} m`}</td>
                <td className="small">
                  <code>{v.deviceId.slice(0, 8)}</code>
                  {v.deviceBlocked && <span className="badge danger" style={{ marginLeft: 4 }}>Bloqueado</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {page && <Pager page={list.page} limit={list.limit} total={page.total} noun="visitas" onPage={list.setPage} onLimit={list.setLimit} />}
      </div>
    </>
  );
}
