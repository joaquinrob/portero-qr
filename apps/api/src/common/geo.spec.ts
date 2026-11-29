import { distanceMeters } from './geo';

describe('distanceMeters', () => {
  const entrada = { latitude: -38.718318, longitude: -62.266348 };

  it('da 0 para el mismo punto', () => {
    expect(distanceMeters(entrada, entrada)).toBe(0);
  });

  it('un milésimo de grado de latitud son unos 111 m', () => {
    const norte = { latitude: entrada.latitude + 0.001, longitude: entrada.longitude };
    expect(distanceMeters(entrada, norte)).toBeCloseTo(111.2, 0);
  });

  it('en longitud la distancia se achica con la latitud (cos 38.7° ≈ 0.78)', () => {
    const este = { latitude: entrada.latitude, longitude: entrada.longitude + 0.001 };
    expect(distanceMeters(entrada, este)).toBeCloseTo(86.8, 0);
  });

  it('es simétrica', () => {
    const otro = { latitude: -38.7201, longitude: -62.2711 };
    expect(distanceMeters(entrada, otro)).toBeCloseTo(distanceMeters(otro, entrada), 6);
  });

  it('Bahía Blanca → Obelisco en línea recta son unos 574 km', () => {
    const obelisco = { latitude: -34.603722, longitude: -58.381592 };
    expect(distanceMeters(entrada, obelisco) / 1000).toBeCloseTo(573.8, 0);
  });
});
