'use client';

import { Shell } from '@/components/Shell';
import { useRequireRole } from '@/lib/session';

const NAV = [
  { href: '/admin', label: 'Panel' },
  { href: '/admin/unidades', label: 'Unidades y residentes' },
  { href: '/admin/ubicacion', label: 'Ubicación y radio' },
  { href: '/admin/cartel', label: 'Cartel QR' },
  { href: '/admin/cerradura', label: 'Cerradura' },
  { href: '/admin/comunicados', label: 'Comunicados' },
  // Owen: /admin/historial y /admin/seguridad (módulos 06 y 08)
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
