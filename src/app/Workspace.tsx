import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { APP_CONFIG } from '../config/appConfig';
import { DriveView, type DriveSettings } from '../components/DriveView/DriveView';
import { MapView } from '../components/MapOverlay/MapView';
import { PlannerPanel } from '../components/PlannerPanel/PlannerPanel';
import { StreetViewHost } from '../components/StreetView/StreetViewHost';
import { useMapEngine } from '../hooks/useMapEngine/useMapEngine';
import { useRoute } from '../hooks/useRoute/useRoute';
import { useStreetView } from '../hooks/useStreetView/useStreetView';
import type { PlatformServices } from '../services/platform/types';
import type { MapMode } from '../types/map';
import styles from './Workspace.module.css';

type Phase = 'planning' | 'driving';

/** Hauptlayout: Planung (Karte + Panel) und Fahrt (Street View + HUD + Kartenoverlay). */
export function Workspace({ platform }: { platform: PlatformServices }) {
  const routeController = useRoute(platform);
  const { route, coverage } = routeController;
  const [phase, setPhase] = useState<Phase>('planning');
  const [mapContainer, setMapContainer] = useState<HTMLDivElement | null>(null);
  const [streetViewContainer, setStreetViewContainer] = useState<HTMLDivElement | null>(null);
  const [streetViewActivated, setStreetViewActivated] = useState(false);
  const [mapExpanded, setMapExpanded] = useState(false);
  const [bottomInset, setBottomInset] = useState(200);
  const [settings, setSettings] = useState<DriveSettings>({
    realisticMode: APP_CONFIG.vehicle.defaultRealisticMode,
    cruiseSpeedKmh: APP_CONFIG.vehicle.defaultCruiseKmh,
    playbackSpeedIndex: APP_CONFIG.playback.defaultSpeedIndex,
  });

  // Street View erst bei der ersten Fahrt initialisieren (spart Panorama-Ladevorgänge)
  if (phase === 'driving' && !streetViewActivated) setStreetViewActivated(true);

  const mapEngine = useMapEngine(platform, mapContainer);
  const renderer = useStreetView(platform, streetViewContainer, streetViewActivated);
  const mapMode: MapMode = phase === 'planning' ? 'planner' : mapExpanded ? 'drive-expanded' : 'drive';

  useEffect(() => {
    mapEngine?.setRoute(route);
  }, [mapEngine, route]);

  useEffect(() => {
    mapEngine?.setCoverageGaps(coverage?.state === 'done' ? coverage.gaps : []);
  }, [mapEngine, coverage]);

  useEffect(() => {
    mapEngine?.setMode(mapMode);
  }, [mapEngine, mapMode]);

  const exitDrive = useCallback(() => {
    setPhase('planning');
    setMapExpanded(false);
  }, []);
  const toggleMap = useCallback(() => setMapExpanded((value) => !value), []);
  const setRealisticMode = useCallback((realisticMode: boolean) => setSettings((current) => ({ ...current, realisticMode })), []);

  const driving = phase === 'driving';

  return (
    <div className={styles.workspace} data-phase={phase} style={{ '--drive-bottom-offset': `${bottomInset}px` } as CSSProperties}>
      <StreetViewHost visible={driving} containerRef={setStreetViewContainer} />
      <MapView mode={mapMode} mapEngine={mapEngine} containerRef={setMapContainer} onToggleExpanded={toggleMap} />

      {!driving && (
        <PlannerPanel
          platform={platform}
          controller={routeController}
          realisticMode={settings.realisticMode}
          onRealisticModeChange={setRealisticMode}
          onStartDrive={() => setPhase('driving')}
        />
      )}

      {driving && route && renderer && (
        <DriveView
          platform={platform}
          route={route}
          renderer={renderer}
          mapEngine={mapEngine}
          coverage={coverage}
          settings={settings}
          onSettingsChange={setSettings}
          onExit={exitDrive}
          onToggleMap={toggleMap}
          onBottomInsetChange={setBottomInset}
        />
      )}

      {driving && (!route || !renderer) && (
        <div className={styles.loading} role="status">
          <span className={styles.spinner} /> Bilder werden geladen …
        </div>
      )}
    </div>
  );
}
