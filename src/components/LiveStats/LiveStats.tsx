import type { PlaybackSnapshot } from '../../types/playback';
import type { RoadClass } from '../../types/route';
import { formatDistance, formatDuration, formatEta, formatPlaybackSpeed, formatSpeed } from '../../utils/format';
import { cx } from '../../utils/format/classNames';
import styles from './LiveStats.module.css';

const ROAD_LABELS: Record<RoadClass, string> = {
  urban: 'Stadt',
  rural: 'Landstraße',
  highway: 'Autobahn',
  unknown: '',
};

/** Tacho mit virtueller Geschwindigkeit. */
export function Speedometer({ snapshot }: { snapshot: PlaybackSnapshot }) {
  const roadLabel = snapshot.realisticMode ? ROAD_LABELS[snapshot.roadClass] : 'Konstant';
  return (
    <div className={styles.speedometer} aria-label={`${formatSpeed(snapshot.currentSpeed)} Kilometer pro Stunde`}>
      <span className={cx(styles.speedValue, 'tabular')}>{formatSpeed(snapshot.currentSpeed)}</span>
      <span className={styles.speedUnit}>
        km/h
        {roadLabel && <em>{roadLabel}</em>}
        {snapshot.playbackSpeed !== 1 && <em className={styles.timelapse}>{formatPlaybackSpeed(snapshot.playbackSpeed)} Zeitraffer</em>}
      </span>
    </div>
  );
}

/** Live-Werte rechts im HUD (Strecke und Fortschritt stehen direkt über dem Fortschrittsbalken). */
export function LiveStats({ snapshot }: { snapshot: PlaybackSnapshot }) {
  const eta = snapshot.status === 'finished' ? '–' : formatEta(snapshot.estimatedTimeRemaining);
  return (
    <dl className={styles.stats}>
      <div>
        <dt>Verbleibend</dt>
        <dd className="tabular">{formatDistance(snapshot.remainingDistance)}</dd>
      </div>
      <div title="Restdauer der virtuellen Fahrt bei aktueller Wiedergabegeschwindigkeit">
        <dt>Restzeit</dt>
        <dd className="tabular">{snapshot.status === 'finished' ? '–' : formatDuration(snapshot.estimatedTimeRemaining)}</dd>
      </div>
      <div title="Ankunft der virtuellen Fahrt bei aktueller Wiedergabegeschwindigkeit">
        <dt>ETA</dt>
        <dd className="tabular">{eta}</dd>
      </div>
    </dl>
  );
}
