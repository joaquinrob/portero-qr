/** Texto legible de una unidad: "PB A", "3° B". */
export function unitLabel(u: { floor: string; number: string }) {
  const floor = /^\d+$/.test(u.floor) ? `${u.floor}°` : u.floor;
  return `${floor} ${u.number}`;
}

/** Orden natural de pisos: PB primero, después numérico. */
export function floorRank(floor: string) {
  if (floor === 'PB') return -1;
  const n = Number(floor);
  return Number.isNaN(n) ? 1000 : n;
}

/** Para ordenar unidades como en el edificio: PB A, PB B, 1° A... */
export function compareUnits(a: { floor: string; number: string }, b: { floor: string; number: string }) {
  return floorRank(a.floor) - floorRank(b.floor) || a.number.localeCompare(b.number, 'es');
}
