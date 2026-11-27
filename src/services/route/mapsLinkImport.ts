export class MapsLinkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MapsLinkError';
  }
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment.replace(/\+/g, ' ')).trim();
  } catch {
    return segment.replace(/\+/g, ' ').trim();
  }
}

/**
 * Liest Start, Zwischenziele und Ziel aus einem Google-Maps-Routenlink. Es wird nur der
 * eingefügte Link selbst ausgewertet – kein Abruf von Google-Seiten.
 *
 * Unterstützt:
 * - https://www.google.com/maps/dir/?api=1&origin=…&destination=…&waypoints=…|…
 * - https://www.google.com/maps/dir/Wuppertal/Solingen/Düsseldorf/@51.2,7.0,11z/…
 * - https://maps.google.com/maps?saddr=…&daddr=…+to:…
 */
export function parseGoogleMapsLink(input: string): string[] {
  const text = input.trim();
  let url: URL;
  try {
    url = new URL(text.startsWith('http') ? text : `https://${text}`);
  } catch {
    throw new MapsLinkError('Das ist kein gültiger Link.');
  }

  const host = url.hostname.toLowerCase();
  if (host === 'maps.app.goo.gl' || host === 'goo.gl') {
    throw new MapsLinkError(
      'Kurzlinks (maps.app.goo.gl) lassen sich im Browser nicht auflösen. Bitte den Link in Google Maps öffnen und die vollständige Adresse aus der Adresszeile kopieren.',
    );
  }
  if (!/(^|\.)google\.[a-z.]+$/.test(host)) throw new MapsLinkError('Bitte einen Google-Maps-Link einfügen.');

  const params = url.searchParams;
  if (params.get('api') === '1' && (params.get('origin') || params.get('destination'))) {
    const stops = [
      params.get('origin') ?? '',
      ...(params.get('waypoints')?.split('|') ?? []),
      params.get('destination') ?? '',
    ].map((s) => s.trim());
    return requireStops(stops.filter(Boolean));
  }

  if (params.get('saddr') || params.get('daddr')) {
    const destinations = (params.get('daddr') ?? '').split(/\s+to:/i).map((s) => s.trim());
    return requireStops([params.get('saddr') ?? '', ...destinations].filter(Boolean));
  }

  const segments = url.pathname.split('/');
  const dirIndex = segments.indexOf('dir');
  if (dirIndex >= 0) {
    const stops: string[] = [];
    for (const segment of segments.slice(dirIndex + 1)) {
      if (segment.startsWith('@') || segment.startsWith('data=') || segment === 'am=t') break;
      const decoded = decodeSegment(segment);
      if (decoded) stops.push(decoded);
    }
    return requireStops(stops);
  }

  throw new MapsLinkError('Der Link enthält keine Route. Bitte einen Routen-Link ("…/maps/dir/…") verwenden.');
}

function requireStops(stops: string[]): string[] {
  if (stops.length < 2) {
    throw new MapsLinkError('Im Link wurden nicht genug Orte gefunden (mindestens Start und Ziel).');
  }
  return stops;
}
