// Übersicht im Aufgaben-Tab und Zahl am Knopf „Aufgaben“ (Ticket 45): was Knopf, Tooltip und leere Übersicht zeigen, als
// reine Funktionen ohne DOM. Gruppen, Reihenfolge und Texte für Termin und Frist liefert die gemeinsame Zeitleiste
// (`src/shared/timeline.ts`).

import type { ListColor } from '../../shared/tasks';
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
  hint: 'Erfasse sie rechts mit Claude, etwa: ‚Bis Freitag muss ich noch …‘',
};
/** Hinweis in der leeren Übersicht, wenn alle Aufgaben erledigt sind. */
export const TASKS_ALL_DONE: EmptyOverviewText = {
  title: 'Keine offenen Aufgaben.',
  hint: 'Erfasse neue rechts mit Claude, etwa: ‚Bis Freitag muss ich noch …‘',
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

/** Die Design-Variable einer Listenfarbe, hell und dunkel in `tokens.css`. */
export function listColorVar(color: ListColor): string {
  return `var(--list-${color})`;
}
