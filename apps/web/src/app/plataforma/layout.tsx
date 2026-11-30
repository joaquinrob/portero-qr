'use client';

import { Shell } from '@/components/Shell';
import { useRequireRole } from '@/lib/session';

const NAV = [
  { href: '/plataforma', label: 'Métricas de uso' },
  { href: '/plataforma/edificios', label: 'Edificios' },
  { href: '/plataforma/usuarios', label: 'Usuarios y perfiles' },
  { href: '/plataforma/reportes', label: 'Reportes y bloqueos' },
];

export default function PlatformLayout({ children }: { children: React.ReactNode }) {
  const { ready } = useRequireRole('SYSTEM_ADMIN');
  if (!ready) return null;
  return (
    <Shell nav={NAV} title="Administración del sistema">
      {children}
    </Shell>
  );
}
