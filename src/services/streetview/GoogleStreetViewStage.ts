import { APP_CONFIG } from '../../config/appConfig';
import type {
  PanoramaLayerRequest,
  PanoramaLoadState,
  PanoramaPreloadRequest,
  PanoramaRenderer,
  RendererInteractionHandlers,
  StageVeil,
} from '../../types/streetview';
import { shortestAngleDelta } from '../../utils/interpolation';

interface Layer {
  element: HTMLDivElement;
  panorama: google.maps.StreetViewPanorama | null;
  listeners: google.maps.MapsEventListener[];
  panoId: string | null;
  state: PanoramaLoadState;
  timers: number[];
  lastShownAt: number;
  opacity: number;
  applied: { heading: number; pitch: number; zoom: number };
}

const cfg = APP_CONFIG.stage;
const POV_EPSILON = 0.01;
const ZOOM_EPSILON = 0.002;

/**
 * Street View Engine – Darstellung über einen kleinen Pool von `StreetViewPanorama`-Instanzen.
 *
 * - Panoramen werden in unsichtbaren Layern vorgeladen (mit passender Blickrichtung).
 * - Wechsel erfolgen per Überblendung zwischen zwei Layern statt hartem Sprung.
 * - Instanzen werden wiederverwendet (`setPano`), da Google pro Instanziierung abrechnet.
 */
export class GoogleStreetViewStage implements PanoramaRenderer {
  readonly kind = 'google' as const;
  private readonly layers: Layer[] = [];
  private readonly failed = new Set<string>();
  private preloadQueue: PanoramaPreloadRequest[] = [];
  private requested: PanoramaLayerRequest[] = [];
  private handlers: RendererInteractionHandlers | null = null;
  private interacting = false;
  private interactionTimer: number | null = null;
  private primary: Layer | null = null;
  private readonly cleanup: Array<() => void> = [];

  constructor(
    private readonly container: HTMLElement,
    private readonly library: google.maps.StreetViewLibrary,
    layerCount: number,
  ) {
    for (let i = 0; i < layerCount; i++) {
      const element = document.createElement('div');
      element.className = 'sv-layer';
      element.style.cssText = 'position:absolute;inset:0;opacity:0;pointer-events:none;';
      container.append(element);
      this.layers.push({
        element,
        panorama: null,
        listeners: [],
        panoId: null,
        state: 'unknown',
        timers: [],
        lastShownAt: 0,
        opacity: 0,
        applied: { heading: Number.NaN, pitch: Number.NaN, zoom: Number.NaN },
      });
    }
    this.bindInteraction();
  }

  setInteractionHandlers(handlers: RendererInteractionHandlers | null): void {
    this.handlers = handlers;
  }

  getLoadState(panoId: string): PanoramaLoadState {
    const layer = this.layers.find((l) => l.panoId === panoId);
    if (layer) return layer.state;
    return this.failed.has(panoId) ? 'failed' : 'unknown';
  }

  preload(items: PanoramaPreloadRequest[]): void {
    this.preloadQueue = items;
    this.allocate();
  }

  render(requests: PanoramaLayerRequest[], veil: StageVeil): void {
    this.requested = requests;
    this.allocate();
    this.container.dataset.veil = veil;

    const now = performance.now();
    const shown: Array<{ layer: Layer; request: PanoramaLayerRequest }> = [];
    for (const request of requests) {
      const layer = this.layers.find((l) => l.panoId === request.panoId && l.state === 'ready');
      if (layer && request.opacity > 0) shown.push({ layer, request });
    }
    // Nichts Darstellbares bereit → bisheriges Bild stehen lassen (kein Flackern)
    if (shown.length === 0) return;

    // Unterster sichtbarer Layer wird voll deckend gezeichnet, damit nie "durchgeschaut" wird
    shown[0]!.request = { ...shown[0]!.request, opacity: 1 };

    let topMost: Layer | null = null;
    let topOpacity = -1;
    shown.forEach(({ layer, request }, order) => {
      layer.element.style.zIndex = String(order + 1);
      this.setOpacity(layer, request.opacity);
      layer.lastShownAt = now;
      const skipPov = this.interacting && layer === this.primary;
      if (!skipPov) this.applyPov(layer, request);
      if (request.opacity >= topOpacity) {
        topOpacity = request.opacity;
        topMost = layer;
      }
    });

    const visible = new Set(shown.map((s) => s.layer));
    for (const layer of this.layers) {
      if (!visible.has(layer)) {
        this.setOpacity(layer, 0);
        layer.element.style.zIndex = '0';
      }
      layer.element.style.pointerEvents = layer === topMost ? 'auto' : 'none';
    }
    this.primary = topMost;
  }

  clear(): void {
    this.requested = [];
    this.preloadQueue = [];
    for (const layer of this.layers) {
      this.setOpacity(layer, 0);
      layer.element.style.pointerEvents = 'none';
    }
    this.primary = null;
    this.container.dataset.veil = 'none';
  }

  destroy(): void {
    for (const dispose of this.cleanup) dispose();
    for (const layer of this.layers) {
      layer.timers.forEach((t) => window.clearTimeout(t));
      layer.listeners.forEach((l) => l.remove());
      layer.panorama?.setVisible(false);
      layer.element.remove();
    }
    this.layers.length = 0;
  }

  /** Verteilt gewünschte Panoramen auf die Layer: sichtbare zuerst, dann Vorladen. */
  private allocate(): void {
    const wanted: PanoramaPreloadRequest[] = [];
    const seen = new Set<string>();
    for (const item of [...this.requested, ...this.preloadQueue]) {
      if (seen.has(item.panoId) || this.failed.has(item.panoId)) continue;
      seen.add(item.panoId);
      wanted.push({ panoId: item.panoId, heading: item.heading });
    }

    const used = new Set<Layer>();
    const missing: PanoramaPreloadRequest[] = [];
    for (const item of wanted) {
      const layer = this.layers.find((l) => l.panoId === item.panoId);
      if (layer) used.add(layer);
      else missing.push(item);
    }

    for (const item of missing) {
      const candidates = this.layers
        .filter((l) => !used.has(l) && l.opacity === 0)
        .sort((a, b) => a.lastShownAt - b.lastShownAt);
      const layer = candidates[0];
      if (!layer) break;
      used.add(layer);
      this.assign(layer, item);
    }
  }

  private assign(layer: Layer, item: PanoramaPreloadRequest): void {
    layer.timers.forEach((t) => window.clearTimeout(t));
    layer.timers = [];
    layer.panoId = item.panoId;
    layer.state = 'loading';
    const panorama = this.ensurePanorama(layer);
    const pov = { heading: item.heading, pitch: APP_CONFIG.camera.pitch };
    // Blickrichtung vor dem Laden setzen → die sichtbaren Kacheln werden zuerst geladen
    panorama.setPov(pov);
    panorama.setZoom(APP_CONFIG.camera.baseZoom);
    layer.applied = { ...pov, zoom: APP_CONFIG.camera.baseZoom };
    panorama.setPano(item.panoId);
    panorama.setVisible(true);

    const panoId = item.panoId;
    layer.timers.push(
      window.setTimeout(() => {
        if (layer.panoId !== panoId || layer.state !== 'loading') return;
        if (panorama.getStatus() === 'OK') this.markReady(layer, panoId);
      }, cfg.readyFallbackMs),
      window.setTimeout(() => {
        if (layer.panoId === panoId && layer.state === 'loading') this.markFailed(layer, panoId);
      }, cfg.loadTimeoutMs),
    );
  }

  private ensurePanorama(layer: Layer): google.maps.StreetViewPanorama {
    if (layer.panorama) return layer.panorama;
    const panorama = new this.library.StreetViewPanorama(layer.element, {
      visible: false,
      disableDefaultUI: true,
      addressControl: false,
      linksControl: false,
      panControl: false,
      zoomControl: false,
      fullscreenControl: false,
      motionTracking: false,
      motionTrackingControl: false,
      enableCloseButton: false,
      clickToGo: false,
      disableDoubleClickZoom: true,
      imageDateControl: false,
      showRoadLabels: false,
      scrollwheel: true,
      // Eigene Tastatursteuerung der Anwendung soll nicht kollidieren
      keyboardShortcuts: false,
    } as google.maps.StreetViewPanoramaOptions & { keyboardShortcuts: boolean });

    const onMetadata = () => {
      if (layer.state !== 'loading' || !layer.panoId) return;
      if (panorama.getPano() !== layer.panoId) return;
      const status = panorama.getStatus();
      if (status === 'OK') {
        const panoId = layer.panoId;
        layer.timers.push(window.setTimeout(() => this.markReady(layer, panoId), cfg.settleMs));
      } else if (status === 'ZERO_RESULTS' || status === 'UNKNOWN_ERROR') {
        this.markFailed(layer, layer.panoId);
      }
    };
    const onUserPov = () => {
      if (!this.interacting || layer !== this.primary || !this.handlers) return;
      const pov = panorama.getPov();
      layer.applied = { heading: pov.heading, pitch: pov.pitch, zoom: panorama.getZoom() ?? layer.applied.zoom };
      this.handlers.onManualPov({ heading: pov.heading, pitch: pov.pitch, zoom: layer.applied.zoom });
    };
    layer.listeners.push(
      panorama.addListener('position_changed', onMetadata),
      panorama.addListener('links_changed', onMetadata),
      panorama.addListener('status_changed', onMetadata),
      panorama.addListener('pov_changed', onUserPov),
      panorama.addListener('zoom_changed', onUserPov),
    );
    layer.panorama = panorama;
    return panorama;
  }

  private markReady(layer: Layer, panoId: string): void {
    if (layer.panoId === panoId && layer.state === 'loading') layer.state = 'ready';
  }

  private markFailed(layer: Layer, panoId: string): void {
    if (layer.panoId !== panoId) return;
    this.failed.add(panoId);
    layer.state = 'failed';
    layer.panoId = null;
  }

  private setOpacity(layer: Layer, opacity: number): void {
    if (Math.abs(layer.opacity - opacity) < 0.001) return;
    layer.opacity = opacity;
    layer.element.style.opacity = opacity.toFixed(3);
  }

  private applyPov(layer: Layer, request: PanoramaLayerRequest): void {
    const panorama = layer.panorama;
    if (!panorama) return;
    const { applied } = layer;
    const headingChanged = !(Math.abs(shortestAngleDelta(applied.heading, request.heading)) < POV_EPSILON);
    const pitchChanged = !(Math.abs(applied.pitch - request.pitch) < POV_EPSILON);
    if (headingChanged || pitchChanged || Number.isNaN(applied.heading)) {
      panorama.setPov({ heading: request.heading, pitch: request.pitch });
      applied.heading = request.heading;
      applied.pitch = request.pitch;
    }
    if (!(Math.abs(applied.zoom - request.zoom) < ZOOM_EPSILON)) {
      panorama.setZoom(request.zoom);
      applied.zoom = request.zoom;
    }
  }

  /** Erkennt Benutzereingaben (Ziehen, Mausrad, Touch), um auf manuelle Kamera umzuschalten. */
  private bindInteraction(): void {
    const start = () => {
      this.interacting = true;
      if (this.interactionTimer) window.clearTimeout(this.interactionTimer);
      this.interactionTimer = null;
      this.handlers?.onInteractionStart();
    };
    const end = (delay: number) => {
      if (this.interactionTimer) window.clearTimeout(this.interactionTimer);
      this.interactionTimer = window.setTimeout(() => {
        this.interacting = false;
        this.interactionTimer = null;
      }, delay);
    };
    const onPointerDown = () => start();
    const onPointerUp = () => {
      if (this.interacting) end(120);
    };
    const onWheel = () => {
      start();
      end(350);
    };
    this.container.addEventListener('pointerdown', onPointerDown, { capture: true });
    this.container.addEventListener('wheel', onWheel, { capture: true, passive: true });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    this.cleanup.push(() => {
      this.container.removeEventListener('pointerdown', onPointerDown, { capture: true });
      this.container.removeEventListener('wheel', onWheel, { capture: true });
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    });
  }
}
