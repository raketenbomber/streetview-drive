import { APP_CONFIG } from '../../config/appConfig';
import { GridPanoramaResolver } from '../../services/panorama/GridPanoramaResolver';
import { PanoramaScheduler } from '../../services/panorama/PanoramaScheduler';
import type { PlatformServices } from '../../services/platform/types';
import type { MapEngine } from '../../types/map';
import type { RouteData } from '../../types/route';
import type { PanoramaRenderer } from '../../types/streetview';
import { sleep } from '../../utils/async';
import { PlaybackEngine } from '../PlaybackEngine/PlaybackEngine';
import { SpeedController } from '../SpeedController/SpeedController';
import { SpeedProfile } from '../SpeedController/SpeedProfile';

export const PREPARATION_STEPS = [
  { id: 'analyze', label: 'Route analysieren' },
  { id: 'subdivide', label: 'Route in Abtastpunkte unterteilen' },
  { id: 'coverage', label: 'Street-View-Verfügbarkeit prüfen' },
  { id: 'search', label: 'Passende Panoramen suchen' },
  { id: 'sort', label: 'Panoramen sortieren' },
  { id: 'heading', label: 'Fahrtrichtung berechnen' },
  { id: 'streetview', label: 'Street View starten' },
  { id: 'start', label: 'Automatische Fahrt beginnen' },
] as const;

export type PreparationStepId = (typeof PREPARATION_STEPS)[number]['id'];
export type PreparationStepState = 'pending' | 'active' | 'done' | 'warning';

export interface DriveSessionOptions {
  route: RouteData;
  platform: PlatformServices;
  renderer: PanoramaRenderer;
  mapEngine: MapEngine | null;
  realisticMode: boolean;
  cruiseSpeedKmh: number;
  playbackSpeedIndex: number;
  /** Bekannte Abdeckung aus der Routenübersicht (0..1) */
  knownCoverage: number | null;
}

const STEP_PACING_MS = 90;
const SEARCH_TIMEOUT_MS = 9000;
const STREETVIEW_TIMEOUT_MS = 9000;

/**
 * Eine virtuelle Fahrt: verbindet Route Engine, Panorama-Scheduler, Street View Engine,
 * Playback Engine und Map Engine. Die Karte wird im selben Animationsframe wie Street View
 * aktualisiert – dadurch bleiben alle Anzeigen synchron.
 */
export class DriveSession {
  readonly engine: PlaybackEngine;
  readonly scheduler: PanoramaScheduler;
  private readonly disposers: Array<() => void> = [];
  private destroyed = false;

  constructor(private readonly options: DriveSessionOptions) {
    const { route, platform, renderer, mapEngine } = options;
    const vehicle = APP_CONFIG.vehicle;
    const profile = SpeedProfile.build(route.track, route.speedSegments, {
      resolution: vehicle.profileResolutionMeters,
      fallbackSpeedKmh: vehicle.fallbackSpeedKmh,
      accelerationMps2: vehicle.accelerationMps2,
      decelerationMps2: vehicle.decelerationMps2,
      lateralAccelerationMps2: vehicle.lateralAccelerationMps2,
      startSpeedKmh: vehicle.startSpeedKmh,
      endSpeedKmh: vehicle.endSpeedKmh,
    });
    const speedController = new SpeedController(profile, {
      realistic: options.realisticMode,
      cruiseKmh: options.cruiseSpeedKmh,
    });
    const resolver = new GridPanoramaResolver(route.track, platform.panoramaSource);
    this.scheduler = new PanoramaScheduler(resolver, (distance) => speedController.targetAt(distance));
    this.engine = new PlaybackEngine({
      route,
      scheduler: this.scheduler,
      renderer,
      speedController,
      playbackSpeedIndex: options.playbackSpeedIndex,
    });

    if (mapEngine) {
      this.disposers.push(
        this.engine.onFrame((frame) =>
          mapEngine.updateVehicle({ position: frame.position, heading: frame.routeHeading, distance: frame.distance }),
        ),
      );
    }
  }

  /** Führt die Startschritte aus und meldet den Fortschritt an die UI. */
  async prepare(
    onStep: (id: PreparationStepId, state: PreparationStepState) => void,
    options: { autoplay: boolean },
  ): Promise<{ streetViewReady: boolean }> {
    const step = async (id: PreparationStepId, work?: () => Promise<PreparationStepState | void>) => {
      if (this.destroyed) throw new Error('Fahrt beendet');
      onStep(id, 'active');
      const [result] = await Promise.all([work?.(), sleep(STEP_PACING_MS)]);
      if (this.destroyed) throw new Error('Fahrt beendet');
      onStep(id, result ?? 'done');
    };

    await step('analyze');
    await step('subdivide');
    await step('coverage', async () => (this.options.knownCoverage !== null && this.options.knownCoverage < 0.5 ? 'warning' : 'done'));
    this.engine.start();
    await step('search', () => this.waitForPanoramas());
    await step('sort');
    await step('heading');
    let streetViewReady = false;
    await step('streetview', async () => {
      streetViewReady = await this.engine.whenReady(STREETVIEW_TIMEOUT_MS);
      return streetViewReady ? 'done' : 'warning';
    });
    await step('start', async () => {
      if (options.autoplay) this.engine.play();
    });
    return { streetViewReady };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.disposers.forEach((dispose) => dispose());
    this.engine.destroy();
    this.scheduler.destroy();
    this.options.renderer.clear();
    this.options.mapEngine?.updateVehicle(null);
  }

  private waitForPanoramas(): Promise<PreparationStepState> {
    return new Promise((resolve) => {
      const started = performance.now();
      const check = () => {
        if (this.destroyed) return resolve('warning');
        const total = this.scheduler.totalDistance;
        const enoughKnown = this.scheduler.frontier >= Math.min(total, 250);
        if (this.scheduler.stops.length > 0 && enoughKnown) return resolve('done');
        if (this.scheduler.frontier >= total) return resolve('warning');
        if (performance.now() - started > SEARCH_TIMEOUT_MS) return resolve('warning');
        window.setTimeout(check, 60);
      };
      check();
    });
  }
}
