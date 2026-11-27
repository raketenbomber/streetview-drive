import type { RoadClass } from '../../types/route';
import { clamp } from '../../utils/interpolation';

export interface RoadEstimate {
  roadClass: RoadClass;
  speedKmh: number;
}

const MOTORWAY_PATTERN = /\b(A\s?\d{1,3}|Autobahn|motorway|E\s?\d{1,3})\b/i;

/**
 * Leitet aus Länge und (verkehrsunabhängiger) Fahrzeit eines Routenschritts den Straßentyp ab.
 * Die Routes API liefert keinen Straßentyp – die Durchschnittsgeschwindigkeit ist aber ein
 * zuverlässiger Indikator. Straßennummern (A 46 …) in der Anweisung stützen die Einordnung.
 */
export function classifyRoad(distanceMeters: number, durationSeconds: number | null, instruction?: string): RoadEstimate {
  if (!durationSeconds || durationSeconds <= 0 || distanceMeters < 1) {
    return { roadClass: 'unknown', speedKmh: 50 };
  }
  const averageKmh = (distanceMeters / durationSeconds) * 3.6;
  const mentionsMotorway = instruction ? MOTORWAY_PATTERN.test(instruction) : false;

  if (averageKmh >= 85 || (mentionsMotorway && averageKmh >= 55)) {
    return { roadClass: 'highway', speedKmh: clamp(averageKmh * 1.05, 100, 130) };
  }
  if (averageKmh >= 48) {
    return { roadClass: 'rural', speedKmh: clamp(averageKmh * 1.1, 70, 100) };
  }
  return { roadClass: 'urban', speedKmh: clamp(averageKmh * 1.3, 30, 50) };
}
