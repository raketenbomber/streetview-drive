import { useState } from 'react';
import type { PlatformContextValue } from '../../app/platformContext';
import { cx } from '../../utils/format/classNames';
import controls from '../common/controls.module.css';
import { Icon } from '../common/Icon';
import styles from './ApiKeySetup.module.css';

interface ApiKeySetupProps {
  context: PlatformContextValue;
}

const MAPILLARY_DASHBOARD = 'https://www.mapillary.com/dashboard/developers';

/** Einrichtungshilfe bei fehlendem oder abgelehntem Zugangsschlüssel – statt einer leeren Seite. */
export function ApiKeySetup({ context }: ApiKeySetupProps) {
  const { state, environment } = context;
  const [token, setToken] = useState('');
  const isError = state.status === 'error';
  const code = state.status === 'error' ? state.code : 'missing-key';
  const google = environment.provider === 'google';

  const title = !isError
    ? 'Mapillary-Token fehlt'
    : code === 'auth'
      ? google
        ? 'Google hat den API-Key abgelehnt'
        : 'Mapillary hat den Token abgelehnt'
      : code === 'network'
        ? google
          ? 'Verbindung zur Google Maps API fehlgeschlagen'
          : 'Mapillary ist nicht erreichbar'
        : 'Die Kartendienste konnten nicht geladen werden';

  return (
    <div className={styles.screen}>
      <div className={cx(styles.card, controls.glass)}>
        <div className={cx(styles.icon, isError && styles.iconError)}>
          <Icon name={isError ? 'alert' : 'key'} size={26} />
        </div>
        <h1 className={styles.title}>{title}</h1>

        {code === 'auth' && google && (
          <ul className={styles.list}>
            <li>Sind <strong>Maps JavaScript API</strong> und <strong>Routes API</strong> im Google-Cloud-Projekt aktiviert?</li>
            <li>Ist für das Projekt ein <strong>Rechnungskonto</strong> hinterlegt?</li>
            <li>
              Erlauben die Key-Einschränkungen diese Adresse (<code>{window.location.origin}/*</code>)?
            </li>
          </ul>
        )}
        {code === 'auth' && !google && (
          <ul className={styles.list}>
            <li>
              Verwendest du den <strong>Client-Token</strong> (beginnt mit <code>MLY|</code>) – nicht Client-ID oder Secret?
            </li>
            <li>Wurde die App im Mapillary-Dashboard eventuell gelöscht oder der Token erneuert?</li>
          </ul>
        )}
        {code === 'network' && <p className={styles.text}>Bitte Internetverbindung prüfen und erneut versuchen.</p>}
        {code === 'missing-key' && (
          <>
            <p className={styles.text}>
              Die Straßenbilder kommen von <strong>Mapillary</strong> – kostenlos, ohne Kreditkarte. Den Token erhältst du nach dem
              Anmelden im{' '}
              <a href={MAPILLARY_DASHBOARD} target="_blank" rel="noopener noreferrer">
                Mapillary-Entwickler-Dashboard
              </a>{' '}
              („Register application“ → Client-Token kopieren). Dann in <code>.env</code> eintragen:
            </p>
            <pre className={styles.code}>MAPILLARY_ACCESS_TOKEN=MLY|…</pre>
            <p className={styles.text}>
              Danach den Entwicklungsserver neu starten (<code>npm run dev</code>). Routing, Ortssuche und Karte nutzen freie
              OpenStreetMap-Dienste und brauchen keinen Schlüssel.
            </p>
          </>
        )}

        <div className={styles.actions}>
          {isError && environment.provider && (
            <button className={cx(controls.btn, controls.primary)} onClick={context.retry}>
              <Icon name="restart" size={18} /> Erneut versuchen
            </button>
          )}
          {environment.mapillaryTokenSource === 'browser' && (
            <button className={cx(controls.btn, controls.secondary)} onClick={context.forgetBrowserToken}>
              Gespeicherten Token entfernen
            </button>
          )}
          <button className={cx(controls.btn, controls.secondary)} onClick={context.startDemo}>
            <Icon name="sparkles" size={18} /> Demo ohne Token ansehen
          </button>
        </div>

        {code === 'missing-key' && (
          <details className={styles.details}>
            <summary>Alternativ: Token nur in diesem Browser verwenden</summary>
            <form
              className={styles.keyForm}
              onSubmit={(event) => {
                event.preventDefault();
                if (token.trim()) context.applyBrowserToken(token.trim());
              }}
            >
              <input
                className={styles.input}
                value={token}
                onChange={(event) => setToken(event.target.value)}
                placeholder="MLY|…"
                aria-label="Mapillary-Client-Token"
                autoComplete="off"
                spellCheck={false}
              />
              <button className={cx(controls.btn, controls.primary)} type="submit" disabled={!token.trim()}>
                Verwenden
              </button>
            </form>
            <small>Wird ausschließlich lokal im Browser (localStorage) gespeichert, nicht im Quellcode.</small>
          </details>
        )}
      </div>
    </div>
  );
}
