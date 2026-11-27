import { useEffect, useRef, useState } from 'react';
import { APP_CONFIG } from '../../config/appConfig';
import type { PlaybackEngine } from '../../playback/PlaybackEngine/PlaybackEngine';
import type { PlaybackSnapshot } from '../../types/playback';
import { formatPlaybackSpeed } from '../../utils/format';
import { cx } from '../../utils/format/classNames';
import { Icon } from '../common/Icon';
import styles from './SpeedControl.module.css';

interface SpeedControlProps {
  engine: PlaybackEngine;
  snapshot: PlaybackSnapshot;
}

/** Zeitraffer (0,25x–4x) und virtuelle Fahrzeuggeschwindigkeit – getrennt einstellbar. */
export function SpeedControl({ engine, snapshot }: SpeedControlProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const speeds = APP_CONFIG.playback.speeds;
  const index = snapshot.playbackSpeedIndex;

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [menuOpen]);

  const setSpeed = (next: number) => engine.setPlaybackSpeedIndex(next);

  return (
    <div className={styles.wrapper}>
      <div className={styles.group} role="group" aria-label="Wiedergabegeschwindigkeit">
        <button
          className={styles.step}
          onClick={() => setSpeed(index - 1)}
          disabled={index <= 0}
          title="Langsamer (−)"
          aria-label="Wiedergabe langsamer"
        >
          <Icon name="minus" size={16} />
        </button>
        <div className={styles.menuAnchor} ref={menuRef}>
          <button
            className={cx(styles.value, 'tabular')}
            onClick={() => setMenuOpen((open) => !open)}
            aria-haspopup="listbox"
            aria-expanded={menuOpen}
            title="Wiedergabegeschwindigkeit"
          >
            {formatPlaybackSpeed(snapshot.playbackSpeed)}
          </button>
          {menuOpen && (
            <ul className={styles.menu} role="listbox" aria-label="Wiedergabegeschwindigkeit wählen">
              {speeds.map((speed, speedIndex) => (
                <li key={speed}>
                  <button
                    role="option"
                    aria-selected={speedIndex === index}
                    className={cx(styles.menuItem, speedIndex === index && styles.menuItemActive)}
                    onClick={() => {
                      setSpeed(speedIndex);
                      setMenuOpen(false);
                    }}
                  >
                    {formatPlaybackSpeed(speed)}
                    {speedIndex === index && <Icon name="check" size={14} />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button
          className={styles.step}
          onClick={() => setSpeed(index + 1)}
          disabled={index >= speeds.length - 1}
          title="Schneller (+)"
          aria-label="Wiedergabe schneller"
        >
          <Icon name="plus" size={16} />
        </button>
      </div>

      <div className={styles.group} role="group" aria-label="Fahrzeuggeschwindigkeit">
        <button
          className={cx(styles.chip, snapshot.realisticMode && styles.chipActive)}
          onClick={() => engine.setRealisticMode(!snapshot.realisticMode)}
          aria-pressed={snapshot.realisticMode}
          title="Realistische Fahrt: Tempo nach Straßentyp und Kurven"
        >
          <Icon name="gauge" size={15} /> Realistisch
        </button>
        {!snapshot.realisticMode && (
          <>
            <button
              className={styles.step}
              onClick={() => engine.changeCruiseSpeed(-1)}
              disabled={snapshot.cruiseSpeedKmh <= APP_CONFIG.vehicle.minCruiseKmh}
              aria-label="Fahrzeug langsamer"
            >
              <Icon name="minus" size={16} />
            </button>
            <span className={cx(styles.cruise, 'tabular')}>{snapshot.cruiseSpeedKmh} km/h</span>
            <button
              className={styles.step}
              onClick={() => engine.changeCruiseSpeed(1)}
              disabled={snapshot.cruiseSpeedKmh >= APP_CONFIG.vehicle.maxCruiseKmh}
              aria-label="Fahrzeug schneller"
            >
              <Icon name="plus" size={16} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
