import { useEffect, useMemo, useState } from 'react';
import { APP_CONFIG } from '../../config/appConfig';
import { SpeedProfile } from '../../playback/SpeedController/SpeedProfile';
import type { CachedPanoramaSource } from '../../services/cache/PanoramaCache';
import type { RouteData } from '../../types/route';
import type { CoverageReport } from '../../types/streetview';
import { formatDistance, formatDuration, formatKmValue } from '../../utils/format';
import { cx } from '../../utils/format/classNames';
import controls from '../common/controls.module.css';
import { Icon } from '../common/Icon';
import styles from './RouteOverview.module.css';

interface RouteOverviewProps {
  route: RouteData;
  coverage: CoverageReport | null;
  panoramaSource: CachedPanoramaSource;
  realisticMode: boolean;
  onRealisticModeChange(value: boolean): void;
  onStart(): void;
  onEdit(): void;
}

function useRequestStats(source: CachedPanoramaSource) {
  const [stats, setStats] = useState(() => ({ ...source.stats }));
  useEffect(() => {
    let timer: number | null = null;
    const unsubscribe = source.onStats(() => {
      timer ??= window.setTimeout(() => {
        timer = null;
        setStats({ ...source.stats });
      }, 250);
    });
    return () => {
      unsubscribe();
      if (timer) window.clearTimeout(timer);
    };
  }, [source]);
  return stats;
}

function estimateDuration(route: RouteData): number {
  if (route.estimatedDuration) return route.estimatedDuration;
  const vehicle = APP_CONFIG.vehicle;
  return SpeedProfile.build(route.track, route.speedSegments, {
    resolution: 25,
    fallbackSpeedKmh: vehicle.fallbackSpeedKmh,
    accelerationMps2: vehicle.accelerationMps2,
    decelerationMps2: vehicle.decelerationMps2,
    lateralAccelerationMps2: vehicle.lateralAccelerationMps2,
    startSpeedKmh: vehicle.startSpeedKmh,
    endSpeedKmh: vehicle.endSpeedKmh,
  }).totalTime;
}

/** Routenübersicht vor dem Start (Strecke, Fahrzeit, Zwischenziele, Street-View-Abdeckung). */
export function RouteOverview({
  route,
  coverage,
  panoramaSource,
  realisticMode,
  onRealisticModeChange,
  onStart,
  onEdit,
}: RouteOverviewProps) {
  const duration = useMemo(() => estimateDuration(route), [route]);
  const stats = useRequestStats(panoramaSource);
  const viaCount = route.waypoints.filter((w) => w.kind === 'via').length;
  const coveragePercent = coverage ? Math.round(coverage.ratio * 100) : null;
  const coverageDone = coverage?.state === 'done';
  const lowCoverage = coverageDone && coverage.ratio < 0.5;

  return (
    <div className={styles.overview}>
      <header className={styles.header}>
        <span className={styles.eyebrow}>Route</span>
        <h2 className={styles.title}>{route.title}</h2>
      </header>

      <ol className={styles.timeline}>
        {route.waypoints.map((waypoint, index) => (
          <li key={`${waypoint.name}-${index}`} className={cx(styles.waypoint, styles[waypoint.kind])}>
            <span className={styles.dot} aria-hidden="true" />
            <span className={styles.waypointName}>{waypoint.name}</span>
            <span className={cx(styles.waypointDistance, 'tabular')}>{formatKmValue(waypoint.distance)} km</span>
          </li>
        ))}
      </ol>

      <dl className={styles.stats}>
        <div>
          <dt>Strecke</dt>
          <dd className="tabular">{formatDistance(route.totalDistance)}</dd>
        </div>
        <div>
          <dt>Fahrzeit</dt>
          <dd className="tabular">{formatDuration(duration)}</dd>
        </div>
        <div>
          <dt>Zwischenziele</dt>
          <dd className="tabular">{viaCount}</dd>
        </div>
        <div>
          <dt>Bildabdeckung</dt>
          <dd className={cx('tabular', lowCoverage && styles.warn)}>
            {coveragePercent === null ? '–' : coverageDone ? `${coveragePercent} %` : `≈ ${coveragePercent} %`}
          </dd>
          {coverage && !coverageDone && coverage.state !== 'error' && (
            <div className={styles.coverageBar} aria-label="Abdeckung wird geprüft">
              <span style={{ width: `${(coverage.checked / Math.max(1, coverage.total)) * 100}%` }} />
            </div>
          )}
        </div>
      </dl>

      {coverage && !coverageDone && coverage.state !== 'error' && (
        <p className={styles.note}>
          <span className={controls.spinner} /> Bildabdeckung wird geprüft ({coverage.checked}/{coverage.total} Stichproben)
        </p>
      )}
      {coverageDone && coverage.gaps.length > 0 && (
        <p className={styles.note}>
          <Icon name="alert" size={15} className={styles.noteWarn} />
          {coverage.gaps.length === 1 ? 'Ein Abschnitt' : `${coverage.gaps.length} Abschnitte`} ohne Straßenbilder – auf der Karte orange markiert.
          Diese werden während der Fahrt zügig überbrückt.
        </p>
      )}
      {lowCoverage && (
        <p className={styles.note}>
          <Icon name="alert" size={15} className={styles.noteWarn} />
          Für große Teile dieser Route sind momentan keine Straßenbilder verfügbar.
        </p>
      )}
      {route.warnings.map((warning) => (
        <p key={warning} className={styles.note}>
          <Icon name="info" size={15} />
          {warning}
        </p>
      ))}

      <label className={styles.toggle}>
        <input type="checkbox" checked={realisticMode} onChange={(event) => onRealisticModeChange(event.target.checked)} />
        <span className={styles.switch} aria-hidden="true" />
        <span>
          <strong>Realistische Fahrt</strong>
          <small>Tempo nach Straßentyp und Kurven (Stadt, Landstraße, Autobahn)</small>
        </span>
      </label>

      <button className={cx(controls.btn, controls.primary, controls.large, controls.block, styles.startButton)} onClick={onStart}>
        <Icon name="play" size={18} /> Virtuelle Fahrt starten
      </button>
      <button className={cx(controls.btn, controls.ghost, controls.block)} onClick={onEdit}>
        <Icon name="chevronLeft" size={18} /> Route bearbeiten
      </button>

      <p className={cx(styles.apiStats, 'tabular')} title="Street-View-Metadatenabfragen in dieser Sitzung">
        Street-View-Abfragen: {stats.apiRequests} · aus dem Cache: {stats.cacheHits}
      </p>
    </div>
  );
}
