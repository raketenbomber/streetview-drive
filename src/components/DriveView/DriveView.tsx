import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useKeyboardShortcuts } from '../../hooks/useKeyboard/useKeyboardShortcuts';
import { usePlaybackSnapshot } from '../../hooks/usePlayback/usePlaybackSnapshot';
import { DriveSession, type PreparationStepId, type PreparationStepState } from '../../playback/DriveSession/DriveSession';
import type { PlatformServices } from '../../services/platform/types';
import type { MapEngine } from '../../types/map';
import type { RouteData } from '../../types/route';
import type { CoverageReport, PanoramaRenderer } from '../../types/streetview';
import { formatDistance } from '../../utils/format';
import { cx } from '../../utils/format/classNames';
import controls from '../common/controls.module.css';
import { Icon } from '../common/Icon';
import { CompletionOverlay } from '../CompletionOverlay/CompletionOverlay';
import { LiveStats, Speedometer } from '../LiveStats/LiveStats';
import { ManualCameraPanel } from '../ManualCamera/ManualCameraPanel';
import { useNotices } from '../Notices/noticeContext';
import { PlaybackControls } from '../PlaybackControls/PlaybackControls';
import { PreparingOverlay } from '../PreparingOverlay/PreparingOverlay';
import { ProgressBar } from '../ProgressBar/ProgressBar';
import { SpeedControl } from '../SpeedControl/SpeedControl';
import { StatusOverlay } from '../StreetView/StatusOverlay';
import { ShortcutHelp } from './ShortcutHelp';
import styles from './DriveView.module.css';

export interface DriveSettings {
  realisticMode: boolean;
  cruiseSpeedKmh: number;
  playbackSpeedIndex: number;
}

interface DriveViewProps {
  platform: PlatformServices;
  route: RouteData;
  renderer: PanoramaRenderer;
  mapEngine: MapEngine | null;
  coverage: CoverageReport | null;
  settings: DriveSettings;
  onSettingsChange(settings: DriveSettings): void;
  onExit(): void;
  onToggleMap(): void;
  onBottomInsetChange(pixels: number): void;
}

/** Fahransicht: Street View im Mittelpunkt, darüber das HUD. Die Fahrt selbst rechnet die Engine. */
export function DriveView({
  platform,
  route,
  renderer,
  mapEngine,
  coverage,
  settings,
  onSettingsChange,
  onExit,
  onToggleMap,
  onBottomInsetChange,
}: DriveViewProps) {
  const notices = useNotices();
  const noticesRef = useRef(notices);
  noticesRef.current = notices;
  const initialSettings = useRef(settings);
  const coverageRatio = coverage?.state === 'done' ? coverage.ratio : null;
  const coverageRef = useRef(coverageRatio);
  coverageRef.current = coverageRatio;

  const [session, setSession] = useState<DriveSession | null>(null);
  const [steps, setSteps] = useState<Partial<Record<PreparationStepId, PreparationStepState>>>({});
  const [prepared, setPrepared] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const bottomRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const created = new DriveSession({
      route,
      platform,
      renderer,
      mapEngine,
      ...initialSettings.current,
      knownCoverage: coverageRef.current,
    });
    let active = true;
    setSession(created);
    setSteps({});
    setPrepared(false);

    const offEvents = created.engine.onEvent((event) => {
      if (event.type === 'waypoint-reached') {
        noticesRef.current.notify(`Zwischenziel erreicht: ${event.name}`, { tone: 'success' });
      } else if (event.type === 'panorama-skipped') {
        console.warn(`Panorama ${event.panoId} konnte nicht geladen werden und wird übersprungen.`);
      }
    });

    created
      .prepare((id, state) => active && setSteps((current) => ({ ...current, [id]: state })), { autoplay: true })
      .then(({ streetViewReady }) => {
        if (!active) return;
        setPrepared(true);
        if (!streetViewReady) {
          noticesRef.current.notify('Am Startpunkt sind keine Straßenbilder verfügbar – die Fahrt beginnt trotzdem.', { tone: 'warning' });
        }
      })
      .catch(() => {
        // Fahrt wurde während der Vorbereitung beendet
      });

    return () => {
      active = false;
      offEvents();
      created.destroy();
      setSession(null);
    };
  }, [platform, route, renderer, mapEngine]);

  const engine = session?.engine ?? null;
  const snapshot = usePlaybackSnapshot(engine);

  // Einstellungen für die nächste Fahrt merken
  const realistic = snapshot?.realisticMode;
  const cruise = snapshot?.cruiseSpeedKmh;
  const speedIndex = snapshot?.playbackSpeedIndex;
  const onSettingsChangeRef = useRef(onSettingsChange);
  onSettingsChangeRef.current = onSettingsChange;
  useEffect(() => {
    if (realistic === undefined || cruise === undefined || speedIndex === undefined) return;
    onSettingsChangeRef.current({ realisticMode: realistic, cruiseSpeedKmh: cruise, playbackSpeedIndex: speedIndex });
  }, [realistic, cruise, speedIndex]);

  // Höhe der unteren Leiste an das Layout melden (Kartenposition)
  const hasHud = engine !== null && snapshot !== null;
  useLayoutEffect(() => {
    const element = bottomRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => onBottomInsetChange(element.getBoundingClientRect().height + 16));
    observer.observe(element);
    return () => observer.disconnect();
  }, [onBottomInsetChange, hasHud]);

  useKeyboardShortcuts(
    {
      Space: () => engine?.togglePlay(),
      ArrowLeft: () => engine?.skip(-1),
      ArrowRight: () => engine?.skip(1),
      'Shift+ArrowLeft': () => engine?.stepPanorama(-1),
      'Shift+ArrowRight': () => engine?.stepPanorama(1),
      '+': () => engine?.changePlaybackSpeed(1),
      '-': () => engine?.changePlaybackSpeed(-1),
      r: () => engine?.restart(),
      c: () => engine?.enableAutoCamera(),
      m: () => onToggleMap(),
      Escape: () => (helpOpen ? setHelpOpen(false) : onExit()),
      '?': () => setHelpOpen((open) => !open),
    },
    engine !== null,
  );

  const nextWaypoint = useMemo(() => {
    if (!snapshot) return null;
    const next = route.waypoints.find((waypoint) => waypoint.distance > snapshot.currentDistance + 1);
    return next ? { name: next.name, distance: next.distance - snapshot.currentDistance, kind: next.kind } : null;
  }, [route, snapshot]);

  const showCamera = snapshot && snapshot.status !== 'finished' && (snapshot.status === 'paused' || snapshot.cameraMode !== 'auto');
  const destination = route.waypoints[route.waypoints.length - 1]?.name ?? 'Ziel';

  return (
    <div className={styles.hud}>
      <header className={styles.top}>
        <button className={cx(controls.btn, controls.secondary, styles.glassButton)} onClick={onExit} title="Fahrt verlassen (Esc)">
          <Icon name="chevronLeft" size={18} /> Übersicht
        </button>
        <div className={styles.titleBlock}>
          <span className={styles.routeTitle}>{route.title}</span>
          {nextWaypoint && (
            <span className={cx(styles.nextWaypoint, 'tabular')}>
              <Icon name={nextWaypoint.kind === 'end' ? 'flag' : 'pin'} size={13} />
              {nextWaypoint.kind === 'end' ? 'Ziel' : 'Nächstes Ziel'}: {nextWaypoint.name} · {formatDistance(nextWaypoint.distance)}
            </span>
          )}
        </div>
        <div className={styles.topActions}>
          {platform.kind === 'demo' && (
            <span className={styles.demoChip}>
              <Icon name="sparkles" size={13} /> Demo
            </span>
          )}
          <button
            className={cx(controls.btn, controls.secondary, controls.icon, styles.glassButton)}
            onClick={() => setHelpOpen((open) => !open)}
            title="Tastenkürzel (?)"
            aria-label="Tastenkürzel anzeigen"
            aria-expanded={helpOpen}
          >
            <Icon name="keyboard" size={18} />
          </button>
        </div>
      </header>

      {helpOpen && <ShortcutHelp onClose={() => setHelpOpen(false)} />}

      <div className={styles.center}>{snapshot && prepared && <StatusOverlay snapshot={snapshot} />}</div>

      {engine && snapshot && showCamera && (
        <div className={styles.side}>
          <ManualCameraPanel engine={engine} snapshot={snapshot} />
        </div>
      )}

      {engine && snapshot && (
        <footer ref={bottomRef} className={styles.bottom}>
          <div className={styles.readout}>
            <Speedometer snapshot={snapshot} />
            <LiveStats snapshot={snapshot} />
          </div>
          <ProgressBar engine={engine} snapshot={snapshot} />
          <div className={styles.controlsRow}>
            <SpeedControl engine={engine} snapshot={snapshot} />
            <PlaybackControls engine={engine} snapshot={snapshot} />
            <div className={styles.rowEnd}>
              <button className={cx(controls.btn, controls.ghost, controls.small)} onClick={onToggleMap} title="Karte vergrößern/verkleinern (M)">
                <Icon name="map" size={16} /> Karte
              </button>
            </div>
          </div>
        </footer>
      )}

      {!prepared && <PreparingOverlay title={route.title} steps={steps} />}

      {engine && snapshot?.status === 'finished' && (
        <CompletionOverlay snapshot={snapshot} destination={destination} onRestart={() => engine.restart()} onOverview={onExit} />
      )}
    </div>
  );
}
