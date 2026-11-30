// Paginador de los listados: "Anterior · Página 2 de 5 · 43 unidades · Siguiente".

export function Pager({
  page,
  pageSize,
  total,
  noun,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  /** Singular y plural de lo que se lista, ej. ['unidad', 'unidades']. */
  noun: [string, string];
  onPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  return (
    <nav className="row pager" aria-label="Paginado">
      <button className="btn small" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Anterior
      </button>
      <span className="small muted">
        {total === 0
          ? `0 ${noun[1]}`
          : `${from}–${to} de ${total} ${total === 1 ? noun[0] : noun[1]} · página ${page} de ${pages}`}
      </span>
      <button className="btn small" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Siguiente
      </button>
    </nav>
  );
}
