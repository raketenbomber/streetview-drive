import type { PlaybackEngine } from '../../playback/PlaybackEngine/PlaybackEngine';
import type { PlaybackSnapshot } from '../../types/playback';
import { formatDistance } from '../../utils/format';
import { cx } from '../../utils/format/classNames';
import { Icon } from '../common/Icon';
import styles from './PlaybackControls.module.css';

/** ⏮ ↻ ▶/⏸ ⏭ – Transportsteuerung der Fahrt. */
export function PlaybackControls({ engine, snapshot }: { engine: PlaybackEngine; snapshot: PlaybackSnapshot }) {
  const skip = formatDistance(engine.skipStep());
  const playing = snapshot.isPlaying;
  return (
    <div className={styles.controls} role="group" aria-label="Wiedergabe">
      <button className={styles.button} onClick={() => engine.restart()} title="Neustart (R)" aria-label="Neustart">
        <Icon name="restart" size={19} />
      </button>
      <button className={styles.button} onClick={() => engine.skip(-1)} title={`Zurück: ${skip} (←)`} aria-label={`${skip} zurück`}>
        <Icon name="skipBack" size={20} />
      </button>
      <button
        className={cx(styles.button, styles.play)}
        onClick={() => engine.togglePlay()}
        title={playing ? 'Pause (Leertaste)' : 'Abspielen (Leertaste)'}
        aria-label={playing ? 'Pause' : 'Abspielen'}
      >
        {snapshot.isBuffering && playing ? <span className={styles.ring} /> : null}
        <Icon name={playing ? 'pause' : 'play'} size={24} />
      </button>
      <button className={styles.button} onClick={() => engine.skip(1)} title={`Weiter: ${skip} (→)`} aria-label={`${skip} weiter`}>
        <Icon name="skipForward" size={20} />
      </button>
      <button
        className={styles.button}
        onClick={() => engine.stepPanorama(1)}
        title="Nächstes Panorama (Umschalt + →)"
        aria-label="Nächstes Panorama"
      >
        <Icon name="chevronRight" size={19} />
      </button>
    </div>
  );
}
