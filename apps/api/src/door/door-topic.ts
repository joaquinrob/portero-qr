// Reglas de los tópicos MQTT de las puertas (CONTRATO.md §8). Funciones puras, con tests en door-topic.spec.ts.

/** Tópico donde la cerradura de una puerta avisa `{ state: 'open' | 'closed' }`. */
export const statusTopic = (commandTopic: string) => `${commandTopic}/estado`;

const MAX_TOPIC = 150;
const TOPIC_CHARS = /^[A-Za-z0-9_\-.]+(\/[A-Za-z0-9_\-.]+)*$/;

/**
 * Devuelve el error (en español) o null si el tópico sirve para una puerta.
 * Sin comodines (`+`, `#`), sin `/` al principio o al final, sin niveles vacíos ni `$` (reservado del broker),
 * y que no termine en `/estado`, que es donde responde la cerradura.
 */
export function topicError(topic: string): string | null {
  if (!topic) return 'Ingresá el tópico MQTT';
  if (topic.length > MAX_TOPIC) return `El tópico puede tener hasta ${MAX_TOPIC} caracteres`;
  if (/[+#]/.test(topic)) return 'El tópico no puede tener comodines (+ o #)';
  if (topic.startsWith('$')) return 'Los tópicos que empiezan con $ son del broker';
  if (!TOPIC_CHARS.test(topic)) {
    return 'El tópico solo puede tener letras sin tilde, números, guiones, puntos y niveles separados por /';
  }
  if (topic === 'estado' || topic.endsWith('/estado')) return 'El tópico no puede terminar en /estado';
  return null;
}

/** "Puerta de Servicio Ñ°2" → "puerta-de-servicio-n-2" */
export function slugify(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'puerta'
  );
}

/** Tópico sugerido para una puerta nueva cuando la administración no escribe uno. */
export const defaultDoorTopic = (buildingId: string, name: string, suffix = 0) =>
  `portero/edificio/${buildingId}/puerta/${slugify(name)}${suffix ? `-${suffix}` : ''}`;
