import type { RoadClass, RouteSpeedSegment } from '../../types/route';
import type { RouteTrack } from '../../services/route/RouteTrack';
import { kmhToMps, toRadians } from '../../utils/distance';

export interface SpeedProfileOptions {
  resolution: number;
  fallbackSpeedKmh: number;
  accelerationMps2: number;
  decelerationMps2: number;
  lateralAccelerationMps2: number;
  startSpeedKmh: number;
  endSpeedKmh: number;
}

const ROAD_CLASSES: readonly RoadClass[] = ['unknown', 'urban', 'rural', 'highway'];
const CURVE_ARM_METERS = 30;
const MIN_CURVE_SPEED_MPS = 4;

/**
 * Vorausberechnetes, physikalisch plausibles Geschwindigkeitsprofil entlang der Route:
 * Straßentyp-Geschwindigkeit, begrenzt durch Kurvenradius, geglättet durch
 * Beschleunigungs- und Bremsgrenzen (Vorwärts-/Rückwärtsdurchlauf).
 */
export class SpeedProfile {
  readonly resolution: number;
  readonly totalDistance: number;
  readonly totalTime: number;
  private readonly speeds: Float64Array;
  private readonly times: Float64Array;
  private readonly classes: Uint8Array;

  private constructor(resolution: number, totalDistance: number, speeds: Float64Array, times: Float64Array, classes: Uint8Array) {
    this.resolution = resolution;
    this.totalDistance = totalDistance;
    this.speeds = speeds;
    this.times = times;
    this.classes = classes;
    this.totalTime = times[times.length - 1] ?? 0;
  }

  static build(track: RouteTrack, segments: readonly RouteSpeedSegment[], options: SpeedProfileOptions): SpeedProfile {
    const total = track.totalDistance;
    const resolution = options.resolution;
    const count = Math.max(2, Math.ceil(total / resolution) + 1);
    const distanceOf = (i: number) => Math.min(total, i * resolution);

    const limits = new Float64Array(count);
    const classes = new Uint8Array(count);
    const sorted = [...segments].sort((a, b) => a.startDistance - b.startDistance);
    let segmentIndex = 0;

    for (let i = 0; i < count; i++) {
      const d = distanceOf(i);
      while (segmentIndex < sorted.length - 1 && sorted[segmentIndex]!.endDistance < d) segmentIndex++;
      const segment = sorted[segmentIndex];
      const covers = segment && segment.startDistance <= d + 0.5 && segment.endDistance >= d - 0.5;
      const roadSpeed = kmhToMps(covers ? segment.speedKmh : options.fallbackSpeedKmh);
      classes[i] = ROAD_CLASSES.indexOf(covers ? segment.roadClass : 'unknown');

      const turnRateDegPerMeter = track.turnRateAt(d, CURVE_ARM_METERS);
      let curveSpeed = Number.POSITIVE_INFINITY;
      if (turnRateDegPerMeter > 0.01) {
        const radius = 1 / toRadians(turnRateDegPerMeter);
        curveSpeed = Math.max(MIN_CURVE_SPEED_MPS, Math.sqrt(options.lateralAccelerationMps2 * radius));
      }
      limits[i] = Math.min(roadSpeed, curveSpeed);
    }

    const speeds = new Float64Array(count);
    speeds[0] = Math.min(limits[0]!, kmhToMps(options.startSpeedKmh));
    for (let i = 1; i < count; i++) {
      const step = distanceOf(i) - distanceOf(i - 1);
      const reachable = Math.sqrt(speeds[i - 1]! ** 2 + 2 * options.accelerationMps2 * step);
      speeds[i] = Math.min(limits[i]!, reachable);
    }
    speeds[count - 1] = Math.min(speeds[count - 1]!, kmhToMps(options.endSpeedKmh));
    for (let i = count - 2; i >= 0; i--) {
      const step = distanceOf(i + 1) - distanceOf(i);
      const brakeable = Math.sqrt(speeds[i + 1]! ** 2 + 2 * options.decelerationMps2 * step);
      speeds[i] = Math.max(1, Math.min(speeds[i]!, brakeable));
    }

    const times = new Float64Array(count);
    for (let i = 1; i < count; i++) {
      const step = distanceOf(i) - distanceOf(i - 1);
      const average = (speeds[i - 1]! + speeds[i]!) / 2;
      times[i] = times[i - 1]! + (average > 0 ? step / average : 0);
    }

    return new SpeedProfile(resolution, total, speeds, times, classes);
  }

  private sample(array: Float64Array, distance: number): number {
    const position = Math.min(Math.max(distance, 0), this.totalDistance) / this.resolution;
    const index = Math.min(Math.floor(position), array.length - 2);
    const t = Math.min(1, position - index);
    return array[index]! + (array[index + 1]! - array[index]!) * t;
  }

  /** Geschwindigkeit in m/s an der Stelle. */
  speedAt(distance: number): number {
    return this.sample(this.speeds, distance);
  }

  /** Kumulierte Fahrzeit (1x) bis zu dieser Stelle in Sekunden. */
  timeAt(distance: number): number {
    return this.sample(this.times, distance);
  }

  roadClassAt(distance: number): RoadClass {
    const index = Math.round(Math.min(Math.max(distance, 0), this.totalDistance) / this.resolution);
    return ROAD_CLASSES[this.classes[Math.min(index, this.classes.length - 1)] ?? 0] ?? 'unknown';
  }
}
