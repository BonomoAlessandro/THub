// Übersicht im Aufgaben-Tab und Zahl am Knopf „Aufgaben“ (Ticket 45): was Knopf, Tooltip und leere Übersicht zeigen, als
// reine Funktionen ohne DOM. Gruppen, Reihenfolge und Texte für Termin und Frist liefert die gemeinsame Zeitleiste
// (`src/shared/timeline.ts`). Dazu die Texte zum Bearbeiten und zu den Listen (Ticket 46).

import { formatTaskDateShort, startOfDay } from '../../shared/taskDates';
import { listRenameProblem, sameListName, type ListColor, type TaskList } from '../../shared/tasks';
import type { Timeline } from '../../shared/timeline';
import { shortcutHint } from '../shortcuts';

/** Was am Knopf zählt: überfällige und heute fällige Aufgaben. */
export interface TasksDue {
  overdue: number;
  today: number;
}

/** Der Hinweis in einer leeren Übersicht: ein Satz als Titel, darunter, wie man Aufgaben erfasst. */
export interface EmptyOverviewText {
  title: string;
  hint: string;
}

/** Hinweis in der leeren Übersicht, solange es keine Aufgaben gibt. */
export const TASKS_EMPTY: EmptyOverviewText = {
  title: 'Noch keine Aufgaben.',
  hint: 'Erfasse sie rechts mit Claude, etwa: „Bis Freitag muss ich noch …“',
};
/** Hinweis in der leeren Übersicht, wenn alle Aufgaben erledigt sind. */
export const TASKS_ALL_DONE: EmptyOverviewText = {
  title: 'Keine offenen Aufgaben.',
  hint: 'Erfasse neue rechts mit Claude, etwa: „Bis Freitag muss ich noch …“',
};

/** Die Grössen der Gruppen „Überfällig“ und „Heute“; ihre Summe ist die Zahl am Knopf. */
export function tasksDue(timeline: Timeline): TasksDue {
  const size = (id: string) => timeline.groups.find((g) => g.id === id)?.entries.length ?? 0;
  return { overdue: size('overdue'), today: size('today') };
}

/** „Aufgaben (Ctrl+Shift+A) – 1 überfällig, 2 heute“; was 0 ist, fehlt, und ohne beides bleibt „Aufgaben (Ctrl+Shift+A)“. */
export function tasksButtonTooltip(due: TasksDue): string {
  const parts = [due.overdue > 0 && `${due.overdue} überfällig`, due.today > 0 && `${due.today} heute`].filter(Boolean);
  const name = `Aufgaben (${shortcutHint('openTasks')})`;
  return parts.length > 0 ? `${name} – ${parts.join(', ')}` : name;
}

/**
 * Tooltip auf dem Termin einer Zeile (Ticket 51): alle Termine, „Termine: Mo 07.12., Mi 09.12. 09:00“; mit höchstens
 * einem Termin keiner.
 */
export function termineTooltip(termineTexts: readonly string[]): string | undefined {
  return termineTexts.length > 1 ? `Termine: ${termineTexts.join(', ')}` : undefined;
}

/** Die Design-Variable einer Listenfarbe, hell und dunkel in `tokens.css`. */
export function listColorVar(color: ListColor): string {
  return `var(--list-${color})`;
}

/** Die Namen der acht Listenfarben im Menü einer Liste (Ticket 46), in der Reihenfolge von `LIST_COLORS`. */
export const LIST_COLOR_NAMES: Record<ListColor, string> = {
  blue: 'Blau',
  green: 'Grün',
  amber: 'Gelb',
  red: 'Rot',
  violet: 'Violett',
  teal: 'Türkis',
  pink: 'Pink',
  slate: 'Grau',
};

/** Beschriftung des Filters in der Kopfzeile: „Liste: alle“ oder „Liste: Post“; eine unbekannte Liste gilt als alle. */
export function filterLabel(filter: string | null, lists: readonly TaskList[]): string {
  return `Liste: ${lists.find((l) => l.id === filter)?.name ?? 'alle'}`;
}

/** Hinweis, wenn die Liste im Filter keine offenen Aufgaben hat. */
export function filterEmptyText(listName: string): EmptyOverviewText {
  return {
    title: `Keine offenen Aufgaben in „${listName}“.`,
    hint: `Erfasse neue rechts mit Claude, etwa: „Für ${listName}: …“`,
  };
}

/** Hinweis in einer Liste ohne offene Aufgaben (nach Liste). */
export const LIST_EMPTY = 'Keine offenen Aufgaben.';

/**
 * Die Rückfrage vor dem Löschen einer Liste (etwa: Liste „Post“ mit 4 Aufgaben löschen?), gezählt offene und erledigte.
 * Ohne Aufgaben gibt es keine Rückfrage (`null`).
 */
export function listDeleteQuestion(name: string, count: number): string | null {
  if (count === 0) return null;
  return `Liste „${name}“ mit ${count} ${count === 1 ? 'Aufgabe' : 'Aufgaben'} löschen?`;
}

/**
 * Was das Feld beim Umbenennen einer Liste sagt (Regel 4 der Listen-Zuordnung): ein Name, den eine andere Liste trägt
 * (ohne Gross/Klein), oder ein leerer Name geht nicht. `null`, wenn der Name geht.
 */
export function listRenameMessage(lists: readonly TaskList[], listId: string, name: string): string | null {
  switch (listRenameProblem(lists, listId, name)) {
    case 'empty':
      return 'Der Name darf nicht leer sein.';
    case 'taken': {
      const other = lists.find((l) => l.id !== listId && sameListName(l.name, name));
      return `Eine Liste „${other?.name ?? name.trim()}“ gibt es schon.`;
    }
    default:
      return null;
  }
}

/**
 * Der Tag der Erledigung in einer erledigten Zeile: „erledigt heute“, sonst Wochentag und Datum wie in der Zeitleiste
 * („erledigt Mo 30.11.“), in einem anderen Jahr mit Jahr.
 */
export function doneDayText(doneAt: number, now: number): string {
  if (startOfDay(doneAt) === startOfDay(now)) return 'erledigt heute';
  const d = new Date(doneAt);
  const date = formatTaskDateShort({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() }, new Date(now).getFullYear());
  return `erledigt ${date}`;
}
