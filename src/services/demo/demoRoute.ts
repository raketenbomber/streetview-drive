import type { LatLng } from '../../types/geo';
import type { RouteData, RouteStopInput } from '../../types/route';
import { sleep } from '../../utils/async';
import { destinationPoint } from '../../utils/geometry';
import { buildRouteData, type ProviderLeg } from '../route/routeBuilder';
import type { RouteService } from '../route/RouteService';
import { validateStops } from '../route/RouteService';

/** Gemeinsamer Zustand der Demo-Simulation (aktuelle Route für die Panorama-Simulation). */
export const demoWorld: { route: RouteData | null } = { route: null };

/** Anteil der Strecke ohne simulierte Street-View-Abdeckung (zum Testen der Lückenbehandlung). */
export const DEMO_GAP = { start: 0.6, end: 0.65 };

interface Section {
  length: number;
  /** Kursänderung pro Meter (Funktion der Position im Abschnitt) */
  turn: (meter: number) => number;
  speedKmh: number;
  seconds: number;
}

/** Erzeugt eine abwechslungsreiche Strecke: Stadt mit Abbiegen, kurvige Landstraße, Autobahn. */
function generateDemoPath(): { points: LatLng[]; legs: ProviderLeg[] } {
  const sections: Section[] = [
    { length: 600, turn: () => 0, speedKmh: 40, seconds: 60 },
    { length: 60, turn: () => 1.5, speedKmh: 25, seconds: 10 },
    { length: 700, turn: () => 0, speedKmh: 45, seconds: 62 },
    { length: 60, turn: () => -1.5, speedKmh: 25, seconds: 10 },
    { length: 2600, turn: (m) => Math.sin(m / 260) * 0.35, speedKmh: 85, seconds: 115 },
    { length: 400, turn: () => 0.12, speedKmh: 70, seconds: 22 },
    { length: 5200, turn: (m) => Math.sin(m / 900) * 0.06, speedKmh: 125, seconds: 155 },
    { length: 500, turn: () => -0.15, speedKmh: 60, seconds: 30 },
    { length: 900, turn: () => 0, speedKmh: 45, seconds: 75 },
  ];
  let position: LatLng = { lat: 51.2562, lng: 7.1508 };
  let heading = 245;
  const step = 10;
  const points: LatLng[] = [position];
  const steps: ProviderLeg['steps'] = [];
  for (const section of sections) {
    for (let meter = 0; meter < section.length; meter += step) {
      heading += section.turn(meter) * step;
      position = destinationPoint(position, heading, step);
      points.push(position);
    }
    steps.push({ distanceMeters: section.length, durationSeconds: section.seconds });
  }
  // Drei Abschnitte → zwei Zwischenziele
  const legs: ProviderLeg[] = [
    { distanceMeters: 0, durationSeconds: 0, endLocation: null, steps: steps.slice(0, 4) },
    { distanceMeters: 0, durationSeconds: 0, endLocation: null, steps: steps.slice(4, 6) },
    { distanceMeters: 0, durationSeconds: 0, endLocation: null, steps: steps.slice(6) },
  ];
  for (const leg of legs) {
    leg.distanceMeters = leg.steps.reduce((sum, s) => sum + s.distanceMeters, 0);
    leg.durationSeconds = leg.steps.reduce((sum, s) => sum + (s.durationSeconds ?? 0), 0);
  }
  return { points, legs };
}

export class DemoRouteService implements RouteService {
  async computeRoute(stops: readonly RouteStopInput[], signal?: AbortSignal): Promise<RouteData> {
    const valid = validateStops(stops);
    await sleep(450, signal);
    const { points, legs } = generateDemoPath();
    const names = valid.map((s) => s.label);
    const vias = names.slice(1, -1);
    // Die Demo-Strecke hat zwei feste Zwischenpunkte – eingegebene Zwischenziele werden dorthin übernommen
    const stopNames = [names[0] ?? 'Start', vias[0] ?? 'Landstraße', vias[1] ?? 'Autobahn', names[names.length - 1] ?? 'Ziel'];
    const route = buildRouteData(
      { source: 'demo', points, legs, durationSeconds: legs.reduce((s, l) => s + (l.durationSeconds ?? 0), 0), warnings: [] },
      stopNames,
    );
    route.warnings.push('Demo-Modus: simulierte Strecke und Panoramen – keine Google-Daten.');
    demoWorld.route = route;
    return route;
  }
}
