'use client';

// Módulo 03 · Puertas (JM): tabla con alta, búsqueda, filtro, orden, paginado y exportación.

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { DoorFormDialog } from '@/components/doors/DoorFormDialog';
import { ExportButtons, Pager, SortTh } from '@/components/ListControls';
import { PageHead } from '@/components/Shell';
import { Door, DOOR_STATE_LABEL, DoorSortField } from '@/lib/doors';
import { formatDate, Paginated } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useListQuery } from '@/lib/useListQuery';
import { useSession } from '@/lib/session';

export default function DoorsPage() {
  const router = useRouter();
  const { user } = useSession();
  const list = useListQuery<DoorSortField>({ sortBy: 'name', order: 'asc' });
  const { data: page, error, reload } = useApi<Paginated<Door>>(`/admin/doors?${list.query}`);
  const th = { sortBy: list.sortBy, order: list.order, onSort: list.toggleSort };
  const [creating, setCreating] = useState(false);
  const lockOff = user?.building?.lockType === 'NONE';

  return (
    <>
      <PageHead
        title="Puertas"
        subtitle="Las puertas con cerradura eléctrica que los residentes abren desde la app."
        actions={
          <button className="btn primary" onClick={() => setCreating(true)}>
            Nueva puerta
          </button>
        }
      />
      {lockOff && (
        <p className="card small" style={{ background: '#fdf0d9' }}>
          La apertura remota está desactivada en <Link href="/admin/cerradura">Cerradura</Link>: los residentes no
          pueden abrir ninguna puerta hasta que la actives.
        </p>
      )}

      <div className="toolbar">
        <input
          type="search"
          placeholder="Buscar por nombre, ubicación o tópico"
          value={list.search}
          onChange={(e) => list.setSearch(e.target.value)}
          aria-label="Buscar puertas"
        />
        <select value={list.filters.active ?? ''} onChange={(e) => list.setFilter('active', e.target.value)} aria-label="Estado">
          <option value="">Activas y desactivadas</option>
          <option value="true">Solo activas</option>
          <option value="false">Solo desactivadas</option>
        </select>
        <span className="spacer" />
        <ExportButtons path="/admin/doors/export" query={list.query} fileName="puertas" formats={['xlsx', 'pdf', 'csv']} />
      </div>
      {error && <p className="error">{error}</p>}

      <div className="card table-wrap" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <SortTh field="name" label="Puerta" {...th} style={{ paddingLeft: 16 }} />
              <th>Tópico MQTT</th>
              <SortTh field="openSeconds" label="Apertura" {...th} />
              <th>Estado</th>
              <SortTh field="lastSeenAt" label="Último aviso" {...th} />
              <th>Aperturas 30 d</th>
              <SortTh field="createdAt" label="Alta" {...th} />
            </tr>
          </thead>
          <tbody>
            {page?.items.length === 0 && (
              <tr>
                <td colSpan={7} className="muted" style={{ padding: 24, textAlign: 'center' }}>
                  {list.q || list.filters.active ? 'No hay puertas para los filtros elegidos.' : 'Todavía no hay puertas.'}
                </td>
              </tr>
            )}
            {page?.items.map((d) => (
              <tr key={d.id} className="clickable" onClick={() => router.push(`/admin/puertas/${d.id}`)}>
                <td style={{ paddingLeft: 16 }}>
                  <Link href={`/admin/puertas/${d.id}`} onClick={(e) => e.stopPropagation()}>
                    <b>{d.name}</b>
                  </Link>
                  {d.isMain && <span className="badge ok" style={{ marginLeft: 6 }}>Principal</span>}
                  {!d.active && <span className="badge" style={{ marginLeft: 6 }}>Desactivada</span>}
                  {d.location && <div className="small muted">{d.location}</div>}
                </td>
                <td className="small">
                  <code style={{ wordBreak: 'break-all' }}>{d.mqttTopic}</code>
                </td>
                <td className="small">{d.openSeconds} s</td>
                <td>
                  {d.lastState ? (
                    <span className={`badge ${d.lastState === 'OPEN' ? 'warn' : 'ok'}`}>{DOOR_STATE_LABEL[d.lastState]}</span>
                  ) : (
                    <span className="small muted">Sin datos</span>
                  )}
                </td>
                <td className="small">{d.lastSeenAt ? formatDate(d.lastSeenAt) : '—'}</td>
                <td className="small">{d.opens30d}</td>
                <td className="small">{formatDate(d.createdAt, false)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {page && (
          <Pager page={list.page} limit={list.limit} total={page.total} noun="puertas" onPage={list.setPage} onLimit={list.setLimit} />
        )}
      </div>

      {creating && (
        <DoorFormDialog
          onClose={() => setCreating(false)}
          onSaved={(door) => {
            setCreating(false);
            reload();
            router.push(`/admin/puertas/${door.id}`);
          }}
        />
      )}
    </>
  );
}
