import type { LatLng } from '../../types/geo';
import { AbortedError } from '../../utils/async';
import { PanoramaLookupError } from '../cache/PanoramaCache';

const GRAPH_URL = 'https://graph.mapillary.com';

/** Maximaler Suchradius der offiziellen Radius-Suche (`/images?lat&lng&radius`). */
export const MAPILLARY_MAX_RADIUS = 50;

/** Felder der Radius-Suche – bewusst schlank (Auswahl des passenden Bildes). */
const SEARCH_FIELDS = 'id,computed_geometry,geometry,computed_compass_angle,compass_angle,is_pano,sequence,captured_at';
/** Felder für die Darstellung – erst für tatsächlich gezeigte Bilder abgefragt. */
const DETAIL_FIELDS = 'id,thumb_1024_url,thumb_2048_url,camera_type,camera_parameters,width,height,creator';

interface GeoJsonPoint {
  type?: string;
  coordinates?: [number, number];
}

interface SearchItem {
  id?: string | number;
  computed_geometry?: GeoJsonPoint;
  geometry?: GeoJsonPoint;
  computed_compass_angle?: number;
  compass_angle?: number;
  is_pano?: boolean;
  sequence?: string;
  captured_at?: number;
}

interface DetailResponse {
  id?: string;
  thumb_1024_url?: string;
  thumb_2048_url?: string;
  camera_type?: string;
  camera_parameters?: number[];
  width?: number;
  height?: number;
  creator?: { username?: string };
}

/** Kandidat aus der Radius-Suche. */
export interface MapillaryCandidate {
  id: string;
  position: LatLng;
  compassAngle: number;
  isPano: boolean;
  sequence: string | null;
  capturedAt: number | null;
}

export type MapillaryCameraType = 'perspective' | 'fisheye' | 'spherical';

/** Alles, was der Renderer zum Darstellen eines Bildes braucht. */
export interface MapillaryImageDetail {
  id: string;
  url: string;
  cameraType: MapillaryCameraType;
  /** Brennweite normiert auf max(Breite, Höhe) – Mapillary-Konvention. */
  focal: number;
  k1: number;
  k2: number;
  width: number;
  height: number;
  creator: string | null;
}

export class MapillaryAuthError extends Error {
  constructor(message = 'Mapillary hat den Zugangsschlüssel abgelehnt.') {
    super(message);
    this.name = 'MapillaryAuthError';
  }
}

function toLatLng(point: GeoJsonPoint | undefined): LatLng | null {
  const c = point?.coordinates;
  if (!c || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) return null;
  return { lat: c[1], lng: c[0] };
}

/**
 * Schlanker Client für die offizielle Mapillary Graph API v4.
 * Der Client-Token (MLY|…) ist für die Nutzung im Browser vorgesehen.
 */
export class MapillaryApi {
  constructor(private readonly accessToken: string) {}

  /** Radius-Suche nach Bildern um einen Punkt (max. 50 m, max. 100 Treffer). */
  async searchNear(location: LatLng, radius: number, signal?: AbortSignal): Promise<MapillaryCandidate[]> {
    const params = new URLSearchParams({
      fields: SEARCH_FIELDS,
      lat: location.lat.toFixed(6),
      lng: location.lng.toFixed(6),
      radius: String(Math.max(1, Math.min(MAPILLARY_MAX_RADIUS, Math.round(radius)))),
      limit: '100',
    });
    const body = await this.request<{ data?: SearchItem[] }>(`/images?${params.toString()}`, signal);
    const result: MapillaryCandidate[] = [];
    for (const item of body.data ?? []) {
      const position = toLatLng(item.computed_geometry) ?? toLatLng(item.geometry);
      const compass = item.computed_compass_angle ?? item.compass_angle;
      if (item.id === undefined || !position || compass === undefined || !Number.isFinite(compass)) continue;
      result.push({
        id: String(item.id),
        position,
        compassAngle: compass,
        isPano: item.is_pano === true,
        sequence: item.sequence ?? null,
        capturedAt: typeof item.captured_at === 'number' ? item.captured_at : null,
      });
    }
    return result;
  }

  async imageDetail(id: string, signal?: AbortSignal): Promise<MapillaryImageDetail> {
    const params = new URLSearchParams({ fields: DETAIL_FIELDS });
    const body = await this.request<DetailResponse>(`/${encodeURIComponent(id)}?${params.toString()}`, signal);
    const isSpherical = body.camera_type === 'spherical' || body.camera_type === 'equirectangular';
    const url = isSpherical ? (body.thumb_2048_url ?? body.thumb_1024_url) : (body.thumb_1024_url ?? body.thumb_2048_url);
    if (!url) throw new PanoramaLookupError('Mapillary-Bild ohne Vorschaubild.', false);
    const [focal, k1, k2] = body.camera_parameters ?? [];
    return {
      id,
      url,
      cameraType: isSpherical ? 'spherical' : body.camera_type === 'fisheye' ? 'fisheye' : 'perspective',
      focal: focal && focal > 0.1 && focal < 5 ? focal : 0.85,
      k1: Number.isFinite(k1) ? (k1 as number) : 0,
      k2: Number.isFinite(k2) ? (k2 as number) : 0,
      width: body.width ?? 0,
      height: body.height ?? 0,
      creator: body.creator?.username ?? null,
    };
  }

  /** Prüft den Token mit einer minimalen Anfrage. */
  async verify(signal?: AbortSignal): Promise<void> {
    await this.searchNear({ lat: 52.5163, lng: 13.3777 }, 10, signal);
  }

  private async request<T>(path: string, signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) throw new AbortedError();
    const separator = path.includes('?') ? '&' : '?';
    let response: Response;
    try {
      response = await fetch(`${GRAPH_URL}${path}${separator}access_token=${encodeURIComponent(this.accessToken)}`, { signal });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw new AbortedError();
      throw new PanoramaLookupError('Verbindung zu Mapillary fehlgeschlagen.', true);
    }
    if (response.ok) return (await response.json()) as T;

    const errorBody = (await response.json().catch(() => null)) as { error?: { code?: number; type?: string; message?: string } } | null;
    const code = errorBody?.error?.code;
    if (response.status === 401 || response.status === 403 || code === 190) {
      throw new MapillaryAuthError();
    }
    const retryable = response.status === 429 || response.status >= 500;
    throw new PanoramaLookupError(`Mapillary-Anfrage fehlgeschlagen (${response.status}${errorBody?.error?.message ? ` · ${errorBody.error.message}` : ''}).`, retryable);
  }
}
