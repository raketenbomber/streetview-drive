import { cx } from '../../utils/format/classNames';
import styles from './StreetView.module.css';

interface StreetViewHostProps {
  visible: boolean;
  containerRef(element: HTMLDivElement | null): void;
}

/**
 * Container der Street View Engine. Bleibt dauerhaft im DOM (nur ausgeblendet), damit die
 * teuren Panorama-Instanzen zwischen Fahrten wiederverwendet werden können.
 */
export function StreetViewHost({ visible, containerRef }: StreetViewHostProps) {
  return (
    <div className={styles.host} style={{ visibility: visible ? 'visible' : 'hidden' }} aria-hidden={!visible}>
      <div ref={containerRef} className={styles.stage} data-veil="none" aria-label="Fahransicht" />
      <div className={cx(styles.vignette)} />
    </div>
  );
}
