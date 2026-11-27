import type { PlaybackSnapshot } from '../../types/playback';
import { formatKmValue, formatPercent } from '../../utils/format';
import { cx } from '../../utils/format/classNames';
import controls from '../common/controls.module.css';
import { Icon } from '../common/Icon';
import styles from './CompletionOverlay.module.css';

interface CompletionOverlayProps {
  snapshot: PlaybackSnapshot;
  destination: string;
  onRestart(): void;
  onOverview(): void;
}

/** Abschluss bei 100 %. */
export function CompletionOverlay({ snapshot, destination, onRestart, onOverview }: CompletionOverlayProps) {
  return (
    <div className={styles.backdrop}>
      <div className={styles.card} role="dialog" aria-modal="false" aria-labelledby="completion-title">
        <div className={styles.badge}>
          <Icon name="flag" size={26} />
        </div>
        <h2 id="completion-title" className={styles.title}>
          Route abgeschlossen
        </h2>
        <p className={styles.destination}>Angekommen in {destination}</p>
        <p className={cx(styles.summary, 'tabular')}>
          {formatKmValue(snapshot.totalDistance)} km / {formatKmValue(snapshot.totalDistance)} km · {formatPercent(1)}
        </p>
        <div className={styles.bar}>
          <span />
        </div>
        <div className={styles.actions}>
          <button className={cx(controls.btn, controls.primary, controls.large, controls.block)} onClick={onRestart} autoFocus>
            <Icon name="restart" size={18} /> Route erneut abfahren
          </button>
          <button className={cx(controls.btn, controls.secondary, controls.block)} onClick={onOverview}>
            <Icon name="map" size={18} /> Zur Routenübersicht
          </button>
        </div>
      </div>
    </div>
  );
}
