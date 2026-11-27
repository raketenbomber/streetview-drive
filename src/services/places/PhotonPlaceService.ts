import { APP_CONFIG } from '../../config/appConfig';
import type { LatLng } from '../../types/geo';
import { LruCache } from '../cache/LruCache';
import type { PlaceSuggestion, PlaceSuggestionProvider } from './PlaceSuggestionService';

const DEFAULT_PHOTON_URL = 'https://photon.komoot.io';
/** Photon unterstützt nur einige Sprachen – sonst Standard (Ortsübliche Namen). */
const PHOTON_LANGUAGES = new Set(['de', 'en', 'fr', 'it']);

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string;
    street?: string;
    housenumber?: string;
    postcode?: string;
    city?: string;
    district?: string;
    state?: string;
    country?: string;
    countrycode?: string;
  };
}

export interface PhotonGeocoder {
  geocode(query: string, signal?: AbortSignal): Promise<LatLng | null>;
}

function describe(feature: PhotonFeature): { primary: string; secondary: string } | null {
  const p = feature.properties;
  if (!p) return null;
  const street = p.street ? `${p.street}${p.housenumber ? ` ${p.housenumber}` : ''}` : null;
  const primary = p.name ?? street;
  if (!primary) return null;
  const place = [p.postcode, p.city ?? p.district].filter(Boolean).join(' ');
  const secondary = [primary === street ? null : street, place, p.city ? null : p.state, p.country]
    .filter((part): part is string => !!part && part !== primary)
    .join(', ');
  return { primary, secondary };
}

/**
 * Ortsvorschläge und Geokodierung über Photon (OpenStreetMap, komoot). Kostenlos und ohne Key –
 * deshalb sparsam: Mindestlänge, Debouncing in der UI und Ergebnis-Cache.
 */
export class PhotonPlaceService implements PlaceSuggestionProvider, PhotonGeocoder {
  readonly available = true;
  readonly attribution = 'Vorschläge: Photon · © OpenStreetMap';
  private readonly cache = new LruCache<string, PlaceSuggestion[]>(300);
  private readonly baseUrl: string;

  constructor(
    private readonly options: { language: string; baseUrl: string | null },
  ) {
    this.baseUrl = (options.baseUrl ?? DEFAULT_PHOTON_URL).replace(/\/+$/, '');
  }

  async suggest(input: string): Promise<PlaceSuggestion[]> {
    const query = input.trim();
    if (query.length < APP_CONFIG.autocomplete.minChars) return [];
    const key = query.toLowerCase();
    const cached = this.cache.get(key);
    if (cached) return cached;
    try {
      const features = await this.search(query, APP_CONFIG.autocomplete.maxSuggestions);
      const result: PlaceSuggestion[] = [];
      for (const feature of features) {
        const c = feature.geometry?.coordinates;
        const text = describe(feature);
        if (!c || !text) continue;
        const placeId = `geo:${c[1].toFixed(6)},${c[0].toFixed(6)}`;
        if (result.some((r) => r.placeId === placeId)) continue;
        result.push({
          placeId,
          primaryText: text.primary,
          secondaryText: text.secondary,
          fullText: text.secondary ? `${text.primary}, ${text.secondary}` : text.primary,
        });
      }
      this.cache.set(key, result);
      return result;
    } catch {
      return [];
    }
  }

  endSession(): void {
    // Photon kennt keine Sitzungen.
  }

  async geocode(query: string, signal?: AbortSignal): Promise<LatLng | null> {
    const features = await this.search(query.trim(), 1, signal);
    const c = features[0]?.geometry?.coordinates;
    return c ? { lat: c[1], lng: c[0] } : null;
  }

  private async search(query: string, limit: number, signal?: AbortSignal): Promise<PhotonFeature[]> {
    const params = new URLSearchParams({ q: query, limit: String(limit) });
    const language = this.options.language.toLowerCase();
    if (PHOTON_LANGUAGES.has(language)) params.set('lang', language);
    const response = await fetch(`${this.baseUrl}/api/?${params.toString()}`, { signal });
    if (!response.ok) throw new Error(`Photon HTTP ${response.status}`);
    const data = (await response.json()) as { features?: PhotonFeature[] };
    return data.features ?? [];
  }
}
