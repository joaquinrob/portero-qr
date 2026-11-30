'use client';

import { Shell } from '@/components/Shell';
import { useRequireRole } from '@/lib/session';

const NAV = [
  { href: '/admin', label: 'Panel' },
  { href: '/admin/unidades', label: 'Unidades y residentes' },
  { href: '/admin/ubicacion', label: 'Ubicación y radio' },
  { href: '/admin/cartel', label: 'Cartel QR' },
  { href: '/admin/cerradura', label: 'Cerradura' },
  { href: '/admin/puertas', label: 'Puertas' },
  { href: '/admin/comunicados', label: 'Comunicados' },
  { href: '/admin/historial', label: 'Historial de visitas' },
  { href: '/admin/seguridad', label: 'Seguridad' },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, ready } = useRequireRole('BUILDING_ADMIN');
  if (!ready) return null;
  return (
    <Shell nav={NAV} title={user?.building?.name}>
      {children}
    </Shell>
  );
}
