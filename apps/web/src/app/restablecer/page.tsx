'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useState } from 'react';
import { AuthCard } from '@/components/AuthCard';
import { PasswordFields, passwordError } from '@/components/PasswordFields';
import { api } from '@/lib/api';

function ResetForm() {
  const token = useSearchParams().get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [sending, setSending] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const invalid = passwordError(password, confirm);
    if (invalid) return setError(invalid);
    setError('');
    setSending(true);
    try {
      await api('/auth/reset-password', { body: { token, password }, token: null });
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  if (!token) {
    return (
      <AuthCard title="Enlace incompleto" subtitle="Abrí el enlace completo que te llegó por correo.">
        <Link href="/recuperar" className="btn block">Pedir otro enlace</Link>
      </AuthCard>
    );
  }

  if (done) {
    return (
      <AuthCard title="Contraseña actualizada" subtitle="Ya podés ingresar con tu contraseña nueva.">
        <Link href="/ingresar" className="btn primary block">Ingresar</Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Elegí una contraseña nueva">
      <form className="stack" onSubmit={onSubmit}>
        <PasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} />
        {error && <p className="error">{error}</p>}
        <button className="btn primary block" disabled={sending}>
          {sending ? 'Guardando…' : 'Guardar contraseña'}
        </button>
      </form>
    </AuthCard>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetForm />
    </Suspense>
  );
}
