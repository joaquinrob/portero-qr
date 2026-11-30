'use client';

import { useState } from 'react';
import { download } from '@/lib/api';

const PAGE_SIZES = [5, 10, 20, 50];

/** Encabezado de columna que ordena el listado al hacer click. */
export function SortTh<S extends string>({
  field,
  label,
  sortBy,
  order,
  onSort,
  style,
}: {
  field: S;
  label: string;
  sortBy: S;
  order: 'asc' | 'desc';
  onSort: (field: S) => void;
  style?: React.CSSProperties;
}) {
  const active = sortBy === field;
  return (
    <th style={style} aria-sort={active ? (order === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className={`sort-btn${active ? ' active' : ''}`} onClick={() => onSort(field)}>
        {label}
        <span aria-hidden="true">{active ? (order === 'asc' ? '↑' : '↓') : '↕'}</span>
      </button>
    </th>
  );
}

/** "1–10 de 23", registros por página y anterior/siguiente. */
export function Pager({
  page,
  limit,
  total,
  noun,
  onPage,
  onLimit,
}: {
  page: number;
  limit: number;
  total: number;
  noun: string;
  onPage: (page: number) => void;
  onLimit: (limit: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / limit));
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);
  return (
    <div className="pager">
      <span className="small muted">
        {from}–{to} de {total} {noun}
      </span>
      <label className="pager-size">
        <span className="small muted">Por página</span>
        <select value={limit} onChange={(e) => onLimit(Number(e.target.value))}>
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <div className="row" style={{ gap: 6 }}>
        <button className="btn small" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Anterior
        </button>
        <span className="small">
          {page} / {pages}
        </span>
        <button className="btn small" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Siguiente
        </button>
      </div>
    </div>
  );
}

type ExportFormat = 'xlsx' | 'pdf' | 'csv';
const EXPORT_LABEL: Record<ExportFormat, string> = { xlsx: 'Exportar Excel', pdf: 'Exportar PDF', csv: 'Exportar CSV' };

/** Botones para bajar el reporte del listado (PDF y Excel; CSV si se pide), con los filtros actuales. */
export function ExportButtons({
  path,
  query,
  fileName,
  formats = ['xlsx', 'pdf'],
}: {
  path: string;
  query: string;
  fileName: string;
  formats?: ExportFormat[];
}) {
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [error, setError] = useState('');

  async function run(format: ExportFormat) {
    setBusy(format);
    setError('');
    try {
      const params = new URLSearchParams(query);
      params.delete('page');
      params.delete('limit');
      params.set('format', format);
      await download(`${path}?${params}`, `${fileName}.${format}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      {formats.map((f) => (
        <button key={f} className="btn" disabled={!!busy} onClick={() => run(f)}>
          {busy === f ? 'Generando…' : EXPORT_LABEL[f]}
        </button>
      ))}
      {error && <span className="error">{error}</span>}
    </>
  );
}

/** Pestañas simples para alternar vistas dentro de una página. */
export function Tabs<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: React.ReactNode }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="tabs" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          className={value === o.value ? 'active' : undefined}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
