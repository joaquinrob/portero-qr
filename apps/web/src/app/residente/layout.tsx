'use client';

import { PushPrompt } from '@/components/calls/PushPrompt';
import { ResidentCalls } from '@/components/calls/ResidentCalls';
import { Shell } from '@/components/Shell';
import { useRequireRole } from '@/lib/session';
import { unitText } from '@/lib/types';

const NAV = [
  { href: '/residente', label: 'Inicio' },
  { href: '/residente/unidad', label: 'Mi unidad' },
  { href: '/residente/invitados', label: 'Invitados' },
  { href: '/residente/historial', label: 'Historial' },
];

/** Todas las páginas del residente reciben llamadas del portero y mensajes dejados. */
export default function ResidentLayout({ children }: { children: React.ReactNode }) {
  const { user, ready } = useRequireRole('RESIDENT');
  if (!ready || !user) return null;
  const title = [user.building?.name, user.units.map(unitText).join(' · ')].filter(Boolean).join(' · ');
  return (
    <>
      <PushPrompt />
      <Shell nav={NAV} title={title}>
        {children}
      </Shell>
      <ResidentCalls />
    </>
  );
}
