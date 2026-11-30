'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { AuthCard } from '@/components/AuthCard';
import { Captcha, CaptchaHandle } from '@/components/Captcha';
import { api } from '@/lib/api';
import { homeFor, useSession } from '@/lib/session';

export default function LoginPage() {
  const router = useRouter();
  const { user, loading, signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const captcha = useRef<CaptchaHandle>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaOn, setCaptchaOn] = useState(true);

  // Si ya hay sesión, ir directo al inicio
  useEffect(() => {
    if (!loading && user) router.replace(homeFor(user.role));
  }, [loading, user, router]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (captchaOn && !captchaToken) return setError('Marcá la casilla "No soy un robot".');
    setError('');
    setSending(true);
    try {
      const { accessToken } = await api<{ accessToken: string }>('/auth/login', {
        body: { email, password, captchaToken: captchaToken ?? undefined },
        token: null,
      });
      router.replace(await signIn(accessToken));
    } catch (err) {
      setError((err as Error).message);
      setSending(false);
      captcha.current?.reset(); // cada token sirve una sola vez
    }
  }

  return (
    <AuthCard title="Ingresar" subtitle="Para residentes y administración del edificio.">
      <form className="stack" onSubmit={onSubmit}>
        <label>
          Correo electrónico
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Contraseña
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <Captcha ref={captcha} onChange={setCaptchaToken} onReady={setCaptchaOn} />
        {error && <p className="error">{error}</p>}
        <button className="btn primary block" disabled={sending}>
          {sending ? 'Ingresando…' : 'Ingresar'}
        </button>
        <Link href="/recuperar" className="small muted" style={{ textAlign: 'center' }}>
          Olvidé mi contraseña
        </Link>
      </form>
    </AuthCard>
  );
}
