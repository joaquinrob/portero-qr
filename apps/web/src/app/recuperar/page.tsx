'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { AuthCard } from '@/components/AuthCard';
import { api } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSending(true);
    try {
      await api('/auth/forgot-password', { body: { email }, token: null });
      setSent(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  if (sent) {
    return (
      <AuthCard title="Revisá tu correo">
        <p>
          Si <b>{email}</b> está registrado, te mandamos un enlace para elegir una contraseña nueva.
          Vence en 60 minutos.
        </p>
        <Link href="/ingresar" className="btn block">
          Volver a ingresar
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Recuperar contraseña" subtitle="Te enviamos un enlace para crear una nueva.">
      <form className="stack" onSubmit={onSubmit}>
        <label>
          Correo electrónico
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn primary block" disabled={sending}>
          {sending ? 'Enviando…' : 'Enviar enlace'}
        </button>
        <Link href="/ingresar" className="small muted" style={{ textAlign: 'center' }}>
          Volver
        </Link>
      </form>
    </AuthCard>
  );
}
