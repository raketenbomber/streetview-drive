import type {
  PanoramaLayerRequest,
  PanoramaLoadState,
  PanoramaPreloadRequest,
  PanoramaRenderer,
  RendererInteractionHandlers,
  StageVeil,
} from '../../types/streetview';
import { clamp, normalizeAngle, shortestAngleDelta } from '../../utils/interpolation';

interface DemoPano {
  state: PanoramaLoadState;
  seed: number;
}

const COMPASS = [
  { azimuth: 0, label: 'N' },
  { azimuth: 90, label: 'O' },
  { azimuth: 180, label: 'S' },
  { azimuth: 270, label: 'W' },
];

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Canvas-Renderer für den Demo-Modus: zeichnet eine stilisierte 360°-Szene, deren Inhalt
 * an Weltrichtungen gebunden ist – so werden Kameradrehung, Zoom und Überblendung sichtbar.
 */
export class DemoRenderer implements PanoramaRenderer {
  readonly kind = 'demo' as const;
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly panos = new Map<string, DemoPano>();
  private handlers: RendererInteractionHandlers | null = null;
  private lastLayers: PanoramaLayerRequest[] = [];
  private drag: { x: number; y: number; heading: number; pitch: number } | null = null;
  private readonly cleanup: Array<() => void> = [];

  constructor(private readonly container: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'sv-layer';
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab;';
    container.append(this.canvas);
    const context = this.canvas.getContext('2d');
    if (!context) throw new Error('Canvas wird nicht unterstützt.');
    this.context = context;
    this.bindInteraction();
  }

  setInteractionHandlers(handlers: RendererInteractionHandlers | null): void {
    this.handlers = handlers;
  }

  getLoadState(panoId: string): PanoramaLoadState {
    return this.panos.get(panoId)?.state ?? 'unknown';
  }

  preload(items: PanoramaPreloadRequest[]): void {
    for (const item of items) this.ensure(item.panoId);
  }

  render(layers: PanoramaLayerRequest[], veil: StageVeil): void {
    this.container.dataset.veil = veil;
    for (const layer of layers) this.ensure(layer.panoId);
    const ready = layers.filter((l) => this.panos.get(l.panoId)?.state === 'ready');
    if (ready.length === 0 && this.lastLayers.length > 0 && layers.length > 0) return;
    this.lastLayers = ready;
    this.draw(ready);
  }

  clear(): void {
    this.lastLayers = [];
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.container.dataset.veil = 'none';
  }

  destroy(): void {
    this.cleanup.forEach((fn) => fn());
    this.canvas.remove();
  }

  private ensure(panoId: string): void {
    if (this.panos.has(panoId)) return;
    const pano: DemoPano = { state: 'loading', seed: hash(panoId) };
    this.panos.set(panoId, pano);
    window.setTimeout(() => (pano.state = 'ready'), 90 + (pano.seed % 160));
    if (this.panos.size > 400) {
      const oldest = this.panos.keys().next().value;
      if (oldest !== undefined) this.panos.delete(oldest);
    }
  }

  private resize(): { width: number; height: number } {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(this.container.clientWidth * ratio));
    const height = Math.max(1, Math.round(this.container.clientHeight * ratio));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    return { width, height };
  }

  private draw(layers: PanoramaLayerRequest[]): void {
    const { width, height } = this.resize();
    const ctx = this.context;
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#05070b';
    ctx.fillRect(0, 0, width, height);
    layers.forEach((layer, index) => {
      ctx.globalAlpha = index === 0 ? 1 : layer.opacity;
      this.drawScene(layer, width, height);
    });
    ctx.globalAlpha = 1;
  }

  private drawScene(layer: PanoramaLayerRequest, width: number, height: number): void {
    const ctx = this.context;
    const seed = this.panos.get(layer.panoId)?.seed ?? 0;
    const fov = clamp(180 / 2 ** layer.zoom, 15, 150);
    const pixelsPerDegree = width / fov;
    const horizon = height / 2 + layer.pitch * pixelsPerDegree;
    const xFor = (azimuth: number) => width / 2 + shortestAngleDelta(layer.heading, azimuth) * pixelsPerDegree;

    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#0b1a33');
    sky.addColorStop(1, '#3a5f8f');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, horizon);
    const ground = ctx.createLinearGradient(0, horizon, 0, height);
    ground.addColorStop(0, '#2b3a2c');
    ground.addColorStop(1, '#141c15');
    ctx.fillStyle = ground;
    ctx.fillRect(0, horizon, width, height - horizon);

    // Sonne bei 200° als Orientierung
    const sunX = xFor(200);
    ctx.fillStyle = 'rgba(255, 220, 150, 0.9)';
    ctx.beginPath();
    ctx.arc(sunX, horizon - height * 0.28, height * 0.04, 0, Math.PI * 2);
    ctx.fill();

    // Gebäude-Silhouetten – pro Panorama leicht unterschiedlich, an Weltrichtungen gebunden
    for (let i = 0; i < 48; i++) {
      const azimuth = normalizeAngle(i * 7.5 + ((seed >> (i % 16)) & 3));
      const x = xFor(azimuth);
      const buildingWidth = (5 + ((seed + i * 31) % 4)) * pixelsPerDegree;
      if (x < -buildingWidth || x > width + buildingWidth) continue;
      const buildingHeight = height * (0.06 + (((seed >> (i % 13)) + i * 17) % 10) / 55);
      ctx.fillStyle = i % 2 === 0 ? '#1d2735' : '#232f40';
      ctx.fillRect(x - buildingWidth / 2, horizon - buildingHeight, buildingWidth, buildingHeight);
    }

    // Straße in Blickrichtung
    ctx.fillStyle = '#2a2d33';
    ctx.beginPath();
    ctx.moveTo(width * 0.5 - 4, horizon);
    ctx.lineTo(width * 0.5 + 4, horizon);
    ctx.lineTo(width * 0.95, height);
    ctx.lineTo(width * 0.05, height);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.setLineDash([height * 0.04, height * 0.05]);
    ctx.lineDashOffset = -(seed % 100);
    ctx.lineWidth = Math.max(2, width * 0.004);
    ctx.beginPath();
    ctx.moveTo(width * 0.5, horizon);
    ctx.lineTo(width * 0.5, height);
    ctx.stroke();
    ctx.setLineDash([]);

    // Kompass-Beschriftung
    ctx.font = `600 ${Math.round(height * 0.035)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    for (const mark of COMPASS) {
      const x = xFor(mark.azimuth);
      if (x < -50 || x > width + 50) continue;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(mark.label, x, horizon - height * 0.36);
    }
    ctx.font = `500 ${Math.round(height * 0.022)}px system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillText(`Demo-Panorama ${layer.panoId.replace('demo_', '')} · ${Math.round(layer.heading)}°`, width / 2, height * 0.08);
  }

  private bindInteraction(): void {
    const onDown = (event: PointerEvent) => {
      const top = this.lastLayers[this.lastLayers.length - 1];
      if (!top) return;
      this.drag = { x: event.clientX, y: event.clientY, heading: top.heading, pitch: top.pitch };
      this.canvas.setPointerCapture(event.pointerId);
      this.canvas.style.cursor = 'grabbing';
      this.handlers?.onInteractionStart();
    };
    const onMove = (event: PointerEvent) => {
      const top = this.lastLayers[this.lastLayers.length - 1];
      if (!this.drag || !top) return;
      const fov = clamp(180 / 2 ** top.zoom, 15, 150);
      const degreesPerPixel = fov / Math.max(1, this.container.clientWidth);
      this.handlers?.onManualPov({
        heading: normalizeAngle(this.drag.heading - (event.clientX - this.drag.x) * degreesPerPixel),
        pitch: clamp(this.drag.pitch + (event.clientY - this.drag.y) * degreesPerPixel, -60, 60),
        zoom: top.zoom,
      });
    };
    const onUp = () => {
      this.drag = null;
      this.canvas.style.cursor = 'grab';
    };
    const onWheel = (event: WheelEvent) => {
      const top = this.lastLayers[this.lastLayers.length - 1];
      if (!top) return;
      event.preventDefault();
      this.handlers?.onInteractionStart();
      this.handlers?.onManualPov({ heading: top.heading, pitch: top.pitch, zoom: clamp(top.zoom - event.deltaY * 0.002, 0, 3.5) });
    };
    this.canvas.addEventListener('pointerdown', onDown);
    this.canvas.addEventListener('pointermove', onMove);
    this.canvas.addEventListener('pointerup', onUp);
    this.canvas.addEventListener('pointercancel', onUp);
    this.canvas.addEventListener('wheel', onWheel, { passive: false });
    this.cleanup.push(() => {
      this.canvas.removeEventListener('pointerdown', onDown);
      this.canvas.removeEventListener('pointermove', onMove);
      this.canvas.removeEventListener('pointerup', onUp);
      this.canvas.removeEventListener('pointercancel', onUp);
      this.canvas.removeEventListener('wheel', onWheel);
    });
  }
}
