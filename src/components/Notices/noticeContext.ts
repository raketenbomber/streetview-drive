import { createContext, useContext } from 'react';

export type NoticeTone = 'info' | 'success' | 'warning' | 'error';

export interface NoticeApi {
  notify(message: string, options?: { tone?: NoticeTone; durationMs?: number; id?: string }): void;
  dismiss(id: string): void;
}

export const NoticeContext = createContext<NoticeApi | null>(null);

export function useNotices(): NoticeApi {
  const context = useContext(NoticeContext);
  if (!context) throw new Error('useNotices muss innerhalb von NoticeProvider verwendet werden.');
  return context;
}
