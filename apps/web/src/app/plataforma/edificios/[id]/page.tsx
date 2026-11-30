'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { PageHead } from '@/components/Shell';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/types';
import { useApi } from '@/lib/useApi';

interface BuildingDetail {
  id: string;
  name: string;
  address: string;
  active: boolean;
  latitude: number | null;
  longitude: number | null;
  radiusMeters: number;
  lockType: string;
  qrVersion: number;
  createdAt: string;
  admins: { id: string; name: string; email: string; active: boolean; lastLoginAt: string | null }[];
  pendingAdminInvitations: { id: string; email: string; name: string; expiresAt: string }[];
  counts: { units: number; visits: number; announcements: number };
}

export default function PlatformBuildingDetail() {
  const { id } = useParams<{ id: string }>();
  const { data: b, error, reload } = useApi<BuildingDetail>(`/platform/buildings/${id}`);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [invite, setInvite] = useState({ name: '', email: '' });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (b) {
      setName(b.name);
      setAddress(b.address);
    }
  }, [b]);

  async function act(action: () => Promise<unknown>, ok: string) {
    setMsg(null);
    try {
      await action();
      setMsg({ ok: true, text: ok });
      reload();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
  }

  if (error) return <p className="error">{error}</p>;
  if (!b) return <p className="muted">Cargando…</p>;

  return (
    <>
      <PageHead
        title={b.name}
        subtitle={<><Link href="/plataforma/edificios">Edificios</Link> · alta {formatDate(b.createdAt, false)}</>}
        actions={
          <button
            className={`btn ${b.active ? 'danger' : 'primary'}`}
            onClick={() => {
              if (b.active && !confirm(`¿Dar de baja ${b.name}? Su administración y sus residentes no van a poder ingresar y el cartel QR deja de funcionar.`)) return;
              act(() => api(`/platform/buildings/${b.id}`, { method: 'PATCH', body: { active: !b.active } }), b.active ? 'Edificio dado de baja' : 'Edificio reactivado');
            }}
          >
            {b.active ? 'Dar de baja' : 'Reactivar'}
          </button>
        }
      />
      {msg && <p className={msg.ok ? 'success' : 'error'}>{msg.text}</p>}

      <div className="grid-4" style={{ marginBottom: 20 }}>
        <div className="stat"><div className="value">{b.counts.units}</div><div className="label">Unidades</div></div>
        <div className="stat"><div className="value">{b.counts.visits}</div><div className="label">Visitas totales</div></div>
        <div className="stat"><div className="value">{b.latitude !== null ? `${b.radiusMeters} m` : '—'}</div><div className="label">Radio</div></div>
        <div className="stat"><div className="value">{b.lockType === 'NONE' ? 'No' : 'Sí'}</div><div className="label">Apertura remota</div></div>
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <form
          className="card stack"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            act(() => api(`/platform/buildings/${b.id}`, { method: 'PATCH', body: { name, address } }), 'Datos guardados');
          }}
        >
          <h3>Datos del edificio</h3>
          <label>Nombre<input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label>Dirección<input required maxLength={160} value={address} onChange={(e) => setAddress(e.target.value)} /></label>
          <button className="btn primary" style={{ alignSelf: 'flex-end' }}>Guardar</button>
        </form>

        <div className="card stack">
          <h3>Administración</h3>
          {b.admins.length === 0 && <p className="muted small" style={{ margin: 0 }}>Todavía nadie aceptó la invitación.</p>}
          {b.admins.map((a) => (
            <div key={a.id} className="small">
              <b>{a.name}</b> · {a.email} {!a.active && <span className="badge danger">inactivo</span>}
              <div className="muted">Último ingreso: {formatDate(a.lastLoginAt)}</div>
            </div>
          ))}
          {b.pendingAdminInvitations.map((i) => (
            <div key={i.id} className="row small" style={{ gap: 6 }}>
              <span>{i.email}</span>
              <span className="badge warn">pendiente</span>
              <button className="link-btn" onClick={() => act(() => api(`/platform/invitations/${i.id}/resend`, { method: 'POST' }), 'Invitación reenviada')}>reenviar</button>
              <button className="link-btn" onClick={() => act(() => api(`/platform/invitations/${i.id}`, { method: 'DELETE' }), 'Invitación anulada')}>anular</button>
            </div>
          ))}

          <form
            className="stack"
            style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              act(async () => {
                await api(`/platform/buildings/${b.id}/admins`, { body: invite });
                setInvite({ name: '', email: '' });
              }, `Invitación enviada a ${invite.email}`);
            }}
          >
            <div className="small muted">Invitar otra persona a la administración</div>
            <div className="grid-2">
              <input required placeholder="Nombre" value={invite.name} onChange={(e) => setInvite({ ...invite, name: e.target.value })} />
              <input required type="email" placeholder="Correo" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} />
            </div>
            <button className="btn" style={{ alignSelf: 'flex-end' }}>Invitar</button>
          </form>
        </div>
      </div>
    </>
  );
}
