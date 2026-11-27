import type { LatLng } from '../../types/geo';
import type { MapEngine, MapMode, VehicleState } from '../../types/map';
import type { RouteData } from '../../types/route';
import type { CoverageGap } from '../../types/streetview';
import { Emitter } from '../../utils/async';
import { toRadians } from '../../utils/distance';

const DRIVE_VIEW_METERS = 1600;

/** Einfache Canvas-Karte für den Demo-Modus (gleiche Schnittstelle wie die Google-Karte). */
export class DemoMapEngine implements MapEngine {
  readonly kind = 'demo' as const;
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private route: RouteData | null = null;
  private gaps: CoverageGap[] = [];
  private mode: MapMode = 'planner';
  private vehicle: VehicleState | null = null;
  private following = true;
  private frame: number | null = null;
  private readonly followChanges = new Emitter<boolean>();
  private readonly observer: ResizeObserver;

  constructor(private readonly container: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;background:#121821;';
    container.append(this.canvas);
    const context = this.canvas.getContext('2d');
    if (!context) throw new Error('Canvas wird nicht unterstützt.');
    this.context = context;
    this.observer = new ResizeObserver(() => this.requestDraw());
    this.observer.observe(container);
  }

  setRoute(route: RouteData | null): void {
    this.route = route;
    this.vehicle = null;
    this.requestDraw();
  }

  setCoverageGaps(gaps: CoverageGap[]): void {
    this.gaps = gaps;
    this.requestDraw();
  }

  setMode(mode: MapMode): void {
    this.mode = mode;
    if (mode === 'planner') this.vehicle = null;
    this.requestDraw();
  }

  fitRoute(): void {
    this.requestDraw();
  }

  updateVehicle(vehicle: VehicleState | null): void {
    this.vehicle = vehicle;
    this.requestDraw();
  }

  focus(): void {
    this.requestDraw();
  }

  setFollow(follow: boolean): void {
    if (this.following === follow) return;
    this.following = follow;
    this.followChanges.emit(follow);
  }

  isFollowing(): boolean {
    return this.following;
  }

  onFollowChange(listener: (following: boolean) => void): () => void {
    return this.followChanges.on(listener);
  }

  destroy(): void {
    this.observer.disconnect();
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.canvas.remove();
  }

  private requestDraw(): void {
    if (this.frame !== null) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      this.draw();
    });
  }

  private draw(): void {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(this.container.clientWidth * ratio));
    const height = Math.max(1, Math.round(this.container.clientHeight * ratio));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const ctx = this.context;
    ctx.fillStyle = '#121821';
    ctx.fillRect(0, 0, width, height);
    this.drawGrid(width, height, ratio);
    const route = this.route;
    if (!route) return;

    const project = this.createProjection(route, width, height, ratio);
    const points = route.track.points;
    const line = (path: readonly LatLng[], color: string, lineWidth: number, dash: number[] = []) => {
      ctx.beginPath();
      path.forEach((p, i) => {
        const [x, y] = project(p);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.setLineDash(dash.map((d) => d * ratio));
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth * ratio;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.setLineDash([]);
    };
    line(points, '#0a1a33', 9);
    line(points, '#3d8bff', 5);
    if (this.vehicle) line(route.track.slice(0, this.vehicle.distance), '#8a94a6', 5.5);
    for (const gap of this.gaps) line(route.track.slice(gap.startDistance, gap.endDistance), '#ffb547', 4, [4, 6]);

    let via = 0;
    for (const waypoint of route.waypoints) {
      const [x, y] = project(waypoint.location);
      const label = waypoint.kind === 'start' ? 'A' : waypoint.kind === 'end' ? 'B' : String(++via);
      ctx.fillStyle = waypoint.kind === 'via' ? '#1c2533' : waypoint.kind === 'start' ? '#2bd99f' : '#ff5d6c';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 * ratio;
      ctx.beginPath();
      ctx.arc(x, y, 11 * ratio, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${11 * ratio}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x, y + 0.5);
    }

    if (this.vehicle) {
      const [x, y] = project(this.vehicle.position);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(toRadians(this.vehicle.heading));
      ctx.fillStyle = 'rgba(61,139,255,0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, 16 * ratio, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#3d8bff';
      ctx.lineWidth = 2.5 * ratio;
      ctx.beginPath();
      ctx.moveTo(0, -12 * ratio);
      ctx.lineTo(9 * ratio, 11 * ratio);
      ctx.lineTo(0, 6 * ratio);
      ctx.lineTo(-9 * ratio, 11 * ratio);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawGrid(width: number, height: number, ratio: number): void {
    const ctx = this.context;
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1;
    const step = 48 * ratio;
    for (let x = 0; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }

  /** Equirektangulare Projektion: Übersicht (ganze Route) oder Ausschnitt um das Fahrzeug. */
  private createProjection(route: RouteData, width: number, height: number, ratio: number) {
    const { north, south, east, west } = route.bounds;
    const cosLat = Math.cos(toRadians((north + south) / 2));
    let centerLat = (north + south) / 2;
    let centerLng = (east + west) / 2;
    let spanLat = Math.max(north - south, 0.001);
    let spanLng = Math.max((east - west) * cosLat, 0.001);
    let padding = 40 * ratio;
    let leftInset = 0;

    if (this.mode !== 'planner' && this.vehicle && this.following) {
      centerLat = this.vehicle.position.lat;
      centerLng = this.vehicle.position.lng;
      spanLat = spanLng = DRIVE_VIEW_METERS / 111_320;
      padding = 0;
    } else if (this.mode === 'planner' && width > 900 * ratio) {
      leftInset = 440 * ratio;
    } else if (this.mode === 'planner') {
      // Mobile: Planer liegt unten über der Karte
      height = height * 0.45;
    }
    const usableWidth = width - leftInset - padding * 2;
    const usableHeight = height - padding * 2;
    const scale = Math.min(usableWidth / spanLng, usableHeight / spanLat);
    const cx = leftInset + padding + usableWidth / 2;
    const cy = padding + usableHeight / 2;
    return (p: LatLng): [number, number] => [cx + (p.lng - centerLng) * cosLat * scale, cy - (p.lat - centerLat) * scale];
  }
}
