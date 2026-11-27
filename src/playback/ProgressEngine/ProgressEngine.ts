import type { RouteData, WaypointKind } from '../../types/route';
import { clamp, damp } from '../../utils/interpolation';

export interface ProgressMarker {
  index: number;
  name: string;
  kind: WaypointKind;
  fraction: number;
  distance: number;
}

export interface ProgressMetrics {
  distance: number;
  total: number;
  remaining: number;
  fraction: number;
}

export function computeProgressMetrics(distance: number, total: number): ProgressMetrics {
  const safeTotal = Math.max(total, 0);
  const clamped = clamp(distance, 0, safeTotal);
  return {
    distance: clamped,
    total: safeTotal,
    remaining: safeTotal - clamped,
    fraction: safeTotal > 0 ? clamped / safeTotal : 0,
  };
}

export function computeWaypointMarkers(route: RouteData): ProgressMarker[] {
  const total = route.totalDistance;
  return route.waypoints.map((waypoint, index) => ({
    index,
    name: waypoint.name,
    kind: waypoint.kind,
    distance: waypoint.distance,
    fraction: total > 0 ? clamp(waypoint.distance / total, 0, 1) : 0,
  }));
}

/** Ermittelt den Routenpunkt für eine Klickposition auf dem Balken. */
export function fractionFromPointer(clientX: number, rect: { left: number; width: number }): number {
  return rect.width > 0 ? clamp((clientX - rect.left) / rect.width, 0, 1) : 0;
}

/**
 * Progress Engine – glättet die angezeigte Position, ohne von der echten Routenposition
 * abzuweichen: kontinuierliche Bewegungen werden 1:1 übernommen, kleine Sprünge
 * (z. B. Panorama-Schritt) weich animiert, große Sprünge (Seek) quasi sofort.
 */
export class ProgressAnimator {
  private displayed = 0;
  private initialized = false;

  get value(): number {
    return this.displayed;
  }

  snap(fraction: number): void {
    this.displayed = clamp(fraction, 0, 1);
    this.initialized = true;
  }

  update(target: number, dt: number): number {
    const goal = clamp(target, 0, 1);
    if (!this.initialized) {
      this.snap(goal);
      return this.displayed;
    }
    const delta = Math.abs(goal - this.displayed);
    if (delta < 0.0005) {
      this.displayed = goal;
    } else {
      // Große Sprünge sehr schnell, kleine sichtbar weich
      const halfLife = delta > 0.05 ? 0.045 : 0.07;
      this.displayed = damp(this.displayed, goal, halfLife, dt);
    }
    return this.displayed;
  }
}
