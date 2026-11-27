import { APP_CONFIG } from '../../config/appConfig';
import type { RouteData, RouteStopInput } from '../../types/route';
import { computeWithDirectionsService } from './directionsProvider';
import { RouteError } from './RouteError';
import { buildRouteData, type ProviderRoute } from './routeBuilder';
import { computeWithRoutesApi } from './routesApiProvider';

/** Route Engine – Schnittstelle für alle Routing-Quellen. */
export interface RouteService {
  computeRoute(stops: readonly RouteStopInput[], signal?: AbortSignal): Promise<RouteData>;
}

export function validateStops(stops: readonly RouteStopInput[]): RouteStopInput[] {
  const filled = stops.filter((stop) => stop.label.trim().length > 0 || stop.location);
  const first = stops[0];
  const last = stops[stops.length - 1];
  const hasStart = !!first && (first.label.trim().length > 0 || !!first.location);
  const hasEnd = !!last && last !== first && (last.label.trim().length > 0 || !!last.location);
  if (!hasStart || !hasEnd || filled.length < 2) throw new RouteError('invalid-input');
  if (filled.length - 2 > APP_CONFIG.route.maxIntermediates) throw new RouteError('too-many-waypoints');
  return filled;
}

/**
 * Google-Routing: primär Routes API, bei deaktivierter API automatisch der Legacy-
 * DirectionsService (falls im Projekt noch verfügbar).
 */
export class GoogleRouteService implements RouteService {
  private routesApiUnavailable = false;

  constructor(private readonly options: { apiKey: string; language: string; region: string }) {}

  async computeRoute(stops: readonly RouteStopInput[], signal?: AbortSignal): Promise<RouteData> {
    const valid = validateStops(stops);
    const provider = await this.computeProviderRoute(valid, signal);
    return buildRouteData(
      provider,
      valid.map((stop) => stop.label),
    );
  }

  private async computeProviderRoute(stops: RouteStopInput[], signal?: AbortSignal): Promise<ProviderRoute> {
    if (!this.routesApiUnavailable) {
      try {
        return await computeWithRoutesApi(stops, { ...this.options, signal });
      } catch (error) {
        if (!(error instanceof RouteError) || !error.allowsFallback) throw error;
        try {
          const fallback = await computeWithDirectionsService(stops, this.options.region);
          // Für weitere Berechnungen direkt den funktionierenden Dienst nutzen
          if (error.code === 'api-disabled') this.routesApiUnavailable = true;
          return fallback;
        } catch {
          throw error;
        }
      }
    }
    return computeWithDirectionsService(stops, this.options.region);
  }
}
