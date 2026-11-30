'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Pager, SortTh, Tabs } from '@/components/ListControls';
import { Modal, PageHead } from '@/components/Shell';
import { api } from '@/lib/api';
import {
  CALL_TYPE_LABEL,
  formatDate,
  LeftMessageItem,
  Paginated,
  ResidentVisit,
  VISIT_STATUS_BADGE,
  VISIT_STATUS_LABEL,
} from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useListQuery } from '@/lib/useListQuery';

type View = 'visitas' | 'perdidas' | 'mensajes';

export default function HistoryPage() {
  return (
    <Suspense fallback={<p className="muted">Cargando…</p>}>
      <History />
    </Suspense>
  );
}

function History() {
  const params = useSearchParams();
  const router = useRouter();
  const initial = params.get('vista');
  const view: View = initial === 'perdidas' || initial === 'mensajes' ? initial : 'visitas';

  return (
    <>
      <PageHead title="Historial" subtitle="Quién vino, las llamadas que no atendiste y los mensajes que te dejaron." />
      <Tabs
        value={view}
        onChange={(v) => router.replace(`/residente/historial?vista=${v}`)}
        options={[
          { value: 'visitas', label: 'Visitas' },
          { value: 'perdidas', label: 'Llamadas perdidas' },
          { value: 'mensajes', label: 'Mensajes' },
        ]}
      />
      {view === 'mensajes' ? <Messages /> : <Visits key={view} missedOnly={view === 'perdidas'} />}
    </>
  );
}

type VisitSort = 'startedAt' | 'status' | 'type';

function Visits({ missedOnly }: { missedOnly: boolean }) {
  const list = useListQuery<VisitSort>({ sortBy: 'startedAt', filters: missedOnly ? { status: 'MISSED' } : {} });
  const { setFilter } = list;
  const { data, error, reload } = useApi<Paginated<ResidentVisit>>(`/me/visits?${list.query}`);
  const [reporting, setReporting] = useState<ResidentVisit | null>(null);
  const th = { sortBy: list.sortBy, order: list.order, onSort: list.toggleSort };

  return (
    <>
      <div className="toolbar">
        <input type="search" placeholder="Buscar en mensajes o quién atendió" value={list.search} onChange={(e) => list.setSearch(e.target.value)} />
        {!missedOnly && (
          <select value={list.filters.status ?? ''} onChange={(e) => setFilter('status', e.target.value)} aria-label="Estado">
            <option value="">Todos los estados</option>
            {(['ANSWERED', 'MISSED', 'REJECTED', 'CANCELLED'] as const).map((s) => (
              <option key={s} value={s}>
                {VISIT_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        )}
        <select value={list.filters.type ?? ''} onChange={(e) => setFilter('type', e.target.value)} aria-label="Tipo">
          <option value="">Voz, video y timbre</option>
          {(['VOICE', 'VIDEO', 'RING'] as const).map((t) => (
            <option key={t} value={t}>
              {CALL_TYPE_LABEL[t]}
            </option>
          ))}
        </select>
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
              <th>Detalle</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data?.items.length === 0 && (
              <tr>
                <td colSpan={6} className="muted" style={{ padding: 24, textAlign: 'center' }}>
                  {missedOnly ? 'No tenés llamadas perdidas.' : 'Todavía no hay visitas registradas.'}
                </td>
              </tr>
            )}
            {data?.items.map((v) => (
              <tr key={v.id}>
                <td style={{ paddingLeft: 16 }} className="small">
                  {formatDate(v.startedAt)}
                </td>
                <td className="small">{v.unitLabel}</td>
                <td className="small">{CALL_TYPE_LABEL[v.type]}</td>
                <td>
                  <span className={`badge ${VISIT_STATUS_BADGE[v.status]}`}>{VISIT_STATUS_LABEL[v.status]}</span>
                  {v.doorOpened && <div className="small muted">Puerta abierta</div>}
                </td>
                <td className="small">
                  {v.answeredBy && <div>Atendió {v.answeredBy.name}</div>}
                  {v.messages.map((m) => (
                    <div key={m.id} className="muted">
                      {m.sender === 'VISITOR' ? 'Visitante' : 'Respuesta'}: “{m.text}”
                    </div>
                  ))}
                </td>
                <td>
                  {v.reported ? (
                    <span className="badge">Reportada</span>
                  ) : (
                    <button className="btn small" onClick={() => setReporting(v)}>
                      Reportar
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && <Pager page={list.page} limit={list.limit} total={data.total} noun="visitas" onPage={list.setPage} onLimit={list.setLimit} />}
      </div>

      {reporting && (
        <ReportModal
          visit={reporting}
          onClose={() => setReporting(null)}
          onDone={() => {
            setReporting(null);
            reload();
          }}
        />
      )}
    </>
  );
}

function ReportModal({ visit, onClose, onDone }: { visit: ResidentVisit; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <Modal title="Reportar abuso" onClose={onClose}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await api('/reports', { body: { visitId: visit.id, reason } });
            onDone();
          } catch (err) {
            setError((err as Error).message);
            setBusy(false);
          }
        }}
      >
        <p className="small muted" style={{ margin: 0 }}>
          {CALL_TYPE_LABEL[visit.type]} del {formatDate(visit.startedAt)} a {visit.unitLabel}. El reporte lo revisa la administración
          de la plataforma, que puede bloquear el dispositivo.
        </p>
        <label>
          ¿Qué pasó?
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={4} placeholder="Ej.: Tocaron el timbre varias veces de madrugada y cortaron" required />
        </label>
        <div className="row">
          <button className="btn primary" disabled={busy || !reason.trim()}>
            Enviar reporte
          </button>
          {error && <span className="error">{error}</span>}
        </div>
      </form>
    </Modal>
  );
}

function Messages() {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const query = new URLSearchParams({ page: String(page), limit: String(limit), ...(unreadOnly ? { unread: 'true' } : {}) });
  const { data, error, reload } = useApi<Paginated<LeftMessageItem> & { unreadCount: number }>(`/me/messages?${query}`);

  async function markRead(id: string) {
    await api(`/me/messages/${id}/read`, { method: 'PATCH' }).catch(() => undefined);
    reload();
  }

  return (
    <>
      <div className="toolbar">
        <label className="checkbox">
          <input
            type="checkbox"
            checked={unreadOnly}
            onChange={(e) => {
              setUnreadOnly(e.target.checked);
              setPage(1);
            }}
          />
          Solo sin leer {data ? `(${data.unreadCount})` : ''}
        </label>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="card stack" style={{ padding: 0, gap: 0 }}>
        {data?.items.length === 0 && (
          <p className="muted" style={{ padding: 24, textAlign: 'center', margin: 0 }}>
            {unreadOnly ? 'No tenés mensajes sin leer.' : 'Nadie te dejó mensajes todavía.'}
          </p>
        )}
        {data?.items.map((m) => (
          <div key={m.id} className={`message-item${m.readAt ? '' : ' unread'}`} style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
            <div className="row between">
              <div>
                <div>“{m.text}”</div>
                <div className="small muted">
                  {formatDate(m.createdAt)} · {m.unitLabel} {m.visitId ? '· después de una llamada sin atender' : ''}
                </div>
              </div>
              {!m.readAt && (
                <button className="btn small" onClick={() => markRead(m.id)}>
                  Marcar como leído
                </button>
              )}
            </div>
          </div>
        ))}
        {data && (
          <Pager
            page={page}
            limit={limit}
            total={data.total}
            noun="mensajes"
            onPage={setPage}
            onLimit={(n) => {
              setLimit(n);
              setPage(1);
            }}
          />
        )}
      </div>
    </>
  );
}
