'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { AuthCard } from '@/components/AuthCard';
import { Captcha, CaptchaHandle } from '@/components/Captcha';
import { PasswordFields, passwordError } from '@/components/PasswordFields';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';

interface InvitationPreview {
  email: string;
  name: string;
  role: 'BUILDING_ADMIN' | 'RESIDENT';
  building: { name: string; address: string };
  unit: { label: string } | null;
  existingAccount: boolean;
}

export default function AcceptInvitationPage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const { signIn } = useSession();

  const [invite, setInvite] = useState<InvitationPreview | null>(null);
  const [loadError, setLoadError] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const captcha = useRef<CaptchaHandle>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaOn, setCaptchaOn] = useState(true);

  useEffect(() => {
    api<InvitationPreview>(`/invitations/${token}`, { token: null })
      .then((data) => {
        setInvite(data);
        setName(data.name);
      })
      .catch((err) => setLoadError(err.message));
  }, [token]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!invite) return;
    if (!invite.existingAccount) {
      const invalid = passwordError(password, confirm);
      if (invalid) return setError(invalid);
    }
    if (captchaOn && !captchaToken) return setError('Marcá la casilla "No soy un robot".');
    setError('');
    setSending(true);
    try {
      const { accessToken } = await api<{ accessToken: string }>(`/invitations/${token}/accept`, {
        body: {
          password,
          name: invite.existingAccount ? undefined : name,
          captchaToken: captchaToken ?? undefined,
        },
        token: null,
      });
      router.replace(await signIn(accessToken));
    } catch (err) {
      setError((err as Error).message);
      setSending(false);
      captcha.current?.reset();
    }
  }

  if (loadError) {
    return (
      <AuthCard title="No pudimos abrir la invitación" subtitle={loadError}>
        <Link href="/ingresar" className="btn block">Ir a ingresar</Link>
      </AuthCard>
    );
  }
  if (!invite) return <AuthCard title="Cargando invitación…">{null}</AuthCard>;

  const target = invite.role === 'BUILDING_ADMIN' ? 'la administración de' : 'tu unidad en';

  return (
    <AuthCard
      title="Aceptar invitación"
      subtitle={
        <>
          Te sumaron a {target} <b>{invite.building.name}</b>
          {invite.unit && <> · <b>{invite.unit.label}</b></>}.
        </>
      }
    >
      <form className="stack" onSubmit={onSubmit}>
        <label>
          Correo
          <input value={invite.email} disabled />
        </label>

        {invite.existingAccount ? (
          <label>
            Ya tenés una cuenta: ingresá tu contraseña
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        ) : (
          <>
            <label>
              Tu nombre
              <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <PasswordFields
              label="Creá tu contraseña"
              password={password}
              confirm={confirm}
              onPassword={setPassword}
              onConfirm={setConfirm}
            />
          </>
        )}

        <Captcha ref={captcha} onChange={setCaptchaToken} onReady={setCaptchaOn} />
        {error && <p className="error">{error}</p>}
        <button className="btn primary block" disabled={sending}>
          {sending ? 'Activando…' : 'Activar cuenta'}
        </button>
      </form>
    </AuthCard>
  );
}
