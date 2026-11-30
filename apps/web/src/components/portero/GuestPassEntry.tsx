'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { formatDate, PassStatus } from '@/lib/types';

interface PassPreview {
  guestName: string;
  unitLabel: string;
  validFrom: string;
  validTo: string;
  status: PassStatus;
  usable: boolean;
}

const NOT_USABLE: Record<Exclude<PassStatus, 'ACTIVE'>, string> = {
  UPCOMING: 'Tu pase todavía no está vigente.',
  EXPIRED: 'Tu pase venció.',
  USED: 'Este pase ya fue usado.',
  REVOKED: 'Este pase fue anulado.',
};

/** El invitado escribe el código que le pasó el residente y avisa que llegó. */
export function GuestPassEntry({ visitorToken, onBack }: { visitorToken: string; onBack: () => void }) {
  const [code, setCode] = useState('');
  const [pass, setPass] = useState<PassPreview | null>(null);
  const [done, setDone] = useState<{ unitLabel: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function check(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      setPass(await api<PassPreview>(`/public/guest-passes/${encodeURIComponent(code.trim())}`, { token: visitorToken }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function use() {
    setBusy(true);
    setError('');
    try {
      setDone(await api<{ unitLabel: string }>(`/public/guest-passes/${encodeURIComponent(code.trim())}/use`, { method: 'POST', token: visitorToken }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="stack" style={{ textAlign: 'center' }}>
        <div className="call-avatar" style={{ margin: '0 auto', background: '#e4f2e9' }} aria-hidden="true">
          ✓
        </div>
        <h2 style={{ margin: 0 }}>¡Bienvenido!</h2>
        <p style={{ margin: 0 }}>Le avisamos al {done.unitLabel} que llegaste.</p>
        <button className="btn" onClick={onBack}>
          Volver al listado
        </button>
      </div>
    );
  }

  return (
    <div className="stack">
      <button className="link-btn" style={{ alignSelf: 'flex-start' }} onClick={onBack}>
        ← Volver al listado
      </button>
      <h2 style={{ margin: 0 }}>Pase de invitado</h2>

      {!pass ? (
        <form className="stack" onSubmit={check}>
          <label>
            Código que te pasaron
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Ej.: K7M2QX"
              maxLength={12}
              autoCapitalize="characters"
              autoComplete="off"
              className="code-input"
              required
            />
          </label>
          <button className="btn primary" disabled={busy || code.trim().length < 4}>
            {busy ? 'Buscando…' : 'Continuar'}
          </button>
        </form>
      ) : (
        <div className="stack">
          <div className="call-text">
            <b>{pass.guestName}</b> · invitado del {pass.unitLabel}
            <div className="small muted">
              Válido del {formatDate(pass.validFrom)} al {formatDate(pass.validTo)}
            </div>
          </div>
          {pass.usable ? (
            <button className="btn primary call-btn" onClick={use} disabled={busy}>
              {busy ? 'Avisando…' : 'Avisar que llegué'}
            </button>
          ) : (
            <p className="error">{NOT_USABLE[pass.status as Exclude<PassStatus, 'ACTIVE'>]}</p>
          )}
          <button
            className="btn"
            onClick={() => {
              setPass(null);
              setCode('');
            }}
          >
            Usar otro código
          </button>
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
