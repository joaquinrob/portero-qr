'use client';

// Inicio provisorio del residente. Owen arma acá Mi unidad, Invitados e Historial (módulos 04–06).
// Los comunicados del edificio (módulo 07) ya se muestran abajo.

import { useRouter } from 'next/navigation';
import { DoorButton } from '@/components/calls/DoorButton';
import { useRequireRole, useSession } from '@/lib/session';
import { Announcement, formatDate } from '@/lib/types';
import { useApi } from '@/lib/useApi';

export default function ResidentHome() {
  const { user, ready } = useRequireRole('RESIDENT');
  const { signOut } = useSession();
  const router = useRouter();
  const { data: announcements } = useApi<Announcement[]>(ready ? '/announcements' : null);
  if (!ready || !user) return null;

  return (
    <main className="content">
      <div className="page-head">
        <div>
          <p className="eyebrow">{user.building?.name}</p>
          <h1>Hola, {user.name}</h1>
          <p className="muted" style={{ margin: 0 }}>
            {user.units.map((u) => `${/^\d+$/.test(u.floor) ? `${u.floor}°` : u.floor} ${u.number}`).join(' · ')}
          </p>
        </div>
        <button
          className="btn"
          onClick={() => {
            signOut();
            router.replace('/ingresar');
          }}
        >
          Salir
        </button>
      </div>

      {/* Apertura remota (Módulo 03, JM). Solo aparece si el edificio tiene cerradura eléctrica. */}
      <DoorButton />

      <section className="stack">
        <h2>Comunicados</h2>
        {announcements?.length === 0 && <p className="muted">No hay comunicados de la administración.</p>}
        {announcements?.map((a) => (
          <article key={a.id} className="card">
            <h3 style={{ margin: 0 }}>{a.title}</h3>
            <p className="small muted">{formatDate(a.createdAt)}</p>
            <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{a.body}</p>
          </article>
        ))}
      </section>
    </main>
  );
}
