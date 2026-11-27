import { CachedPanoramaSource } from '../cache/PanoramaCache';
import { DemoMapEngine } from '../demo/DemoMapEngine';
import { DemoPanoramaSource } from '../demo/DemoPanoramaSource';
import { DemoRenderer } from '../demo/DemoRenderer';
import { DemoRouteService } from '../demo/demoRoute';
import type { PlatformServices } from './types';

/** Demo-Modus: komplette Oberfläche mit simulierten Daten – ohne Google-API-Aufrufe. */
export function createDemoPlatform(): PlatformServices {
  return {
    kind: 'demo',
    routeService: new DemoRouteService(),
    panoramaSource: new CachedPanoramaSource(new DemoPanoramaSource()),
    places: null,
    createMapEngine: (container) => new DemoMapEngine(container),
    createRenderer: (container) => new DemoRenderer(container),
  };
}
