import type { LatLng } from '../../types/geo';
import type { PanoramaInfo, PanoramaSource } from '../../types/streetview';
import { sleep } from '../../utils/async';
import { DEMO_GAP, demoWorld } from './demoRoute';

const CELL_DEGREES = 0.0001;

/** Simuliert Street-View-Metadaten: ein "Panorama" je ~10-m-Zelle, mit einer Lücke. */
export class DemoPanoramaSource implements PanoramaSource {
  async findNearest(location: LatLng, _radius: number, signal?: AbortSignal): Promise<PanoramaInfo | null> {
    await sleep(30 + Math.random() * 90, signal);
    const route = demoWorld.route;
    if (route) {
      // Simulierte Lücke nur auf der Demo-Strecke selbst (nicht auf importierten GPX-Tracks)
      const projection = route.track.project(location);
      const fraction = projection.distance / route.totalDistance;
      if (projection.offset < 60 && fraction > DEMO_GAP.start && fraction < DEMO_GAP.end) return null;
    }
    const cellLat = Math.round(location.lat / CELL_DEGREES);
    const cellLng = Math.round(location.lng / CELL_DEGREES);
    return {
      panoId: `demo_${cellLat}_${cellLng}`,
      position: { lat: cellLat * CELL_DEGREES, lng: cellLng * CELL_DEGREES },
      links: [],
    };
  }
}
