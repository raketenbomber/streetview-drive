import type { RouteStopInput } from '../../types/route';
import { decodePolyline, parseLatLng } from '../../utils/geometry';
import { RouteError } from './RouteError';
import type { ProviderLeg, ProviderRoute } from './routeBuilder';

const ROUTES_ENDPOINT = 'https://routes.googleapis.com/directions/v2:computeRoutes';

/**
 * Nur die tatsächlich benötigten Felder anfordern (Field Mask): kleinere Antworten und
 * kein versehentliches Auslösen teurerer SKUs (z. B. Verkehrs- oder Mautdaten).
 */
const FIELD_MASK = [
  'routes.distanceMeters',
  'routes.staticDuration',
  'routes.polyline.encodedPolyline',
  'routes.warnings',
  'routes.legs.distanceMeters',
  'routes.legs.staticDuration',
  'routes.legs.endLocation',
  'routes.legs.steps.distanceMeters',
  'routes.legs.steps.staticDuration',
  'routes.legs.steps.navigationInstruction.instructions',
].join(',');

interface RoutesApiLatLng {
  latitude?: number;
  longitude?: number;
}

interface RoutesApiResponse {
  routes?: Array<{
    distanceMeters?: number;
    staticDuration?: string;
    polyline?: { encodedPolyline?: string };
    warnings?: string[];
    legs?: Array<{
      distanceMeters?: number;
      staticDuration?: string;
      endLocation?: { latLng?: RoutesApiLatLng };
      steps?: Array<{
        distanceMeters?: number;
        staticDuration?: string;
        navigationInstruction?: { instructions?: string };
      }>;
    }>;
  }>;
}

interface RoutesApiErrorBody {
  error?: {
    code?: number;
    message?: string;
    status?: string;
    details?: Array<{ reason?: string }>;
  };
}

function parseDuration(value: string | undefined): number | null {
  if (!value) return null;
  const seconds = Number.parseFloat(value.replace(/s$/, ''));
  return Number.isFinite(seconds) ? seconds : null;
}

function toWaypoint(stop: RouteStopInput): Record<string, unknown> {
  if (stop.placeId) return { placeId: stop.placeId };
  const location = stop.location ?? parseLatLng(stop.label);
  if (location) return { location: { latLng: { latitude: location.lat, longitude: location.lng } } };
  return { address: stop.label.trim() };
}

function mapHttpError(status: number, body: RoutesApiErrorBody | null): RouteError {
  const reason = body?.error?.details?.find((d) => d.reason)?.reason ?? '';
  const message = body?.error?.message ?? '';
  const detail = [body?.error?.status, reason, message].filter(Boolean).join(' · ');
  if (reason === 'SERVICE_DISABLED' || /has not been used|is disabled/i.test(message)) return new RouteError('api-disabled', detail);
  if (reason === 'API_KEY_INVALID' || /API key not valid/i.test(message)) return new RouteError('invalid-key', detail);
  if (reason === 'API_KEY_HTTP_REFERRER_BLOCKED' || /referer|referrer/i.test(message)) return new RouteError('referrer-blocked', detail);
  if (status === 403) return new RouteError('denied', detail);
  if (status === 429) return new RouteError('quota', detail);
  if (status === 400 && /geocod|address|place/i.test(message)) return new RouteError('not-found', detail);
  if (status === 400) return new RouteError('no-route', detail);
  return new RouteError('unknown', detail);
}

/** Routenberechnung über die Routes API (computeRoutes, REST). */
export async function computeWithRoutesApi(
  stops: readonly RouteStopInput[],
  options: { apiKey: string; language: string; region: string; signal?: AbortSignal },
): Promise<ProviderRoute> {
  const origin = stops[0];
  const destination = stops[stops.length - 1];
  if (!origin || !destination || stops.length < 2) throw new RouteError('invalid-input');

  const body = {
    origin: toWaypoint(origin),
    destination: toWaypoint(destination),
    intermediates: stops.slice(1, -1).map(toWaypoint),
    travelMode: 'DRIVE',
    routingPreference: 'TRAFFIC_UNAWARE',
    polylineQuality: 'HIGH_QUALITY',
    polylineEncoding: 'ENCODED_POLYLINE',
    computeAlternativeRoutes: false,
    languageCode: options.language,
    regionCode: options.region.toLowerCase(),
    units: 'METRIC',
  };

  let response: Response;
  try {
    response = await fetch(ROUTES_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': options.apiKey,
        'X-Goog-FieldMask': FIELD_MASK,
      },
      body: JSON.stringify(body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new RouteError('network', error instanceof Error ? error.message : undefined);
  }

  if (!response.ok) {
    const errorBody = (await response.json().catch(() => null)) as RoutesApiErrorBody | null;
    throw mapHttpError(response.status, errorBody);
  }

  const data = (await response.json()) as RoutesApiResponse;
  const route = data.routes?.[0];
  const encoded = route?.polyline?.encodedPolyline;
  if (!route || !encoded) throw new RouteError('no-route');

  const legs: ProviderLeg[] = (route.legs ?? []).map((leg) => {
    const end = leg.endLocation?.latLng;
    return {
      distanceMeters: leg.distanceMeters ?? 0,
      durationSeconds: parseDuration(leg.staticDuration),
      endLocation:
        end?.latitude !== undefined && end.longitude !== undefined ? { lat: end.latitude, lng: end.longitude } : null,
      steps: (leg.steps ?? []).map((step) => ({
        distanceMeters: step.distanceMeters ?? 0,
        durationSeconds: parseDuration(step.staticDuration),
        instruction: step.navigationInstruction?.instructions,
      })),
    };
  });

  return {
    source: 'routes-api',
    points: decodePolyline(encoded),
    legs,
    durationSeconds: parseDuration(route.staticDuration),
    warnings: route.warnings ?? [],
  };
}
