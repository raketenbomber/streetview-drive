import { useRef, useState, type DragEvent } from 'react';
import { APP_CONFIG } from '../../config/appConfig';
import type { RouteController } from '../../hooks/useRoute/useRoute';
import type { PlaceSuggestionProvider } from '../../services/places/PlaceSuggestionService';
import { cx } from '../../utils/format/classNames';
import controls from '../common/controls.module.css';
import { Icon } from '../common/Icon';
import { ImportPanel } from './ImportPanel';
import { PlaceInput } from './PlaceInput';
import styles from './RouteInput.module.css';

interface RouteInputProps {
  controller: RouteController;
  places: PlaceSuggestionProvider | null;
  /** Hinweis auf teurere Google-Abrechnung bei vielen Zwischenzielen. */
  showCostHints?: boolean;
}

function stopLabel(index: number, count: number): string {
  if (index === 0) return 'Start';
  if (index === count - 1) return 'Ziel';
  return `Zwischenziel ${index}`;
}

function stopBadge(index: number, count: number): string {
  if (index === 0) return 'A';
  if (index === count - 1) return 'B';
  return String(index);
}

/** Routeneingabe: Start, beliebig viele Zwischenziele (verschieb- und löschbar), Ziel. */
export function RouteInput({ controller, places, showCostHints = false }: RouteInputProps) {
  const { stops, status, error, updateStop, addVia, removeStop, moveStop, reverseStops, computeRoute, clearError } = controller;
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const count = stops.length;
  const computing = status === 'computing';
  const canAddVia = count - 2 < APP_CONFIG.route.maxIntermediates;
  const viaCount = count - 2;

  const submit = () => {
    if (!computing) void computeRoute();
  };

  const handleDrop = (event: DragEvent, index: number) => {
    event.preventDefault();
    if (dragIndex !== null) moveStop(dragIndex, index);
    setDragIndex(null);
    setDropIndex(null);
  };

  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <ol className={styles.stops}>
        {stops.map((stop, index) => {
          const isVia = index > 0 && index < count - 1;
          return (
            <li
              key={stop.id}
              ref={(element) => {
                if (element) rowRefs.current.set(stop.id, element);
                else rowRefs.current.delete(stop.id);
              }}
              className={cx(
                styles.stopRow,
                dragIndex === index && styles.dragging,
                dropIndex === index && dragIndex !== index && styles.dropTarget,
              )}
              onDragOver={(event) => {
                if (dragIndex === null) return;
                event.preventDefault();
                setDropIndex(index);
              }}
              onDrop={(event) => handleDrop(event, index)}
            >
              <span
                className={cx(styles.badge, index === 0 && styles.badgeStart, index === count - 1 && styles.badgeEnd)}
                aria-hidden="true"
              >
                {stopBadge(index, count)}
              </span>
              <PlaceInput
                value={stop.label}
                label={stopLabel(index, count)}
                placeholder={stopLabel(index, count)}
                places={places}
                autoFocus={index === 0 && stop.label === ''}
                onChange={(label) => {
                  updateStop(stop.id, { label, placeId: undefined, location: undefined });
                  if (error) clearError();
                }}
                onSelect={(suggestion) => updateStop(stop.id, { label: suggestion.fullText, placeId: suggestion.placeId })}
                onSubmit={submit}
              />
              <div className={styles.rowActions}>
                <div className={styles.moveStack}>
                  <button
                    type="button"
                    className={styles.moveButton}
                    onClick={() => moveStop(index, index - 1)}
                    disabled={index === 0}
                    aria-label={`${stopLabel(index, count)} nach oben verschieben`}
                    title="Nach oben"
                  >
                    <Icon name="chevronUp" size={14} strokeWidth={2.4} />
                  </button>
                  <button
                    type="button"
                    className={styles.moveButton}
                    onClick={() => moveStop(index, index + 1)}
                    disabled={index === count - 1}
                    aria-label={`${stopLabel(index, count)} nach unten verschieben`}
                    title="Nach unten"
                  >
                    <Icon name="chevronDown" size={14} strokeWidth={2.4} />
                  </button>
                </div>
                {isVia ? (
                  <button
                    type="button"
                    className={cx(controls.btn, controls.ghost, controls.danger, controls.icon, controls.small)}
                    onClick={() => removeStop(stop.id)}
                    aria-label={`${stopLabel(index, count)} entfernen`}
                    title="Entfernen"
                  >
                    <Icon name="trash" size={16} />
                  </button>
                ) : (
                  <span className={styles.actionSpacer} />
                )}
                <span
                  className={styles.dragHandle}
                  draggable
                  title="Ziehen zum Verschieben"
                  aria-hidden="true"
                  onDragStart={(event) => {
                    setDragIndex(index);
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', stop.id);
                    const row = rowRefs.current.get(stop.id);
                    if (row) event.dataTransfer.setDragImage(row, 24, 24);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDropIndex(null);
                  }}
                >
                  <Icon name="grip" size={16} />
                </span>
              </div>
            </li>
          );
        })}
      </ol>

      <div className={styles.listActions}>
        <button type="button" className={cx(controls.btn, controls.secondary, controls.small)} onClick={addVia} disabled={!canAddVia}>
          <Icon name="plus" size={16} /> Zwischenziel hinzufügen
        </button>
        <button
          type="button"
          className={cx(controls.btn, controls.ghost, controls.small)}
          onClick={reverseStops}
          title="Reihenfolge umkehren"
        >
          <Icon name="swap" size={16} /> Umkehren
        </button>
      </div>

      {showCostHints && viaCount > APP_CONFIG.route.proSkuIntermediateThreshold && (
        <p className={styles.hint}>
          <Icon name="info" size={15} /> Mehr als {APP_CONFIG.route.proSkuIntermediateThreshold} Zwischenziele werden von Google als
          teurerer „Pro“-Aufruf abgerechnet.
        </p>
      )}

      {error && (
        <div className={styles.error} role="alert">
          <Icon name="alert" size={18} />
          <span>{error}</span>
        </div>
      )}

      <button type="submit" className={cx(controls.btn, controls.primary, controls.large, controls.block)} disabled={computing}>
        {computing ? (
          <>
            <span className={controls.spinner} /> Route wird berechnet …
          </>
        ) : (
          <>
            <Icon name="route" size={19} /> Route berechnen
          </>
        )}
      </button>

      <ImportPanel controller={controller} />
    </form>
  );
}
