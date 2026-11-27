import type { LatLng } from '../../types/geo';
import type { RouteData, RouteStopInput } from '../../types/route';
import { decodePolyline, parseLatLng } from '../../utils/geometry';
import type { PhotonGeocoder } from '../places/PhotonPlaceService';
import { RouteError } from './RouteError';
import { buildRouteData, type ProviderLeg, type ProviderRoute } from './routeBuilder';
import { validateStops, type RouteService } from './RouteService';

const DEFAULT_OSRM_URL = 'https://router.project-osrm.org';

interface OsrmStep {
  distance?: number;
  duration?: number;
  name?: string;
  ref?: string;
}

interface OsrmResponse {
  code?: string;
  message?: string;
  routes?: Array<{
    distance?: number;
    duration?: number;
    geometry?: string;
    legs?: Array<{ distance?: number; duration?: number; steps?: OsrmStep[] }>;
  }>;
  waypoints?: Array<{ location?: [number, number] }>;
}

/** Geokodierte Orte über "geo:lat,lng"-IDs (aus den Photon-Vorschlägen). */
export function parseGeoPlaceId(placeId: string | undefined): LatLng | null {
  if (!placeId?.startsWith('geo:')) return null;
  return parseLatLng(placeId.slice(4));
}

/**
 * Routing über OSRM (OpenStreetMap-Daten). Standard ist der öffentliche Demo-Server
 * (nur für geringe Nutzung gedacht) – per `OSRM_URL` lässt sich ein eigener Server angeben.
 */
export class OsrmRouteService implements RouteService {
  private readonly baseUrl: string;

  constructor(
    private readonly geocoder: PhotonGeocoder,
    baseUrl: string | null,
  ) {
    this.baseUrl = (baseUrl ?? DEFAULT_OSRM_URL).replace(/\/+$/, '');
  }

  async computeRoute(stops: readonly RouteStopInput[], signal?: AbortSignal): Promise<RouteData> {
    const valid = validateStops(stops);
    const locations = await Promise.all(valid.map((stop) => this.resolve(stop, signal)));
    const provider = await this.request(locations, signal);
    return buildRouteData(
      provider,
      valid.map((stop) => stop.label),
    );
  }

  private async resolve(stop: RouteStopInput, signal?: AbortSignal): Promise<LatLng> {
    const direct = stop.location ?? parseGeoPlaceId(stop.placeId) ?? parseLatLng(stop.label);
    if (direct) return direct;
    let found: LatLng | null;
    try {
      found = await this.geocoder.geocode(stop.label, signal);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new RouteError('network', error instanceof Error ? error.message : undefined, 'Ortssuche (Photon) nicht erreichbar.');
    }
    if (!found) throw new RouteError('not-found', stop.label, `„${stop.label.trim()}“ wurde nicht gefunden.`);
    return found;
  }

  private async request(locations: LatLng[], signal?: AbortSignal): Promise<ProviderRoute> {
    const coordinates = locations.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
    const url = `${this.baseUrl}/route/v1/driving/${coordinates}?overview=full&geometries=polyline6&steps=true&continue_straight=default`;
    let response: Response;
    try {
      response = await fetch(url, { signal });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new RouteError('network', error instanceof Error ? error.message : undefined);
    }
    if (response.status === 429) throw new RouteError('quota');
    const data = (await response.json().catch(() => null)) as OsrmResponse | null;
    if (!data) throw new RouteError('unknown', `HTTP ${response.status}`);
    if (data.code === 'NoRoute' || data.code === 'NoSegment') throw new RouteError('no-route', data.message);
    if (!response.ok || data.code !== 'Ok') throw new RouteError('unknown', data.message ?? `HTTP ${response.status}`);

    const route = data.routes?.[0];
    if (!route?.geometry) throw new RouteError('no-route');
    const legs: ProviderLeg[] = (route.legs ?? []).map((leg, index) => {
      const end = data.waypoints?.[index + 1]?.location;
      return {
        distanceMeters: leg.distance ?? 0,
        durationSeconds: leg.duration ?? null,
        endLocation: end ? { lat: end[1], lng: end[0] } : null,
        steps: (leg.steps ?? []).map((step) => ({
          distanceMeters: step.distance ?? 0,
          durationSeconds: step.duration ?? null,
          instruction: [step.ref, step.name].filter(Boolean).join(' '),
        })),
      };
    });
    return {
      source: 'osrm',
      points: decodePolyline(route.geometry, 6),
      legs,
      durationSeconds: route.duration ?? null,
      warnings: [],
    };
  }
}
