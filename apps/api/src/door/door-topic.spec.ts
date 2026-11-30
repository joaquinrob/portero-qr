import { toCsv } from '../common/csv';
import { defaultDoorTopic, slugify, statusTopic, topicError } from './door-topic';

describe('topicError', () => {
  it('acepta tópicos normales', () => {
    expect(topicError('portero/edificio/abc123/cerradura')).toBeNull();
    expect(topicError('casa/cochera_1/rele-2.v1')).toBeNull();
    expect(topicError('cerradura')).toBeNull();
  });

  it('rechaza vacío, comodines y tópicos del broker', () => {
    expect(topicError('')).toMatch(/Ingresá/);
    expect(topicError('portero/+/cerradura')).toMatch(/comodines/);
    expect(topicError('portero/#')).toMatch(/comodines/);
    expect(topicError('$SYS/broker')).toMatch(/broker/);
  });

  it('rechaza barras sobrantes, espacios y tildes', () => {
    expect(topicError('/portero/puerta')).not.toBeNull();
    expect(topicError('portero/puerta/')).not.toBeNull();
    expect(topicError('portero//puerta')).not.toBeNull();
    expect(topicError('portero/puerta principal')).not.toBeNull();
    expect(topicError('portero/peñón')).not.toBeNull();
  });

  it('no deja usar el tópico de estado como tópico de órdenes', () => {
    expect(topicError('portero/puerta/estado')).toMatch(/estado/);
    expect(topicError('portero/puerta/estados')).toBeNull();
  });

  it('limita el largo', () => {
    expect(topicError('a'.repeat(150))).toBeNull();
    expect(topicError('a'.repeat(151))).toMatch(/150/);
  });
});

describe('slugify y tópico por defecto', () => {
  it('saca tildes y símbolos', () => {
    expect(slugify('Puerta de Servicio Ñ°2')).toBe('puerta-de-servicio-n-2');
    expect(slugify('  Cochera  ')).toBe('cochera');
    expect(slugify('***')).toBe('puerta');
  });

  it('arma un tópico válido, con sufijo si hace falta', () => {
    const t = defaultDoorTopic('b1', 'Entrada Peatonal');
    expect(t).toBe('portero/edificio/b1/puerta/entrada-peatonal');
    expect(topicError(t)).toBeNull();
    expect(defaultDoorTopic('b1', 'Cochera', 2)).toBe('portero/edificio/b1/puerta/cochera-2');
    expect(statusTopic(t)).toBe(`${t}/estado`);
  });
});

describe('toCsv', () => {
  const columns = [
    { header: 'Nombre', width: 10, value: (r: { a: string; b: number | null }) => r.a },
    { header: 'Segundos', width: 5, value: (r: { a: string; b: number | null }) => r.b },
  ];

  it('usa ; y BOM, y escapa comillas, ; y saltos de línea', () => {
    const csv = toCsv({ columns, rows: [{ a: 'Cochera; "subsuelo"\nfondo', b: 15 }, { a: 'Peatonal', b: null }] }).toString('utf8');
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1)).toBe('Nombre;Segundos\r\n"Cochera; ""subsuelo""\nfondo";15\r\nPeatonal;\r\n');
  });

  it('neutraliza fórmulas', () => {
    const csv = toCsv({ columns, rows: [{ a: '=HYPERLINK("x")', b: 1 }] }).toString('utf8');
    expect(csv).toContain(`"'=HYPERLINK(""x"")";1`);
  });
});
