import { useState } from 'react';
import type { RouteController } from '../../hooks/useRoute/useRoute';
import type { PlatformServices } from '../../services/platform/types';
import type { RouteData } from '../../types/route';
import { cx } from '../../utils/format/classNames';
import controls from '../common/controls.module.css';
import { Icon } from '../common/Icon';
import { RouteInput } from '../RouteInput/RouteInput';
import { RouteOverview } from '../RouteOverview/RouteOverview';
import styles from './PlannerPanel.module.css';

interface PlannerPanelProps {
  platform: PlatformServices;
  controller: RouteController;
  realisticMode: boolean;
  onRealisticModeChange(value: boolean): void;
  onStartDrive(): void;
}

/** Schwebendes Planungs-Panel: Eingabe → Übersicht. */
export function PlannerPanel({ platform, controller, realisticMode, onRealisticModeChange, onStartDrive }: PlannerPanelProps) {
  const { route } = controller;
  const [editing, setEditing] = useState(route === null);
  const [shownRoute, setShownRoute] = useState<RouteData | null>(route);

  // Neue Route berechnet → automatisch zur Übersicht wechseln
  if (route !== shownRoute) {
    setShownRoute(route);
    if (route) setEditing(false);
  }

  const showOverview = route !== null && !editing;

  return (
    <aside className={cx(styles.panel, controls.glass)} aria-label="Routenplanung">
      <header className={styles.brand}>
        <div className={styles.logo} aria-hidden="true">
          <Icon name="navigation" size={18} strokeWidth={2.2} />
        </div>
        <div>
          <h1 className={styles.name}>StreetView Drive</h1>
          <p className={styles.tagline}>Virtueller Fahrsimulator</p>
        </div>
        {platform.kind === 'demo' && (
          <span className={styles.demoBadge} title="Simulierte Daten – keine externen Anfragen">
            <Icon name="sparkles" size={14} /> Demo
          </span>
        )}
      </header>

      <div className={styles.body}>
        {showOverview ? (
          <RouteOverview
            route={route}
            coverage={controller.coverage}
            panoramaSource={platform.panoramaSource}
            realisticMode={realisticMode}
            onRealisticModeChange={onRealisticModeChange}
            onStart={onStartDrive}
            onEdit={() => setEditing(true)}
          />
        ) : (
          <>
            <RouteInput controller={controller} places={platform.places} showCostHints={platform.kind === 'google'} />
            {route && (
              <button className={cx(controls.btn, controls.ghost, controls.block)} onClick={() => setEditing(false)}>
                Zur Routenübersicht <Icon name="arrowRight" size={16} />
              </button>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
