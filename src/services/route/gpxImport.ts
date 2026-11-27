import { APP_CONFIG } from '../../config/appConfig';
import type { LatLng } from '../../types/geo';
import type { RouteData, RouteSpeedSegment, RouteWaypoint } from '../../types/route';
import { createId } from '../../utils/async';
import { haversineDistance } from '../../utils/distance';
import { computeBounds } from '../../utils/geometry';
import { classifyRoad } from './roadClassification';
import { buildRouteTitle } from './routeBuilder';
import { RouteTrack } from './RouteTrack';

export interface ParsedGpx {
  name: string | null;
  points: LatLng[];
  /** Zeitstempel in ms (oder null) – parallel zu `points` */
  times: Array<number | null>;
  waypoints: Array<{ name: string; location: LatLng }>;
}

export class GpxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GpxError';
  }
}

const SPEED_WINDOW_METERS = 300;
const WAYPOINT_SNAP_METERS = 300;

function readPoint(element: Element): LatLng | null {
  const lat = Number.parseFloat(element.getAttribute('lat') ?? '');
  const lng = Number.parseFloat(element.getAttribute('lon') ?? '');
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

function childText(element: Element, tag: string): string | null {
  const child = Array.from(element.children).find((c) => c.localName === tag);
  const text = child?.textContent?.trim();
  return text ? text : null;
}

/** Liest Trackpunkte (trkpt), ersatzweise Routenpunkte (rtept), sowie Wegpunkte (wpt). */
export function parseGpx(xml: string): ParsedGpx {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) throw new GpxError('Die GPX-Datei ist kein gültiges XML.');
  const root = doc.documentElement;
  if (root.localName !== 'gpx') throw new GpxError('Die Datei ist keine GPX-Datei.');

  const collect = (tag: string) => Array.from(doc.getElementsByTagNameNS('*', tag));
  let pointElements = collect('trkpt');
  if (pointElements.length < 2) pointElements = collect('rtept');

  const points: LatLng[] = [];
  const times: Array<number | null> = [];
  for (const element of pointElements) {
    const point = readPoint(element);
    if (!point) continue;
    points.push(point);
    const time = childText(element, 'time');
    const parsed = time ? Date.parse(time) : Number.NaN;
    times.push(Number.isFinite(parsed) ? parsed : null);
  }
  if (points.length < 2) throw new GpxError('Die GPX-Datei enthält keinen Track mit mindestens zwei Punkten.');

  const waypoints = collect('wpt').flatMap((element) => {
    const location = readPoint(element);
    return location ? [{ name: childText(element, 'name') ?? 'Wegpunkt', location }] : [];
  });

  const nameElement = collect('trk')[0] ?? collect('rte')[0] ?? collect('metadata')[0];
  const name = nameElement ? childText(nameElement, 'name') : null;
  return { name, points, times, waypoints };
}

/** Reduziert sehr dichte Tracks, damit Karte und Geometrie performant bleiben. */
function thinPoints(points: LatLng[], times: Array<number | null>, maxPoints: number) {
  if (points.length <= maxPoints) return { points, times };
  let tolerance = 2;
  let result = { points, times };
  while (result.points.length > maxPoints && tolerance < 200) {
    const keptPoints: LatLng[] = [points[0]!];
    const keptTimes: Array<number | null> = [times[0] ?? null];
    for (let i = 1; i < points.length - 1; i++) {
      if (haversineDistance(keptPoints[keptPoints.length - 1]!, points[i]!) >= tolerance) {
        keptPoints.push(points[i]!);
        keptTimes.push(times[i] ?? null);
      }
    }
    keptPoints.push(points[points.length - 1]!);
    keptTimes.push(times[times.length - 1] ?? null);
    result = { points: keptPoints, times: keptTimes };
    tolerance *= 1.6;
  }
  return result;
}

/** Leitet aus Zeitstempeln Geschwindigkeitsabschnitte ab (falls vorhanden). */
function speedSegmentsFromTimes(track: RouteTrack, points: LatLng[], times: Array<number | null>): RouteSpeedSegment[] {
  const timed = times.filter((t) => t !== null).length;
  if (timed < points.length * 0.5) return [];

  const segments: RouteSpeedSegment[] = [];
  let windowStartIndex = 0;
  let windowStartDistance = 0;
  let distance = 0;
  for (let i = 1; i < points.length; i++) {
    distance += haversineDistance(points[i - 1]!, points[i]!);
    const windowLength = distance - windowStartDistance;
    if (windowLength < SPEED_WINDOW_METERS && i < points.length - 1) continue;
    const startTime = times[windowStartIndex];
    const endTime = times[i];
    const duration = startTime != null && endTime != null ? (endTime - startTime) / 1000 : null;
    const estimate = classifyRoad(windowLength, duration && duration > 0 ? duration : null);
    segments.push({
      startDistance: Math.min(windowStartDistance, track.totalDistance),
      endDistance: Math.min(distance, track.totalDistance),
      speedKmh: estimate.speedKmh,
      roadClass: estimate.roadClass,
    });
    windowStartIndex = i;
    windowStartDistance = distance;
  }
  return segments;
}

export function buildGpxRoute(parsed: ParsedGpx, fileName: string): RouteData {
  const { points, times } = thinPoints(parsed.points, parsed.times, APP_CONFIG.route.maxGpxPoints);
  const track = new RouteTrack(points);
  const total = track.totalDistance;

  const vias: RouteWaypoint[] = [];
  for (const waypoint of parsed.waypoints) {
    const projection = track.project(waypoint.location);
    const nearEnds = projection.distance < 50 || projection.distance > total - 50;
    if (projection.offset <= WAYPOINT_SNAP_METERS && !nearEnds) {
      vias.push({ name: waypoint.name, kind: 'via', location: track.pointAt(projection.distance), distance: projection.distance });
    }
  }
  vias.sort((a, b) => a.distance - b.distance);

  const baseName = parsed.name ?? fileName.replace(/\.gpx$/i, '');
  const waypoints: RouteWaypoint[] = [
    { name: 'Start', kind: 'start', location: track.points[0]!, distance: 0 },
    ...vias,
    { name: 'Ziel', kind: 'end', location: track.points[track.points.length - 1]!, distance: total },
  ];

  const speedSegments = speedSegmentsFromTimes(track, points, times);
  const warnings: string[] = [];
  if (speedSegments.length === 0) {
    warnings.push('Die GPX-Datei enthält keine Zeitstempel – für die realistische Fahrt werden Standardwerte verwendet.');
  }

  return {
    id: createId('gpx'),
    source: 'gpx',
    title: baseName || buildRouteTitle(['Start', 'Ziel']),
    track,
    totalDistance: total,
    estimatedDuration: null,
    waypoints,
    speedSegments,
    bounds: computeBounds(track.points),
    warnings,
  };
}
