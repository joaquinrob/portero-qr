'use client';

import { useState } from 'react';

export interface DailyPoint {
  day: string; // YYYY-MM-DD
  total: number;
  answered: number;
  missed: number;
}

// Paleta categórica validada (slots 1 y 2 en orden fijo): azul = atendidas, naranja = no atendidas
const COLORS = { answered: '#2a78d6', other: '#eb6834' };

const W = 720;
const H = 220;
const PAD = { top: 12, right: 8, bottom: 26, left: 32 };

function niceMax(v: number) {
  if (v <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(v));
  const m = Math.ceil(v / pow) * pow;
  // Par, para que la marca del medio también sea un entero
  return m % 2 === 0 ? m : m + pow;
}

const dayLabel = (d: string) => {
  const [, m, day] = d.split('-');
  return `${Number(day)}/${Number(m)}`;
};

/** Llamadas por día, apiladas: atendidas + no atendidas (perdidas, rechazadas, canceladas). */
export function DailyCallsChart({ data }: { data: DailyPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(0, ...data.map((d) => d.total)));
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / Math.max(1, data.length);
  const barW = Math.max(3, Math.min(18, slot * 0.6));
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const ticks = [0, max / 2, max];
  const labelEvery = Math.ceil(data.length / 8);
  const h = hover !== null ? data[hover] : null;

  return (
    <div>
      <div className="row small" style={{ gap: 16, marginBottom: 8 }}>
        <Legend color={COLORS.answered} label="Atendidas" />
        <Legend color={COLORS.other} label="No atendidas" />
      </div>
      <div style={{ position: 'relative' }}>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Llamadas por día" onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="#e3dfd4" strokeWidth={1} />
              <text x={PAD.left - 6} y={y(t) + 4} fontSize={11} textAnchor="end" fill="#6b6b70">{t}</text>
            </g>
          ))}
          {data.map((d, i) => {
            const cx = PAD.left + slot * i + slot / 2;
            const other = d.total - d.answered;
            const yAns = y(d.answered);
            const yTop = y(d.total);
            return (
              <g key={d.day}>
                {/* Zona de hover más grande que la barra */}
                <rect x={PAD.left + slot * i} y={PAD.top} width={slot} height={plotH} fill={hover === i ? 'rgba(0,0,0,0.04)' : 'transparent'} onMouseEnter={() => setHover(i)} />
                {d.answered > 0 && (
                  <rect x={cx - barW / 2} y={yAns} width={barW} height={y(0) - yAns} fill={COLORS.answered} rx={other > 0 ? 0 : 3} pointerEvents="none" />
                )}
                {other > 0 && (
                  // 2px de separación con el segmento de abajo
                  <rect x={cx - barW / 2} y={yTop} width={barW} height={Math.max(0, yAns - yTop - (d.answered > 0 ? 2 : 0))} fill={COLORS.other} rx={3} pointerEvents="none" />
                )}
                {i % labelEvery === 0 && (
                  <text x={cx} y={H - 8} fontSize={11} textAnchor="middle" fill="#6b6b70">{dayLabel(d.day)}</text>
                )}
              </g>
            );
          })}
          <line x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} stroke="#b9b5aa" strokeWidth={1} />
        </svg>
        {h && hover !== null && (
          <div
            className="card small"
            style={{
              position: 'absolute',
              top: 0,
              left: `${((PAD.left + slot * hover + slot / 2) / W) * 100}%`,
              transform: `translateX(${hover > data.length / 2 ? '-105%' : '5%'})`,
              padding: '8px 10px',
              pointerEvents: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            <b>{dayLabel(h.day)}</b> · {h.total} llamadas
            <div><Legend color={COLORS.answered} label={`${h.answered} atendidas`} /></div>
            <div><Legend color={COLORS.other} label={`${h.total - h.answered} no atendidas (${h.missed} perdidas)`} /></div>
          </div>
        )}
      </div>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <span style={{ width: 10, height: 10, borderRadius: 2, background: color, display: 'inline-block' }} />
      {label}
    </span>
  );
}
