'use client';

import 'leaflet/dist/leaflet.css';
import type { Circle, CircleMarker, Map as LeafletMap } from 'leaflet';
import { useEffect, useRef } from 'react';

// Centro por defecto: Bahía Blanca
const DEFAULT_CENTER: [number, number] = [-38.7183, -62.2663];

/**
 * Mapa para elegir la ubicación del edificio. Click en el mapa = mover el punto.
 * Dibuja el radio permitido para que la administración vea qué zona cubre.
 */
export function LocationMap({
  lat,
  lng,
  radius,
  onPick,
}: {
  lat: number | null;
  lng: number | null;
  radius: number;
  onPick: (lat: number, lng: number) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const marker = useRef<CircleMarker | null>(null);
  const circle = useRef<Circle | null>(null);

  // Últimos valores de las props: Leaflet se carga async y tiene que leer los actuales, no los del primer render
  const props = useRef({ lat, lng, radius, onPick });
  props.current = { lat, lng, radius, onPick };

  function sync(recenter = false) {
    const m = map.current;
    const { lat, lng, radius } = props.current;
    if (!m || !marker.current || !circle.current) return;
    if (lat === null || lng === null) {
      marker.current.remove();
      circle.current.remove();
      return;
    }
    marker.current.setLatLng([lat, lng]).addTo(m);
    circle.current.setLatLng([lat, lng]).setRadius(radius).addTo(m);
    if (recenter && !m.getBounds().contains([lat, lng])) m.setView([lat, lng], 17);
  }

  // Crear el mapa una sola vez (Leaflet usa window, por eso se importa acá adentro)
  useEffect(() => {
    let cancelled = false;
    import('leaflet').then((L) => {
      if (cancelled || !container.current || map.current) return;
      const { lat, lng } = props.current;
      const m = L.map(container.current).setView(lat !== null && lng !== null ? [lat, lng] : DEFAULT_CENTER, 17);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap',
      }).addTo(m);
      m.on('click', (e) => props.current.onPick(e.latlng.lat, e.latlng.lng));
      circle.current = L.circle(DEFAULT_CENTER, { radius: 50, color: '#e8a33d', weight: 2, fillOpacity: 0.15 });
      marker.current = L.circleMarker(DEFAULT_CENTER, {
        radius: 7,
        color: '#18191d',
        fillColor: '#e8a33d',
        fillOpacity: 1,
        weight: 2,
      });
      map.current = m;
      sync(true);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => sync(true), [lat, lng]);
  useEffect(() => sync(), [radius]);

  return <div ref={container} style={{ height: 420, borderRadius: 10, border: '1px solid var(--border)', zIndex: 0 }} />;
}
