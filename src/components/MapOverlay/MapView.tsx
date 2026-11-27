import { useEffect, useState } from 'react';
import type { MapEngine, MapMode } from '../../types/map';
import { cx } from '../../utils/format/classNames';
import { Icon } from '../common/Icon';
import styles from './MapView.module.css';

interface MapViewProps {
  mode: MapMode;
  mapEngine: MapEngine | null;
  containerRef(element: HTMLDivElement | null): void;
  onToggleExpanded(): void;
}

/**
 * Persistenter Kartencontainer: Vollbild in der Planung, Overlay unten rechts während der Fahrt
 * (optional vergrößert). Dieselbe Karteninstanz wird nur umgestellt, nicht neu geladen.
 */
export function MapView({ mode, mapEngine, containerRef, onToggleExpanded }: MapViewProps) {
  const [following, setFollowing] = useState(true);

  useEffect(() => {
    if (!mapEngine) return;
    setFollowing(mapEngine.isFollowing());
    return mapEngine.onFollowChange(setFollowing);
  }, [mapEngine]);

  const driving = mode !== 'planner';

  return (
    <div className={cx(styles.host, styles[mode])}>
      <div ref={containerRef} className={styles.map} />
      {driving && (
        <div className={styles.controls}>
          {!following && (
            <button className={styles.control} onClick={() => mapEngine?.setFollow(true)} title="Auf Fahrzeug zentrieren" aria-label="Auf Fahrzeug zentrieren">
              <Icon name="crosshair" size={17} />
            </button>
          )}
          <button
            className={styles.control}
            onClick={onToggleExpanded}
            title={mode === 'drive-expanded' ? 'Karte verkleinern (M)' : 'Karte vergrößern (M)'}
            aria-label={mode === 'drive-expanded' ? 'Karte verkleinern' : 'Karte vergrößern'}
          >
            <Icon name={mode === 'drive-expanded' ? 'minimize' : 'maximize'} size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
