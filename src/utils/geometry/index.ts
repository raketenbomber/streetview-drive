import type { GeoBounds, LatLng } from '../../types/geo';
import { EARTH_RADIUS_METERS, toDegrees, toRadians } from '../distance';
import { normalizeAngle } from '../interpolation';

/** Anfangskurs von a nach b in Grad (0 = Norden, im Uhrzeigersinn). */
export function initialBearing(a: LatLng, b: LatLng): number {
  const phi1 = toRadians(a.lat);
  const phi2 = toRadians(b.lat);
  const dLambda = toRadians(b.lng - a.lng);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return normalizeAngle(toDegrees(Math.atan2(y, x)));
}

/** Für kurze Segmente ausreichend genau und deutlich schneller als Großkreisinterpolation. */
export function interpolateLatLng(a: LatLng, b: LatLng, t: number): LatLng {
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}

export function destinationPoint(origin: LatLng, bearingDeg: number, distance: number): LatLng {
  const delta = distance / EARTH_RADIUS_METERS;
  const theta = toRadians(bearingDeg);
  const phi1 = toRadians(origin.lat);
  const lambda1 = toRadians(origin.lng);
  const phi2 = Math.asin(Math.sin(phi1) * Math.cos(delta) + Math.cos(phi1) * Math.sin(delta) * Math.cos(theta));
  const lambda2 =
    lambda1 + Math.atan2(Math.sin(theta) * Math.sin(delta) * Math.cos(phi1), Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2));
  return { lat: toDegrees(phi2), lng: ((toDegrees(lambda2) + 540) % 360) - 180 };
}

export interface SegmentProjection {
  /** 0..1 entlang des Segments */
  t: number;
  /** Abstand des Punkts zum Segment in Metern */
  distance: number;
}

/** Projektion eines Punkts auf ein kurzes Segment (lokale equirektangulare Näherung). */
export function projectOntoSegment(point: LatLng, a: LatLng, b: LatLng): SegmentProjection {
  const cosLat = Math.cos(toRadians(point.lat));
  const ax = toRadians(a.lng - point.lng) * cosLat * EARTH_RADIUS_METERS;
  const ay = toRadians(a.lat - point.lat) * EARTH_RADIUS_METERS;
  const bx = toRadians(b.lng - point.lng) * cosLat * EARTH_RADIUS_METERS;
  const by = toRadians(b.lat - point.lat) * EARTH_RADIUS_METERS;
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / lengthSq));
  const px = ax + dx * t;
  const py = ay + dy * t;
  return { t, distance: Math.hypot(px, py) };
}

/** Dekodiert das Google Encoded Polyline Format (Präzision 1e5). */
export function decodePolyline(encoded: string, precision = 5): LatLng[] {
  const factor = 10 ** precision;
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    for (const axis of [0, 1] as const) {
      let result = 0;
      let shift = 0;
      let byte: number;
      do {
        byte = encoded.charCodeAt(index++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20 && index < encoded.length);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 0) lat += delta;
      else lng += delta;
    }
    points.push({ lat: lat / factor, lng: lng / factor });
  }
  return points;
}

export function computeBounds(points: readonly LatLng[]): GeoBounds {
  let north = -90;
  let south = 90;
  let east = -180;
  let west = 180;
  for (const p of points) {
    if (p.lat > north) north = p.lat;
    if (p.lat < south) south = p.lat;
    if (p.lng > east) east = p.lng;
    if (p.lng < west) west = p.lng;
  }
  return { north, south, east, west };
}

/** Vektor-Mittelwert mehrerer Kurse (korrekt über 0°/360° hinweg). */
export function averageBearing(bearings: readonly number[], weights?: readonly number[]): number {
  let x = 0;
  let y = 0;
  bearings.forEach((bearing, i) => {
    const w = weights?.[i] ?? 1;
    x += Math.cos(toRadians(bearing)) * w;
    y += Math.sin(toRadians(bearing)) * w;
  });
  return normalizeAngle(toDegrees(Math.atan2(y, x)));
}

export function parseLatLng(text: string): LatLng | null {
  const match = text.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}
