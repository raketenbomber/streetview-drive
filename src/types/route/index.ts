import type { GeoBounds, LatLng } from '../geo';
import type { RouteTrack } from '../../services/route/RouteTrack';

/** Ein Eingabefeld der Routenplanung (Start, Zwischenziel oder Ziel – abhängig von der Position). */
export interface RouteStopInput {
  id: string;
  /** Freitext, z. B. "Wuppertal" oder "51.25,7.15". */
  label: string;
  /** Gesetzt, wenn ein Ortsvorschlag ausgewählt wurde – präziser als Freitext. */
  placeId?: string;
  /** Gesetzt bei Koordinaten-Eingaben bzw. Importen. */
  location?: LatLng;
}

export interface RouteRequest {
  stops: RouteStopInput[];
}

export type RouteSource = 'routes-api' | 'directions' | 'osrm' | 'gpx' | 'demo';

export type WaypointKind = 'start' | 'via' | 'end';

/** Ein Haltepunkt der berechneten Route mit Position entlang der Strecke. */
export interface RouteWaypoint {
  name: string;
  kind: WaypointKind;
  location: LatLng;
  /** Entfernung ab Start entlang der Route in Metern. */
  distance: number;
}

export type RoadClass = 'urban' | 'rural' | 'highway' | 'unknown';

/** Abschnitt mit bekannter (bzw. abgeleiteter) Durchschnittsgeschwindigkeit. */
export interface RouteSpeedSegment {
  startDistance: number;
  endDistance: number;
  /** Zielgeschwindigkeit für die "realistische Fahrt" in km/h. */
  speedKmh: number;
  roadClass: RoadClass;
}

export interface RouteData {
  id: string;
  source: RouteSource;
  title: string;
  track: RouteTrack;
  /** Gesamtlänge entlang der Geometrie in Metern. */
  totalDistance: number;
  /** Geschätzte Fahrzeit laut Routing-Dienst in Sekunden (ohne Verkehr). */
  estimatedDuration: number | null;
  waypoints: RouteWaypoint[];
  speedSegments: RouteSpeedSegment[];
  bounds: GeoBounds;
  warnings: string[];
}
