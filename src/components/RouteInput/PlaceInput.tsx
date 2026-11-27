import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { APP_CONFIG } from '../../config/appConfig';
import type { PlaceSuggestion, PlaceSuggestionProvider } from '../../services/places/PlaceSuggestionService';
import { debounce } from '../../utils/async';
import { cx } from '../../utils/format/classNames';
import styles from './RouteInput.module.css';

interface PlaceInputProps {
  value: string;
  placeholder: string;
  label: string;
  places: PlaceSuggestionProvider | null;
  autoFocus?: boolean;
  onChange(value: string): void;
  onSelect(suggestion: PlaceSuggestion): void;
  onSubmit(): void;
}

/** Eingabefeld mit entprellten Ortsvorschlägen (Tastatur: ↑ ↓ Enter Esc). */
export function PlaceInput({ value, placeholder, label, places, autoFocus, onChange, onSelect, onSubmit }: PlaceInputProps) {
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const listId = useId();
  const requestId = useRef(0);

  const fetchSuggestions = useMemo(
    () =>
      debounce((query: string) => {
        if (!places) return;
        const current = ++requestId.current;
        void places.suggest(query).then((result) => {
          if (current !== requestId.current) return;
          setSuggestions(result);
          setHighlighted(-1);
        });
      }, APP_CONFIG.autocomplete.debounceMs),
    [places],
  );

  useEffect(() => () => fetchSuggestions.cancel(), [fetchSuggestions]);

  const handleChange = (next: string) => {
    onChange(next);
    setOpen(true);
    if (next.trim().length >= APP_CONFIG.autocomplete.minChars) fetchSuggestions(next);
    else {
      fetchSuggestions.cancel();
      requestId.current++;
      setSuggestions([]);
    }
  };

  const choose = (suggestion: PlaceSuggestion) => {
    onSelect(suggestion);
    places?.endSession();
    setSuggestions([]);
    setOpen(false);
  };

  const showList = open && suggestions.length > 0;

  return (
    <div className={styles.placeInput}>
      <input
        className={styles.input}
        value={value}
        placeholder={placeholder}
        aria-label={label}
        autoComplete="off"
        spellCheck={false}
        autoFocus={autoFocus}
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={highlighted >= 0 ? `${listId}-${highlighted}` : undefined}
        onChange={(event) => handleChange(event.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && suggestions.length > 0) {
            event.preventDefault();
            setOpen(true);
            setHighlighted((index) => (index + 1) % suggestions.length);
          } else if (event.key === 'ArrowUp' && suggestions.length > 0) {
            event.preventDefault();
            setHighlighted((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
          } else if (event.key === 'Enter') {
            event.preventDefault();
            const suggestion = suggestions[highlighted];
            if (showList && suggestion) choose(suggestion);
            else {
              setOpen(false);
              onSubmit();
            }
          } else if (event.key === 'Escape') {
            setOpen(false);
          }
        }}
      />
      {showList && (
        <ul className={styles.suggestions} id={listId} role="listbox">
          {suggestions.map((suggestion, index) => (
            <li
              key={suggestion.placeId}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === highlighted}
              className={cx(styles.suggestion, index === highlighted && styles.suggestionActive)}
              onMouseDown={(event) => {
                event.preventDefault();
                choose(suggestion);
              }}
            >
              <span className={styles.suggestionPrimary}>{suggestion.primaryText}</span>
              {suggestion.secondaryText && <span className={styles.suggestionSecondary}>{suggestion.secondaryText}</span>}
            </li>
          ))}
          <li className={styles.attribution} aria-hidden="true">
            {places?.attribution}
          </li>
        </ul>
      )}
    </div>
  );
}
