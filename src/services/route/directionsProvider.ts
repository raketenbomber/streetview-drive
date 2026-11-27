import type { LatLng } from '../../types/geo';
import type { RouteStopInput } from '../../types/route';
import { parseLatLng } from '../../utils/geometry';
import { RouteError } from './RouteError';
import type { ProviderLeg, ProviderRoute } from './routeBuilder';

type DirectionsLocation = string | google.maps.LatLngLiteral | google.maps.Place;

function toLocation(stop: RouteStopInput): DirectionsLocation {
  if (stop.placeId) return { placeId: stop.placeId };
  return stop.location ?? parseLatLng(stop.label) ?? stop.label.trim();
}

function toLatLng(value: google.maps.LatLng): LatLng {
  return { lat: value.lat(), lng: value.lng() };
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function mapStatus(code: string | undefined): RouteError {
  switch (code) {
    case 'NOT_FOUND':
      return new RouteError('not-found', code);
    case 'ZERO_RESULTS':
      return new RouteError('no-route', code);
    case 'REQUEST_DENIED':
      return new RouteError('denied', code);
    case 'OVER_QUERY_LIMIT':
      return new RouteError('quota', code);
    case 'MAX_WAYPOINTS_EXCEEDED':
      return new RouteError('too-many-waypoints', code);
    default:
      return new RouteError('unknown', code);
  }
}

/**
 * Fallback über den (Legacy-)DirectionsService der Maps JavaScript API – nur für Projekte,
 * in denen die Directions API noch aktiviert ist.
 */
export async function computeWithDirectionsService(stops: readonly RouteStopInput[], region: string): Promise<ProviderRoute> {
  const origin = stops[0];
  const destination = stops[stops.length - 1];
  if (!origin || !destination || stops.length < 2) throw new RouteError('invalid-input');

  const { DirectionsService, TravelMode } = (await google.maps.importLibrary('routes')) as google.maps.RoutesLibrary;
  const service = new DirectionsService();

  let result: google.maps.DirectionsResult;
  try {
    result = await service.route({
      origin: toLocation(origin),
      destination: toLocation(destination),
      waypoints: stops.slice(1, -1).map((stop) => ({ location: toLocation(stop), stopover: true })),
      travelMode: TravelMode.DRIVING,
      unitSystem: google.maps.UnitSystem.METRIC,
      provideRouteAlternatives: false,
      region: region.toLowerCase(),
    });
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    throw mapStatus(code);
  }

  const route = result.routes?.[0];
  if (!route) throw new RouteError('no-route');

  const points: LatLng[] = [];
  const legs: ProviderLeg[] = route.legs.map((leg) => {
    for (const step of leg.steps) {
      for (const point of step.path ?? []) points.push(toLatLng(point));
    }
    return {
      distanceMeters: leg.distance?.value ?? 0,
      durationSeconds: leg.duration?.value ?? null,
      endLocation: leg.end_location ? toLatLng(leg.end_location) : null,
      steps: leg.steps.map((step) => ({
        distanceMeters: step.distance?.value ?? 0,
        durationSeconds: step.duration?.value ?? null,
        instruction: stripHtml(step.instructions ?? ''),
      })),
    };
  });
  if (points.length < 2) route.overview_path.forEach((p) => points.push(toLatLng(p)));

  const durationSeconds = legs.reduce((sum, leg) => sum + (leg.durationSeconds ?? 0), 0);
  return {
    source: 'directions',
    points,
    legs,
    durationSeconds: durationSeconds > 0 ? durationSeconds : null,
    warnings: route.warnings ?? [],
  };
}
