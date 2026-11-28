'use client';

import { FormEvent, useState } from 'react';
import { PageHead } from '@/components/Shell';
import { api } from '@/lib/api';
import { Announcement, formatDate } from '@/lib/types';
import { useApi } from '@/lib/useApi';

export default function AnnouncementsPage() {
  const { data: items, reload } = useApi<Announcement[]>('/admin/announcements');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sendEmail, setSendEmail] = useState(true);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [sending, setSending] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSending(true);
    setMessage(null);
    try {
      const r = await api<{ emailed: number }>('/admin/announcements', { body: { title, body, sendEmail } });
      setTitle('');
      setBody('');
      setMessage({ ok: true, text: sendEmail ? `Publicado y enviado a ${r.emailed} residentes` : 'Publicado' });
      reload();
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setSending(false);
    }
  }

  async function remove(a: Announcement) {
    if (!confirm(`¿Borrar el comunicado "${a.title}"?`)) return;
    try {
      await api(`/admin/announcements/${a.id}`, { method: 'DELETE' });
      reload();
    } catch (err) {
      alert((err as Error).message);
    }
  }

  return (
    <>
      <PageHead title="Comunicados" subtitle="Avisos para todos los residentes del edificio." />

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <form className="card stack" onSubmit={onSubmit}>
          <h3>Nuevo comunicado</h3>
          <label>
            Título
            <input required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Corte de agua el jueves" />
          </label>
          <label>
            Mensaje
            <textarea required maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} />
          </label>
          <label className="checkbox">
            <input type="checkbox" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} />
            Enviar también por correo a los residentes
          </label>
          <div className="row">
            {message && <span className={message.ok ? 'success' : 'error'}>{message.text}</span>}
            <span className="spacer" />
            <button className="btn primary" disabled={sending}>{sending ? 'Publicando…' : 'Publicar'}</button>
          </div>
        </form>

        <div className="stack">
          {items?.length === 0 && <p className="muted">Todavía no hay comunicados.</p>}
          {items?.map((a) => (
            <article key={a.id} className="card">
              <div className="row between">
                <h3 style={{ margin: 0 }}>{a.title}</h3>
                <button className="link-btn small" onClick={() => remove(a)}>borrar</button>
              </div>
              <p className="small muted">{formatDate(a.createdAt)}{a.author && ` · ${a.author.name}`}</p>
              <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{a.body}</p>
            </article>
          ))}
        </div>
      </div>
    </>
  );
}
