import { useCallback, useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { useProgressAnimation } from '../../hooks/useProgress/useProgressAnimation';
import type { PlaybackEngine } from '../../playback/PlaybackEngine/PlaybackEngine';
import { computeWaypointMarkers, fractionFromPointer } from '../../playback/ProgressEngine/ProgressEngine';
import type { PlaybackSnapshot } from '../../types/playback';
import { formatKmValue, formatPercent } from '../../utils/format';
import { cx } from '../../utils/format/classNames';
import styles from './ProgressBar.module.css';

interface ProgressBarProps {
  engine: PlaybackEngine;
  snapshot: PlaybackSnapshot;
}

/**
 * Live-Fortschritt: gekoppelt an die echte Routenposition (nicht an einen Timer),
 * flüssig animiert, anklickbar/ziehbar, mit anklickbaren Zwischenzielen.
 */
export function ProgressBar({ engine, snapshot }: ProgressBarProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const markers = useMemo(() => computeWaypointMarkers(engine.route), [engine]);
  const isDragging = useCallback(() => dragging.current, []);
  useProgressAnimation(engine, { track: trackRef, isDragging });

  const total = snapshot.totalDistance;

  const preview = (clientX: number) => {
    const track = trackRef.current;
    if (!track) return 0;
    const fraction = fractionFromPointer(clientX, track.getBoundingClientRect());
    const tooltip = tooltipRef.current;
    if (tooltip) {
      tooltip.textContent = `${formatKmValue(fraction * total)} km`;
      tooltip.style.setProperty('--hover', fraction.toFixed(4));
    }
    return fraction;
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    const fraction = preview(event.clientX);
    trackRef.current?.style.setProperty('--progress', fraction.toFixed(5));
    trackRef.current?.classList.add(styles.active ?? '');
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const fraction = preview(event.clientX);
    if (dragging.current) trackRef.current?.style.setProperty('--progress', fraction.toFixed(5));
  };

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>, commit: boolean) => {
    if (!dragging.current) return;
    dragging.current = false;
    trackRef.current?.classList.remove(styles.active ?? '');
    if (commit) engine.seekProgress(fractionFromPointer(event.clientX, event.currentTarget.getBoundingClientRect()));
  };

  return (
    <div className={styles.progress}>
      <div className={styles.header}>
        <span className="tabular">
          <strong>{formatKmValue(snapshot.currentDistance)}</strong> / {formatKmValue(total)} km
          <span className={styles.separator}>·</span>
          <strong>{formatPercent(snapshot.progress)}</strong>
        </span>
      </div>

      <div
        ref={trackRef}
        className={styles.track}
        role="slider"
        tabIndex={0}
        aria-label="Fortschritt der Route"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(snapshot.progress * 1000) / 10}
        aria-valuetext={`${formatKmValue(snapshot.currentDistance)} von ${formatKmValue(total)} Kilometern`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => finishDrag(event, true)}
        onPointerCancel={(event) => finishDrag(event, false)}
      >
        <div className={styles.rail}>
          <div className={styles.fill} />
        </div>
        {markers
          .filter((marker) => marker.kind === 'via')
          .map((marker) => (
            <button
              key={marker.index}
              type="button"
              className={cx(styles.marker, marker.fraction <= snapshot.progress && styles.markerPassed)}
              style={{ left: `${marker.fraction * 100}%` }}
              title={`${marker.name} · ${formatKmValue(marker.distance)} km`}
              aria-label={`Zu Zwischenziel ${marker.name} springen`}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => engine.seekToWaypoint(marker.index)}
            >
              <span className={styles.markerLabel}>{marker.name}</span>
            </button>
          ))}
        <div className={styles.knobTrack} aria-hidden="true">
          <div className={styles.knob} />
        </div>
        <div ref={tooltipRef} className={styles.tooltip} aria-hidden="true" />
      </div>

      <div className={cx(styles.scale, 'tabular')}>
        <span>Start · 0 km</span>
        <span>Ziel · {formatKmValue(total)} km</span>
      </div>
    </div>
  );
}
