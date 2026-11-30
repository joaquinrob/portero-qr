'use client';

import Link from 'next/link';
import { DoorButton } from '@/components/calls/DoorButton';
import { PageHead } from '@/components/Shell';
import { useSession } from '@/lib/session';
import { Announcement, formatDate, GuestPass, LeftMessageItem, MyUnit, Paginated, ResidentVisit } from '@/lib/types';
import { useApi } from '@/lib/useApi';

export default function ResidentHome() {
  const { user } = useSession();
  const { data: unit } = useApi<MyUnit>('/me/unit');
  const { data: missed } = useApi<Paginated<ResidentVisit>>('/me/visits?status=MISSED&limit=3');
  const { data: messages } = useApi<Paginated<LeftMessageItem> & { unreadCount: number }>('/me/messages?unread=true&limit=3');
  const { data: passes } = useApi<Paginated<GuestPass>>('/me/guest-passes?status=ACTIVE&limit=1');
  const { data: announcements } = useApi<Announcement[]>('/announcements');

  return (
    <>
      <PageHead title={`Hola, ${user?.name ?? ''}`} subtitle={user?.building?.address} />

      {unit?.dndActive && (
        <div className="card" style={{ marginBottom: 16, background: '#fdf0d9' }}>
          <b>“No molestar” activado.</b> Los visitantes no pueden llamarte ahora, solo dejarte mensajes.{' '}
          <Link href="/residente/unidad">Cambiar</Link>
        </div>
      )}

      <div className="grid-4" style={{ marginBottom: 20 }}>
        <QuickStat href="/residente/historial?vista=perdidas" label="Llamadas perdidas" value={missed?.total} />
        <QuickStat href="/residente/historial?vista=mensajes" label="Mensajes sin leer" value={messages?.unreadCount} />
        <QuickStat href="/residente/invitados" label="Pases vigentes" value={passes?.total} />
        <Link href="/residente/unidad" className="stat" style={{ textDecoration: 'none' }}>
          <div className="value" style={{ fontSize: '1.2rem', paddingTop: 6 }}>{unit?.displayText ?? unit?.label ?? '—'}</div>
          <div className="label">Así te ven en el portero</div>
        </Link>
      </div>

      <div className="grid-2" style={{ marginBottom: 20 }}>
        <section className="card stack">
          <div className="row between">
            <h2 style={{ margin: 0 }}>Mensajes nuevos</h2>
            <Link href="/residente/historial?vista=mensajes" className="small">Ver todos</Link>
          </div>
          {messages?.items.length === 0 && <p className="muted" style={{ margin: 0 }}>No tenés mensajes sin leer.</p>}
          {messages?.items.map((m) => (
            <div key={m.id} className="message-item unread">
              <div>“{m.text}”</div>
              <div className="small muted">{formatDate(m.createdAt)} · {m.unitLabel}</div>
            </div>
          ))}
        </section>
        <section className="card stack">
          <div className="row between">
            <h2 style={{ margin: 0 }}>Últimas perdidas</h2>
            <Link href="/residente/historial?vista=perdidas" className="small">Ver historial</Link>
          </div>
          {missed?.items.length === 0 && <p className="muted" style={{ margin: 0 }}>No tenés llamadas perdidas.</p>}
          {missed?.items.map((v) => (
            <div key={v.id} className="row between small">
              <span>{formatDate(v.startedAt)}</span>
              <span className="muted">{v.messages.find((m) => m.kind === 'RING_TEXT')?.text ?? v.unitLabel}</span>
            </div>
          ))}
        </section>
      </div>

      <div className="row" style={{ marginBottom: 24 }}>
        <Link href="/residente/invitados/nuevo" className="btn primary">Crear pase de invitado</Link>
        <Link href="/residente/unidad" className="btn">Configurar “no molestar”</Link>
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
    </>
  );
}

function QuickStat({ href, label, value }: { href: string; label: string; value?: number }) {
  return (
    <Link href={href} className="stat" style={{ textDecoration: 'none' }}>
      <div className="value">{value ?? '—'}</div>
      <div className="label">{label}</div>
    </Link>
  );
}
