export interface LatLng {
  latitude: number;
  longitude: number;
}

/** Radio medio de la Tierra en metros (WGS84). */
const EARTH_RADIUS_M = 6_371_008.8;

const toRad = (deg: number) => (deg * Math.PI) / 180;

/**
 * Distancia en metros entre dos puntos con la fórmula de haversine.
 * Considera la Tierra como una esfera: para distancias de pocos cientos de metros
 * el error es de centímetros, muy por debajo de la precisión del GPS del celular (10–30 m).
 */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}
