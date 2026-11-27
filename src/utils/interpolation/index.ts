export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function inverseLerp(a: number, b: number, value: number): number {
  return a === b ? 0 : (value - a) / (b - a);
}

export function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/** Normalisiert einen Winkel auf [0, 360). */
export function normalizeAngle(degrees: number): number {
  const result = degrees % 360;
  const positive = result < 0 ? result + 360 : result;
  // Gleitkomma: -1e-15 + 360 ergibt exakt 360
  return positive >= 360 ? 0 : positive;
}

/** Kürzeste Winkeldifferenz von `from` nach `to` in (-180, 180]. */
export function shortestAngleDelta(from: number, to: number): number {
  let delta = normalizeAngle(to) - normalizeAngle(from);
  if (delta > 180) delta -= 360;
  if (delta <= -180) delta += 360;
  return delta;
}

export function lerpAngle(from: number, to: number, t: number): number {
  return normalizeAngle(from + shortestAngleDelta(from, to) * t);
}

/**
 * Bildratenunabhängige exponentielle Annäherung.
 * `halfLife` = Zeit in Sekunden, nach der die halbe Distanz zurückgelegt ist.
 */
export function damp(current: number, target: number, halfLife: number, dt: number): number {
  if (halfLife <= 0) return target;
  return lerp(target, current, Math.pow(2, -dt / halfLife));
}

export function dampAngle(current: number, target: number, halfLife: number, dt: number): number {
  if (halfLife <= 0) return normalizeAngle(target);
  const delta = shortestAngleDelta(current, target);
  return normalizeAngle(target - delta * Math.pow(2, -dt / halfLife));
}

/** Größte Zweierpotenz ≤ value (mindestens 1). */
export function floorPowerOfTwo(value: number): number {
  if (value < 2) return 1;
  return 2 ** Math.floor(Math.log2(value));
}
