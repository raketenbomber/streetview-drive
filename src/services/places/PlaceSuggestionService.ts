import { APP_CONFIG } from '../../config/appConfig';
import { LruCache } from '../cache/LruCache';

export interface PlaceSuggestion {
  placeId: string;
  primaryText: string;
  secondaryText: string;
  fullText: string;
}

/** Schnittstelle für Ortsvorschläge (Google Places oder Demo). */
export interface PlaceSuggestionProvider {
  suggest(input: string): Promise<PlaceSuggestion[]>;
  /** Beendet die Autocomplete-Sitzung (nach Auswahl bzw. Verlassen des Feldes). */
  endSession(): void;
  readonly available: boolean;
  /** Quellenhinweis unter der Vorschlagsliste. */
  readonly attribution: string;
}

/**
 * Ortsvorschläge über Places API (New) – `AutocompleteSuggestion.fetchAutocompleteSuggestions`.
 * Kostenbewusst: Mindestlänge, Debouncing (in der UI), Session-Tokens und Ergebnis-Cache.
 * Ist die API im Projekt nicht aktiviert, schaltet sich die Funktion still ab.
 */
export class GooglePlaceSuggestionService implements PlaceSuggestionProvider {
  private library: google.maps.PlacesLibrary | null = null;
  private sessionToken: google.maps.places.AutocompleteSessionToken | null = null;
  private readonly cache = new LruCache<string, PlaceSuggestion[]>(200);
  private disabled = false;
  readonly attribution = 'Vorschläge von Google';

  constructor(private readonly options: { language: string; region: string }) {}

  get available(): boolean {
    return !this.disabled;
  }

  async suggest(input: string): Promise<PlaceSuggestion[]> {
    const query = input.trim();
    if (this.disabled || query.length < APP_CONFIG.autocomplete.minChars) return [];
    const cached = this.cache.get(query.toLowerCase());
    if (cached) return cached;

    try {
      this.library ??= (await google.maps.importLibrary('places')) as google.maps.PlacesLibrary;
      this.sessionToken ??= new this.library.AutocompleteSessionToken();
      const { suggestions } = await this.library.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: query,
        sessionToken: this.sessionToken,
        language: this.options.language,
        region: this.options.region.toLowerCase(),
      });
      const result = suggestions
        .map((s) => s.placePrediction)
        .filter((p): p is google.maps.places.PlacePrediction => !!p)
        .slice(0, APP_CONFIG.autocomplete.maxSuggestions)
        .map((p) => ({
          placeId: p.placeId,
          primaryText: p.mainText?.text ?? p.text.text,
          secondaryText: p.secondaryText?.text ?? '',
          fullText: p.text.text,
        }));
      this.cache.set(query.toLowerCase(), result);
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/PERMISSION|denied|not been used|disabled|not authorized|ApiNotActivated/i.test(message)) {
        this.disabled = true;
        console.warn('Ortsvorschläge deaktiviert: Places API (New) ist für diesen Key nicht verfügbar.');
      }
      return [];
    }
  }

  endSession(): void {
    this.sessionToken = null;
  }
}
