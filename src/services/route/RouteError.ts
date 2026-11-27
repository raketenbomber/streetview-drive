export type RouteErrorCode =
  | 'invalid-input'
  | 'not-found'
  | 'no-route'
  | 'api-disabled'
  | 'denied'
  | 'invalid-key'
  | 'referrer-blocked'
  | 'quota'
  | 'network'
  | 'too-many-waypoints'
  | 'unknown';

const MESSAGES: Record<RouteErrorCode, string> = {
  'invalid-input': 'Bitte Start und Ziel eingeben.',
  'not-found': 'Mindestens ein Ort wurde nicht gefunden. Bitte Eingabe prüfen.',
  'no-route': 'Route konnte nicht berechnet werden.',
  'api-disabled': 'Die Routes API ist im Google-Cloud-Projekt nicht aktiviert.',
  denied: 'Der API-Key darf die Routenberechnung nicht verwenden (API-Einschränkungen prüfen).',
  'invalid-key': 'Der API-Key ist ungültig.',
  'referrer-blocked': 'Der API-Key ist für diese Adresse nicht freigegeben (HTTP-Referrer-Einschränkung prüfen).',
  quota: 'Das Anfragekontingent ist erschöpft. Bitte später erneut versuchen.',
  network: 'Verbindung zum Routendienst fehlgeschlagen.',
  'too-many-waypoints': 'Zu viele Zwischenziele (maximal 25).',
  unknown: 'Route konnte nicht berechnet werden.',
};

/** Fehler der Route Engine mit verständlicher, deutscher Meldung für die UI. */
export class RouteError extends Error {
  constructor(
    readonly code: RouteErrorCode,
    readonly detail?: string,
    message?: string,
  ) {
    super(message ?? MESSAGES[code]);
    this.name = 'RouteError';
  }

  /** Bei diesen Fehlern lohnt sich der Versuch mit dem alternativen (Legacy-)Dienst. */
  get allowsFallback(): boolean {
    return this.code === 'api-disabled' || this.code === 'denied' || this.code === 'referrer-blocked' || this.code === 'network';
  }
}
