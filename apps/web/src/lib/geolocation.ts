// Ubicación del visitante para validar que esté cerca del edificio.

export class LocationError extends Error {
  constructor(
    message: string,
    public kind: 'denied' | 'unavailable' | 'insecure',
  ) {
    super(message);
  }
}

/** Pide la ubicación con alta precisión. El navegador muestra su propio cartel de permiso. */
export function getPosition(): Promise<{ latitude: number; longitude: number; accuracy: number }> {
  return new Promise((resolve, reject) => {
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      reject(new LocationError('La ubicación solo funciona si la página se abre con https.', 'insecure'));
      return;
    }
    if (!('geolocation' in navigator)) {
      reject(new LocationError('Tu navegador no permite compartir la ubicación.', 'unavailable'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new LocationError('No diste permiso para usar tu ubicación.', 'denied'));
        } else if (err.code === err.TIMEOUT) {
          reject(new LocationError('Tu celular tardó demasiado en encontrar la ubicación. Probá de nuevo.', 'unavailable'));
        } else {
          reject(new LocationError('No pudimos obtener tu ubicación. Revisá que el GPS esté activado.', 'unavailable'));
        }
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 10_000 },
    );
  });
}
