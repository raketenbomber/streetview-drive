import { APP_CONFIG } from '../../config/appConfig';
import type { GridLookupResult, PanoramaStop } from '../../types/streetview';
import { Emitter, isAbortError } from '../../utils/async';
import { clamp, floorPowerOfTwo } from '../../utils/interpolation';
import type { GridPanoramaResolver } from './GridPanoramaResolver';

type EntryState = 'pending' | 'found' | 'missing' | 'rejected' | 'error';

interface GridEntry {
  state: EntryState;
  controller: AbortController | null;
}

const cfg = APP_CONFIG.panorama;
const DUPLICATE_WINDOW_METERS = 60;
const MAX_REFINE_POINTS = 12;
const JUMP_DETECTION_METERS = 250;

/**
 * Lädt Panorama-Metadaten nur für das relevante Fenster um die aktuelle Position (Lazy Loading)
 * und hält eine sortierte, deduplizierte Liste abspielbarer Panoramen.
 *
 * Der Abstand der abgefragten Rasterpunkte wächst mit der Geschwindigkeit (Zweierpotenzen des
 * Basisrasters → verschachtelte Gitter, bereits geladene Punkte bleiben nutzbar).
 */
export class PanoramaScheduler {
  private readonly entries = new Map<number, GridEntry>();
  private readonly refineEntries = new Map<number, GridEntry>();
  private readonly refinedPairs = new Set<string>();
  private readonly failedPanoramas = new Set<string>();
  private stopList: PanoramaStop[] = [];
  private frontierDistance = 0;
  private versionCounter = 0;
  private currentDistance = 0;
  private playbackSpeed = 1;
  private destroyed = false;
  private readonly changes = new Emitter<void>();

  constructor(
    private readonly resolver: GridPanoramaResolver,
    /** Fahrzeuggeschwindigkeit (1x) an einer Stelle in m/s */
    private readonly speedAt: (distance: number) => number,
  ) {}

  get stops(): readonly PanoramaStop[] {
    return this.stopList;
  }

  get version(): number {
    return this.versionCounter;
  }

  /** Bis zu dieser Entfernung sind alle benötigten Rasterpunkte aufgelöst. */
  get frontier(): number {
    return this.frontierDistance;
  }

  get totalDistance(): number {
    return this.resolver.track.totalDistance;
  }

  onChange(listener: () => void): () => void {
    return this.changes.on(listener);
  }

  /** Abstand zwischen zwei angezeigten Panoramen an dieser Stelle (Meter). */
  spacingAt(distance: number, playbackSpeed = this.playbackSpeed): number {
    return this.strideAt(distance, playbackSpeed) * this.resolver.gridSpacing;
  }

  private strideAt(distance: number, playbackSpeed: number): number {
    const desired = clamp(
      this.speedAt(distance) * playbackSpeed * cfg.targetSwitchIntervalSeconds,
      this.resolver.gridSpacing,
      cfg.maxSpacingMeters,
    );
    return floorPowerOfTwo((desired * 1.25) / this.resolver.gridSpacing);
  }

  update(distance: number, playbackSpeed: number, advanceSpeed: number): void {
    if (this.destroyed) return;
    const jumped = Math.abs(distance - this.currentDistance) > JUMP_DETECTION_METERS;
    this.currentDistance = distance;
    this.playbackSpeed = playbackSpeed;

    const wanted = this.walk(distance, playbackSpeed, advanceSpeed);
    if (jumped) this.abortOutside(wanted);
    this.refineSparseSections(distance, playbackSpeed, advanceSpeed);
    this.evictFarEntries(distance);
  }

  /** Nach einem Sprung: veraltete Anfragen verwerfen und neu priorisieren. */
  seek(distance: number): void {
    this.currentDistance = distance;
    const wanted = this.walk(distance, this.playbackSpeed, this.speedAt(distance) * this.playbackSpeed);
    this.abortOutside(wanted);
  }

  /** Panorama ließ sich nicht darstellen – nicht erneut verwenden. */
  markFailed(panoId: string): void {
    this.failedPanoramas.add(panoId);
    const before = this.stopList.length;
    this.stopList = this.stopList.filter((stop) => stop.panoId !== panoId);
    if (this.stopList.length !== before) this.bump();
  }

  destroy(): void {
    this.destroyed = true;
    for (const entry of [...this.entries.values(), ...this.refineEntries.values()]) entry.controller?.abort();
    this.entries.clear();
    this.refineEntries.clear();
    this.changes.clear();
  }

  /**
   * Läuft das Raster ab der aktuellen Position ab, stößt fehlende Abfragen an und
   * bestimmt die "Frontier" (erster noch unbekannter Rasterpunkt).
   */
  private walk(distance: number, playbackSpeed: number, advanceSpeed: number): Set<number> {
    const grid = this.resolver.gridSpacing;
    const total = this.totalDistance;
    const baseSpeed = Math.max(advanceSpeed, this.speedAt(distance) * playbackSpeed);
    const lookahead = clamp(baseSpeed * cfg.lookaheadSeconds, cfg.minLookaheadMeters, cfg.maxLookaheadMeters);
    const endDistance = Math.min(total, distance + lookahead);
    const startDistance = Math.max(0, distance - this.spacingAt(distance, playbackSpeed) * 1.5);

    let stride = this.strideAt(startDistance, playbackSpeed);
    let gridIndex = Math.floor(Math.floor(startDistance / grid) / stride) * stride;
    let frontier: number | null = null;
    let consecutiveMisses = 0;
    const wanted = new Set<number>();

    for (;;) {
      const pointDistance = this.resolver.distanceOf(gridIndex);
      wanted.add(gridIndex);
      let entry = this.entries.get(gridIndex);
      if (!entry) entry = this.request(gridIndex, Math.max(0, pointDistance - distance));
      if (frontier === null && entry.state === 'pending') frontier = pointDistance;

      consecutiveMisses = entry.state === 'found' ? 0 : entry.state === 'pending' ? consecutiveMisses : consecutiveMisses + 1;
      if (gridIndex >= this.resolver.maxGridIndex || pointDistance >= endDistance) break;

      // In längeren Lücken (Tunnel, keine Abdeckung) das Raster aufweiten → weniger Anfragen
      const gapWidening = 2 ** Math.min(3, Math.floor(consecutiveMisses / 4));
      stride = this.strideAt(pointDistance, playbackSpeed) * gapWidening;
      gridIndex = Math.min(this.resolver.maxGridIndex, (Math.floor(gridIndex / stride) + 1) * stride);
    }

    const reachedEnd = endDistance >= total;
    const newFrontier = frontier ?? (reachedEnd ? total : endDistance);
    if (newFrontier !== this.frontierDistance) {
      this.frontierDistance = newFrontier;
      this.changes.emit();
    }
    return wanted;
  }

  private request(gridIndex: number, priority: number, refine = false): GridEntry {
    const controller = new AbortController();
    const entry: GridEntry = { state: 'pending', controller };
    (refine ? this.refineEntries : this.entries).set(gridIndex, entry);
    this.resolver
      .resolve(gridIndex, {
        priority,
        signal: controller.signal,
        radius: refine ? cfg.refineRadiusMeters : cfg.searchRadiusMeters,
      })
      .then((result) => this.handleResult(entry, result, refine))
      .catch((error: unknown) => {
        if (isAbortError(error)) return;
        entry.state = 'error';
        entry.controller = null;
        this.afterResolve();
      });
    return entry;
  }

  private handleResult(entry: GridEntry, result: GridLookupResult, refine: boolean): void {
    if (this.destroyed) return;
    entry.state = result.status;
    entry.controller = null;
    const stop = result.stop;
    // Verfeinerungen nur vor der aktuellen Position einfügen – sonst würde das Bild hart wechseln.
    if (stop && !(refine && stop.routeDistance < this.currentDistance + 5)) this.insertStop(stop);
    this.afterResolve();
  }

  private afterResolve(): void {
    // Frontier sofort nachziehen, damit die Engine ohne Verzögerung weiterfahren kann
    this.walkFrontierOnly();
    this.changes.emit();
  }

  private walkFrontierOnly(): void {
    const grid = this.resolver.gridSpacing;
    const startDistance = Math.max(0, this.currentDistance - this.spacingAt(this.currentDistance) * 1.5);
    let stride = this.strideAt(startDistance, this.playbackSpeed);
    let gridIndex = Math.floor(Math.floor(startDistance / grid) / stride) * stride;
    let consecutiveMisses = 0;
    for (;;) {
      const entry = this.entries.get(gridIndex);
      const pointDistance = this.resolver.distanceOf(gridIndex);
      if (!entry || entry.state === 'pending') {
        this.frontierDistance = pointDistance;
        return;
      }
      if (gridIndex >= this.resolver.maxGridIndex) {
        this.frontierDistance = this.totalDistance;
        return;
      }
      consecutiveMisses = entry.state === 'found' ? 0 : consecutiveMisses + 1;
      const gapWidening = 2 ** Math.min(3, Math.floor(consecutiveMisses / 4));
      stride = this.strideAt(pointDistance, this.playbackSpeed) * gapWidening;
      gridIndex = Math.min(this.resolver.maxGridIndex, (Math.floor(gridIndex / stride) + 1) * stride);
    }
  }

  private insertStop(stop: PanoramaStop): void {
    if (this.failedPanoramas.has(stop.panoId)) return;
    const list = this.stopList;
    let low = 0;
    let high = list.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (list[mid]!.routeDistance < stop.routeDistance) low = mid + 1;
      else high = mid;
    }
    // Duplikate (gleiches Panorama über benachbarte Rasterpunkte gefunden) verwerfen
    for (let i = Math.max(0, low - 3); i < Math.min(list.length, low + 3); i++) {
      const other = list[i]!;
      if (other.panoId === stop.panoId && Math.abs(other.routeDistance - stop.routeDistance) < DUPLICATE_WINDOW_METERS) return;
    }
    list.splice(low, 0, stop);
    this.stopList = list;
    this.bump();
  }

  /**
   * "Zwischenpanoramen": Liegen zwei gefundene Panoramen weit auseinander, wird dazwischen
   * mit feinerem Raster und größerem Suchradius nachgesucht.
   */
  private refineSparseSections(distance: number, playbackSpeed: number, advanceSpeed: number): void {
    const grid = this.resolver.gridSpacing;
    const lookahead = clamp(Math.max(advanceSpeed, 1) * cfg.lookaheadSeconds, cfg.minLookaheadMeters, cfg.maxLookaheadMeters);
    const stops = this.stopList;
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i]!;
      const b = stops[i + 1]!;
      if (b.routeDistance < distance) continue;
      if (a.routeDistance > distance + lookahead || a.routeDistance > this.frontierDistance) break;
      const spacing = this.spacingAt(a.routeDistance, playbackSpeed);
      const gap = b.routeDistance - a.routeDistance;
      if (gap <= Math.max(2.5 * spacing, 45)) continue;
      const key = `${a.panoId}|${b.panoId}`;
      if (this.refinedPairs.has(key)) continue;
      this.refinedPairs.add(key);

      const firstIndex = Math.ceil((a.routeDistance + spacing * 0.5) / grid);
      const lastIndex = Math.floor((b.routeDistance - spacing * 0.5) / grid);
      const count = lastIndex - firstIndex + 1;
      if (count <= 0) continue;
      const step = Math.max(1, Math.ceil(count / MAX_REFINE_POINTS));
      for (let index = firstIndex; index <= lastIndex; index += step) {
        if (this.refineEntries.has(index) || this.entries.get(index)?.state === 'found') continue;
        this.request(index, Math.max(0, this.resolver.distanceOf(index) - distance) + 50, true);
      }
    }
    if (this.refinedPairs.size > 5000) this.refinedPairs.clear();
  }

  private abortOutside(wanted: Set<number>): void {
    for (const [index, entry] of this.entries) {
      if (entry.state === 'pending' && !wanted.has(index)) {
        entry.controller?.abort();
        this.entries.delete(index);
      }
    }
    for (const [index, entry] of this.refineEntries) {
      if (entry.state === 'pending') {
        entry.controller?.abort();
        this.refineEntries.delete(index);
      }
    }
  }

  /** Speicher begrenzen: weit entfernte Rasterpunkte und Panoramen vergessen (Cache bleibt bestehen). */
  private evictFarEntries(distance: number): void {
    const min = distance - cfg.keepBehindMeters;
    const max = distance + cfg.keepAheadMeters;
    for (const map of [this.entries, this.refineEntries]) {
      if (map.size < 400) continue;
      for (const [index, entry] of map) {
        const d = this.resolver.distanceOf(index);
        if (entry.state !== 'pending' && (d < min || d > max)) map.delete(index);
      }
    }
    if (this.stopList.length > 600) {
      const kept = this.stopList.filter((stop) => stop.routeDistance >= min && stop.routeDistance <= max);
      if (kept.length !== this.stopList.length) {
        this.stopList = kept;
        this.bump();
      }
    }
  }

  private bump(): void {
    this.versionCounter++;
  }
}
