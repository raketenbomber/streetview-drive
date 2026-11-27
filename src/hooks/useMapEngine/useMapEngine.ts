import type { PlatformServices } from '../../services/platform/types';
import type { MapEngine } from '../../types/map';
import { useStableInstance } from '../useStableInstance';

/** Eine Karteninstanz für die gesamte Sitzung (Planung und Fahrt). */
export function useMapEngine(platform: PlatformServices, container: HTMLElement | null): MapEngine | null {
  return useStableInstance(
    container ? () => platform.createMapEngine(container) : null,
    (engine) => engine.destroy(),
    [platform, container],
  );
}
