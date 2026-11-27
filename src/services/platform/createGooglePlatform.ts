import { APP_CONFIG } from '../../config/appConfig';
import type { AppEnvironment } from '../../config/env';
import { CachedPanoramaSource } from '../cache/PanoramaCache';
import type { GoogleLibraries } from '../googleMaps/loadGoogleMaps';
import { GoogleMapEngine } from '../map/GoogleMapEngine';
import { GooglePlaceSuggestionService } from '../places/PlaceSuggestionService';
import { GoogleRouteService } from '../route/RouteService';
import { GoogleStreetViewSource } from '../streetview/GoogleStreetViewSource';
import { GoogleStreetViewStage } from '../streetview/GoogleStreetViewStage';
import type { PlatformServices } from './types';

function preferredLayerCount(): number {
  const small = window.matchMedia('(max-width: 768px)').matches;
  const lowEnd = (navigator.hardwareConcurrency ?? 8) <= 4;
  return small || lowEnd ? APP_CONFIG.stage.layerCountMobile : APP_CONFIG.stage.layerCount;
}

export function createGooglePlatform(env: AppEnvironment & { apiKey: string }, libraries: GoogleLibraries): PlatformServices {
  const panoramaSource = new CachedPanoramaSource(new GoogleStreetViewSource(libraries.streetView));
  return {
    kind: 'google',
    routeService: new GoogleRouteService({ apiKey: env.apiKey, language: env.language, region: env.region }),
    panoramaSource,
    places: env.placesAutocomplete ? new GooglePlaceSuggestionService({ language: env.language, region: env.region }) : null,
    createMapEngine: (container) => new GoogleMapEngine(container, libraries, { mapId: env.mapId }),
    createRenderer: (container) => new GoogleStreetViewStage(container, libraries.streetView, preferredLayerCount()),
  };
}
