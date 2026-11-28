'use client';

import { useMemo, useState } from 'react';
import { DailyCallsChart, DailyPoint } from '@/components/DailyCallsChart';
import { PageHead } from '@/components/Shell';
import { useApi } from '@/lib/useApi';

interface Metrics {
  totals: {
    buildings: number;
    residents: number;
    buildingAdmins: number;
    calls: number;
    answered: number;
    missed: number;
    rejected: number;
    cancelled: number;
    answerRate: number | null;
    doorOpens: number;
    openReports: number;
    activeBlocks: number;
  };
  perBuilding: {
    id: string;
    name: string;
    active: boolean;
    calls: number;
    answered: number;
    missed: number;
    rejected: number;
    doorOpens: number;
    answerRate: number | null;
  }[];
  daily: DailyPoint[];
}

const RANGES = [
  { days: 7, label: '7 días' },
  { days: 30, label: '30 días' },
  { days: 90, label: '90 días' },
];

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);

export default function MetricsPage() {
  const [days, setDays] = useState(30);
  const query = useMemo(() => {
    const to = new Date();
    const from = new Date(to.getTime() - days * 86_400_000);
    return `/platform/metrics?from=${from.toISOString()}&to=${to.toISOString()}`;
    // Recalcular solo al cambiar el rango
  }, [days]);
  const { data: m, error } = useApi<Metrics>(query);
  const [showTable, setShowTable] = useState(false);

  return (
    <>
      <PageHead
        title="Métricas de uso"
        subtitle="Llamadas por edificio, atendidas y perdidas."
        actions={RANGES.map((r) => (
          <button key={r.days} className={`btn small ${days === r.days ? 'primary' : ''}`} onClick={() => setDays(r.days)}>
            {r.label}
          </button>
        ))}
      />

      {error && <p className="error">{error}</p>}
      {!m && !error && <p className="muted">Cargando…</p>}

      {m && (
        <div className="stack" style={{ gap: 20 }}>
          <div className="grid-4">
            <Stat label="Llamadas" value={m.totals.calls} />
            <Stat label="Atendidas" value={`${m.totals.answered} · ${pct(m.totals.answerRate)}`} />
            <Stat label="Perdidas" value={m.totals.missed} />
            <Stat label="Aperturas remotas" value={m.totals.doorOpens} />
            <Stat label="Edificios activos" value={m.totals.buildings} />
            <Stat label="Residentes activos" value={m.totals.residents} />
            <Stat label="Reportes abiertos" value={m.totals.openReports} />
            <Stat label="Dispositivos bloqueados" value={m.totals.activeBlocks} />
          </div>

          <div className="card">
            <div className="row between" style={{ marginBottom: 8 }}>
              <h2 style={{ margin: 0 }}>Llamadas por día</h2>
              <button className="link-btn small" onClick={() => setShowTable((s) => !s)}>
                {showTable ? 'ver gráfico' : 'ver como tabla'}
              </button>
            </div>
            {showTable ? (
              <div className="table-wrap" style={{ maxHeight: 320, overflowY: 'auto' }}>
                <table>
                  <thead>
                    <tr><th>Día</th><th>Total</th><th>Atendidas</th><th>Perdidas</th></tr>
                  </thead>
                  <tbody>
                    {m.daily.map((d) => (
                      <tr key={d.day}><td>{d.day}</td><td>{d.total}</td><td>{d.answered}</td><td>{d.missed}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <DailyCallsChart data={m.daily} />
            )}
          </div>

          <div className="card table-wrap" style={{ padding: 0 }}>
            <h2 style={{ padding: '16px 16px 0' }}>Por edificio</h2>
            <table>
              <thead>
                <tr>
                  <th style={{ paddingLeft: 16 }}>Edificio</th>
                  <th>Llamadas</th>
                  <th>Atendidas</th>
                  <th>Perdidas</th>
                  <th>Rechazadas</th>
                  <th>Aperturas</th>
                  <th>% atendidas</th>
                </tr>
              </thead>
              <tbody>
                {m.perBuilding.map((b) => (
                  <tr key={b.id}>
                    <td style={{ paddingLeft: 16 }}>
                      {b.name} {!b.active && <span className="badge danger">de baja</span>}
                    </td>
                    <td>{b.calls}</td>
                    <td>{b.answered}</td>
                    <td>{b.missed}</td>
                    <td>{b.rejected}</td>
                    <td>{b.doorOpens}</td>
                    <td>{pct(b.answerRate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="stat">
      <div className="value">{value}</div>
      <div className="label">{label}</div>
    </div>
  );
}
