import type { LatLng } from '../geo';

export interface PanoramaLink {
  panoId: string;
  heading: number;
}

/** Street-View-Metadaten eines Panoramas (aus dem StreetViewService). */
export interface PanoramaInfo {
  panoId: string;
  position: LatLng;
  links: PanoramaLink[];
  imageDate?: string;
  description?: string;
}

/** Ein entlang der Route einsortiertes Panorama, das abgespielt werden kann. */
export interface PanoramaStop {
  panoId: string;
  position: LatLng;
  /** Projizierte Entfernung entlang der Route in Metern. */
  routeDistance: number;
  /** Seitlicher Abstand zur Routenlinie in Metern. */
  lateralOffset: number;
  /** Rasterpunkt, über den das Panorama gefunden wurde. */
  gridIndex: number;
}

export type GridLookupStatus = 'found' | 'missing' | 'rejected';

export interface GridLookupResult {
  gridIndex: number;
  status: GridLookupStatus;
  stop: PanoramaStop | null;
}

export interface CoverageGap {
  startDistance: number;
  endDistance: number;
}

export interface CoverageReport {
  state: 'running' | 'done' | 'error';
  checked: number;
  total: number;
  available: number;
  /** 0..1 – Anteil der Stichproben mit Street View. */
  ratio: number;
  gaps: CoverageGap[];
}

export type PanoramaLoadState = 'unknown' | 'loading' | 'ready' | 'failed';

/** Was der Renderer in einem Frame darstellen soll. */
export interface PanoramaLayerRequest {
  panoId: string;
  heading: number;
  pitch: number;
  zoom: number;
  opacity: number;
}

export interface PanoramaPreloadRequest {
  panoId: string;
  heading: number;
}

export type StageVeil = 'none' | 'loading' | 'gap';

export interface ManualPovChange {
  heading: number;
  pitch: number;
  zoom: number;
}

export interface RendererInteractionHandlers {
  onInteractionStart(): void;
  onManualPov(pov: ManualPovChange): void;
}

/**
 * Abstraktion der Street-View-Darstellung. Die Playback Engine entscheidet *was*
 * angezeigt wird, der Renderer *wie* (Layer-Pool, Überblendung, Vorladen).
 */
export interface PanoramaRenderer {
  readonly kind: 'google' | 'mapillary' | 'demo';
  preload(items: PanoramaPreloadRequest[]): void;
  getLoadState(panoId: string): PanoramaLoadState;
  render(layers: PanoramaLayerRequest[], veil: StageVeil): void;
  setInteractionHandlers(handlers: RendererInteractionHandlers | null): void;
  /** Gibt nicht mehr benötigte Panoramen frei (z. B. nach Ende der Fahrt). */
  clear(): void;
  destroy(): void;
}

/** Quelle für Panorama-Metadaten (Google StreetViewService oder Demo). */
export interface PanoramaSource {
  findNearest(location: LatLng, radius: number, signal?: AbortSignal, hint?: PanoramaLookupHint): Promise<PanoramaInfo | null>;
}

/** Zusatzinformation für Quellen mit gerichteten Bildern (z. B. Mapillary-Dashcam-Fotos). */
export interface PanoramaLookupHint {
  /** Fahrtrichtung an diesem Punkt in Grad. */
  heading?: number;
}
