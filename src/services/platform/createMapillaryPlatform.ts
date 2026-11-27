import type { AppEnvironment } from '../../config/env';
import { CachedPanoramaSource } from '../cache/PanoramaCache';
import { MapLibreMapEngine } from '../map/MapLibreMapEngine';
import type { MapillaryApi } from '../mapillary/MapillaryApi';
import { MapillaryRenderer } from '../mapillary/MapillaryRenderer';
import { MapillaryDetailStore, MapillarySource } from '../mapillary/MapillarySource';
import { PhotonPlaceService } from '../places/PhotonPlaceService';
import { OsrmRouteService } from '../route/osrmProvider';
import type { PlatformServices } from './types';

/**
 * Offene Plattform ohne Google: Bilder von Mapillary, Routing über OSRM, Ortssuche über
 * Photon und Karte mit MapLibre + OpenFreeMap (alles OpenStreetMap-basiert).
 */
export function createMapillaryPlatform(env: AppEnvironment & { mapillaryToken: string }, api: MapillaryApi): PlatformServices {
  const source = new MapillarySource(api);
  const details = new MapillaryDetailStore(api);
  const places = new PhotonPlaceService({ language: env.language, baseUrl: env.photonUrl });
  return {
    kind: 'mapillary',
    routeService: new OsrmRouteService(places, env.osrmUrl),
    panoramaSource: new CachedPanoramaSource(source),
    places,
    createMapEngine: (container) => new MapLibreMapEngine(container, { styleUrl: env.mapStyleUrl, mapillaryToken: env.mapillaryToken }),
    createRenderer: (container) => new MapillaryRenderer(container, details, source),
  };
}
