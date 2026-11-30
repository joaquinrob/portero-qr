// Identificador del dispositivo del visitante (schema: Device.id). Se genera una vez y queda en localStorage.

const KEY = 'portero.deviceId';

export function getDeviceId(): string {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return saved;
    const id = crypto.randomUUID();
    localStorage.setItem(KEY, id);
    return id;
  } catch {
    // Modo privado: dura lo que dure la pestaña
    return crypto.randomUUID();
  }
}
