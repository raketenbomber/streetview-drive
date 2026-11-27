import { PREPARATION_STEPS, type PreparationStepId, type PreparationStepState } from '../../playback/DriveSession/DriveSession';
import { cx } from '../../utils/format/classNames';
import { Icon } from '../common/Icon';
import styles from './PreparingOverlay.module.css';

interface PreparingOverlayProps {
  title: string;
  steps: Partial<Record<PreparationStepId, PreparationStepState>>;
}

/** Startsequenz der virtuellen Fahrt (Route analysieren … Fahrt beginnen). */
export function PreparingOverlay({ title, steps }: PreparingOverlayProps) {
  const done = PREPARATION_STEPS.filter((step) => {
    const state = steps[step.id];
    return state === 'done' || state === 'warning';
  }).length;
  return (
    <div className={styles.backdrop}>
      <div className={styles.card} role="status" aria-live="polite">
        <span className={styles.eyebrow}>Virtuelle Fahrt wird vorbereitet</span>
        <h2 className={styles.title}>{title}</h2>
        <div className={styles.progress}>
          <span style={{ width: `${(done / PREPARATION_STEPS.length) * 100}%` }} />
        </div>
        <ol className={styles.steps}>
          {PREPARATION_STEPS.map((step, index) => {
            const state = steps[step.id] ?? 'pending';
            return (
              <li key={step.id} className={cx(styles.step, styles[state])}>
                <span className={styles.icon}>
                  {state === 'done' ? (
                    <Icon name="check" size={14} strokeWidth={2.6} />
                  ) : state === 'warning' ? (
                    <Icon name="alert" size={14} />
                  ) : state === 'active' ? (
                    <span className={styles.spinner} />
                  ) : (
                    index + 1
                  )}
                </span>
                {step.label}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
