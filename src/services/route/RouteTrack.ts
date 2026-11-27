import type { LatLng } from '../../types/geo';
import { haversineDistance } from '../../utils/distance';
import { initialBearing, interpolateLatLng, projectOntoSegment } from '../../utils/geometry';
import { clamp } from '../../utils/interpolation';

export interface TrackProjection {
  /** Entfernung ab Start entlang der Route in Metern */
  distance: number;
  /** Seitlicher Abstand zur Route in Metern */
  offset: number;
  segmentIndex: number;
}

/**
 * Geometrisches Herzstück der Route Engine: Polyline mit kumulierten Distanzen.
 * Alle Positionsabfragen sind O(log n) per binärer Suche.
 */
export class RouteTrack {
  readonly points: readonly LatLng[];
  readonly cumulative: Float64Array;
  readonly totalDistance: number;
  private readonly bearings: Float64Array;

  constructor(rawPoints: readonly LatLng[]) {
    const points: LatLng[] = [];
    for (const p of rawPoints) {
      const last = points[points.length - 1];
      if (!last || haversineDistance(last, p) > 0.05) points.push({ lat: p.lat, lng: p.lng });
    }
    if (points.length === 1) {
      const only = points[0]!;
      points.push({ lat: only.lat + 1e-6, lng: only.lng + 1e-6 });
    }
    if (points.length < 2) throw new Error('Eine Route benötigt mindestens zwei Punkte.');

    this.points = points;
    this.cumulative = new Float64Array(points.length);
    this.bearings = new Float64Array(points.length - 1);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      this.cumulative[i] = this.cumulative[i - 1]! + haversineDistance(a, b);
      this.bearings[i - 1] = initialBearing(a, b);
    }
    this.totalDistance = this.cumulative[points.length - 1]!;
  }

  get segmentCount(): number {
    return this.points.length - 1;
  }

  clampDistance(distance: number): number {
    return clamp(distance, 0, this.totalDistance);
  }

  /** Index des Segments, das die Entfernung enthält. */
  segmentIndexAt(distance: number): number {
    const d = this.clampDistance(distance);
    let low = 0;
    let high = this.points.length - 1;
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (this.cumulative[mid]! <= d) low = mid;
      else high = mid;
    }
    return Math.min(low, this.segmentCount - 1);
  }

  pointAt(distance: number): LatLng {
    const d = this.clampDistance(distance);
    const i = this.segmentIndexAt(d);
    const start = this.cumulative[i]!;
    const length = this.cumulative[i + 1]! - start;
    const t = length > 0 ? (d - start) / length : 0;
    return interpolateLatLng(this.points[i]!, this.points[i + 1]!, t);
  }

  /** Kurs des Segments an dieser Stelle. */
  segmentBearingAt(distance: number): number {
    return this.bearings[this.segmentIndexAt(distance)]!;
  }

  /**
   * Fahrtrichtung als Sehne von (d - behind) nach (d + ahead).
   * Vor Kurven zeigt die Sehne bereits in die Kurve – die Kamera "schaut voraus".
   */
  headingAt(distance: number, behind: number, ahead: number): number {
    const from = this.clampDistance(distance - behind);
    let to = this.clampDistance(distance + ahead);
    if (to - from < 1) {
      // Am Routenende: Richtung des letzten Segments verwenden.
      return this.segmentBearingAt(Math.min(distance, this.totalDistance - 0.5));
    }
    if (to === from) to = this.clampDistance(from + 1);
    return initialBearing(this.pointAt(from), this.pointAt(to));
  }

  /**
   * Projiziert einen Punkt auf die Route. Mit `hint` und `window` wird nur ein Ausschnitt
   * durchsucht – wichtig bei Routen, die dieselbe Straße mehrfach befahren.
   */
  project(point: LatLng, hint?: number, window?: number): TrackProjection {
    let startIndex = 0;
    let endIndex = this.segmentCount - 1;
    if (hint !== undefined && window !== undefined) {
      startIndex = this.segmentIndexAt(hint - window);
      endIndex = this.segmentIndexAt(hint + window);
    }
    let best: TrackProjection = { distance: 0, offset: Number.POSITIVE_INFINITY, segmentIndex: 0 };
    for (let i = startIndex; i <= endIndex; i++) {
      const projection = projectOntoSegment(point, this.points[i]!, this.points[i + 1]!);
      if (projection.distance < best.offset) {
        const start = this.cumulative[i]!;
        const length = this.cumulative[i + 1]! - start;
        best = { distance: start + length * projection.t, offset: projection.distance, segmentIndex: i };
      }
    }
    return best;
  }

  /** Teilstück der Route (inklusive interpolierter Endpunkte). */
  slice(fromDistance: number, toDistance: number): LatLng[] {
    const from = this.clampDistance(Math.min(fromDistance, toDistance));
    const to = this.clampDistance(Math.max(fromDistance, toDistance));
    const result: LatLng[] = [this.pointAt(from)];
    const firstIndex = this.segmentIndexAt(from) + 1;
    const lastIndex = this.segmentIndexAt(to);
    for (let i = firstIndex; i <= lastIndex; i++) result.push(this.points[i]!);
    result.push(this.pointAt(to));
    return result;
  }

  /**
   * Krümmung als Kursänderung pro Meter (Grad/m) um die Stelle herum.
   * Wird für die Kurvengeschwindigkeit der "realistischen Fahrt" verwendet.
   */
  turnRateAt(distance: number, arm: number): number {
    const before = this.headingAt(distance, arm, 0);
    const after = this.headingAt(distance, 0, arm);
    let delta = Math.abs(after - before) % 360;
    if (delta > 180) delta = 360 - delta;
    return delta / arm;
  }
}
