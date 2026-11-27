import { APP_CONFIG } from '../../config/appConfig';
import type { GridLookupResult } from '../../types/streetview';
import type { CachedPanoramaSource } from '../cache/PanoramaCache';
import type { RouteTrack } from '../route/RouteTrack';

const cfg = APP_CONFIG.panorama;

/**
 * Bildet Rasterpunkte entlang der Route (Vielfache von `gridSpacingMeters`) auf Panoramen ab
 * und prüft, ob das gefundene Panorama wirklich zur Route gehört (seitlicher Abstand).
 * Abdeckungsanalyse und Wiedergabe nutzen dieselben Rasterpunkte → maximale Cache-Treffer.
 */
export class GridPanoramaResolver {
  readonly gridSpacing = cfg.gridSpacingMeters;
  readonly maxGridIndex: number;

  constructor(
    readonly track: RouteTrack,
    private readonly source: CachedPanoramaSource,
  ) {
    this.maxGridIndex = Math.ceil(track.totalDistance / this.gridSpacing);
  }

  distanceOf(gridIndex: number): number {
    return Math.min(this.track.totalDistance, gridIndex * this.gridSpacing);
  }

  async resolve(
    gridIndex: number,
    options: { priority: number; signal?: AbortSignal; radius?: number },
  ): Promise<GridLookupResult> {
    const radius = options.radius ?? cfg.searchRadiusMeters;
    const distance = this.distanceOf(gridIndex);
    const location = this.track.pointAt(distance);
    const heading = this.track.headingAt(distance, 12, 12);
    const info = await this.source.lookup(location, radius, { ...options, hint: { heading } });
    if (!info) return { gridIndex, status: 'missing', stop: null };

    const projection = this.track.project(info.position, distance, radius + 40);
    if (projection.offset > cfg.maxLateralOffsetMeters) {
      // Wahrscheinlich Parallelstraße, Brücke darüber o. Ä.
      return { gridIndex, status: 'rejected', stop: null };
    }
    return {
      gridIndex,
      status: 'found',
      stop: {
        panoId: info.panoId,
        position: info.position,
        routeDistance: projection.distance,
        lateralOffset: projection.offset,
        gridIndex,
      },
    };
  }
}
