import { describe, expect, it } from 'vitest';
import { CachedPanoramaSource } from '../../services/cache/PanoramaCache';
import { GridPanoramaResolver } from '../../services/panorama/GridPanoramaResolver';
import { PanoramaScheduler } from '../../services/panorama/PanoramaScheduler';
import { buildRouteData } from '../../services/route/routeBuilder';
import type { LatLng } from '../../types/geo';
import type { RouteData } from '../../types/route';
import type {
  PanoramaInfo,
  PanoramaLayerRequest,
  PanoramaLoadState,
  PanoramaPreloadRequest,
  PanoramaRenderer,
  PanoramaSource,
} from '../../types/streetview';
import { destinationPoint } from '../../utils/geometry';
import { SpeedController } from '../SpeedController/SpeedController';
import { SpeedProfile } from '../SpeedController/SpeedProfile';
import { PlaybackEngine } from './PlaybackEngine';

const TOTAL_METERS = 3000;

function buildRoute(): RouteData {
  const points: LatLng[] = [{ lat: 51.25, lng: 7.15 }];
  for (let i = 0; i < TOTAL_METERS / 10; i++) points.push(destinationPoint(points[points.length - 1]!, 90, 10));
  return buildRouteData(
    {
      source: 'demo',
      points,
      durationSeconds: 216,
      warnings: [],
      legs: [
        { distanceMeters: 1500, durationSeconds: 108, endLocation: points[150]!, steps: [] },
        { distanceMeters: 1500, durationSeconds: 108, endLocation: null, steps: [] },
      ],
    },
    ['A', 'Mitte', 'B'],
  );
}

/** Panorama alle ~10 m, mit einer Lücke zwischen 1800 und 2300 m. */
class FakeSource implements PanoramaSource {
  constructor(private readonly route: () => RouteData) {}
  async findNearest(location: LatLng): Promise<PanoramaInfo | null> {
    const distance = this.route().track.project(location).distance;
    if (distance > 1800 && distance < 2300) return null;
    const cell = Math.round(distance / 10);
    return { panoId: `p${cell}`, position: this.route().track.pointAt(cell * 10), links: [] };
  }
}

class FakeRenderer implements PanoramaRenderer {
  readonly kind = 'demo' as const;
  readonly ready = new Set<string>();
  lastLayers: PanoramaLayerRequest[] = [];
  maxLayers = 0;
  sawCrossfade = false;
  preload(items: PanoramaPreloadRequest[]): void {
    items.forEach((item) => this.ready.add(item.panoId));
  }
  getLoadState(panoId: string): PanoramaLoadState {
    return this.ready.has(panoId) ? 'ready' : 'unknown';
  }
  render(layers: PanoramaLayerRequest[]): void {
    this.lastLayers = layers;
    this.maxLayers = Math.max(this.maxLayers, layers.length);
    if (layers.some((l) => l.opacity > 0.05 && l.opacity < 0.95)) this.sawCrossfade = true;
    layers.forEach((l) => this.ready.add(l.panoId));
  }
  setInteractionHandlers(): void {}
  clear(): void {}
  destroy(): void {}
}

function createEngine() {
  const route = buildRoute();
  const profile = SpeedProfile.build(route.track, [], {
    resolution: 10,
    fallbackSpeedKmh: 50,
    accelerationMps2: 1.6,
    decelerationMps2: 2.4,
    lateralAccelerationMps2: 2.4,
    startSpeedKmh: 12,
    endSpeedKmh: 10,
  });
  const speed = new SpeedController(profile, { realistic: false, cruiseKmh: 50 });
  const source = new CachedPanoramaSource(new FakeSource(() => route));
  const scheduler = new PanoramaScheduler(new GridPanoramaResolver(route.track, source), (d) => speed.targetAt(d));
  const renderer = new FakeRenderer();
  const engine = new PlaybackEngine({ route, scheduler, renderer, speedController: speed, scheduleFrame: () => 0, cancelFrame: () => {} });
  let time = 0;
  const run = async (seconds: number, onFrame?: () => void) => {
    const frames = Math.round(seconds * 60);
    for (let i = 0; i < frames; i++) {
      engine.tick(time);
      time += 1000 / 60;
      onFrame?.();
      for (let flush = 0; flush < 25; flush++) await Promise.resolve();
    }
  };
  return { route, engine, renderer, run, source };
}

describe('PlaybackEngine', { timeout: 30000 }, () => {
  it('drives forward continuously with synchronized progress and crossfades', async () => {
    const { engine, renderer, run } = createEngine();
    await run(0.5);
    engine.play();
    let last = engine.getSnapshot().currentDistance;
    await run(6, () => {
      const snapshot = engine.getSnapshot();
      expect(snapshot.currentDistance).toBeGreaterThanOrEqual(last);
      expect(snapshot.progress).toBeCloseTo(snapshot.currentDistance / snapshot.totalDistance, 10);
      last = snapshot.currentDistance;
    });
    const snapshot = engine.getSnapshot();
    expect(snapshot.currentDistance).toBeGreaterThan(50);
    expect(snapshot.currentSpeed).toBeCloseTo(50, 0);
    expect(renderer.maxLayers).toBeLessThanOrEqual(2);
    expect(renderer.sawCrossfade).toBe(true);
  });

  it('seeks to a progress position immediately and keeps playing', async () => {
    const { engine, run } = createEngine();
    await run(0.3);
    engine.play();
    engine.seekProgress(0.4);
    expect(engine.getSnapshot().progress).toBeCloseTo(0.4, 5);
    await run(2);
    const snapshot = engine.getSnapshot();
    expect(snapshot.progress).toBeGreaterThan(0.4);
    expect(snapshot.isPlaying).toBe(true);
  });

  it('crosses coverage gaps quickly and finishes the route', async () => {
    const { engine, run } = createEngine();
    const events: string[] = [];
    engine.onEvent((event) => events.push(event.type));
    await run(0.3);
    engine.setPlaybackSpeedIndex(5); // 4x
    engine.seek(1700);
    engine.play();
    let sawGap = false;
    await run(40, () => {
      if (engine.getSnapshot().inCoverageGap) sawGap = true;
    });
    expect(sawGap).toBe(true);
    expect(events).toContain('gap-entered');
    const snapshot = engine.getSnapshot();
    expect(snapshot.status).toBe('finished');
    expect(snapshot.progress).toBe(1);
    expect(events).toContain('finished');
  });

  it('reports waypoints and reuses cached panoramas after restart', async () => {
    const { engine, run, source } = createEngine();
    const reached: string[] = [];
    engine.onEvent((event) => {
      if (event.type === 'waypoint-reached') reached.push(event.name);
    });
    await run(0.3);
    engine.seek(1400);
    engine.setPlaybackSpeedIndex(5);
    engine.play();
    await run(4);
    expect(reached).toEqual(['Mitte']);

    engine.seek(1400);
    const requestsBefore = source.stats.apiRequests;
    await run(1);
    expect(source.stats.apiRequests - requestsBefore).toBeLessThan(5);
  });
});
