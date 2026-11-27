import { APP_CONFIG } from '../../config/appConfig';
import type { RoadClass } from '../../types/route';
import { kmhToMps } from '../../utils/distance';
import { clamp, damp } from '../../utils/interpolation';
import type { SpeedProfile } from './SpeedProfile';

/**
 * Verwaltet die virtuelle Fahrzeuggeschwindigkeit. Getrennt davon multipliziert die
 * Playback Engine mit dem Zeitraffer (playbackSpeed).
 */
export class SpeedController {
  private realistic: boolean;
  private cruiseKmh: number;
  private currentMps: number;

  constructor(
    private readonly profile: SpeedProfile,
    options: { realistic: boolean; cruiseKmh: number },
  ) {
    this.realistic = options.realistic;
    this.cruiseKmh = options.cruiseKmh;
    this.currentMps = this.targetAt(0);
  }

  get isRealistic(): boolean {
    return this.realistic;
  }

  get cruiseSpeedKmh(): number {
    return this.cruiseKmh;
  }

  /** Aktuelle (geglättete) Fahrzeuggeschwindigkeit in m/s. */
  get currentSpeed(): number {
    return this.currentMps;
  }

  setRealistic(realistic: boolean): void {
    this.realistic = realistic;
  }

  setCruiseKmh(kmh: number): void {
    const { minCruiseKmh, maxCruiseKmh } = APP_CONFIG.vehicle;
    this.cruiseKmh = clamp(Math.round(kmh), minCruiseKmh, maxCruiseKmh);
  }

  targetAt(distance: number): number {
    return this.realistic ? this.profile.speedAt(distance) : kmhToMps(this.cruiseKmh);
  }

  /** Nach einem Sprung direkt die passende Geschwindigkeit übernehmen. */
  snap(distance: number): void {
    this.currentMps = this.targetAt(distance);
  }

  update(distance: number, dt: number): number {
    this.currentMps = damp(this.currentMps, this.targetAt(distance), 0.35, dt);
    return this.currentMps;
  }

  /** Verbleibende virtuelle Fahrzeit bei 1x in Sekunden. */
  remainingTime(distance: number, totalDistance: number): number {
    if (this.realistic) return Math.max(0, this.profile.totalTime - this.profile.timeAt(distance));
    return Math.max(0, totalDistance - distance) / kmhToMps(this.cruiseKmh);
  }

  roadClassAt(distance: number): RoadClass {
    return this.realistic ? this.profile.roadClassAt(distance) : 'unknown';
  }
}
