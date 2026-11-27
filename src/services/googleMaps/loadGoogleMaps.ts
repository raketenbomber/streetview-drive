export type MapsLoadErrorCode = 'missing-key' | 'network' | 'auth' | 'unknown';

export class MapsLoadError extends Error {
  constructor(
    readonly code: MapsLoadErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'MapsLoadError';
  }
}

declare global {
  interface Window {
    gm_authFailure?: () => void;
    __streetviewDriveMapsReady?: () => void;
  }
}

export interface GoogleLibraries {
  core: google.maps.CoreLibrary;
  maps: google.maps.MapsLibrary;
  streetView: google.maps.StreetViewLibrary;
}

const CALLBACK_NAME = '__streetviewDriveMapsReady';
const LOAD_TIMEOUT_MS = 20000;

let loadPromise: Promise<GoogleLibraries> | null = null;
const authFailureListeners = new Set<() => void>();
let authFailed = false;

function isMapsLoaded(): boolean {
  return typeof google !== 'undefined' && typeof google.maps?.importLibrary === 'function';
}

/**
 * Lädt die Maps JavaScript API über das offizielle Script mit `loading=async`
 * und anschließend die benötigten Bibliotheken per `importLibrary`.
 * Mehrfache Aufrufe teilen sich denselben Ladevorgang.
 */
export function loadGoogleMaps(options: { apiKey: string; language: string; region: string }): Promise<GoogleLibraries> {
  if (loadPromise) return loadPromise;

  loadPromise = new Promise<void>((resolve, reject) => {
    if (isMapsLoaded()) {
      resolve();
      return;
    }
    window.gm_authFailure = () => {
      authFailed = true;
      for (const listener of authFailureListeners) listener();
    };
    const timeout = window.setTimeout(() => {
      reject(new MapsLoadError('network', 'Zeitüberschreitung beim Laden der Google Maps API.'));
    }, LOAD_TIMEOUT_MS);
    window[CALLBACK_NAME] = () => {
      window.clearTimeout(timeout);
      resolve();
    };
    const params = new URLSearchParams({
      key: options.apiKey,
      v: 'weekly',
      language: options.language,
      region: options.region,
      loading: 'async',
      callback: CALLBACK_NAME,
    });
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
    script.async = true;
    script.onerror = () => {
      window.clearTimeout(timeout);
      script.remove();
      reject(new MapsLoadError('network', 'Verbindung zur Google Maps API fehlgeschlagen.'));
    };
    document.head.append(script);
  })
    .then(importCoreLibraries)
    .catch((error: unknown) => {
      loadPromise = null;
      if (error instanceof MapsLoadError) throw error;
      throw new MapsLoadError('unknown', 'Die Google Maps API konnte nicht initialisiert werden.');
    });

  return loadPromise;
}

async function importCoreLibraries(): Promise<GoogleLibraries> {
  const [core, maps, streetView] = await Promise.all([
    google.maps.importLibrary('core') as Promise<google.maps.CoreLibrary>,
    google.maps.importLibrary('maps') as Promise<google.maps.MapsLibrary>,
    google.maps.importLibrary('streetView') as Promise<google.maps.StreetViewLibrary>,
  ]);
  return { core, maps, streetView };
}

/** Google ruft `gm_authFailure` bei ungültigem Key, fehlender Freigabe oder falschem Referrer auf. */
export function onMapsAuthFailure(listener: () => void): () => void {
  authFailureListeners.add(listener);
  if (authFailed) listener();
  return () => authFailureListeners.delete(listener);
}
