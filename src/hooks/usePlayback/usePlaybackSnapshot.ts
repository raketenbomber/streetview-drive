import { useEffect, useState } from 'react';
import { APP_CONFIG } from '../../config/appConfig';
import type { PlaybackEngine } from '../../playback/PlaybackEngine/PlaybackEngine';
import type { PlaybackSnapshot } from '../../types/playback';

/**
 * Liest den Zustand der Playback Engine für React. Kontinuierliche Werte (km, %, km/h)
 * werden gedrosselt aktualisiert, diskrete Änderungen (Play/Pause, Seek …) sofort.
 * Flüssige 60-fps-Elemente (Fortschrittsbalken, Karte) nutzen stattdessen `engine.onFrame`.
 */
export function usePlaybackSnapshot(engine: PlaybackEngine | null): PlaybackSnapshot | null {
  const [snapshot, setSnapshot] = useState<PlaybackSnapshot | null>(null);

  useEffect(() => {
    if (!engine) {
      setSnapshot(null);
      return;
    }
    const interval = 1000 / APP_CONFIG.playback.uiUpdatesPerSecond;
    let lastEmit = 0;
    let lastVersion = -1;
    let timer: number | null = null;

    const emit = () => {
      timer = null;
      lastEmit = performance.now();
      const next = engine.getSnapshot();
      lastVersion = next.discreteVersion;
      setSnapshot(next);
    };
    emit();

    const unsubscribe = engine.subscribe(() => {
      if (engine.getSnapshot().discreteVersion !== lastVersion) {
        if (timer) window.clearTimeout(timer);
        emit();
        return;
      }
      const elapsed = performance.now() - lastEmit;
      if (elapsed >= interval) emit();
      else if (!timer) timer = window.setTimeout(emit, interval - elapsed);
    });
    return () => {
      unsubscribe();
      if (timer) window.clearTimeout(timer);
    };
  }, [engine]);

  return snapshot;
}
