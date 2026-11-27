import { APP_CONFIG } from '../../config/appConfig';
import type { RouteTrack } from '../../services/route/RouteTrack';
import type { CameraMode } from '../../types/playback';
import { clamp, damp, normalizeAngle, shortestAngleDelta } from '../../utils/interpolation';
import { HeadingInterpolator } from '../HeadingInterpolator/HeadingInterpolator';

export interface CameraPose {
  heading: number;
  pitch: number;
  /** Basis-Zoom ohne Push-in-Effekt */
  zoom: number;
}

const cfg = APP_CONFIG.camera;

/**
 * Steuert die Kamera: im Automatikmodus in Fahrtrichtung mit Vorausschau in Kurven,
 * im manuellen Modus mit einem Versatz relativ zur Fahrtrichtung (Blick "aus dem Seitenfenster").
 */
export class CameraController {
  private routeHeading: HeadingInterpolator;
  private targetRouteHeading: number;
  private cameraMode: CameraMode = 'auto';

  private offset = 0;
  private offsetTarget = 0;
  private pitch: number = cfg.pitch;
  private pitchTarget: number = cfg.pitch;
  private zoom: number = cfg.baseZoom;
  private zoomTarget: number = cfg.baseZoom;

  constructor(initialHeading: number) {
    this.routeHeading = new HeadingInterpolator(initialHeading, {
      omega: cfg.springOmega,
      maxRate: cfg.maxTurnRateDegPerSecond,
    });
    this.targetRouteHeading = initialHeading;
  }

  get mode(): CameraMode {
    return this.cameraMode;
  }

  get targetHeading(): number {
    return normalizeAngle(this.targetRouteHeading + this.offsetTarget);
  }

  get pose(): CameraPose {
    return { heading: normalizeAngle(this.routeHeading.current + this.offset), pitch: this.pitch, zoom: this.zoom };
  }

  get smoothedRouteHeading(): number {
    return this.routeHeading.current;
  }

  /**
   * Zielrichtung aus der Routengeometrie. Die Vorausschau wächst mit der Geschwindigkeit,
   * sodass sich die Kamera rechtzeitig vor einer Kurve in diese hineindreht.
   */
  static computeRouteHeading(track: RouteTrack, distance: number, effectiveSpeedMps: number): number {
    const lookAhead = clamp(effectiveSpeedMps * cfg.lookAheadSeconds, cfg.lookAheadMinMeters, cfg.lookAheadMaxMeters);
    return track.headingAt(distance, cfg.lookBehindMeters, lookAhead);
  }

  /** Nach einem Sprung: Kamera direkt ausrichten statt sich quer durch das Bild zu drehen. */
  snap(routeHeading: number): void {
    this.routeHeading.snap(routeHeading);
    this.targetRouteHeading = routeHeading;
  }

  update(dt: number, routeTarget: number, playbackSpeed: number): CameraPose {
    this.targetRouteHeading = routeTarget;
    const speedFactor = clamp(Math.sqrt(playbackSpeed), 0.75, 2);
    this.routeHeading.setOptions({
      omega: cfg.springOmega * speedFactor,
      maxRate: cfg.maxTurnRateDegPerSecond * speedFactor,
    });
    this.routeHeading.update(routeTarget, dt);

    if (this.cameraMode === 'auto') {
      this.offsetTarget = 0;
      this.pitchTarget = cfg.pitch;
      this.zoomTarget = cfg.baseZoom;
    }

    const halfLife = this.cameraMode === 'returning' ? 1 / cfg.returnOmega : 0.12;
    this.offset = normalizeSigned(this.offset + shortestAngleDelta(this.offset, this.offsetTarget) * (1 - Math.pow(2, -dt / halfLife)));
    this.pitch = damp(this.pitch, this.pitchTarget, halfLife, dt);
    this.zoom = damp(this.zoom, this.zoomTarget, halfLife, dt);

    if (
      this.cameraMode === 'returning' &&
      Math.abs(this.offset) < 0.3 &&
      Math.abs(this.pitch - cfg.pitch) < 0.2 &&
      Math.abs(this.zoom - cfg.baseZoom) < 0.02
    ) {
      this.cameraMode = 'auto';
      this.offset = 0;
    }
    return this.pose;
  }

  /** Vom Benutzer per Maus/Touch eingestellte Blickrichtung übernehmen. */
  applyManualPov(absoluteHeading: number, pitch: number, zoom: number): void {
    this.cameraMode = 'manual';
    this.offset = this.offsetTarget = shortestAngleDelta(this.routeHeading.current, absoluteHeading);
    this.pitch = this.pitchTarget = clamp(pitch, -85, 85);
    this.zoom = this.zoomTarget = clamp(zoom, cfg.minZoom, cfg.maxZoom);
  }

  /** Schrittweise Steuerung über Buttons – weich animiert. */
  nudge(change: { heading?: number; pitch?: number; zoom?: number }): void {
    if (this.cameraMode !== 'manual') {
      this.cameraMode = 'manual';
      this.offsetTarget = this.offset;
      this.pitchTarget = this.pitch;
      this.zoomTarget = this.zoom;
    }
    if (change.heading) this.offsetTarget = normalizeSigned(this.offsetTarget + change.heading);
    if (change.pitch) this.pitchTarget = clamp(this.pitchTarget + change.pitch, -85, 85);
    if (change.zoom) this.zoomTarget = clamp(this.zoomTarget + change.zoom, cfg.minZoom, cfg.maxZoom);
  }

  /** "Automatische Kamera wieder aktivieren": langsam zurück in Fahrtrichtung. */
  enableAuto(): void {
    if (this.cameraMode === 'auto') return;
    this.cameraMode = 'returning';
    this.offsetTarget = 0;
    this.pitchTarget = cfg.pitch;
    this.zoomTarget = cfg.baseZoom;
  }

  isSettled(): boolean {
    return (
      this.cameraMode !== 'returning' &&
      this.routeHeading.isSettled(this.targetRouteHeading, 0.05) &&
      Math.abs(shortestAngleDelta(this.offset, this.offsetTarget)) < 0.05 &&
      Math.abs(this.pitch - this.pitchTarget) < 0.05 &&
      Math.abs(this.zoom - this.zoomTarget) < 0.005
    );
  }
}

/** Winkel auf (-180, 180] */
function normalizeSigned(angle: number): number {
  const normalized = normalizeAngle(angle);
  return normalized > 180 ? normalized - 360 : normalized;
}
