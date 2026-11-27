import { useEffect, useRef, type RefObject } from 'react';
import type { PlaybackEngine } from '../../playback/PlaybackEngine/PlaybackEngine';
import { ProgressAnimator } from '../../playback/ProgressEngine/ProgressEngine';

/**
 * Bewegt Füllung und Positionsmarker des Fortschrittsbalkens in jedem Animationsframe –
 * direkt am DOM, ohne React-Rendering. Gekoppelt an die echte Routenposition der Engine.
 */
export function useProgressAnimation(
  engine: PlaybackEngine | null,
  targets: {
    track: RefObject<HTMLElement | null>;
    /** Während des Ziehens zeigt der Balken die Vorschau statt der Engine-Position */
    isDragging: () => boolean;
  },
): void {
  const animator = useRef(new ProgressAnimator());
  const isDraggingRef = useRef(targets.isDragging);
  isDraggingRef.current = targets.isDragging;
  const trackRef = targets.track;

  useEffect(() => {
    if (!engine) return;
    let last = performance.now();
    animator.current.snap(engine.getSnapshot().progress);
    const apply = (value: number) => trackRef.current?.style.setProperty('--progress', value.toFixed(5));
    apply(animator.current.value);

    return engine.onFrame((frame) => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (isDraggingRef.current()) return;
      apply(animator.current.update(frame.progress, dt));
    });
  }, [engine, trackRef]);
}
