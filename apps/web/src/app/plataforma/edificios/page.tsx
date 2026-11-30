'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { Modal, PageHead } from '@/components/Shell';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/types';
import { useApi } from '@/lib/useApi';

interface PlatformBuilding {
  id: string;
  name: string;
  address: string;
  active: boolean;
  createdAt: string;
  hasLocation: boolean;
  lockType: string;
  admins: { id: string; name: string; email: string }[];
  counts: { units: number; visits: number; residents: number };
}

export default function PlatformBuildingsPage() {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 300);
    return () => clearTimeout(t);
  }, [q]);

  const { data, error, reload } = useApi<PlatformBuilding[]>(
    `/platform/buildings${debounced ? `?q=${encodeURIComponent(debounced)}` : ''}`,
  );

  return (
    <>
      <PageHead
        title="Edificios"
        subtitle="Alta de edificios y de sus administraciones."
        actions={<button className="btn primary" onClick={() => setCreating(true)}>Nuevo edificio</button>}
      />

      <div className="row" style={{ marginBottom: 16 }}>
        <input placeholder="Buscar por nombre o dirección" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 380 }} />
        {notice && <span className="success">{notice}</span>}
      </div>
      {error && <p className="error">{error}</p>}

      <div className="card table-wrap" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <th style={{ paddingLeft: 16 }}>Edificio</th>
              <th>Administración</th>
              <th>Unidades</th>
              <th>Residentes</th>
              <th>Visitas</th>
              <th>Estado</th>
              <th>Alta</th>
            </tr>
          </thead>
          <tbody>
            {data?.length === 0 && (
              <tr><td colSpan={7} className="muted" style={{ padding: 24, textAlign: 'center' }}>No hay edificios.</td></tr>
            )}
            {data?.map((b) => (
              <tr key={b.id}>
                <td style={{ paddingLeft: 16 }}>
                  <Link href={`/plataforma/edificios/${b.id}`}><b>{b.name}</b></Link>
                  <div className="small muted">{b.address}</div>
                </td>
                <td className="small">
                  {b.admins.length ? b.admins.map((a) => <div key={a.id}>{a.name}</div>) : <span className="muted">Invitación pendiente</span>}
                </td>
                <td>{b.counts.units}</td>
                <td>{b.counts.residents}</td>
                <td>{b.counts.visits}</td>
                <td>
                  {!b.active ? (
                    <span className="badge danger">De baja</span>
                  ) : b.hasLocation ? (
                    <span className="badge ok">Activo</span>
                  ) : (
                    <span className="badge warn">Sin ubicación</span>
                  )}
                </td>
                <td className="small">{formatDate(b.createdAt, false)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {creating && (
        <CreateBuildingDialog
          onClose={() => setCreating(false)}
          onDone={(msg) => {
            setCreating(false);
            setNotice(msg);
            reload();
          }}
        />
      )}
    </>
  );
}

function CreateBuildingDialog({ onClose, onDone }: { onClose: () => void; onDone: (m: string) => void }) {
  const [form, setForm] = useState({ name: '', address: '', adminName: '', adminEmail: '' });
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSending(true);
    try {
      await api('/platform/buildings', { body: form });
      onDone(`Edificio creado. Invitación enviada a ${form.adminEmail}`);
    } catch (err) {
      setError((err as Error).message);
      setSending(false);
    }
  }

  return (
    <Modal title="Nuevo edificio" onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        <label>Nombre<input required maxLength={80} value={form.name} onChange={set('name')} placeholder="Edificio Alsina" /></label>
        <label>Dirección<input required maxLength={160} value={form.address} onChange={set('address')} placeholder="Alsina 65, Bahía Blanca" /></label>
        <h3 style={{ marginTop: 8, marginBottom: 0 }}>Administración</h3>
        <label>Nombre<input required maxLength={80} value={form.adminName} onChange={set('adminName')} /></label>
        <label>Correo<input type="email" required value={form.adminEmail} onChange={set('adminEmail')} /></label>
        <p className="small muted" style={{ margin: 0 }}>
          La administración recibe un correo para crear su contraseña y después carga las unidades y la ubicación.
        </p>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={sending}>{sending ? 'Creando…' : 'Crear e invitar'}</button>
      </form>
    </Modal>
  );
}
