import type { PlaybackSnapshot } from '../../types/playback';
import { Icon } from '../common/Icon';
import styles from './StreetView.module.css';

/** Zentrale Statusmeldungen über Street View (Laden, fehlende Abdeckung, Pause). */
export function StatusOverlay({ snapshot }: { snapshot: PlaybackSnapshot }) {
  if (snapshot.inCoverageGap) {
    return (
      <div className={styles.status} role="status">
        <Icon name="alert" size={22} className={styles.statusWarn} />
        <div>
          <strong>Für diesen Abschnitt sind momentan keine Straßenbilder verfügbar.</strong>
          <span>Die Fahrt wird automatisch fortgesetzt …</span>
        </div>
      </div>
    );
  }
  if (snapshot.isBuffering) {
    return (
      <div className={styles.status} role="status">
        <span className={styles.spinner} />
        <div>
          <strong>Bilder werden geladen …</strong>
          {snapshot.bufferingReason === 'metadata' && <span>Aufnahmen entlang der Route werden gesucht</span>}
        </div>
      </div>
    );
  }
  if (snapshot.status === 'paused') {
    return (
      <div className={styles.pausedChip} role="status">
        <Icon name="pause" size={14} /> Pausiert
      </div>
    );
  }
  return null;
}
