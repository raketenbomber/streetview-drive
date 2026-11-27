import { createContext, useContext } from 'react';
import type { AppEnvironment } from '../config/env';
import type { MapsLoadErrorCode } from '../services/googleMaps/loadGoogleMaps';
import type { PlatformServices } from '../services/platform/types';

export type PlatformState =
  | { status: 'loading' }
  | { status: 'missing-key' }
  | { status: 'error'; code: MapsLoadErrorCode; message: string }
  | { status: 'ready'; platform: PlatformServices };

export interface PlatformContextValue {
  state: PlatformState;
  environment: AppEnvironment;
  startDemo(): void;
  applyBrowserToken(token: string): void;
  forgetBrowserToken(): void;
  retry(): void;
}

export const PlatformContext = createContext<PlatformContextValue | null>(null);

export function usePlatformContext(): PlatformContextValue {
  const context = useContext(PlatformContext);
  if (!context) throw new Error('usePlatformContext muss innerhalb von PlatformProvider verwendet werden.');
  return context;
}

export function useReadyPlatform(): PlatformServices {
  const { state } = usePlatformContext();
  if (state.status !== 'ready') throw new Error('Plattform ist noch nicht bereit.');
  return state.platform;
}
