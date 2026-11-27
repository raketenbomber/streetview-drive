import { APP_CONFIG } from '../../config/appConfig';
import type { LatLng } from '../../types/geo';
import type { MapEngine, MapMode, VehicleState } from '../../types/map';
import type { RouteData } from '../../types/route';
import type { CoverageGap } from '../../types/streetview';
import { Emitter } from '../../utils/async';
import { DARK_MAP_STYLE } from './darkMapStyle';
import { createMarkerElement, getHtmlMarkerClass, type HtmlMarker } from './htmlMarker';

const COLORS = {
  remaining: '#3d8bff',
  casing: '#0a1a33',
  traveled: '#8a94a6',
  gap: '#ffb547',
};
const REBUILD_JUMP_METERS = 250;

/**
 * Map Engine für Google Maps: Route, Haltepunkte, Fahrzeugposition sowie
 * gefahrene (grau) und verbleibende (blau) Strecke. Eine einzige Karteninstanz
 * wird für Planung und Fahrt wiederverwendet (spart "Dynamic Maps"-Ladevorgänge).
 */
export class GoogleMapEngine implements MapEngine {
  readonly kind = 'google' as const;
  private readonly map: google.maps.Map;
  private route: RouteData | null = null;
  private mode: MapMode = 'planner';
  private lines: google.maps.Polyline[] = [];
  private gapLines: google.maps.Polyline[] = [];
  private markers: HtmlMarker[] = [];
  private traveledLine: google.maps.Polyline | null = null;
  private traveledPath: google.maps.MVCArray<google.maps.LatLng> | null = null;
  private traveledIndex = -1;
  private lastTraveledDistance = 0;
  private vehicle: HtmlMarker | null = null;
  private lastVehicle: VehicleState | null = null;
  private lastVehicleUpdate = 0;
  private lastTraveledUpdate = 0;
  private following = true;
  private followTimer: number | null = null;
  private readonly followChanges = new Emitter<boolean>();
  private readonly listeners: google.maps.MapsEventListener[] = [];

  constructor(
    container: HTMLElement,
    private readonly libraries: { maps: google.maps.MapsLibrary; core: google.maps.CoreLibrary },
    options: { mapId: string | null },
  ) {
    this.map = new libraries.maps.Map(container, {
      center: { lat: 51.2562, lng: 7.1508 },
      zoom: 7,
      disableDefaultUI: true,
      zoomControl: false,
      gestureHandling: 'greedy',
      clickableIcons: false,
      keyboardShortcuts: false,
      backgroundColor: '#0d1117',
      ...(options.mapId
        ? { mapId: options.mapId, colorScheme: 'DARK' }
        : { styles: DARK_MAP_STYLE }),
    });
    this.listeners.push(this.map.addListener('dragstart', () => this.onUserPan()));
  }

  setRoute(route: RouteData | null): void {
    this.clearRoute();
    this.route = route;
    if (!route) return;

    const { maps, core } = this.libraries;
    const path = [...route.track.points];
    this.lines.push(
      new maps.Polyline({ map: this.map, path, strokeColor: COLORS.casing, strokeOpacity: 0.9, strokeWeight: 9, zIndex: 1 }),
      new maps.Polyline({ map: this.map, path, strokeColor: COLORS.remaining, strokeOpacity: 1, strokeWeight: 5, zIndex: 2 }),
    );
    this.traveledPath = new core.MVCArray<google.maps.LatLng>();
    this.traveledLine = new maps.Polyline({
      map: this.map,
      path: this.traveledPath,
      strokeColor: COLORS.traveled,
      strokeOpacity: 1,
      strokeWeight: 5.5,
      zIndex: 3,
    });
    this.traveledIndex = -1;

    const Marker = getHtmlMarkerClass();
    let viaNumber = 0;
    for (const waypoint of route.waypoints) {
      const label = waypoint.kind === 'start' ? 'A' : waypoint.kind === 'end' ? 'B' : String(++viaNumber);
      const marker = new Marker(waypoint.location, createMarkerElement(waypoint.kind, label), waypoint.kind === 'via' ? 5 : 6);
      marker.element.title = waypoint.name;
      marker.setMap(this.map);
      this.markers.push(marker);
    }
    this.vehicle = new Marker(route.track.points[0]!, createMarkerElement('vehicle'), 10);
    this.vehicle.element.style.display = 'none';
    this.vehicle.setMap(this.map);
    this.fitRoute();
  }

  setCoverageGaps(gaps: CoverageGap[]): void {
    this.gapLines.forEach((line) => line.setMap(null));
    this.gapLines = [];
    if (!this.route) return;
    const dash: google.maps.IconSequence = {
      icon: { path: 'M 0,-1 0,1', strokeOpacity: 1, strokeColor: COLORS.gap, scale: 3 },
      offset: '0',
      repeat: '12px',
    };
    for (const gap of gaps) {
      this.gapLines.push(
        new this.libraries.maps.Polyline({
          map: this.map,
          path: this.route.track.slice(gap.startDistance, gap.endDistance),
          strokeOpacity: 0,
          icons: [dash],
          zIndex: 4,
        }),
      );
    }
  }

  setMode(mode: MapMode): void {
    if (this.mode === mode) return;
    const previous = this.mode;
    this.mode = mode;
    // Container ändert per CSS-Transition die Größe – danach neu ausrichten
    window.setTimeout(() => {
      if (this.mode !== mode) return;
      if (mode === 'planner') {
        if (this.vehicle) this.vehicle.element.style.display = 'none';
        this.fitRoute();
      } else {
        if (previous === 'planner') this.map.setZoom(APP_CONFIG.map.driveZoom);
        this.setFollow(true);
      }
    }, 380);
  }

  fitRoute(): void {
    if (!this.route) return;
    const { north, south, east, west } = this.route.bounds;
    const wide = window.innerWidth >= 900;
    const padding =
      this.mode === 'planner'
        ? wide
          ? { top: 60, right: 60, bottom: 60, left: 480 }
          : { top: 40, right: 30, bottom: Math.round(window.innerHeight * 0.55), left: 30 }
        : { top: 20, right: 20, bottom: 20, left: 20 };
    this.map.fitBounds({ north, south, east, west }, padding);
  }

  updateVehicle(vehicle: VehicleState | null): void {
    if (!vehicle || !this.vehicle || !this.route) {
      if (this.vehicle) this.vehicle.element.style.display = 'none';
      this.lastVehicle = null;
      return;
    }
    const now = performance.now();
    this.lastVehicle = vehicle;
    if (now - this.lastVehicleUpdate >= APP_CONFIG.map.vehicleUpdateIntervalMs) {
      this.lastVehicleUpdate = now;
      this.vehicle.element.style.display = '';
      this.vehicle.setPosition(vehicle.position);
      this.vehicle.setRotation(vehicle.heading);
      if (this.following && this.mode !== 'planner') this.map.moveCamera({ center: vehicle.position });
    }
    const jumped = Math.abs(vehicle.distance - this.lastTraveledDistance) > REBUILD_JUMP_METERS;
    if (jumped || now - this.lastTraveledUpdate >= APP_CONFIG.map.traveledPathUpdateIntervalMs) {
      this.lastTraveledUpdate = now;
      this.updateTraveled(vehicle, jumped);
    }
  }

  focus(position: LatLng, zoom?: number): void {
    this.map.panTo(position);
    if (zoom !== undefined) this.map.setZoom(zoom);
  }

  setFollow(follow: boolean): void {
    if (this.followTimer) window.clearTimeout(this.followTimer);
    this.followTimer = null;
    if (this.following !== follow) {
      this.following = follow;
      this.followChanges.emit(follow);
    }
    if (follow && this.lastVehicle && this.mode !== 'planner') this.map.panTo(this.lastVehicle.position);
  }

  isFollowing(): boolean {
    return this.following;
  }

  onFollowChange(listener: (following: boolean) => void): () => void {
    return this.followChanges.on(listener);
  }

  destroy(): void {
    this.clearRoute();
    this.listeners.forEach((l) => l.remove());
    if (this.followTimer) window.clearTimeout(this.followTimer);
    this.followChanges.clear();
  }

  private updateTraveled(vehicle: VehicleState, jumped: boolean): void {
    const path = this.traveledPath;
    const route = this.route;
    if (!path || !route) return;
    const { LatLng } = this.libraries.core;
    const points = route.track.points;
    const index = route.track.segmentIndexAt(vehicle.distance);

    if (jumped || index < this.traveledIndex || this.traveledIndex < 0) {
      path.clear();
      for (let i = 0; i <= index; i++) path.push(new LatLng(points[i]!.lat, points[i]!.lng));
    } else {
      if (path.getLength() > 0) path.pop();
      for (let i = this.traveledIndex + 1; i <= index; i++) path.push(new LatLng(points[i]!.lat, points[i]!.lng));
    }
    path.push(new LatLng(vehicle.position.lat, vehicle.position.lng));
    this.traveledIndex = index;
    this.lastTraveledDistance = vehicle.distance;
  }

  private onUserPan(): void {
    if (this.mode === 'planner') return;
    this.setFollow(false);
    this.followTimer = window.setTimeout(() => this.setFollow(true), APP_CONFIG.map.followResumeDelayMs);
  }

  private clearRoute(): void {
    [...this.lines, ...this.gapLines].forEach((line) => line.setMap(null));
    this.lines = [];
    this.gapLines = [];
    this.traveledLine?.setMap(null);
    this.traveledLine = null;
    this.traveledPath = null;
    this.markers.forEach((marker) => marker.setMap(null));
    this.markers = [];
    this.vehicle?.setMap(null);
    this.vehicle = null;
  }
}
