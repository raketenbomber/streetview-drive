import { useCallback, useEffect, useRef, useState } from 'react';
import { APP_CONFIG } from '../../config/appConfig';
import { analyzeCoverage } from '../../services/panorama/coverageAnalysis';
import { GridPanoramaResolver } from '../../services/panorama/GridPanoramaResolver';
import type { PlatformServices } from '../../services/platform/types';
import { buildGpxRoute, parseGpx } from '../../services/route/gpxImport';
import { parseGoogleMapsLink } from '../../services/route/mapsLinkImport';
import { RouteError } from '../../services/route/RouteError';
import type { RouteData, RouteStopInput } from '../../types/route';
import type { CoverageReport } from '../../types/streetview';
import { createId, isAbortError } from '../../utils/async';

const STORAGE_KEY = 'streetview-drive.stops';
const COVERAGE_UI_INTERVAL_MS = 150;

export type RouteStatus = 'idle' | 'computing' | 'ready' | 'error';

export function createStop(label = '', extra: Partial<RouteStopInput> = {}): RouteStopInput {
  return { id: createId('stop'), label, ...extra };
}

function loadStoredStops(): RouteStopInput[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Array<{ label?: unknown; placeId?: unknown }>) : null;
    if (Array.isArray(parsed) && parsed.length >= 2) {
      return parsed.map((stop) =>
        createStop(typeof stop.label === 'string' ? stop.label : '', typeof stop.placeId === 'string' ? { placeId: stop.placeId } : {}),
      );
    }
  } catch {
    // Ignorieren – Standardwerte verwenden
  }
  return [createStop(''), createStop('')];
}

function describeError(error: unknown): string {
  if (error instanceof RouteError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return 'Route konnte nicht berechnet werden.';
}

/** Zustand der Routenplanung: Eingaben, Berechnung, Importe und Street-View-Abdeckung. */
export function useRoute(platform: PlatformServices) {
  const [stops, setStops] = useState<RouteStopInput[]>(loadStoredStops);
  const [route, setRoute] = useState<RouteData | null>(null);
  const [status, setStatus] = useState<RouteStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [coverage, setCoverage] = useState<CoverageReport | null>(null);
  const computeAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stops.map(({ label, placeId }) => ({ label, placeId }))));
    } catch {
      // Speicher voll oder deaktiviert – unkritisch
    }
  }, [stops]);

  // Abdeckungsanalyse für jede neue Route (Ergebnisse landen im Panorama-Cache)
  useEffect(() => {
    if (!route) {
      setCoverage(null);
      return;
    }
    const controller = new AbortController();
    const resolver = new GridPanoramaResolver(route.track, platform.panoramaSource);
    let lastUpdate = 0;
    analyzeCoverage(
      resolver,
      (report) => {
        const now = performance.now();
        if (report.state === 'done' || now - lastUpdate > COVERAGE_UI_INTERVAL_MS) {
          lastUpdate = now;
          setCoverage(report);
        }
      },
      controller.signal,
    ).catch((caught: unknown) => {
      if (!isAbortError(caught)) setCoverage((current) => (current ? { ...current, state: 'error' } : null));
    });
    return () => controller.abort();
  }, [route, platform]);

  const updateStop = useCallback((id: string, patch: Partial<RouteStopInput>) => {
    setStops((current) => current.map((stop) => (stop.id === id ? { ...stop, ...patch } : stop)));
  }, []);

  const addVia = useCallback(() => {
    setStops((current) => {
      if (current.length - 2 >= APP_CONFIG.route.maxIntermediates) return current;
      return [...current.slice(0, -1), createStop(''), ...current.slice(-1)];
    });
  }, []);

  const removeStop = useCallback((id: string) => {
    setStops((current) => (current.length <= 2 ? current : current.filter((stop) => stop.id !== id)));
  }, []);

  const moveStop = useCallback((from: number, to: number) => {
    setStops((current) => {
      if (to < 0 || to >= current.length || from === to) return current;
      const next = [...current];
      const [moved] = next.splice(from, 1);
      if (moved) next.splice(to, 0, moved);
      return next;
    });
  }, []);

  const reverseStops = useCallback(() => setStops((current) => [...current].reverse()), []);

  const computeRoute = useCallback(
    async (override?: RouteStopInput[]) => {
      computeAbort.current?.abort();
      const controller = new AbortController();
      computeAbort.current = controller;
      setStatus('computing');
      setError(null);
      try {
        const result = await platform.routeService.computeRoute(override ?? stops, controller.signal);
        if (controller.signal.aborted) return;
        setRoute(result);
        setStatus('ready');
      } catch (caught) {
        if (isAbortError(caught) || controller.signal.aborted) return;
        setError(describeError(caught));
        setStatus('error');
      }
    },
    [platform, stops],
  );

  const importGpx = useCallback(async (file: File) => {
    computeAbort.current?.abort();
    setError(null);
    try {
      const text = await file.text();
      const imported = buildGpxRoute(parseGpx(text), file.name);
      setRoute(imported);
      setStatus('ready');
      return imported;
    } catch (caught) {
      setError(describeError(caught));
      setStatus('error');
      return null;
    }
  }, []);

  const importMapsLink = useCallback(
    (link: string) => {
      try {
        const labels = parseGoogleMapsLink(link);
        const imported = labels.map((label) => createStop(label));
        setStops(imported);
        void computeRoute(imported);
        return true;
      } catch (caught) {
        setError(describeError(caught));
        setStatus('error');
        return false;
      }
    },
    [computeRoute],
  );

  const clearError = useCallback(() => {
    setError(null);
    setStatus((current) => (current === 'error' ? 'idle' : current));
  }, []);

  return {
    stops,
    route,
    status,
    error,
    coverage,
    updateStop,
    addVia,
    removeStop,
    moveStop,
    reverseStops,
    computeRoute,
    importGpx,
    importMapsLink,
    clearError,
  };
}

export type RouteController = ReturnType<typeof useRoute>;
