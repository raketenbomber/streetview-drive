import { ApiKeySetup } from '../components/ApiKeySetup/ApiKeySetup';
import styles from './AppShell.module.css';
import { usePlatformContext } from './platformContext';
import { Workspace } from './Workspace';

/** Wählt den passenden Bildschirm: Laden, Einrichtung/Fehler oder Arbeitsbereich. */
export function AppShell() {
  const context = usePlatformContext();
  const { state } = context;

  if (state.status === 'loading') {
    return (
      <div className={styles.splash} role="status">
        <div className={styles.logo} />
        <span>{context.environment.provider === 'google' ? 'Google Maps wird geladen …' : 'Verbindung zu Mapillary …'}</span>
      </div>
    );
  }
  if (state.status === 'ready') return <Workspace platform={state.platform} />;
  return <ApiKeySetup context={context} />;
}
