import { APP_CONFIG } from '../../config/appConfig';
import type { PanoramaScheduler } from '../../services/panorama/PanoramaScheduler';
import type { BufferingReason, PlaybackEvent, PlaybackFrame, PlaybackSnapshot, PlaybackStatus } from '../../types/playback';
import type { RouteData } from '../../types/route';
import type { PanoramaLayerRequest, PanoramaRenderer, PanoramaStop, StageVeil } from '../../types/streetview';
import { Emitter } from '../../utils/async';
import { mpsToKmh } from '../../utils/distance';
import { clamp, damp, normalizeAngle } from '../../utils/interpolation';
import { CameraController } from '../CameraController/CameraController';
import type { SpeedController } from '../SpeedController/SpeedController';
import { resolveView, type ResolvedView } from './viewResolver';

export interface PlaybackEngineOptions {
  route: RouteData;
  scheduler: PanoramaScheduler;
  renderer: PanoramaRenderer;
  speedController: SpeedController;
  playbackSpeedIndex?: number;
  /** Für Tests: eigener Zeitgeber statt requestAnimationFrame */
  scheduleFrame?: (callback: (time: number) => void) => number;
  cancelFrame?: (handle: number) => void;
}

const playbackCfg = APP_CONFIG.playback;
const cameraCfg = APP_CONFIG.camera;
const SCHEDULER_UPDATE_INTERVAL_MS = 100;
const FINISH_EPSILON = 0.05;

/**
 * Playback Engine – verwaltet Routenposition, Geschwindigkeit, Kamera, Panoramawechsel,
 * Pufferung, Seek und Vorladen. Völlig unabhängig von React; die UI abonniert nur Zustände.
 */
export class PlaybackEngine {
  readonly route: RouteData;
  private readonly scheduler: PanoramaScheduler;
  private readonly renderer: PanoramaRenderer;
  private readonly speed: SpeedController;
  private readonly camera: CameraController;

  private distance = 0;
  private playing = false;
  private finished = false;
  private speedIndex: number;
  private seeking = true;
  private holdSince: number | null = null;
  private holdReason: BufferingReason = null;
  private holdPanoId: string | null = null;
  private inGap = false;
  private jumped = true;
  private lastTime: number | null = null;
  private lastSchedulerUpdate = -Infinity;
  private lastPrimaryPushIn = 0;
  private view: ResolvedView | null = null;
  private advanceSpeed = 0;
  /** Angezeigte Geschwindigkeit: sinkt bei Pause/Pufferung weich auf 0 */
  private displaySpeed = 0;
  private bufferingVisible = false;
  private discreteVersion = 0;
  private frameHandle: number | null = null;
  private destroyed = false;
  private now = 0;
  private snapshot: PlaybackSnapshot;
  private snapshotDirty = true;

  private readonly listeners = new Set<() => void>();
  private readonly frames = new Emitter<PlaybackFrame>();
  private readonly events = new Emitter<PlaybackEvent>();
  private readonly scheduleFrame: (callback: (time: number) => void) => number;
  private readonly cancelFrame: (handle: number) => void;

  constructor(options: PlaybackEngineOptions) {
    this.route = options.route;
    this.scheduler = options.scheduler;
    this.renderer = options.renderer;
    this.speed = options.speedController;
    this.speedIndex = options.playbackSpeedIndex ?? playbackCfg.defaultSpeedIndex;
    this.scheduleFrame = options.scheduleFrame ?? ((cb) => window.requestAnimationFrame(cb));
    this.cancelFrame = options.cancelFrame ?? ((handle) => window.cancelAnimationFrame(handle));

    const initialHeading = CameraController.computeRouteHeading(this.route.track, 0, 10);
    this.camera = new CameraController(initialHeading);
    this.renderer.setInteractionHandlers({
      onInteractionStart: () => this.markDiscrete(),
      onManualPov: (pov) => {
        this.camera.applyManualPov(pov.heading, pov.pitch, pov.zoom - this.lastPrimaryPushIn);
        this.markDiscrete();
      },
    });
    this.snapshot = this.buildSnapshot();
  }

  // ───────────────────────── Lebenszyklus ─────────────────────────

  start(): void {
    if (this.frameHandle !== null || this.destroyed) return;
    const loop = (time: number) => {
      this.frameHandle = null;
      if (this.destroyed) return;
      this.tick(time);
      this.frameHandle = this.scheduleFrame(loop);
    };
    this.frameHandle = this.scheduleFrame(loop);
  }

  destroy(): void {
    this.destroyed = true;
    if (this.frameHandle !== null) this.cancelFrame(this.frameHandle);
    this.frameHandle = null;
    this.renderer.setInteractionHandlers(null);
    this.listeners.clear();
    this.frames.clear();
    this.events.clear();
  }

  // ───────────────────────── Abonnements ─────────────────────────

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getSnapshot(): PlaybackSnapshot {
    return this.snapshot;
  }

  /** Wird in jedem Animationsframe aufgerufen (für Karte und Fortschrittsbalken). */
  onFrame(listener: (frame: PlaybackFrame) => void): () => void {
    return this.frames.on(listener);
  }

  onEvent(listener: (event: PlaybackEvent) => void): () => void {
    return this.events.on(listener);
  }

  /** Resolves, sobald das erste Panorama dargestellt werden kann (oder nach Timeout). */
  whenReady(timeoutMs: number): Promise<boolean> {
    return new Promise((resolve) => {
      const started = performance.now();
      const check = () => {
        if (this.destroyed) return resolve(false);
        if (!this.seeking) return resolve(true);
        if (performance.now() - started > timeoutMs) return resolve(false);
        window.setTimeout(check, 50);
      };
      check();
    });
  }

  // ───────────────────────── Steuerung ─────────────────────────

  play(): void {
    if (this.finished) this.seek(0);
    this.playing = true;
    this.markDiscrete();
  }

  pause(): void {
    this.playing = false;
    this.markDiscrete();
  }

  togglePlay(): void {
    if (this.playing) this.pause();
    else this.play();
  }

  restart(): void {
    this.seek(0);
    this.play();
  }

  seek(distance: number): void {
    const total = this.route.totalDistance;
    this.distance = clamp(distance, 0, total);
    this.finished = this.distance >= total - FINISH_EPSILON;
    if (this.finished) this.playing = false;
    this.seeking = !this.finished;
    this.jumped = true;
    this.holdSince = null;
    this.holdPanoId = null;
    this.speed.snap(this.distance);
    this.camera.snap(CameraController.computeRouteHeading(this.route.track, this.distance, this.speed.currentSpeed));
    this.scheduler.seek(this.distance);
    this.lastSchedulerUpdate = -Infinity;
    this.markDiscrete();
    this.publishImmediately();
  }

  seekProgress(progress: number): void {
    this.seek(clamp(progress, 0, 1) * this.route.totalDistance);
  }

  skipStep(): number {
    const total = this.route.totalDistance;
    return clamp(total * playbackCfg.skipFraction, playbackCfg.skipMinMeters, playbackCfg.skipMaxMeters);
  }

  skip(direction: 1 | -1): void {
    this.seek(this.distance + direction * this.skipStep());
  }

  /** Ein Panorama vor bzw. zurück (Feinsteuerung). */
  stepPanorama(direction: 1 | -1): void {
    const stops = this.scheduler.stops;
    const index = this.view?.displayedIndex ?? -1;
    const target = stops[index + direction];
    if (target && index >= 0) this.seek(target.routeDistance);
    else this.seek(this.distance + direction * this.scheduler.spacingAt(this.distance));
  }

  seekToWaypoint(index: number): void {
    const waypoint = this.route.waypoints[index];
    if (waypoint) this.seek(waypoint.distance);
  }

  setPlaybackSpeedIndex(index: number): void {
    const clamped = clamp(Math.round(index), 0, playbackCfg.speeds.length - 1);
    if (clamped === this.speedIndex) return;
    this.speedIndex = clamped;
    this.lastSchedulerUpdate = -Infinity;
    this.markDiscrete();
  }

  changePlaybackSpeed(direction: 1 | -1): void {
    this.setPlaybackSpeedIndex(this.speedIndex + direction);
  }

  setRealisticMode(realistic: boolean): void {
    this.speed.setRealistic(realistic);
    this.markDiscrete();
  }

  changeCruiseSpeed(direction: 1 | -1): void {
    this.speed.setCruiseKmh(this.speed.cruiseSpeedKmh + direction * APP_CONFIG.vehicle.cruiseStepKmh);
    this.markDiscrete();
  }

  nudgeCamera(change: { heading?: number; pitch?: number; zoom?: number }): void {
    this.camera.nudge(change);
    this.markDiscrete();
  }

  enableAutoCamera(): void {
    this.camera.enableAuto();
    this.markDiscrete();
  }

  // ───────────────────────── Frame-Schleife ─────────────────────────

  /** Ein Simulationsschritt. Öffentlich für Tests. */
  tick(time: number): void {
    this.now = time;
    const dt = this.lastTime === null ? 0 : clamp((time - this.lastTime) / 1000, 0, playbackCfg.maxFrameDeltaSeconds);
    this.lastTime = time;

    const track = this.route.track;
    const total = this.route.totalDistance;
    const playbackSpeed = playbackCfg.speeds[this.speedIndex] ?? 1;
    const vehicleSpeed = this.speed.update(this.distance, dt);
    let advanceSpeed = vehicleSpeed * playbackSpeed;

    if (time - this.lastSchedulerUpdate >= SCHEDULER_UPDATE_INTERVAL_MS) {
      const boosted = this.inGap ? Math.max(advanceSpeed, this.gapSpeed()) : advanceSpeed;
      this.scheduler.update(this.distance, playbackSpeed, boosted);
      this.lastSchedulerUpdate = time;
    }

    let view = resolveView(this.scheduler.stops, this.distance, advanceSpeed, this.scheduler.frontier, total);
    const gapChanged = view.inGap !== this.inGap;
    this.inGap = view.inGap;
    if (gapChanged) {
      this.events.emit({ type: view.inGap ? 'gap-entered' : 'gap-left' });
      this.markDiscrete();
    }
    if (view.inGap) advanceSpeed = Math.max(advanceSpeed, this.gapSpeed(view));
    this.advanceSpeed = advanceSpeed;

    // ── Grenzen: Wie weit darf die Fahrt in diesem Frame vorrücken? ──
    const { limit, reason, panoId, displayReady } = this.computeLimit(view);

    if (this.seeking && displayReady) {
      this.seeking = false;
      this.holdSince = null;
      this.markDiscrete();
    }

    const previousDistance = this.distance;
    let held = false;
    if (this.playing && !this.finished) {
      const proposed = this.distance + advanceSpeed * dt;
      if (proposed > limit) {
        this.distance = Math.max(this.distance, Math.min(limit, total));
        held = true;
      } else {
        this.distance = Math.min(proposed, total);
      }
    }
    this.updateHold(held || this.seeking, this.seeking ? 'seek' : reason, panoId, time);

    if (this.distance !== previousDistance) {
      this.checkWaypoints(previousDistance, this.distance);
      view = resolveView(this.scheduler.stops, this.distance, advanceSpeed, this.scheduler.frontier, total);
    }
    this.view = view;

    if (this.playing && this.distance >= total - FINISH_EPSILON) {
      this.distance = total;
      this.finished = true;
      this.playing = false;
      this.events.emit({ type: 'finished' });
      this.markDiscrete();
    }

    const moving = this.playing && !held && !this.finished;
    const previousDisplaySpeed = this.displaySpeed;
    const targetDisplaySpeed = moving ? vehicleSpeed : 0;
    this.displaySpeed = damp(this.displaySpeed, targetDisplaySpeed, 0.25, dt);
    if (Math.abs(this.displaySpeed - targetDisplaySpeed) < 0.15) this.displaySpeed = targetDisplaySpeed;

    const bufferingVisible = this.isBufferingVisible();
    if (bufferingVisible !== this.bufferingVisible) {
      this.bufferingVisible = bufferingVisible;
      this.markDiscrete();
    }

    // ── Kamera ──
    const routeTarget = CameraController.computeRouteHeading(track, this.distance, Math.max(advanceSpeed, 3));
    const previousCameraMode = this.camera.mode;
    const pose = this.camera.update(dt, routeTarget, playbackSpeed);
    if (this.camera.mode !== previousCameraMode) this.markDiscrete();
    const headingOffset = pose.heading - this.camera.smoothedRouteHeading;

    // ── Darstellung ──
    const layers: PanoramaLayerRequest[] = view.layers.map((layer, index) => {
      const pushIn = this.pushInFor(layer.travel, layer.spacing);
      if (index === 0) this.lastPrimaryPushIn = pushIn;
      return {
        panoId: layer.stop.panoId,
        heading: pose.heading,
        pitch: pose.pitch,
        zoom: clamp(pose.zoom + pushIn, cameraCfg.minZoom, cameraCfg.maxZoom),
        opacity: layer.opacity,
      };
    });
    this.renderer.render(layers, this.veil());
    this.renderer.preload(this.preloadList(view, advanceSpeed, headingOffset));

    // ── Zustand veröffentlichen ──
    const frame: PlaybackFrame = {
      distance: this.distance,
      totalDistance: total,
      progress: total > 0 ? this.distance / total : 0,
      position: track.pointAt(this.distance),
      cameraHeading: pose.heading,
      routeHeading: normalizeAngle(this.camera.smoothedRouteHeading),
      jumped: this.jumped,
    };
    this.jumped = false;
    this.frames.emit(frame);

    const changed =
      this.distance !== previousDistance ||
      !this.camera.isSettled() ||
      Math.abs(this.displaySpeed - previousDisplaySpeed) > 0.01 ||
      dt === 0;
    this.snapshot = this.buildSnapshot(frame);
    if (changed || this.snapshotDirty) {
      this.snapshotDirty = false;
      for (const listener of this.listeners) listener();
    }
  }

  private computeLimit(view: ResolvedView): {
    limit: number;
    reason: BufferingReason;
    panoId: string | null;
    displayReady: boolean;
  } {
    const total = this.route.totalDistance;
    let limit = total;
    let reason: BufferingReason = null;
    let panoId: string | null = null;
    let displayReady = view.inGap;

    // 1) Metadaten: nicht über den Bereich hinaus fahren, dessen Panoramen noch unbekannt sind
    const frontier = this.scheduler.frontier;
    if (frontier < total) {
      const safe = Math.max(0, frontier - APP_CONFIG.panorama.searchRadiusMeters);
      if (safe < limit) {
        limit = safe;
        reason = 'metadata';
      }
    }

    // 2) Das aktuell angezeigte Panorama muss geladen sein
    const primary = view.layers[view.layers.length - 1]?.stop ?? null;
    if (primary) {
      const state = this.renderer.getLoadState(primary.panoId);
      displayReady = state === 'ready';
      if (state === 'failed') this.skipPanorama(primary);
      else if (state !== 'ready') {
        limit = Math.min(limit, this.distance);
        reason = 'panorama';
        panoId = primary.panoId;
      }
    }

    // 3) Das nächste Panorama muss vor Beginn der Überblendung bereit sein
    if (view.nextStop && reason !== 'panorama') {
      const state = this.renderer.getLoadState(view.nextStop.panoId);
      if (state === 'failed') this.skipPanorama(view.nextStop);
      else if (state !== 'ready' && view.nextFadeStart < limit) {
        limit = Math.max(this.distance, view.nextFadeStart);
        reason = 'panorama';
        panoId = view.nextStop.panoId;
      }
    }
    return { limit, reason, panoId, displayReady };
  }

  private updateHold(held: boolean, reason: BufferingReason, panoId: string | null, time: number): void {
    if (!held) {
      if (this.holdSince !== null) {
        this.holdSince = null;
        this.holdReason = null;
        this.holdPanoId = null;
        this.markDiscrete();
      }
      return;
    }
    if (this.holdSince === null || this.holdPanoId !== panoId) {
      this.holdSince = time;
      this.holdPanoId = panoId;
    }
    if (this.holdReason !== reason) {
      this.holdReason = reason;
      this.markDiscrete();
    }
    // Panorama lädt nicht → überspringen statt hängen zu bleiben
    if (panoId && time - this.holdSince > APP_CONFIG.stage.loadTimeoutMs + 500) {
      const stop = this.scheduler.stops.find((s) => s.panoId === panoId);
      if (stop) this.skipPanorama(stop);
      this.holdSince = time;
    }
  }

  private skipPanorama(stop: PanoramaStop): void {
    this.scheduler.markFailed(stop.panoId);
    this.events.emit({ type: 'panorama-skipped', panoId: stop.panoId });
  }

  private gapSpeed(view?: ResolvedView): number {
    const length = view ? view.gapEnd - view.gapStart : APP_CONFIG.panorama.gapThresholdMeters;
    return Math.max(length, 0) / APP_CONFIG.panorama.gapTraversalSeconds;
  }

  private pushInFor(travel: number, spacing: number): number {
    if (!cameraCfg.pushInEnabled) return 0;
    const amount = Math.min(cameraCfg.maxPushInZoom, Math.log2(1 + spacing / cameraCfg.pushInReferenceMeters));
    return travel * amount;
  }

  private preloadList(view: ResolvedView, advanceSpeed: number, headingOffset: number) {
    const stops = this.scheduler.stops;
    const items: Array<{ panoId: string; heading: number }> = [];
    const start = Math.max(0, view.displayedIndex + 1);
    for (let i = start; i < stops.length && items.length < APP_CONFIG.stage.preloadCount; i++) {
      const stop = stops[i]!;
      const heading = CameraController.computeRouteHeading(this.route.track, stop.routeDistance, Math.max(advanceSpeed, 3));
      items.push({ panoId: stop.panoId, heading: normalizeAngle(heading + headingOffset) });
    }
    return items;
  }

  private veil(): StageVeil {
    if (this.inGap) return 'gap';
    return this.isBufferingVisible() ? 'loading' : 'none';
  }

  private isBufferingVisible(): boolean {
    if (this.holdSince === null) return false;
    if (!this.playing && !this.seeking) return false;
    return this.now - this.holdSince >= playbackCfg.bufferingIndicatorDelayMs;
  }

  private checkWaypoints(from: number, to: number): void {
    this.route.waypoints.forEach((waypoint, index) => {
      if (waypoint.kind === 'via' && waypoint.distance > from && waypoint.distance <= to) {
        this.events.emit({ type: 'waypoint-reached', name: waypoint.name, index });
      }
    });
  }

  /** Nach Benutzeraktionen sofort veröffentlichen – nicht erst im nächsten Frame. */
  private publishImmediately(): void {
    const track = this.route.track;
    const total = this.route.totalDistance;
    const frame: PlaybackFrame = {
      distance: this.distance,
      totalDistance: total,
      progress: total > 0 ? this.distance / total : 0,
      position: track.pointAt(this.distance),
      cameraHeading: this.camera.pose.heading,
      routeHeading: normalizeAngle(this.camera.smoothedRouteHeading),
      jumped: true,
    };
    this.frames.emit(frame);
    this.snapshot = this.buildSnapshot(frame);
    this.snapshotDirty = false;
    for (const listener of this.listeners) listener();
  }

  private markDiscrete(): void {
    this.discreteVersion++;
    this.snapshotDirty = true;
  }

  private buildSnapshot(frame?: PlaybackFrame): PlaybackSnapshot {
    const total = this.route.totalDistance;
    const playbackSpeed = playbackCfg.speeds[this.speedIndex] ?? 1;
    const remainingDriveTime = this.speed.remainingTime(this.distance, total);
    const isBuffering = this.isBufferingVisible();
    const status: PlaybackStatus = this.finished ? 'finished' : isBuffering && this.playing ? 'buffering' : this.playing ? 'playing' : 'paused';
    const pose = this.camera.pose;
    const stops = this.scheduler.stops;
    const displayed = this.view?.displayedIndex ?? -1;
    const legIndex = this.route.waypoints.filter((w) => w.kind === 'via' && w.distance <= this.distance).length;
    return {
      status,
      isPlaying: this.playing,
      isBuffering,
      bufferingReason: isBuffering ? this.holdReason : null,
      currentDistance: this.distance,
      totalDistance: total,
      remainingDistance: Math.max(0, total - this.distance),
      progress: total > 0 ? this.distance / total : 0,
      currentSpeed: mpsToKmh(this.displaySpeed),
      effectiveSpeed: mpsToKmh(this.advanceSpeed),
      playbackSpeed,
      playbackSpeedIndex: this.speedIndex,
      realisticMode: this.speed.isRealistic,
      cruiseSpeedKmh: this.speed.cruiseSpeedKmh,
      roadClass: this.speed.roadClassAt(this.distance),
      estimatedTimeRemaining: remainingDriveTime / playbackSpeed,
      remainingDriveTime,
      currentRouteIndex: this.route.track.segmentIndexAt(this.distance),
      currentLegIndex: legIndex,
      position: frame?.position ?? this.route.track.pointAt(this.distance),
      currentPanorama: displayed >= 0 ? (stops[displayed] ?? null) : null,
      nextPanorama: this.view?.nextStop ?? null,
      currentHeading: pose.heading,
      targetHeading: this.camera.targetHeading,
      pitch: pose.pitch,
      zoom: pose.zoom,
      cameraMode: this.camera.mode,
      inCoverageGap: this.inGap,
      discreteVersion: this.discreteVersion,
    };
  }
}
