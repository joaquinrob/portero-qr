'use client';

import { Shell } from '@/components/Shell';
import { useRequireRole } from '@/lib/session';

const NAV = [
  { href: '/plataforma', label: 'Métricas de uso' },
  { href: '/plataforma/edificios', label: 'Edificios' },
  { href: '/plataforma/usuarios', label: 'Usuarios y perfiles' },
  // Owen: /plataforma/reportes (bloqueos y reportes de abuso, módulo 08)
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
