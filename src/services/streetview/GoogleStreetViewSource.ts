import type { LatLng } from '../../types/geo';
import type { PanoramaInfo, PanoramaSource } from '../../types/streetview';
import { AbortedError } from '../../utils/async';
import { PanoramaLookupError } from '../cache/PanoramaCache';

/**
 * Panorama-Suche über den offiziellen `google.maps.StreetViewService`.
 * Laut Google-Preisliste ist die Nutzung des StreetViewService selbst nicht kostenpflichtig.
 */
export class GoogleStreetViewSource implements PanoramaSource {
  private readonly service: google.maps.StreetViewService;

  constructor(private readonly library: google.maps.StreetViewLibrary) {
    this.service = new library.StreetViewService();
  }

  async findNearest(location: LatLng, radius: number, signal?: AbortSignal): Promise<PanoramaInfo | null> {
    if (signal?.aborted) throw new AbortedError();
    try {
      const response = await this.service.getPanorama({
        location,
        radius,
        preference: this.library.StreetViewPreference.NEAREST,
        // Nur offizielle Google-Aufnahmen: keine Nutzer-Photospheres oder Innenräume mitten auf der Route
        sources: [this.library.StreetViewSource.GOOGLE],
      });
      return toPanoramaInfo(response.data);
    } catch (error) {
      const code = extractStatus(error);
      if (code === 'ZERO_RESULTS') return null;
      if (code === 'OVER_QUERY_LIMIT' || code === 'UNKNOWN_ERROR' || code === null) {
        throw new PanoramaLookupError('Street-View-Abfrage vorübergehend fehlgeschlagen.', true);
      }
      throw new PanoramaLookupError(`Street-View-Abfrage fehlgeschlagen (${code}).`, false);
    }
  }
}

function toPanoramaInfo(data: google.maps.StreetViewPanoramaData): PanoramaInfo | null {
  const latLng = data.location?.latLng;
  const panoId = data.location?.pano;
  if (!latLng || !panoId) return null;
  return {
    panoId,
    position: { lat: latLng.lat(), lng: latLng.lng() },
    links: (data.links ?? [])
      .filter((link): link is google.maps.StreetViewLink & { pano: string; heading: number } => !!link.pano && link.heading !== null)
      .map((link) => ({ panoId: link.pano, heading: link.heading })),
    imageDate: data.imageDate,
    description: data.location?.description ?? undefined,
  };
}

/** Die Maps-JS-API wirft `MapsRequestError` mit `code` – ältere Versionen nur eine Meldung. */
function extractStatus(error: unknown): string | null {
  if (error && typeof error === 'object') {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') return code;
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string') {
      const match = message.match(/ZERO_RESULTS|OVER_QUERY_LIMIT|UNKNOWN_ERROR|REQUEST_DENIED|INVALID_REQUEST/);
      if (match) return match[0];
    }
  }
  return null;
}
