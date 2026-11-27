import type { Feature, LineString, MultiLineString } from 'geojson';
import { Map as MapLibreMap, Marker, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// Worker explizit als Asset einbinden – funktioniert so im Dev-Server (Vite-Prebundling) und im Build
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { APP_CONFIG } from '../../config/appConfig';
import type { LatLng } from '../../types/geo';
import type { MapEngine, MapMode, VehicleState } from '../../types/map';
import type { RouteData } from '../../types/route';
import type { CoverageGap } from '../../types/streetview';
import { Emitter } from '../../utils/async';
import { createMarkerElement } from './htmlMarker';

const COLORS = {
  remaining: '#3d8bff',
  casing: '#0a1a33',
  traveled: '#8a94a6',
  gap: '#ffb547',
  coverage: '#35c56f',
};
const DEFAULT_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark';
const REBUILD_JUMP_METERS = 250;

setWorkerUrl(workerUrl);

type LineFeature = Feature<LineString | MultiLineString>;

const toLngLat = (p: LatLng): [number, number] => [p.lng, p.lat];
const emptyLine = (): LineFeature => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } });

/**
 * Map Engine auf Basis von MapLibre GL mit OpenStreetMap-Vektorkacheln (OpenFreeMap, ohne Key).
 * Zeigt zusätzlich die Mapillary-Abdeckung (Sequenzlinien) als Orientierung, wo Bilder existieren.
 */
export class MapLibreMapEngine implements MapEngine {
  readonly kind = 'maplibre' as const;
  private readonly map: MapLibreMap;
  private loaded = false;
  private route: RouteData | null = null;
  private gaps: CoverageGap[] = [];
  private mode: MapMode = 'planner';
  private markers: Marker[] = [];
  private vehicle: Marker | null = null;
  private lastVehicle: VehicleState | null = null;
  private lastVehicleUpdate = 0;
  private lastTraveledUpdate = 0;
  private lastTraveledDistance = 0;
  private following = true;
  private followTimer: number | null = null;
  private readonly followChanges = new Emitter<boolean>();
  private readonly resizeObserver: ResizeObserver;
  private readonly element: HTMLDivElement;

  constructor(
    container: HTMLElement,
    options: { styleUrl: string | null; mapillaryToken: string | null },
  ) {
    // Eigenes Element: MapLibre setzt `position: relative` auf den Container – inline gewinnt.
    this.element = document.createElement('div');
    this.element.style.cssText = 'position:absolute;inset:0;';
    container.append(this.element);
    this.map = new MapLibreMap({
      container: this.element,
      style: options.styleUrl ?? DEFAULT_STYLE_URL,
      center: [7.1508, 51.2562],
      zoom: 6,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
      keyboard: false,
    });
    this.map.touchZoomRotate.disableRotation();
    this.map.on('load', () => {
      this.loaded = true;
      // Quellenangabe eingeklappt starten (sonst verdeckt sie die kleine Fahrkarte)
      const attribution = this.element.querySelector('.maplibregl-ctrl-attrib');
      attribution?.classList.remove('maplibregl-compact-show');
      attribution?.removeAttribute('open');
      this.addLayers(options.mapillaryToken);
      this.syncRoute();
    });
    this.map.on('dragstart', () => this.onUserPan());
    this.map.on('error', (event: { error?: { message?: string }; sourceId?: string }) => {
      // Fehlende Abdeckungs-Kacheln sind unkritisch – nicht die Konsole fluten
      if (event.sourceId === 'mapillary') return;
      console.warn('Karte:', event.error?.message ?? event.error);
    });
    this.resizeObserver = new ResizeObserver(() => this.map.resize());
    this.resizeObserver.observe(container);
  }

  setRoute(route: RouteData | null): void {
    this.route = route;
    this.gaps = [];
    this.markers.forEach((marker) => marker.remove());
    this.markers = [];
    this.vehicle?.remove();
    this.vehicle = null;
    this.lastVehicle = null;
    if (route) {
      let viaNumber = 0;
      for (const waypoint of route.waypoints) {
        const label = waypoint.kind === 'start' ? 'A' : waypoint.kind === 'end' ? 'B' : String(++viaNumber);
        const element = createMarkerElement(waypoint.kind, label);
        element.title = waypoint.name;
        this.markers.push(new Marker({ element }).setLngLat(toLngLat(waypoint.location)).addTo(this.map));
      }
      const element = createMarkerElement('vehicle');
      element.style.display = 'none';
      this.vehicle = new Marker({ element, rotationAlignment: 'map' }).setLngLat(toLngLat(route.track.points[0]!)).addTo(this.map);
    }
    this.syncRoute();
    this.fitRoute();
  }

  setCoverageGaps(gaps: CoverageGap[]): void {
    this.gaps = gaps;
    this.syncGaps();
  }

  setMode(mode: MapMode): void {
    if (this.mode === mode) return;
    const previous = this.mode;
    this.mode = mode;
    window.setTimeout(() => {
      if (this.mode !== mode) return;
      this.map.resize();
      if (mode === 'planner') {
        if (this.vehicle) this.vehicle.getElement().style.display = 'none';
        this.fitRoute();
      } else {
        if (previous === 'planner') this.map.jumpTo({ zoom: APP_CONFIG.map.driveZoom });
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
    try {
      this.map.fitBounds(
        [
          [west, south],
          [east, north],
        ],
        { padding, duration: 0, maxZoom: 16 },
      );
    } catch {
      // Container (noch) zu klein für das Padding – beim nächsten Resize erneut
    }
  }

  updateVehicle(vehicle: VehicleState | null): void {
    if (!vehicle || !this.vehicle || !this.route) {
      if (this.vehicle) this.vehicle.getElement().style.display = 'none';
      this.lastVehicle = null;
      return;
    }
    const now = performance.now();
    this.lastVehicle = vehicle;
    if (now - this.lastVehicleUpdate >= APP_CONFIG.map.vehicleUpdateIntervalMs) {
      this.lastVehicleUpdate = now;
      this.vehicle.getElement().style.display = '';
      this.vehicle.setLngLat(toLngLat(vehicle.position));
      this.vehicle.setRotation(vehicle.heading);
      if (this.following && this.mode !== 'planner') this.map.jumpTo({ center: toLngLat(vehicle.position) });
    }
    const jumped = Math.abs(vehicle.distance - this.lastTraveledDistance) > REBUILD_JUMP_METERS;
    if (jumped || now - this.lastTraveledUpdate >= APP_CONFIG.map.traveledPathUpdateIntervalMs) {
      this.lastTraveledUpdate = now;
      this.lastTraveledDistance = vehicle.distance;
      this.syncTraveled(vehicle);
    }
  }

  focus(position: LatLng, zoom?: number): void {
    this.map.easeTo({ center: toLngLat(position), ...(zoom !== undefined ? { zoom } : {}), duration: 400 });
  }

  setFollow(follow: boolean): void {
    if (this.followTimer) window.clearTimeout(this.followTimer);
    this.followTimer = null;
    if (this.following !== follow) {
      this.following = follow;
      this.followChanges.emit(follow);
    }
    if (follow && this.lastVehicle && this.mode !== 'planner') this.map.easeTo({ center: toLngLat(this.lastVehicle.position), duration: 300 });
  }

  isFollowing(): boolean {
    return this.following;
  }

  onFollowChange(listener: (following: boolean) => void): () => void {
    return this.followChanges.on(listener);
  }

  destroy(): void {
    this.resizeObserver.disconnect();
    if (this.followTimer) window.clearTimeout(this.followTimer);
    this.followChanges.clear();
    this.map.remove();
    this.element.remove();
  }

  // ── Layer ──

  private addLayers(mapillaryToken: string | null): void {
    const map = this.map;
    if (mapillaryToken) {
      map.addSource('mapillary', {
        type: 'vector',
        tiles: [`https://tiles.mapillary.com/maps/vtp/mly1_public/2/{z}/{x}/{y}?access_token=${encodeURIComponent(mapillaryToken)}`],
        minzoom: 6,
        maxzoom: 14,
        attribution: '© Mapillary',
      });
      map.addLayer({
        id: 'mapillary-sequences',
        type: 'line',
        source: 'mapillary',
        'source-layer': 'sequence',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': COLORS.coverage,
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0.25, 14, 0.45],
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.6, 16, 2.5],
        },
      });
    }
    for (const id of ['route', 'traveled', 'gaps']) map.addSource(id, { type: 'geojson', data: emptyLine() });
    const lineLayout = { 'line-cap': 'round', 'line-join': 'round' } as const;
    map.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: lineLayout, paint: { 'line-color': COLORS.casing, 'line-width': 9, 'line-opacity': 0.9 } });
    map.addLayer({ id: 'route-line', type: 'line', source: 'route', layout: lineLayout, paint: { 'line-color': COLORS.remaining, 'line-width': 5 } });
    map.addLayer({ id: 'route-traveled', type: 'line', source: 'traveled', layout: lineLayout, paint: { 'line-color': COLORS.traveled, 'line-width': 5.5 } });
    map.addLayer({
      id: 'route-gaps',
      type: 'line',
      source: 'gaps',
      layout: { 'line-cap': 'butt' },
      paint: { 'line-color': COLORS.gap, 'line-width': 4, 'line-dasharray': [1.2, 1.4] },
    });
  }

  private source(id: string): GeoJSONSource | undefined {
    return this.loaded ? (this.map.getSource(id) as GeoJSONSource | undefined) : undefined;
  }

  private syncRoute(): void {
    const coordinates = this.route ? this.route.track.points.map(toLngLat) : [];
    this.source('route')?.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } });
    this.source('traveled')?.setData(emptyLine());
    this.syncGaps();
  }

  private syncGaps(): void {
    const route = this.route;
    const lines = route ? this.gaps.map((gap) => route.track.slice(gap.startDistance, gap.endDistance).map(toLngLat)) : [];
    this.source('gaps')?.setData({ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: lines } });
  }

  private syncTraveled(vehicle: VehicleState): void {
    const route = this.route;
    const source = this.source('traveled');
    if (!route || !source) return;
    const index = route.track.segmentIndexAt(vehicle.distance);
    const coordinates = route.track.points.slice(0, index + 1).map(toLngLat);
    coordinates.push(toLngLat(vehicle.position));
    source.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } });
  }

  private onUserPan(): void {
    if (this.mode === 'planner') return;
    this.setFollow(false);
    this.followTimer = window.setTimeout(() => this.setFollow(true), APP_CONFIG.map.followResumeDelayMs);
  }
}
