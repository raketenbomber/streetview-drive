import type { LatLng } from '../../types/geo';
import type { PanoramaInfo, PanoramaLookupHint, PanoramaSource } from '../../types/streetview';
import { haversineDistance } from '../../utils/distance';
import { shortestAngleDelta } from '../../utils/interpolation';
import { LruCache } from '../cache/LruCache';
import { RequestQueue } from '../cache/RequestQueue';
import { MAPILLARY_MAX_RADIUS, type MapillaryApi, type MapillaryCandidate, type MapillaryImageDetail } from './MapillaryApi';

/** Normale Fotos (keine 360°-Bilder) dürfen höchstens so weit von der Fahrtrichtung abweichen. */
const MAX_PERSPECTIVE_ANGLE = 55;
const YEAR_MS = 365.25 * 24 * 3600 * 1000;

/**
 * Panorama-Quelle auf Basis der Mapillary-Radius-Suche.
 * Bewertet alle Bilder im Umkreis: Entfernung, Blickrichtung (Dashcam-Fotos müssen in
 * Fahrtrichtung zeigen), Aktualität und Zugehörigkeit zu bereits genutzten Sequenzen –
 * so bleibt die Fahrt möglichst innerhalb einer Aufnahmeserie (gleiche Kamera, gleiches Licht).
 */
export class MapillarySource implements PanoramaSource {
  private readonly candidates = new LruCache<string, MapillaryCandidate>(40000);
  private readonly sequenceUse = new Map<string, number>();

  constructor(private readonly api: MapillaryApi) {}

  candidate(id: string): MapillaryCandidate | undefined {
    return this.candidates.get(id);
  }

  async findNearest(location: LatLng, radius: number, signal?: AbortSignal, hint?: PanoramaLookupHint): Promise<PanoramaInfo | null> {
    const searchRadius = Math.min(MAPILLARY_MAX_RADIUS, radius);
    const found = await this.api.searchNear(location, searchRadius, signal);
    const now = Date.now();
    let best: MapillaryCandidate | null = null;
    let bestScore = Infinity;

    for (const candidate of found) {
      this.candidates.set(candidate.id, candidate);
      const distance = haversineDistance(location, candidate.position);
      if (distance > searchRadius) continue;
      let score = distance;
      if (hint?.heading !== undefined) {
        const angle = Math.abs(shortestAngleDelta(hint.heading, candidate.compassAngle));
        if (!candidate.isPano) {
          if (angle > MAX_PERSPECTIVE_ANGLE) continue;
          score += angle * 0.35;
        }
      }
      if (candidate.isPano) score -= 4;
      if (candidate.capturedAt) score += Math.min(10, ((now - candidate.capturedAt) / YEAR_MS) * 1.2);
      const used = candidate.sequence ? (this.sequenceUse.get(candidate.sequence) ?? 0) : 0;
      score -= Math.min(10, used * 0.5);
      if (score < bestScore) {
        bestScore = score;
        best = candidate;
      }
    }

    if (!best) return null;
    if (best.sequence) this.sequenceUse.set(best.sequence, (this.sequenceUse.get(best.sequence) ?? 0) + 1);
    return { panoId: best.id, position: best.position, links: [], imageDate: best.capturedAt ? new Date(best.capturedAt).toISOString().slice(0, 7) : undefined };
  }
}

/**
 * Lädt und cacht die Darstellungsdaten (Bild-URL, Kameramodell) der tatsächlich gezeigten Bilder.
 */
export class MapillaryDetailStore {
  private readonly details = new LruCache<string, MapillaryImageDetail>(5000);
  private readonly inflight = new Map<string, Promise<MapillaryImageDetail>>();
  private readonly queue = new RequestQueue(6);

  constructor(private readonly api: MapillaryApi) {}

  get(id: string): MapillaryImageDetail | undefined {
    return this.details.get(id);
  }

  load(id: string, priority: number): Promise<MapillaryImageDetail> {
    const cached = this.details.get(id);
    if (cached) return Promise.resolve(cached);
    const running = this.inflight.get(id);
    if (running) return running;
    const promise = this.queue
      .enqueue(() => this.api.imageDetail(id), { priority })
      .then((detail) => {
        this.details.set(id, detail);
        return detail;
      })
      .finally(() => this.inflight.delete(id));
    this.inflight.set(id, promise);
    return promise;
  }
}
