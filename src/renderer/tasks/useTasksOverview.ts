import { useCallback, useMemo, useRef, useState, type MutableRefObject } from 'react';

/**
 * Was die Übersicht über einen Tab-Wechsel behält (Ticket 46): die aufgeklappte Aufgabe und die Scroll-Lage. Die
 * Übersicht (`TasksPanel`) steht nur im DOM, solange der Aufgaben-Tab angezeigt wird; deshalb hält App.tsx diesen Stand.
 */
export interface TasksOverview {
  /** Die aufgeklappte Aufgabe; höchstens eine. */
  expandedTaskId: string | null;
  /** Klick auf eine Zeile: klappt sie auf, eine andere zu; ein zweiter Klick klappt sie wieder zu. */
  toggle(taskId: string): void;
  /**
   * Klappt diese Aufgabe von aussen auf und bringt sie in den sichtbaren Bereich, sobald die Übersicht sie zeigt; für
   * „Aufgabe zeigen“ aus einer Erinnerung (Ticket 47).
   */
  show(taskId: string): void;
  /** Klappt zu, etwa nach dem Löschen. */
  collapse(): void;
  /** Eine Aufgabe, die die Übersicht noch in den sichtbaren Bereich bringen soll; danach meldet sie `revealed`. */
  reveal: string | null;
  revealed(): void;
  /** Die Scroll-Lage der Übersicht; die Übersicht schreibt sie beim Scrollen und stellt sie beim Anzeigen wieder her. */
  scrollTop: MutableRefObject<number>;
}

export function useTasksOverview(): TasksOverview {
  const [state, setState] = useState<{ expanded: string | null; reveal: string | null }>({
    expanded: null,
    reveal: null,
  });
  const scrollTop = useRef(0);
  const toggle = useCallback(
    (taskId: string) =>
      setState((s) => (s.expanded === taskId ? { expanded: null, reveal: null } : { expanded: taskId, reveal: taskId })),
    [],
  );
  const show = useCallback((taskId: string) => setState({ expanded: taskId, reveal: taskId }), []);
  const collapse = useCallback(() => setState({ expanded: null, reveal: null }), []);
  const revealed = useCallback(() => setState((s) => (s.reveal === null ? s : { ...s, reveal: null })), []);
  return useMemo(
    () => ({ expandedTaskId: state.expanded, reveal: state.reveal, toggle, show, collapse, revealed, scrollTop }),
    [state, toggle, show, collapse, revealed],
  );
}
