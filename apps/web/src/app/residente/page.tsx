'use client';

// Inicio provisorio del residente. Owen arma acá Mi unidad, Invitados e Historial (módulos 04–06).

import { useRouter } from 'next/navigation';
import { useRequireRole, useSession } from '@/lib/session';

export default function ResidentHome() {
  const { user, ready } = useRequireRole('RESIDENT');
  const { signOut } = useSession();
  const router = useRouter();
  if (!ready || !user) return null;

  return (
    <main className="content">
      <div className="page-head">
        <div>
          <p className="eyebrow">{user.building?.name}</p>
          <h1>Hola, {user.name}</h1>
          <p className="muted">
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
    </main>
  );
}
