'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ExportButtons, Pager, SortTh } from '@/components/ListControls';
import { PageHead } from '@/components/Shell';
import { formatDate, GuestPass, Paginated, PASS_STATUS_BADGE, PASS_STATUS_LABEL, PassStatus } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useListQuery } from '@/lib/useListQuery';

type SortField = 'createdAt' | 'validFrom' | 'validTo' | 'guestName' | 'code';

/** Listado de pases de invitado con búsqueda, filtros, orden, paginado y exportación. */
export default function GuestPassesPage() {
  const router = useRouter();
  const list = useListQuery<SortField>({ sortBy: 'validFrom' });
  const { data, error, loading } = useApi<Paginated<GuestPass>>(`/me/guest-passes?${list.query}`);
  const th = { sortBy: list.sortBy, order: list.order, onSort: list.toggleSort };

  return (
    <>
      <PageHead
        title="Invitados"
        subtitle="Pases con día y horario para que tus invitados avisen que llegaron."
        actions={
          <Link href="/residente/invitados/nuevo" className="btn primary">
            Nuevo pase
          </Link>
        }
      />

      <div className="toolbar">
        <input type="search" placeholder="Buscar por invitado o código" value={list.search} onChange={(e) => list.setSearch(e.target.value)} />
        <select value={list.filters.status ?? ''} onChange={(e) => list.setFilter('status', e.target.value)} aria-label="Estado">
          <option value="">Todos los estados</option>
          {(Object.keys(PASS_STATUS_LABEL) as PassStatus[]).map((s) => (
            <option key={s} value={s}>
              {PASS_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <span className="spacer" />
        <ExportButtons path="/me/guest-passes/export" query={list.query} fileName="pases-de-invitado" formats={['xlsx', 'pdf', 'csv']} />
      </div>
      {error && <p className="error">{error}</p>}

      <div className="card table-wrap" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <SortTh field="code" label="Código" {...th} style={{ paddingLeft: 16 }} />
              <SortTh field="guestName" label="Invitado" {...th} />
              <th>Unidad</th>
              <SortTh field="validFrom" label="Desde" {...th} />
              <SortTh field="validTo" label="Hasta" {...th} />
              <th>Estado</th>
              <SortTh field="createdAt" label="Creado" {...th} />
            </tr>
          </thead>
          <tbody>
            {data?.items.length === 0 && (
              <tr>
                <td colSpan={7} className="muted" style={{ padding: 24, textAlign: 'center' }}>
                  {list.q || list.filters.status ? 'No hay pases que coincidan.' : 'Todavía no creaste pases de invitado.'}
                </td>
              </tr>
            )}
            {data?.items.map((p) => (
              <tr key={p.id} className="clickable" onClick={() => router.push(`/residente/invitados/${p.id}`)}>
                <td style={{ paddingLeft: 16 }}>
                  <Link href={`/residente/invitados/${p.id}`} onClick={(e) => e.stopPropagation()}>
                    <code>{p.code}</code>
                  </Link>
                </td>
                <td>
                  <b>{p.guestName}</b>
                  {p.createdBy && <div className="small muted">por {p.createdBy.name}</div>}
                </td>
                <td className="small">{p.unitLabel}</td>
                <td className="small">{formatDate(p.validFrom)}</td>
                <td className="small">{formatDate(p.validTo)}</td>
                <td>
                  <span className={`badge ${PASS_STATUS_BADGE[p.status]}`}>{PASS_STATUS_LABEL[p.status]}</span>
                </td>
                <td className="small muted">{formatDate(p.createdAt, false)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && (
          <Pager page={list.page} limit={list.limit} total={data.total} noun="pases" onPage={list.setPage} onLimit={list.setLimit} />
        )}
        {loading && !data && <p className="muted" style={{ padding: 16 }}>Cargando…</p>}
      </div>
    </>
  );
}
