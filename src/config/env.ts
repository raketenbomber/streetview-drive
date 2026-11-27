const TOKEN_STORAGE = 'streetview-drive.mapillaryToken';

export type ImageryProvider = 'mapillary' | 'google';

export interface AppEnvironment {
  /** Welche Bildquelle genutzt wird: Mapillary (Standard) oder – falls nur ein Google-Key existiert – Street View. */
  provider: ImageryProvider | null;
  mapillaryToken: string | null;
  mapillaryTokenSource: 'env' | 'browser' | null;
  /** Optional: Google Maps Platform (alternative Bildquelle mit Street View). */
  apiKey: string | null;
  mapId: string | null;
  placesAutocomplete: boolean;
  language: string;
  region: string;
  osrmUrl: string | null;
  photonUrl: string | null;
  mapStyleUrl: string | null;
}

function readTrimmed(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function readStoredToken(): string | null {
  try {
    return readTrimmed(window.localStorage.getItem(TOKEN_STORAGE) ?? undefined);
  } catch {
    return null;
  }
}

/** Liest die Umgebung. Zugangsschlüssel kommen aus .env – der Mapillary-Token alternativ aus dem Browser. */
export function readEnvironment(): AppEnvironment {
  const env = import.meta.env;
  const envToken = readTrimmed(env.MAPILLARY_ACCESS_TOKEN);
  const storedToken = envToken ? null : readStoredToken();
  const mapillaryToken = envToken ?? storedToken;
  const apiKey = readTrimmed(env.GOOGLE_MAPS_API_KEY);
  return {
    provider: mapillaryToken ? 'mapillary' : apiKey ? 'google' : null,
    mapillaryToken,
    mapillaryTokenSource: envToken ? 'env' : storedToken ? 'browser' : null,
    apiKey,
    mapId: readTrimmed(env.GOOGLE_MAPS_MAP_ID),
    placesAutocomplete: env.GOOGLE_MAPS_PLACES_AUTOCOMPLETE?.trim().toLowerCase() !== 'false',
    language: readTrimmed(env.APP_LANGUAGE) ?? readTrimmed(env.GOOGLE_MAPS_LANGUAGE) ?? 'de',
    region: readTrimmed(env.APP_REGION) ?? readTrimmed(env.GOOGLE_MAPS_REGION) ?? 'DE',
    osrmUrl: readTrimmed(env.APP_OSRM_URL),
    photonUrl: readTrimmed(env.APP_PHOTON_URL),
    mapStyleUrl: readTrimmed(env.APP_MAP_STYLE_URL),
  };
}

export function storeBrowserToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(TOKEN_STORAGE, token.trim());
    else window.localStorage.removeItem(TOKEN_STORAGE);
  } catch {
    // Speicher nicht verfügbar (z. B. privater Modus) – Token gilt dann nur bis zum Neuladen.
  }
}
