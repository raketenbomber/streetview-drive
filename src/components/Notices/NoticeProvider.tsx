import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '../common/Icon';
import { cx } from '../../utils/format/classNames';
import { NoticeContext, type NoticeApi, type NoticeTone } from './noticeContext';
import styles from './Notices.module.css';

interface Notice {
  id: string;
  message: string;
  tone: NoticeTone;
}

const TONE_ICONS: Record<NoticeTone, IconName> = {
  info: 'info',
  success: 'check',
  warning: 'alert',
  error: 'alert',
};

let noticeCounter = 0;

/** Dezente Hinweise ("Toasts") oben in der Mitte. */
export function NoticeProvider({ children }: { children: ReactNode }) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const timers = useRef(new Map<string, number>());

  const dismiss = useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (timer) window.clearTimeout(timer);
    timers.current.delete(id);
    setNotices((current) => current.filter((notice) => notice.id !== id));
  }, []);

  const notify = useCallback<NoticeApi['notify']>(
    (message, options = {}) => {
      const id = options.id ?? `notice-${++noticeCounter}`;
      const tone = options.tone ?? 'info';
      setNotices((current) => [...current.filter((n) => n.id !== id), { id, message, tone }].slice(-4));
      const existing = timers.current.get(id);
      if (existing) window.clearTimeout(existing);
      const duration = options.durationMs ?? (tone === 'error' ? 7000 : 3800);
      if (duration > 0) timers.current.set(id, window.setTimeout(() => dismiss(id), duration));
    },
    [dismiss],
  );

  const api = useMemo(() => ({ notify, dismiss }), [notify, dismiss]);

  return (
    <NoticeContext.Provider value={api}>
      {children}
      <div className={styles.stack} aria-live="polite">
        {notices.map((notice) => (
          <div key={notice.id} className={cx(styles.notice, styles[notice.tone])} role={notice.tone === 'error' ? 'alert' : 'status'}>
            <Icon name={TONE_ICONS[notice.tone]} size={18} />
            <span>{notice.message}</span>
            <button className={styles.close} onClick={() => dismiss(notice.id)} aria-label="Hinweis schließen">
              <Icon name="close" size={14} />
            </button>
          </div>
        ))}
      </div>
    </NoticeContext.Provider>
  );
}
