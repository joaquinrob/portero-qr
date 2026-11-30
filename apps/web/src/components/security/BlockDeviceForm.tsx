'use client';

import { useState } from 'react';
import { api } from '@/lib/api';

const DURATIONS = [
  { value: '', label: 'Sin vencimiento' },
  { value: '1', label: '1 día' },
  { value: '7', label: '7 días' },
  { value: '30', label: '30 días' },
];

/** Bloquea un dispositivo que llamó al edificio (Módulo 08). */
export function BlockDeviceForm({ deviceId, onDone }: { deviceId: string; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [days, setDays] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const expiresAt = days ? new Date(Date.now() + Number(days) * 86_400_000).toISOString() : undefined;
      await api(`/admin/devices/${encodeURIComponent(deviceId)}/block`, { body: { reason, expiresAt } });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      <p className="small muted" style={{ margin: 0 }}>
        El dispositivo <code>{deviceId.slice(0, 8)}</code> no va a poder volver a llamar a ningún departamento del edificio.
      </p>
      <label>
        Motivo
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Ej.: Llamadas en broma de madrugada" required />
      </label>
      <label>
        Duración
        <select value={days} onChange={(e) => setDays(e.target.value)}>
          {DURATIONS.map((d) => (
            <option key={d.value} value={d.value}>
              {d.label}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <button className="btn primary" disabled={busy || !reason.trim()}>
          Bloquear
        </button>
        {error && <span className="error">{error}</span>}
      </div>
    </form>
  );
}
