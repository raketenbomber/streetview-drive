import { useEffect, useRef, useState } from 'react';

interface PendingDisposal<T> {
  instance: T;
  key: readonly unknown[];
  timer: number;
}

function sameKey(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
}

/**
 * Erzeugt eine teure Instanz (Google-Karte, Street-View-Panorama) genau einmal pro Schlüssel.
 * Das Freigeben wird kurz verzögert, sodass der doppelte Effektdurchlauf von React StrictMode
 * die Instanz wiederverwendet – Google rechnet pro Instanziierung ab.
 */
export function useStableInstance<T>(
  create: (() => T) | null,
  dispose: (instance: T) => void,
  key: readonly unknown[],
): T | null {
  const [instance, setInstance] = useState<T | null>(null);
  const pending = useRef<PendingDisposal<T> | null>(null);
  const createRef = useRef(create);
  const disposeRef = useRef(dispose);
  createRef.current = create;
  disposeRef.current = dispose;

  const enabled = create !== null;

  useEffect(() => {
    if (!enabled) return;
    let current: T;
    const waiting = pending.current;
    if (waiting && sameKey(waiting.key, key)) {
      window.clearTimeout(waiting.timer);
      current = waiting.instance;
    } else {
      if (waiting) {
        window.clearTimeout(waiting.timer);
        disposeRef.current(waiting.instance);
      }
      current = createRef.current!();
    }
    pending.current = null;
    setInstance(current);
    return () => {
      const timer = window.setTimeout(() => {
        disposeRef.current(current);
        if (pending.current?.instance === current) pending.current = null;
      }, 0);
      pending.current = { instance: current, key, timer };
      setInstance(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- der Schlüssel ist die Abhängigkeitsliste
  }, [enabled, ...key]);

  return instance;
}
