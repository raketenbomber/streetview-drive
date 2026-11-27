import type { MapEngine } from '../../types/map';
import type { PanoramaRenderer } from '../../types/streetview';
import type { CachedPanoramaSource } from '../cache/PanoramaCache';
import type { PlaceSuggestionProvider } from '../places/PlaceSuggestionService';
import type { RouteService } from '../route/RouteService';

/**
 * Bündelt alle externen Dienste. Die UI und die Engines kennen nur diese Schnittstelle –
 * so lassen sich Google-Dienste und Demo-Simulation austauschen.
 */
export interface PlatformServices {
  readonly kind: 'google' | 'mapillary' | 'demo';
  readonly routeService: RouteService;
  readonly panoramaSource: CachedPanoramaSource;
  readonly places: PlaceSuggestionProvider | null;
  createMapEngine(container: HTMLElement): MapEngine;
  createRenderer(container: HTMLElement): PanoramaRenderer;
}
