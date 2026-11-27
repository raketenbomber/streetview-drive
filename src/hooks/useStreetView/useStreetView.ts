import type { PlatformServices } from '../../services/platform/types';
import type { PanoramaRenderer } from '../../types/streetview';
import { useStableInstance } from '../useStableInstance';

/**
 * Street-View-Renderer erst erzeugen, wenn er wirklich gebraucht wird (erste Fahrt),
 * und danach für weitere Fahrten wiederverwenden.
 */
export function useStreetView(
  platform: PlatformServices,
  container: HTMLElement | null,
  activated: boolean,
): PanoramaRenderer | null {
  return useStableInstance(
    container && activated ? () => platform.createRenderer(container) : null,
    (renderer) => renderer.destroy(),
    [platform, container],
  );
}
