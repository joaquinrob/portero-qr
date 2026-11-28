/** Texto legible de una unidad: "PB A", "3° B". */
export function unitLabel(u: { floor: string; number: string }) {
  const floor = /^\d+$/.test(u.floor) ? `${u.floor}°` : u.floor;
  return `${floor} ${u.number}`;
}
