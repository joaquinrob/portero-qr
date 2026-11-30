'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { PageHead } from '@/components/Shell';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { formatDate, GuestPass, PASS_STATUS_BADGE, PASS_STATUS_LABEL, toLocalInput, unitText } from '@/lib/types';
import { useApi } from '@/lib/useApi';

/** Ficha de un pase de invitado (ver, editar, anular, compartir) o alta si la ruta es /nuevo. */
export default function GuestPassPage() {
  const { id } = useParams<{ id: string }>();
  return id === 'nuevo' ? <CreatePass /> : <PassDetail id={id} />;
}

function Back() {
  return (
    <Link href="/residente/invitados" className="small no-print" style={{ display: 'inline-block', marginBottom: 8 }}>
      ← Volver a invitados
    </Link>
  );
}

function CreatePass() {
  const router = useRouter();
  const { user } = useSession();
  const start = new Date();
  const [form, setForm] = useState({
    guestName: '',
    validFrom: toLocalInput(start),
    validTo: toLocalInput(new Date(start.getTime() + 4 * 3600_000)),
    unitId: user?.units[0]?.id ?? '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const pass = await api<GuestPass>('/me/guest-passes', {
        body: {
          guestName: form.guestName,
          validFrom: new Date(form.validFrom).toISOString(),
          validTo: new Date(form.validTo).toISOString(),
          unitId: form.unitId || undefined,
        },
      });
      router.replace(`/residente/invitados/${pass.id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <>
      <Back />
      <PageHead title="Nuevo pase de invitado" subtitle="Tu invitado ingresa el código en el portero y te avisamos que llegó." />
      <form className="card stack" onSubmit={submit} style={{ maxWidth: 640 }}>
        <div className="field-grid">
          <label>
            Nombre del invitado
            <input value={form.guestName} onChange={(e) => setForm({ ...form, guestName: e.target.value })} maxLength={80} required autoFocus />
          </label>
          {user && user.units.length > 1 && (
            <label>
              Unidad
              <select value={form.unitId} onChange={(e) => setForm({ ...form, unitId: e.target.value })}>
                {user.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {unitText(u)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Desde
            <input type="datetime-local" value={form.validFrom} onChange={(e) => setForm({ ...form, validFrom: e.target.value })} required />
          </label>
          <label>
            Hasta
            <input type="datetime-local" value={form.validTo} onChange={(e) => setForm({ ...form, validTo: e.target.value })} required />
          </label>
        </div>
        <p className="small muted" style={{ margin: 0 }}>El pase se puede usar una sola vez dentro de ese horario (máximo 31 días).</p>
        <div className="row">
          <button className="btn primary" disabled={busy}>
            {busy ? 'Creando…' : 'Crear pase'}
          </button>
          {error && <span className="error">{error}</span>}
        </div>
      </form>
    </>
  );
}

function PassDetail({ id }: { id: string }) {
  const { user } = useSession();
  const { data: pass, error, reload, setData } = useApi<GuestPass>(`/me/guest-passes/${id}`);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ guestName: '', validFrom: '', validTo: '' });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (error) {
    return (
      <>
        <Back />
        <p className="error">{error}</p>
      </>
    );
  }
  if (!pass) return <p className="muted">Cargando…</p>;

  const editable = pass.status === 'ACTIVE' || pass.status === 'UPCOMING';
  const shareText =
    `Hola ${pass.guestName}. Para entrar a ${user?.building?.name ?? 'el edificio'} (${user?.building?.address ?? ''}) ` +
    `escaneá el QR de la entrada, tocá “Tengo un pase de invitado” e ingresá el código ${pass.code}. ` +
    `Vale del ${formatDate(pass.validFrom)} al ${formatDate(pass.validTo)}.`;

  function startEdit() {
    setForm({ guestName: pass!.guestName, validFrom: toLocalInput(pass!.validFrom), validTo: toLocalInput(pass!.validTo) });
    setMsg(null);
    setEditing(true);
  }

  async function act(action: () => Promise<GuestPass>, ok: string) {
    setBusy(true);
    setMsg(null);
    try {
      setData(await action());
      setEditing(false);
      setMsg({ ok: true, text: ok });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
      reload();
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: 'Pase de invitado', text: shareText });
      else {
        await navigator.clipboard.writeText(shareText);
        setMsg({ ok: true, text: 'Mensaje copiado. Pegalo en WhatsApp o donde quieras.' });
      }
    } catch {
      /* el usuario cerró el diálogo de compartir */
    }
  }

  const field = (label: string, value: string) => (
    <label>
      {label}
      <input value={value} readOnly />
    </label>
  );

  return (
    <>
      <Back />
      <PageHead
        title="Detalle del pase"
        subtitle={<span className={`badge ${PASS_STATUS_BADGE[pass.status]}`}>{PASS_STATUS_LABEL[pass.status]}</span>}
        actions={
          !editing && (
            <>
              {editable && (
                <button className="btn" onClick={share}>
                  Compartir
                </button>
              )}
              {editable && (
                <button className="btn" onClick={startEdit}>
                  Editar
                </button>
              )}
              {editable && (
                <button
                  className="btn danger"
                  disabled={busy}
                  onClick={() => {
                    if (confirm(`¿Anular el pase de ${pass.guestName}? El código deja de funcionar.`)) {
                      act(() => api<GuestPass>(`/me/guest-passes/${pass.id}`, { method: 'DELETE' }), 'Pase anulado');
                    }
                  }}
                >
                  Anular
                </button>
              )}
            </>
          )
        }
      />

      <div className="card stack">
        <div className="row between">
          <h2 style={{ margin: 0 }}>{pass.guestName}</h2>
          <code style={{ fontSize: '1.6rem', letterSpacing: '0.2em' }}>{pass.code}</code>
        </div>

        {editing ? (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              act(
                () =>
                  api<GuestPass>(`/me/guest-passes/${pass.id}`, {
                    method: 'PATCH',
                    body: {
                      guestName: form.guestName,
                      validFrom: new Date(form.validFrom).toISOString(),
                      validTo: new Date(form.validTo).toISOString(),
                    },
                  }),
                'Cambios guardados',
              );
            }}
          >
            <div className="field-grid">
              <label>
                Invitado
                <input value={form.guestName} onChange={(e) => setForm({ ...form, guestName: e.target.value })} maxLength={80} required />
              </label>
              <label>
                Desde
                <input type="datetime-local" value={form.validFrom} onChange={(e) => setForm({ ...form, validFrom: e.target.value })} required />
              </label>
              <label>
                Hasta
                <input type="datetime-local" value={form.validTo} onChange={(e) => setForm({ ...form, validTo: e.target.value })} required />
              </label>
            </div>
            <div className="row">
              <button className="btn primary" disabled={busy}>
                Guardar
              </button>
              <button type="button" className="btn" onClick={() => setEditing(false)}>
                Cancelar
              </button>
            </div>
          </form>
        ) : (
          <div className="field-grid">
            {field('ID', pass.id)}
            {field('Código', pass.code)}
            {field('Invitado', pass.guestName)}
            {field('Unidad', pass.unitLabel)}
            {field('Desde', formatDate(pass.validFrom))}
            {field('Hasta', formatDate(pass.validTo))}
            {field('Estado', PASS_STATUS_LABEL[pass.status])}
            {field('Creado por', pass.createdBy?.name ?? '—')}
            {field('Creado', formatDate(pass.createdAt))}
            {field('Usado', formatDate(pass.usedAt))}
            {field('Anulado', formatDate(pass.revokedAt))}
          </div>
        )}
        {msg && (
          <p className={msg.ok ? 'success' : 'error'} style={{ margin: 0 }}>
            {msg.text}
          </p>
        )}
      </div>
    </>
  );
}
