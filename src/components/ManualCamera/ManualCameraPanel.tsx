import { APP_CONFIG } from '../../config/appConfig';
import type { PlaybackEngine } from '../../playback/PlaybackEngine/PlaybackEngine';
import type { PlaybackSnapshot } from '../../types/playback';
import { cx } from '../../utils/format/classNames';
import { Icon, type IconName } from '../common/Icon';
import styles from './ManualCameraPanel.module.css';

const cam = APP_CONFIG.camera;

/**
 * Manuelle Kamerasteuerung (sichtbar bei Pause oder manueller Kamera). Ziehen/Scrollen
 * direkt in Street View funktioniert ebenfalls.
 */
export function ManualCameraPanel({ engine, snapshot }: { engine: PlaybackEngine; snapshot: PlaybackSnapshot }) {
  const manual = snapshot.cameraMode === 'manual';
  const modeLabel = snapshot.cameraMode === 'manual' ? 'Manuell' : snapshot.cameraMode === 'returning' ? 'Richtet aus …' : 'Automatisch';
  const buttons: Array<{ icon: IconName; label: string; action: () => void }> = [
    { icon: 'rotateLeft', label: 'Nach links drehen', action: () => engine.nudgeCamera({ heading: -cam.manualStepDeg }) },
    { icon: 'rotateRight', label: 'Nach rechts drehen', action: () => engine.nudgeCamera({ heading: cam.manualStepDeg }) },
    { icon: 'arrowUp', label: 'Nach oben schauen', action: () => engine.nudgeCamera({ pitch: cam.manualPitchStepDeg }) },
    { icon: 'arrowDown', label: 'Nach unten schauen', action: () => engine.nudgeCamera({ pitch: -cam.manualPitchStepDeg }) },
    { icon: 'zoomIn', label: 'Hineinzoomen', action: () => engine.nudgeCamera({ zoom: cam.manualZoomStep }) },
    { icon: 'zoomOut', label: 'Herauszoomen', action: () => engine.nudgeCamera({ zoom: -cam.manualZoomStep }) },
    { icon: 'chevronLeft', label: 'Vorheriges Panorama', action: () => engine.stepPanorama(-1) },
    { icon: 'chevronRight', label: 'Nächstes Panorama', action: () => engine.stepPanorama(1) },
  ];

  return (
    <div className={styles.panel} aria-label="Kamera">
      <div className={styles.header}>
        <Icon name="camera" size={16} />
        <span>Kamera</span>
        <span className={cx(styles.mode, manual && styles.modeManual)}>{modeLabel}</span>
      </div>
      <div className={styles.grid}>
        {buttons.map((button) => (
          <button key={button.label} className={styles.button} onClick={button.action} title={button.label} aria-label={button.label}>
            <Icon name={button.icon} size={18} />
          </button>
        ))}
      </div>
      {manual && (
        <button className={styles.auto} onClick={() => engine.enableAutoCamera()} title="Kamera wieder in Fahrtrichtung (C)">
          <Icon name="navigation" size={15} /> Automatische Kamera wieder aktivieren
        </button>
      )}
    </div>
  );
}
