'use client';

import Link from 'next/link';
import { useState } from 'react';
import { DailyCallsChart, DailyPoint } from '@/components/DailyCallsChart';
import { PageHead } from '@/components/Shell';
import { BuildingOverview } from '@/lib/types';
import { useApi } from '@/lib/useApi';

interface CallsSeries {
  days: number;
  totals: { total: number; answered: number; missed: number };
  daily: DailyPoint[];
}

const RANGES = [7, 30, 90];

export default function AdminDashboard() {
  const { data: b, error } = useApi<BuildingOverview>('/admin/building');
  const [days, setDays] = useState(30);
  const { data: calls, error: callsError } = useApi<CallsSeries>(`/admin/building/calls?days=${days}`);

  if (error) return <p className="error">{error}</p>;
  if (!b) return <p className="muted">Cargando…</p>;

  const steps = [
    { done: b.setup.hasLocation, label: 'Definir la ubicación y el radio', href: '/admin/ubicacion' },
    { done: b.setup.hasUnits, label: 'Cargar las unidades', href: '/admin/unidades' },
    { done: b.setup.hasResidents, label: 'Invitar a los residentes', href: '/admin/unidades' },
  ];
  const pending = steps.filter((s) => !s.done);

  return (
    <>
      <PageHead title={b.name} subtitle={b.address} />

      <div className="grid-4" style={{ marginBottom: 20 }}>
        <Stat label="Unidades" value={b.stats.units} />
        <Stat label="Residentes" value={b.stats.residents} />
        <Stat label="Invitaciones pendientes" value={b.stats.pendingInvitations} />
        <Stat label="Visitas (30 días)" value={b.stats.visits30d} />
        <Stat label="Perdidas (30 días)" value={b.stats.missed30d} />
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="row between" style={{ marginBottom: 8 }}>
          <div>
            <h2 style={{ margin: 0 }}>Llamadas por día</h2>
            {calls && (
              <p className="muted small" style={{ margin: 0 }}>
                {calls.totals.total} en los últimos {calls.days} días · {calls.totals.answered} atendidas ·{' '}
                {calls.totals.missed} perdidas
              </p>
            )}
          </div>
          <div className="row" style={{ gap: 6 }} role="group" aria-label="Rango del gráfico">
            {RANGES.map((d) => (
              <button
                key={d}
                className={`btn small ${days === d ? 'primary' : ''}`}
                aria-pressed={days === d}
                onClick={() => setDays(d)}
              >
                {d} días
              </button>
            ))}
          </div>
        </div>
        {callsError && <p className="error">{callsError}</p>}
        {calls && calls.totals.total === 0 ? (
          <p className="muted">Todavía no hay llamadas en este período.</p>
        ) : (
          calls && <DailyCallsChart data={calls.daily} />
        )}
      </div>

      {pending.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h2>Para terminar la puesta en marcha</h2>
          <ul className="stack" style={{ paddingLeft: 18, margin: 0 }}>
            {steps.map((s) => (
              <li key={s.label} style={{ color: s.done ? 'var(--muted)' : undefined }}>
                {s.done ? <s>{s.label}</s> : <Link href={s.href}>{s.label}</Link>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid-2">
        <div className="card">
          <h3>Ubicación</h3>
          {b.setup.hasLocation ? (
            <p className="muted">
              Radio permitido: <b>{b.radiusMeters} m</b> alrededor de {b.latitude?.toFixed(5)}, {b.longitude?.toFixed(5)}
            </p>
          ) : (
            <p className="muted">Sin definir: los visitantes no van a poder llamar.</p>
          )}
          <Link href="/admin/ubicacion" className="btn small">Configurar</Link>
        </div>
        <div className="card">
          <h3>Cerradura</h3>
          <p className="muted">
            {b.lockType === 'NONE'
              ? 'Sin cerradura eléctrica: el residente baja a abrir.'
              : `Apertura remota activa (${b.lockOpenSeconds} s).`}
          </p>
          <Link href="/admin/cerradura" className="btn small">Configurar</Link>
        </div>
      </div>
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="stat">
      <div className="value">{value}</div>
      <div className="label">{label}</div>
    </div>
  );
}
