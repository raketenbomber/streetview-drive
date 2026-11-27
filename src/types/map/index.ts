import type { LatLng } from '../geo';
import type { RouteData } from '../route';
import type { CoverageGap } from '../streetview';

export type MapMode = 'planner' | 'drive' | 'drive-expanded';

export interface VehicleState {
  position: LatLng;
  heading: number;
  distance: number;
}

/** Map Engine – kapselt die Kartendarstellung (Google Maps oder Demo-Canvas). */
export interface MapEngine {
  readonly kind: 'google' | 'maplibre' | 'demo';
  setRoute(route: RouteData | null): void;
  setCoverageGaps(gaps: CoverageGap[]): void;
  setMode(mode: MapMode): void;
  fitRoute(): void;
  updateVehicle(vehicle: VehicleState | null): void;
  focus(position: LatLng, zoom?: number): void;
  setFollow(follow: boolean): void;
  isFollowing(): boolean;
  onFollowChange(listener: (following: boolean) => void): () => void;
  destroy(): void;
}
