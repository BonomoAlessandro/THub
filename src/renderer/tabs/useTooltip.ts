import { useCallback, useEffect, useRef, useState } from 'react';

/** So lange liegt die Maus auf einem Element, bis sein Tooltip erscheint. */
export const TOOLTIP_DELAY_MS = 550;

/**
 * Ein Tooltip zur Zeit, mit Verzögerung; die Lage des Elements wird beim Erscheinen gemessen. Was er zeigt (`content`),
 * bestimmt der Aufrufer, etwa die Seitenleiste (Ticket 77), ihr Fuss oder die Knöpfe der Titelleiste.
 */
export function useTooltip<C extends object>() {
  const [state, setState] = useState<(C & { anchor: DOMRect }) | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const hide = useCallback(() => {
    window.clearTimeout(timer.current);
    setState(null);
  }, []);

  const schedule = useCallback((el: HTMLElement, content: C) => {
    window.clearTimeout(timer.current);
    setState(null);
    timer.current = window.setTimeout(() => {
      if (el.isConnected) setState({ ...content, anchor: el.getBoundingClientRect() });
    }, TOOLTIP_DELAY_MS);
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return { state, schedule, hide };
}
