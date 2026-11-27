import type { LatLng } from '../geo';
import type { RoadClass } from '../route';
import type { PanoramaStop } from '../streetview';

export type PlaybackStatus = 'playing' | 'paused' | 'buffering' | 'finished';

export type BufferingReason = 'metadata' | 'panorama' | 'seek' | null;

export type CameraMode = 'auto' | 'manual' | 'returning';

/**
 * Zentraler Zustand der virtuellen Fahrt. Wird ausschließlich von der Playback Engine
 * berechnet – die UI liest nur.
 */
export interface PlaybackSnapshot {
  status: PlaybackStatus;
  /** Wunsch des Benutzers (Play gedrückt). Kann true sein, während gepuffert wird. */
  isPlaying: boolean;
  isBuffering: boolean;
  bufferingReason: BufferingReason;

  currentDistance: number;
  totalDistance: number;
  remainingDistance: number;
  /** 0..1 */
  progress: number;

  /** Virtuelle Fahrzeuggeschwindigkeit in km/h (unabhängig vom Zeitraffer). */
  currentSpeed: number;
  /** Tatsächliche Wiedergabegeschwindigkeit entlang der Route in km/h (Fahrzeug × Zeitraffer). */
  effectiveSpeed: number;
  playbackSpeed: number;
  playbackSpeedIndex: number;
  realisticMode: boolean;
  cruiseSpeedKmh: number;
  roadClass: RoadClass;

  /** Verbleibende Wiedergabezeit in Sekunden bei aktuellem Zeitraffer. */
  estimatedTimeRemaining: number;
  /** Verbleibende virtuelle Fahrzeit (1x) in Sekunden. */
  remainingDriveTime: number;

  currentRouteIndex: number;
  currentLegIndex: number;
  position: LatLng;

  currentPanorama: PanoramaStop | null;
  nextPanorama: PanoramaStop | null;

  currentHeading: number;
  targetHeading: number;
  pitch: number;
  zoom: number;
  cameraMode: CameraMode;

  inCoverageGap: boolean;
  /** Erhöht sich bei diskreten Zustandsänderungen (Play/Pause, Seek, Status …). */
  discreteVersion: number;
}

/** Leichtgewichtige Daten für Listener, die in jedem Animationsframe laufen. */
export interface PlaybackFrame {
  distance: number;
  totalDistance: number;
  progress: number;
  position: LatLng;
  cameraHeading: number;
  routeHeading: number;
  /** true, wenn die Position sprunghaft geändert wurde (Seek). */
  jumped: boolean;
}

export type PlaybackEvent =
  | { type: 'waypoint-reached'; name: string; index: number }
  | { type: 'finished' }
  | { type: 'gap-entered' }
  | { type: 'gap-left' }
  | { type: 'panorama-skipped'; panoId: string };
