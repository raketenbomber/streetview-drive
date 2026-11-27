import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { readEnvironment, storeBrowserToken } from '../config/env';
import { loadGoogleMaps, MapsLoadError, onMapsAuthFailure } from '../services/googleMaps/loadGoogleMaps';
import { MapillaryApi, MapillaryAuthError } from '../services/mapillary/MapillaryApi';
import { createDemoPlatform } from '../services/platform/createDemoPlatform';
import type { PlatformServices } from '../services/platform/types';
import { isAbortError } from '../utils/async';
import { PlatformContext, type PlatformState } from './platformContext';

function wantsDemo(): boolean {
  return new URLSearchParams(window.location.search).has('demo');
}

/** Lädt die Bildquelle (Mapillary, optional Google) bzw. den Demo-Modus und stellt die Dienste bereit. */
export function PlatformProvider({ children }: { children: ReactNode }) {
  const environment = useMemo(() => readEnvironment(), []);
  const [state, setState] = useState<PlatformState>(() =>
    wantsDemo() ? { status: 'ready', platform: createDemoPlatform() } : environment.provider ? { status: 'loading' } : { status: 'missing-key' },
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (state.status !== 'loading') return;
    const controller = new AbortController();
    let load: Promise<PlatformServices> | null = null;

    if (environment.provider === 'mapillary' && environment.mapillaryToken) {
      const mapillaryToken = environment.mapillaryToken;
      const api = new MapillaryApi(mapillaryToken);
      // Plattform-Code (inkl. MapLibre) erst bei Bedarf laden – kleineres Start-Bundle
      load = Promise.all([api.verify(controller.signal), import('../services/platform/createMapillaryPlatform')]).then(
        ([, module]) => module.createMapillaryPlatform({ ...environment, mapillaryToken }, api),
        (error: unknown) => {
          if (isAbortError(error)) throw error;
          if (error instanceof MapillaryAuthError) throw new MapsLoadError('auth', error.message);
          throw new MapsLoadError('network', 'Mapillary ist nicht erreichbar.');
        },
      );
    } else if (environment.provider === 'google' && environment.apiKey) {
      const apiKey = environment.apiKey;
      load = Promise.all([
        loadGoogleMaps({ apiKey, language: environment.language, region: environment.region }),
        import('../services/platform/createGooglePlatform'),
      ]).then(([libraries, module]) => module.createGooglePlatform({ ...environment, apiKey }, libraries));
    }
    if (!load) return;

    load
      .then((platform) => {
        if (!controller.signal.aborted) setState({ status: 'ready', platform });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        const loadError = error instanceof MapsLoadError ? error : new MapsLoadError('unknown', 'Die Kartendienste konnten nicht geladen werden.');
        setState({ status: 'error', code: loadError.code, message: loadError.message });
      });
    return () => controller.abort();
  }, [state.status, environment, attempt]);

  useEffect(
    () =>
      onMapsAuthFailure(() =>
        setState({
          status: 'error',
          code: 'auth',
          message: 'Google hat den API-Key abgelehnt.',
        }),
      ),
    [],
  );

  const startDemo = useCallback(() => setState({ status: 'ready', platform: createDemoPlatform() }), []);

  const applyBrowserToken = useCallback((token: string) => {
    storeBrowserToken(token);
    window.location.reload();
  }, []);

  const forgetBrowserToken = useCallback(() => {
    storeBrowserToken(null);
    window.location.reload();
  }, []);

  const retry = useCallback(() => {
    if (!environment.provider) return;
    setState({ status: 'loading' });
    setAttempt((value) => value + 1);
  }, [environment.provider]);

  const value = useMemo(
    () => ({ state, environment, startDemo, applyBrowserToken, forgetBrowserToken, retry }),
    [state, environment, startDemo, applyBrowserToken, forgetBrowserToken, retry],
  );

  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
}
