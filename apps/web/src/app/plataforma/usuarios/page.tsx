'use client';

import { useEffect, useState } from 'react';
import { PageHead } from '@/components/Shell';
import { api } from '@/lib/api';
import { Role, useSession } from '@/lib/session';
import { formatDate } from '@/lib/types';
import { useApi } from '@/lib/useApi';

interface PlatformUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  active: boolean;
  lastLoginAt: string | null;
  building: { id: string; name: string } | null;
  units: string[];
  pendingActivation: boolean;
}

interface Page {
  items: PlatformUser[];
  total: number;
  page: number;
  pageSize: number;
}

const ROLE_LABEL: Record<Role, string> = {
  SYSTEM_ADMIN: 'Administrador del sistema',
  BUILDING_ADMIN: 'Administración',
  RESIDENT: 'Residente',
};

export default function PlatformUsersPage() {
  const { user: me } = useSession();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [role, setRole] = useState<Role | ''>('');
  const [page, setPage] = useState(1);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebounced(q);
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const params = new URLSearchParams({ page: String(page), pageSize: '20' });
  if (debounced) params.set('q', debounced);
  if (role) params.set('role', role);
  const { data, error, reload } = useApi<Page>(`/platform/users?${params}`);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  async function update(u: PlatformUser, body: Partial<Pick<PlatformUser, 'role' | 'active'>>, ok: string) {
    setMsg(null);
    try {
      await api(`/platform/users/${u.id}`, { method: 'PATCH', body });
      setMsg({ ok: true, text: ok });
      reload();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
  }

  return (
    <>
      <PageHead title="Usuarios y perfiles" subtitle="Todas las cuentas de la plataforma." />

      <div className="row" style={{ marginBottom: 16 }}>
        <input placeholder="Buscar por nombre o correo" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 320 }} />
        <select value={role} onChange={(e) => { setRole(e.target.value as Role | ''); setPage(1); }} style={{ maxWidth: 240 }}>
          <option value="">Todos los perfiles</option>
          {Object.entries(ROLE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        {msg && <span className={msg.ok ? 'success' : 'error'}>{msg.text}</span>}
      </div>
      {error && <p className="error">{error}</p>}

      <div className="card table-wrap" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <th style={{ paddingLeft: 16 }}>Usuario</th>
              <th>Perfil</th>
              <th>Edificio / unidad</th>
              <th>Último ingreso</th>
              <th>Estado</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data?.items.length === 0 && (
              <tr><td colSpan={6} className="muted" style={{ padding: 24, textAlign: 'center' }}>No hay usuarios que coincidan.</td></tr>
            )}
            {data?.items.map((u) => {
              const isMe = u.id === me?.id;
              return (
                <tr key={u.id}>
                  <td style={{ paddingLeft: 16 }}>
                    <b>{u.name}</b> {isMe && <span className="badge">vos</span>}
                    <div className="small muted">{u.email}</div>
                  </td>
                  <td>
                    {u.role === 'RESIDENT' || isMe ? (
                      <span className="small">{ROLE_LABEL[u.role]}</span>
                    ) : (
                      <select
                        value={u.role}
                        onChange={(e) => {
                          const next = e.target.value as Role;
                          if (confirm(`¿Cambiar el perfil de ${u.name} a "${ROLE_LABEL[next]}"?`)) {
                            update(u, { role: next }, 'Perfil actualizado');
                          }
                        }}
                        style={{ padding: '6px 8px' }}
                      >
                        <option value="SYSTEM_ADMIN">{ROLE_LABEL.SYSTEM_ADMIN}</option>
                        {u.building && <option value="BUILDING_ADMIN">{ROLE_LABEL.BUILDING_ADMIN}</option>}
                      </select>
                    )}
                  </td>
                  <td className="small">
                    {u.building?.name ?? <span className="muted">—</span>}
                    {u.units.length > 0 && <div className="muted">{u.units.join(', ')}</div>}
                  </td>
                  <td className="small">{formatDate(u.lastLoginAt)}</td>
                  <td>
                    {u.pendingActivation ? (
                      <span className="badge warn">Sin activar</span>
                    ) : u.active ? (
                      <span className="badge ok">Activo</span>
                    ) : (
                      <span className="badge danger">Inactivo</span>
                    )}
                  </td>
                  <td>
                    {!isMe && (
                      <button
                        className={`btn small ${u.active ? 'danger' : ''}`}
                        onClick={() => update(u, { active: !u.active }, u.active ? `${u.name} desactivado` : `${u.name} reactivado`)}
                      >
                        {u.active ? 'Desactivar' : 'Reactivar'}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {data && pages > 1 && (
        <div className="row" style={{ marginTop: 12, justifyContent: 'center' }}>
          <button className="btn small" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</button>
          <span className="small muted">Página {page} de {pages} · {data.total} usuarios</span>
          <button className="btn small" disabled={page >= pages} onClick={() => setPage(page + 1)}>Siguiente</button>
        </div>
      )}
    </>
  );
}
