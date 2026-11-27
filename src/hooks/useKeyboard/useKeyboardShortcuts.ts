import { useEffect, useRef } from 'react';

export type ShortcutHandler = (event: KeyboardEvent) => void;

/** Tastenbezeichnung inkl. Modifikator, z. B. "Space", "Shift+ArrowLeft", "+". */
function describeKey(event: KeyboardEvent): string {
  let key = event.key === ' ' ? 'Space' : event.key;
  if (key.length === 1) key = key.toLowerCase();
  if (event.code === 'NumpadAdd') key = '+';
  if (event.code === 'NumpadSubtract') key = '-';
  if (key === '=') key = '+';
  return event.shiftKey && key.startsWith('Arrow') ? `Shift+${key}` : key;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/**
 * Globale Tastatursteuerung während der Fahrt. Läuft in der Capture-Phase, damit
 * Street View die Pfeiltasten nicht zusätzlich verarbeitet.
 */
export function useKeyboardShortcuts(shortcuts: Record<string, ShortcutHandler>, enabled: boolean): void {
  const shortcutsRef = useRef(shortcuts);
  shortcutsRef.current = shortcuts;

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;
      const handler = shortcutsRef.current[describeKey(event)];
      if (!handler) return;
      event.preventDefault();
      event.stopPropagation();
      handler(event);
    };
    // Verhindert, dass ein fokussierter Button zusätzlich per Leertaste ausgelöst wird
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === ' ' && !isTypingTarget(event.target) && shortcutsRef.current.Space) event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    window.addEventListener('keyup', onKeyUp, { capture: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true });
      window.removeEventListener('keyup', onKeyUp, { capture: true });
    };
  }, [enabled]);
}
