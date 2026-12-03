// Die Termine der aufgeklappten Aufgabe (Ticket 51) als reine Funktionen ohne DOM: welche Zeilen das Feld zeigt, wie sie
// heissen, ob „+ Termin“ dasteht, und welche Liste eine Änderung einer Zeile an den Kern schickt. `TermineField` in
// `TaskDetails.tsx` führt nur noch den Zustand (leere Zeile offen) und den Fokus.

import { MAX_TERMINE, normalizeTermine } from '../../shared/tasks';

/** Eine Zeile im Feld der Termine. */
export interface TerminRow {
  /** Schlüssel für React: der Termin selbst, die leere Zeile „neu“. */
  key: string;
  /** Für die Beschriftung der Felder: „Termin“, mit mehreren Zeilen „Termin 1“, „Termin 2“ usw. */
  label: string;
  /** Der Termin; `null` in der leeren Zeile. */
  value: string | null;
  /** Ein quittierter vergangener Termin: gedämpft. */
  past: boolean;
}

export interface TermineRows {
  rows: TerminRow[];
  /** „+ Termin“ steht unter den Zeilen: ohne leere Zeile und unter `MAX_TERMINE` Terminen. */
  canAdd: boolean;
}

/**
 * Die Zeilen des Felds: jeder Termin eine, dahinter die leere Zeile, wenn „+ Termin“ sie geöffnet hat (`adding`) oder
 * es keinen Termin gibt.
 * @param termine die Termine der Aufgabe, sortiert
 * @param past die quittierten vergangenen Termine
 */
export function termineRows(termine: readonly string[], past: readonly string[], adding: boolean): TermineRows {
  const showEmpty = adding || termine.length === 0;
  const count = termine.length + (showEmpty ? 1 : 0);
  const label = (i: number) => (count > 1 ? `Termin ${i + 1}` : 'Termin');
  const rows: TerminRow[] = termine.map((value, i) => ({ key: value, label: label(i), value, past: past.includes(value) }));
  if (showEmpty) rows.push({ key: 'neu', label: label(termine.length), value: null, past: false });
  return { rows, canAdd: !showEmpty && termine.length < MAX_TERMINE };
}

/**
 * Die ganze neue Liste, wenn eine Zeile gilt: `from` ist ihr bisheriger Termin (`null` in der leeren Zeile), `to` der
 * neue (`null` entfernt ihn). Sortiert und ohne Doppelte wie im Kern; `null`, wenn sich dabei nichts ändert.
 */
export function changedTermine(termine: readonly string[], from: string | null, to: string | null): string[] | null {
  const kept = from === null ? [...termine] : termine.filter((v) => v !== from);
  const next = normalizeTermine(to === null ? kept : [...kept, to]);
  return next.join('|') === normalizeTermine(termine).join('|') ? null : next;
}
