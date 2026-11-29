'use client';

import { useEffect, useMemo, useState } from 'react';

export interface ListState<S extends string> {
  page: number;
  limit: number;
  sortBy: S;
  order: 'asc' | 'desc';
  q: string;
}

/**
 * Estado de un listado paginado (`?page=&limit=&sortBy=&order=&q=` mas filtros propios).
 * La búsqueda espera 250 ms y cualquier cambio de filtro vuelve a la página 1.
 */
export function useListQuery<S extends string>(initial: {
  sortBy: S;
  order?: 'asc' | 'desc';
  limit?: number;
  filters?: Record<string, string>;
}) {
  const [state, setState] = useState<ListState<S>>({
    page: 1,
    limit: initial.limit ?? 10,
    sortBy: initial.sortBy,
    order: initial.order ?? 'desc',
    q: '',
  });
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<Record<string, string>>(initial.filters ?? {});

  useEffect(() => {
    const t = setTimeout(() => setState((s) => (s.q === search.trim() ? s : { ...s, q: search.trim(), page: 1 })), 250);
    return () => clearTimeout(t);
  }, [search]);

  const query = useMemo(() => {
    const params = new URLSearchParams({
      page: String(state.page),
      limit: String(state.limit),
      sortBy: state.sortBy,
      order: state.order,
    });
    if (state.q) params.set('q', state.q);
    for (const [k, v] of Object.entries(filters)) if (v) params.set(k, v);
    return params.toString();
  }, [state, filters]);

  return {
    ...state,
    query,
    search,
    setSearch,
    filters,
    setFilter: (key: string, value: string) => {
      setFilters((f) => ({ ...f, [key]: value }));
      setState((s) => ({ ...s, page: 1 }));
    },
    setPage: (page: number) => setState((s) => ({ ...s, page })),
    setLimit: (limit: number) => setState((s) => ({ ...s, limit, page: 1 })),
    /** Click en el encabezado: misma columna invierte el orden, otra columna arranca descendente. */
    toggleSort: (sortBy: S) =>
      setState((s) => ({
        ...s,
        sortBy,
        order: s.sortBy === sortBy && s.order === 'desc' ? 'asc' : 'desc',
        page: 1,
      })),
  };
}
