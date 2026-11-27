import type { LatLng } from '../../types/geo';
import type { RouteData, RouteSource, RouteSpeedSegment, RouteWaypoint } from '../../types/route';
import { createId } from '../../utils/async';
import { computeBounds } from '../../utils/geometry';
import { classifyRoad } from './roadClassification';
import { RouteTrack } from './RouteTrack';

export interface ProviderStep {
  distanceMeters: number;
  durationSeconds: number | null;
  instruction?: string;
}

export interface ProviderLeg {
  distanceMeters: number;
  durationSeconds: number | null;
  endLocation: LatLng | null;
  steps: ProviderStep[];
}

/** Einheitliches Zwischenformat aller Routing-Quellen. */
export interface ProviderRoute {
  source: RouteSource;
  points: LatLng[];
  legs: ProviderLeg[];
  durationSeconds: number | null;
  warnings: string[];
}

export function shortPlaceName(label: string): string {
  const first = label.split(',')[0]?.trim();
  return first && first.length > 0 ? first : label.trim();
}

export function buildRouteTitle(names: readonly string[]): string {
  if (names.length === 0) return 'Route';
  const first = names[0]!;
  const last = names[names.length - 1]!;
  return names.length === 1 ? first : `${first} → ${last}`;
}

/**
 * Normalisiert eine Provider-Route zu `RouteData`: Geometrie, Haltepunkte entlang der Strecke
 * und Geschwindigkeitsabschnitte für die realistische Fahrt.
 */
export function buildRouteData(route: ProviderRoute, stopNames: readonly string[]): RouteData {
  const track = new RouteTrack(route.points);
  const total = track.totalDistance;
  const legTotal = route.legs.reduce((sum, leg) => sum + leg.distanceMeters, 0);
  const scale = legTotal > 0 ? total / legTotal : 1;

  const names = stopNames.map(shortPlaceName);
  const waypoints: RouteWaypoint[] = [
    { name: names[0] ?? 'Start', kind: 'start', location: track.points[0]!, distance: 0 },
  ];
  let cumulative = 0;
  route.legs.forEach((leg, index) => {
    cumulative += leg.distanceMeters * scale;
    if (index === route.legs.length - 1) return;
    let distance = cumulative;
    if (leg.endLocation) {
      distance = track.project(leg.endLocation, cumulative, Math.max(500, total * 0.02)).distance;
    }
    waypoints.push({
      name: names[index + 1] ?? `Zwischenziel ${index + 1}`,
      kind: 'via',
      location: track.pointAt(distance),
      distance,
    });
  });
  waypoints.push({
    name: names[names.length - 1] ?? 'Ziel',
    kind: 'end',
    location: track.points[track.points.length - 1]!,
    distance: total,
  });

  const speedSegments: RouteSpeedSegment[] = [];
  let position = 0;
  for (const leg of route.legs) {
    for (const step of leg.steps) {
      const length = step.distanceMeters * scale;
      if (length <= 0) continue;
      const estimate = classifyRoad(step.distanceMeters, step.durationSeconds, step.instruction);
      speedSegments.push({
        startDistance: position,
        endDistance: position + length,
        speedKmh: estimate.speedKmh,
        roadClass: estimate.roadClass,
      });
      position += length;
    }
  }

  return {
    id: createId('route'),
    source: route.source,
    title: buildRouteTitle(names),
    track,
    totalDistance: total,
    estimatedDuration: route.durationSeconds,
    waypoints,
    speedSegments,
    bounds: computeBounds(track.points),
    warnings: route.warnings,
  };
}
