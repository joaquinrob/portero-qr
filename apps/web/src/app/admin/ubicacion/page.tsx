'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { PageHead } from '@/components/Shell';
import { api } from '@/lib/api';
import { Building } from '@/lib/types';
import { useApi } from '@/lib/useApi';

const LocationMap = dynamic(() => import('@/components/LocationMap').then((m) => m.LocationMap), {
  ssr: false,
  loading: () => <div style={{ height: 420 }} className="card muted">Cargando mapa…</div>,
});

export default function LocationPage() {
  const { data: building } = useApi<Building>('/admin/building');
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [radius, setRadius] = useState(50);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (!building) return;
    setLat(building.latitude);
    setLng(building.longitude);
    setRadius(building.radiusMeters);
  }, [building]);

  function locateMe() {
    if (!navigator.geolocation) return setMessage({ ok: false, text: 'Este navegador no permite obtener la ubicación' });
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude);
        setLng(pos.coords.longitude);
        setLocating(false);
        setMessage({ ok: true, text: `Ubicación obtenida (precisión ±${Math.round(pos.coords.accuracy)} m). Revisala en el mapa y guardá.` });
      },
      (err) => {
        setLocating(false);
        setMessage({
          ok: false,
          text: err.code === err.PERMISSION_DENIED ? 'Permiso de ubicación denegado' : 'No se pudo obtener la ubicación',
        });
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  async function save() {
    if (lat === null || lng === null) return;
    setSaving(true);
    setMessage(null);
    try {
      await api('/admin/building/location', {
        method: 'PATCH',
        body: { latitude: lat, longitude: lng, radiusMeters: radius },
      });
      setMessage({ ok: true, text: 'Ubicación guardada' });
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHead
        title="Ubicación y radio"
        subtitle="Solo se puede llamar desde dentro del círculo. Hacé click en el mapa sobre la entrada del edificio."
      />

      <div className="stack">
        <LocationMap lat={lat} lng={lng} radius={radius} onPick={(a, b) => { setLat(a); setLng(b); setMessage(null); }} />

        <div className="card stack">
          <label>
            Radio permitido: <b>{radius} m</b>
            <input type="range" min={10} max={300} step={5} value={radius} onChange={(e) => setRadius(Number(e.target.value))} />
            <span className="small muted">
              El GPS del celular puede errar entre 10 y 30 m. Se recomienda 50 m; en zonas con edificios altos, un poco más.
            </span>
          </label>

          <div className="grid-2">
            <label>
              Latitud
              <input type="number" step="any" value={lat ?? ''} onChange={(e) => setLat(e.target.value === '' ? null : Number(e.target.value))} />
            </label>
            <label>
              Longitud
              <input type="number" step="any" value={lng ?? ''} onChange={(e) => setLng(e.target.value === '' ? null : Number(e.target.value))} />
            </label>
          </div>

          <div className="row">
            <button className="btn" onClick={locateMe} disabled={locating}>
              {locating ? 'Buscando…' : 'Usar mi ubicación actual'}
            </button>
            <span className="spacer" />
            {message && <span className={message.ok ? 'success' : 'error'}>{message.text}</span>}
            <button className="btn primary" onClick={save} disabled={saving || lat === null || lng === null}>
              {saving ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
