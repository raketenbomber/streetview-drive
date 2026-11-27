import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Icon } from './Icon';
import styles from './ErrorBoundary.module.css';
import controls from './controls.module.css';
import { cx } from '../../utils/format/classNames';

interface ErrorBoundaryState {
  error: Error | null;
}

/** Verhindert weiße Seiten: unerwartete Fehler werden verständlich angezeigt. */
export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unerwarteter Fehler in der Oberfläche', error, info.componentStack);
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className={styles.screen} role="alert">
        <div className={cx(styles.card, controls.glass)}>
          <div className={styles.icon}>
            <Icon name="alert" size={28} />
          </div>
          <h1>Da ist etwas schiefgelaufen</h1>
          <p>Die Anwendung ist auf einen unerwarteten Fehler gestoßen. Ein Neuladen behebt das in den meisten Fällen.</p>
          <details>
            <summary>Technische Details</summary>
            <code>{this.state.error.message}</code>
          </details>
          <button className={cx(controls.btn, controls.primary)} onClick={() => window.location.reload()}>
            <Icon name="restart" size={18} /> Neu laden
          </button>
        </div>
      </div>
    );
  }
}
