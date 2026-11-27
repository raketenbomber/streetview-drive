import { APP_CONFIG } from '../../config/appConfig';
import type { LatLng } from '../../types/geo';
import type { PanoramaInfo, PanoramaLookupHint, PanoramaSource } from '../../types/streetview';
import { isAbortError, sleep } from '../../utils/async';
import { LruCache } from './LruCache';
import { RequestQueue } from './RequestQueue';

export class PanoramaLookupError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'PanoramaLookupError';
  }
}

export interface PanoramaRequestStats {
  apiRequests: number;
  cacheHits: number;
  failures: number;
}

/**
 * Caching-Schicht vor dem StreetViewService:
 * - Ergebnisse pro (gerundeter) Position + Radius, inkl. "kein Panorama"
 * - Panorama-Metadaten pro ID
 * - Zusammenlegen identischer, gleichzeitig laufender Anfragen
 * - Priorisierte, parallelitätsbegrenzte Warteschlange mit Retry/Backoff
 */
export class CachedPanoramaSource {
  private readonly byLocation = new LruCache<string, string | null>(APP_CONFIG.cache.maxLocationEntries);
  private readonly byId = new LruCache<string, PanoramaInfo>(APP_CONFIG.cache.maxPanoramaEntries);
  private readonly inflight = new Map<string, Promise<PanoramaInfo | null>>();
  private readonly queue = new RequestQueue(APP_CONFIG.panorama.concurrency);
  private readonly statListeners = new Set<() => void>();
  readonly stats: PanoramaRequestStats = { apiRequests: 0, cacheHits: 0, failures: 0 };

  constructor(private readonly source: PanoramaSource) {}

  static locationKey(location: LatLng, radius: number, hint?: PanoramaLookupHint): string {
    // 5 Nachkommastellen ≈ 1 m – Rasterpunkte treffen exakt denselben Schlüssel.
    // Bei gerichteten Quellen zählt auch die Fahrtrichtung (30°-Schritte).
    const direction = hint?.heading === undefined ? '' : `/${Math.round((((hint.heading % 360) + 360) % 360) / 30) % 12}`;
    return `${location.lat.toFixed(5)},${location.lng.toFixed(5)}@${Math.round(radius)}${direction}`;
  }

  getById(panoId: string): PanoramaInfo | undefined {
    return this.byId.get(panoId);
  }

  peek(location: LatLng, radius: number, hint?: PanoramaLookupHint): PanoramaInfo | null | undefined {
    const key = CachedPanoramaSource.locationKey(location, radius, hint);
    if (!this.byLocation.has(key)) return undefined;
    const panoId = this.byLocation.get(key);
    if (panoId === null || panoId === undefined) return null;
    return this.byId.get(panoId) ?? undefined;
  }

  onStats(listener: () => void): () => void {
    this.statListeners.add(listener);
    return () => this.statListeners.delete(listener);
  }

  async lookup(
    location: LatLng,
    radius: number,
    options: { priority: number; signal?: AbortSignal; hint?: PanoramaLookupHint },
  ): Promise<PanoramaInfo | null> {
    const cached = this.peek(location, radius, options.hint);
    if (cached !== undefined) {
      this.stats.cacheHits++;
      this.notify();
      return cached;
    }
    const key = CachedPanoramaSource.locationKey(location, radius, options.hint);
    const running = this.inflight.get(key);
    if (running) {
      try {
        return await running;
      } catch (error) {
        // Die geteilte Anfrage wurde vom ersten Aufrufer abgebrochen – selbst erneut versuchen.
        if (isAbortError(error) && !options.signal?.aborted) return this.lookup(location, radius, options);
        throw error;
      }
    }

    const promise = this.queue.enqueue(() => this.fetchWithRetry(location, radius, options.signal, options.hint), options);
    this.inflight.set(key, promise);
    try {
      const info = await promise;
      this.byLocation.set(key, info?.panoId ?? null);
      if (info) this.byId.set(info.panoId, info);
      return info;
    } finally {
      this.inflight.delete(key);
    }
  }

  private async fetchWithRetry(location: LatLng, radius: number, signal?: AbortSignal, hint?: PanoramaLookupHint): Promise<PanoramaInfo | null> {
    let attempt = 0;
    for (;;) {
      this.stats.apiRequests++;
      this.notify();
      try {
        return await this.source.findNearest(location, radius, signal, hint);
      } catch (error) {
        if (isAbortError(error)) throw error;
        const retryable = error instanceof PanoramaLookupError ? error.retryable : true;
        if (!retryable || attempt >= APP_CONFIG.panorama.maxRetries) {
          this.stats.failures++;
          this.notify();
          throw error;
        }
        attempt++;
        await sleep(400 * 2 ** attempt + Math.random() * 200, signal);
      }
    }
  }

  private notify(): void {
    for (const listener of this.statListeners) listener();
  }
}
