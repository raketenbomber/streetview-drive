import controls from '../common/controls.module.css';
import { Icon } from '../common/Icon';
import styles from './DriveView.module.css';

const SHORTCUTS: Array<[string[], string]> = [
  [['Leertaste'], 'Abspielen / Pause'],
  [['←', '→'], 'Zurück / Weiter (Sprung)'],
  [['Umschalt', '← →'], 'Vorheriges / nächstes Panorama'],
  [['+', '−'], 'Wiedergabe schneller / langsamer'],
  [['R'], 'Neustart'],
  [['C'], 'Automatische Kamera'],
  [['M'], 'Karte vergrößern'],
  [['Esc'], 'Fahrt verlassen'],
];

export function ShortcutHelp({ onClose }: { onClose(): void }) {
  return (
    <div className={styles.help} role="dialog" aria-label="Tastenkürzel">
      <div className={styles.helpHeader}>
        <strong>Tastenkürzel</strong>
        <button className={styles.helpClose} onClick={onClose} aria-label="Schließen">
          <Icon name="close" size={14} />
        </button>
      </div>
      <dl>
        {SHORTCUTS.map(([keys, description]) => (
          <div key={description}>
            <dt>
              {keys.map((key) => (
                <kbd key={key} className={controls.kbd}>
                  {key}
                </kbd>
              ))}
            </dt>
            <dd>{description}</dd>
          </div>
        ))}
      </dl>
      <p>Die Ansicht lässt sich zusätzlich mit Maus oder Finger drehen und per Mausrad zoomen.</p>
    </div>
  );
}
