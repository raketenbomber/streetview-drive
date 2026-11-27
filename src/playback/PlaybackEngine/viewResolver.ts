import { APP_CONFIG } from '../../config/appConfig';
import type { PanoramaStop } from '../../types/streetview';
import { clamp, smoothstep } from '../../utils/interpolation';

const GAP_ENTER_MARGIN = 25;
const GAP_EXIT_MARGIN = 15;

export interface ViewLayer {
  stop: PanoramaStop;
  opacity: number;
  /** -0.5..0.5 – relative Position zwischen den Nachbarn (für den Push-in-Zoom) */
  travel: number;
  /** Lokaler Panoramaabstand in Metern */
  spacing: number;
}

export interface ResolvedView {
  /** Index des angezeigten Panoramas in der Stoppliste (-1 = keines) */
  displayedIndex: number;
  layers: ViewLayer[];
  inGap: boolean;
  gapStart: number;
  gapEnd: number;
  /** Nächstes Panorama, das für den kommenden Wechsel bereit sein muss */
  nextStop: PanoramaStop | null;
  /** Ab hier beginnt die Überblendung zum nächsten Panorama */
  nextFadeStart: number;
}

function isGapPair(a: PanoramaStop, b: PanoramaStop): boolean {
  return b.routeDistance - a.routeDistance > APP_CONFIG.panorama.gapThresholdMeters;
}

/** Wechselpunkt zwischen zwei Panoramen: Mitte (nächstgelegenes Panorama) bzw. kurz vor Lückenende. */
function switchPoint(a: PanoramaStop, b: PanoramaStop): number {
  return isGapPair(a, b) ? b.routeDistance - GAP_EXIT_MARGIN : (a.routeDistance + b.routeDistance) / 2;
}

function fadeLength(a: PanoramaStop, b: PanoramaStop, advanceSpeed: number): number {
  const spacing = Math.min(b.routeDistance - a.routeDistance, 2 * APP_CONFIG.panorama.maxSpacingMeters);
  return clamp(advanceSpeed * APP_CONFIG.stage.crossfadeSeconds, 0.6, Math.max(0.6, spacing * 0.6));
}

function localSpacing(stops: readonly PanoramaStop[], index: number, distance: number): number {
  const stop = stops[index]!;
  const next = stops[index + 1];
  const prev = stops[index - 1];
  const forward = next && !isGapPair(stop, next) ? next.routeDistance - stop.routeDistance : null;
  const backward = prev && !isGapPair(prev, stop) ? stop.routeDistance - prev.routeDistance : null;
  const spacing = distance >= stop.routeDistance ? (forward ?? backward) : (backward ?? forward);
  return clamp(spacing ?? APP_CONFIG.panorama.gridSpacingMeters, 4, 200);
}

function layerFor(stops: readonly PanoramaStop[], index: number, distance: number, opacity: number): ViewLayer {
  const stop = stops[index]!;
  const spacing = localSpacing(stops, index, distance);
  return { stop, opacity, spacing, travel: clamp((distance - stop.routeDistance) / spacing, -0.5, 0.5) };
}

/** Index des ersten Panoramas mit routeDistance > distance. */
function upperBound(stops: readonly PanoramaStop[], distance: number): number {
  let low = 0;
  let high = stops.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (stops[mid]!.routeDistance <= distance) low = mid + 1;
    else high = mid;
  }
  return low;
}

/**
 * Bestimmt rein aus der Routenposition, welche Panoramen mit welcher Deckkraft sichtbar sind.
 * Dadurch bleiben Street View, Karte und Fortschritt automatisch synchron – auch beim Pausieren.
 */
export function resolveView(
  stops: readonly PanoramaStop[],
  distance: number,
  advanceSpeed: number,
  frontier: number,
  totalDistance: number,
): ResolvedView {
  const count = stops.length;
  const gapThreshold = APP_CONFIG.panorama.gapThresholdMeters;
  const empty: ResolvedView = {
    displayedIndex: -1,
    layers: [],
    inGap: false,
    gapStart: 0,
    gapEnd: 0,
    nextStop: null,
    nextFadeStart: totalDistance,
  };

  if (count === 0) {
    const knownEmpty = frontier - distance > gapThreshold || frontier >= totalDistance;
    return { ...empty, inGap: knownEmpty, gapStart: distance, gapEnd: frontier };
  }

  const upper = upperBound(stops, distance);
  let displayed: number;
  if (upper === 0) displayed = 0;
  else if (upper === count) displayed = count - 1;
  else displayed = switchPoint(stops[upper - 1]!, stops[upper]!) <= distance ? upper : upper - 1;

  const current = stops[displayed]!;
  const next = stops[displayed + 1] ?? null;
  const prev = stops[displayed - 1] ?? null;

  // Lückenerkennung
  let inGap = false;
  let gapStart = 0;
  let gapEnd = 0;
  if (upper === 0 && current.routeDistance - distance > GAP_EXIT_MARGIN && current.routeDistance > gapThreshold) {
    inGap = true;
    gapStart = 0;
    gapEnd = current.routeDistance;
  } else if (distance > current.routeDistance + GAP_ENTER_MARGIN) {
    const aheadEnd = next ? next.routeDistance : frontier >= totalDistance ? totalDistance : frontier;
    if (aheadEnd - current.routeDistance > gapThreshold) {
      inGap = true;
      gapStart = current.routeDistance;
      gapEnd = aheadEnd;
    }
  }

  const layers: ViewLayer[] = [];
  let nextFadeStart = totalDistance;
  let handled = false;

  if (prev) {
    const sw = switchPoint(prev, current);
    const fade = fadeLength(prev, current, advanceSpeed);
    if (distance - sw < fade / 2 && distance >= sw) {
      const alpha = smoothstep((distance - (sw - fade / 2)) / fade);
      layers.push(layerFor(stops, displayed - 1, distance, 1), layerFor(stops, displayed, distance, alpha));
      handled = true;
    }
  }
  if (next) {
    const sw = switchPoint(current, next);
    const fade = fadeLength(current, next, advanceSpeed);
    nextFadeStart = sw - fade / 2;
    if (!handled && distance >= nextFadeStart) {
      const alpha = smoothstep((distance - nextFadeStart) / fade);
      layers.push(layerFor(stops, displayed, distance, 1), layerFor(stops, displayed + 1, distance, alpha));
      handled = true;
    }
  }
  if (!handled && !(inGap && upper === 0)) layers.push(layerFor(stops, displayed, distance, 1));

  return { displayedIndex: displayed, layers, inGap, gapStart, gapEnd, nextStop: next, nextFadeStart };
}
