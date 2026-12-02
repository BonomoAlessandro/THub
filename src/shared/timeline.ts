// Gemeinsame Zeitleiste der Aufgaben (Ticket 42, Spezifikation „Aufgaben“, „Gemeinsame Regel: Zeitleiste“): aus den
// Aufgaben, `reminderTime` und „jetzt“ die Gruppen, die Reihenfolge darin, die Zahl für den Knopf und die Texte für
// Termin und Frist. Eine reine Funktion für Kern (Antworten der Werkzeuge) und Oberfläche (Übersicht, Ticket 45).
// Ticket 51: Eine Aufgabe hat beliebig viele Termine; die Zeitleiste ordnet nach dem massgeblichen (`leadingTermin`).

import {
  addDays,
  formatTaskDateShort,
  formatTime,
  parseTaskDate,
  startOfDay,
  startOfWeek,
  taskDateDay,
  taskDateTime,
  type TaskDateParts,
} from './taskDates';
import { isOpen, type Task } from './tasks';

/** Die Gruppen der Zeitleiste, in ihrer festen Reihenfolge. */
export const TIMELINE_GROUPS = ['overdue', 'today', 'tomorrow', 'thisWeek', 'later', 'noDate'] as const;

export type TimelineGroupId = (typeof TIMELINE_GROUPS)[number];

export const TIMELINE_GROUP_TITLES: Record<TimelineGroupId, string> = {
  overdue: 'Überfällig',
  today: 'Heute',
  tomorrow: 'Morgen',
  thisWeek: 'Diese Woche',
  later: 'Später',
  noDate: 'Ohne Termin',
};

/** Die Texte für Termine und Frist einer Aufgabe, wie Zeile und Kurzmeldung sie zeigen. */
export interface TaskDateTexts {
  /**
   * Text für den massgeblichen Termin (`leadingTermin`): heute nur die Uhrzeit („08:00“), sonst Wochentag und Datum
   * („Mo 30.11.“, mit Uhrzeit falls gesetzt, in einem anderen Jahr mit Jahr). `null` ohne Termin und für einen Termin
   * heute ohne Uhrzeit.
   */
  terminText: string | null;
  /** Wie viele Termine ausser dem massgeblichen noch nicht quittiert sind; „+N“ hinter dem Termin (Ticket 51). */
  moreTermine: number;
  /**
   * Alle Termine in ihrer Reihenfolge, je wie `terminText`, ein Termin heute ohne Uhrzeit als „heute“; für den Tooltip
   * (Ticket 51).
   */
  termineTexts: string[];
  /** Text für die Frist, wie beim Termin mit „bis“ davor („bis 14:00“, „bis Fr 04.12.“); heute ohne Uhrzeit „bis heute“. */
  fristText: string | null;
}

/** Eine offene Aufgabe in der Zeitleiste. */
export interface TimelineEntry extends TaskDateTexts {
  task: Task;
  /** Der massgebliche Termin (`leadingTermin`); `null` ohne Termin. */
  termin: string | null;
  /**
   * Ordnungswert: der frühere Zeitpunkt von massgeblichem Termin und Frist (ohne Uhrzeit zur Zeit aus `reminderTime`),
   * in Millisekunden; `null` ohne beides.
   */
  orderAt: number | null;
  /** Die Frist ist vorbei: mit Uhrzeit ab genau dieser Minute, ohne Uhrzeit ab dem Tag danach. */
  overdue: boolean;
  /** Die Frist endet heute und ist noch nicht vorbei. */
  dueToday: boolean;
}

export interface TimelineGroup {
  id: TimelineGroupId;
  title: string;
  /** Nach dem Ordnungswert, dann nach Erfassung; mindestens eine. */
  entries: TimelineEntry[];
}

export interface Timeline {
  /** Die Gruppen mit offenen Aufgaben, in der Reihenfolge von `TIMELINE_GROUPS`; leere fehlen. */
  groups: TimelineGroup[];
  /** Die erledigten Aufgaben, die neuesten zuerst. */
  done: Task[];
  /** Zahl für den Knopf: Überfällig und Heute. Erledigte zählen nie. */
  count: number;
  /** Mindestens eine Aufgabe ist überfällig; dann ist die Zahl rot. */
  hasOverdue: boolean;
}

/** Was die Rechnung der Termine von einer Aufgabe braucht; ohne `acknowledged` gilt keiner als quittiert. */
export interface TaskDates {
  termine: readonly string[];
  frist: string | null;
  acknowledged?: { termine: readonly string[] };
}

/**
 * Der massgebliche Termin einer Aufgabe (Ticket 51): der früheste, dessen Erinnerung nicht quittiert ist; sind alle
 * quittiert, der späteste. Früh und spät nach dem Zeitpunkt (ohne Uhrzeit zu `reminderTime`), bei Gleichstand nach der
 * gespeicherten Reihenfolge. Mit einem einzigen Termin ist es dieser; ohne Termin `null`.
 */
export function leadingTermin(task: TaskDates, reminderTime: string): string | null {
  const acked = task.acknowledged?.termine ?? [];
  let earliestOpen: { value: string; at: number } | null = null;
  let latest: { value: string; at: number } | null = null;
  for (const value of task.termine) {
    const parts = parseTaskDate(value);
    if (!parts) continue;
    const at = taskDateTime(parts, reminderTime);
    if (!acked.includes(value) && (earliestOpen === null || at < earliestOpen.at)) earliestOpen = { value, at };
    if (latest === null || at >= latest.at) latest = { value, at };
  }
  return (earliestOpen ?? latest)?.value ?? null;
}

/**
 * Die Zeitleiste zum Zeitpunkt `now`:
 * - **Überfällig:** Die Frist ist vorbei.
 * - **Heute:** nicht überfällig, und der Ordnungswert liegt heute oder früher.
 * - **Morgen**, **Diese Woche** (nach morgen bis einschliesslich Sonntag, Woche Montag bis Sonntag), **Später:** nach
 *   dem Tag des Ordnungswerts.
 * - **Ohne Termin:** weder Termin noch Frist.
 */
export function timeline(tasks: readonly Task[], reminderTime: string, now: number): Timeline {
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  const dayAfterTomorrow = addDays(today, 2);
  const nextMonday = addDays(startOfWeek(now), 7);

  const byGroup = new Map<TimelineGroupId, TimelineEntry[]>(TIMELINE_GROUPS.map((id) => [id, []]));
  for (const task of tasks) {
    if (!isOpen(task)) continue;
    const terminValue = leadingTermin(task, reminderTime);
    const termin = parseTaskDate(terminValue);
    const frist = parseTaskDate(task.frist);
    const times = [termin, frist].filter((v) => v !== null).map((v) => taskDateTime(v, reminderTime));
    const orderAt = times.length > 0 ? Math.min(...times) : null;
    const overdue = frist !== null && now >= fristEnd(frist);
    const entry: TimelineEntry = {
      task,
      termin: terminValue,
      orderAt,
      ...taskDateTexts(task, reminderTime, now),
      overdue,
      dueToday: frist !== null && !overdue && taskDateDay(frist) === today,
    };
    byGroup.get(groupOf(entry, tomorrow, dayAfterTomorrow, nextMonday))!.push(entry);
  }

  const groups: TimelineGroup[] = [];
  for (const id of TIMELINE_GROUPS) {
    const entries = byGroup.get(id)!.sort(compareEntries);
    if (entries.length > 0) groups.push({ id, title: TIMELINE_GROUP_TITLES[id], entries });
  }
  const overdueCount = byGroup.get('overdue')!.length;
  return {
    groups,
    done: tasks.filter((t) => !isOpen(t)).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0) || b.createdAt - a.createdAt),
    count: overdueCount + byGroup.get('today')!.length,
    hasOverdue: overdueCount > 0,
  };
}

/**
 * Die Texte für Termine und Frist einer Aufgabe zum Zeitpunkt `now`, dieselben wie in der Zeitleiste; auch für die
 * Kurzmeldung „Aufgabe erfasst“ (Ticket 50).
 */
export function taskDateTexts(task: TaskDates, reminderTime: string, now: number): TaskDateTexts {
  const today = startOfDay(now);
  const year = new Date(now).getFullYear();
  const leading = leadingTermin(task, reminderTime);
  const termin = parseTaskDate(leading);
  const frist = parseTaskDate(task.frist);
  const acked = task.acknowledged?.termine ?? [];
  const open = task.termine.filter((v) => isValidDate(v) && !acked.includes(v));
  const termineTexts: string[] = [];
  for (const value of task.termine) {
    const parts = parseTaskDate(value);
    if (parts) termineTexts.push(dateText(parts, today, year, false) ?? 'heute');
  }
  return {
    terminText: termin && dateText(termin, today, year, false),
    moreTermine: leading !== null && open.includes(leading) ? open.length - 1 : 0,
    termineTexts,
    fristText: frist && dateText(frist, today, year, true),
  };
}

function isValidDate(value: string): boolean {
  return parseTaskDate(value) !== null;
}

function groupOf(entry: TimelineEntry, tomorrow: number, dayAfterTomorrow: number, nextMonday: number): TimelineGroupId {
  if (entry.overdue) return 'overdue';
  if (entry.orderAt === null) return 'noDate';
  if (entry.orderAt < tomorrow) return 'today';
  if (entry.orderAt < dayAfterTomorrow) return 'tomorrow';
  return entry.orderAt < nextMonday ? 'thisWeek' : 'later';
}

/** Ab wann eine Frist vorbei ist: mit Uhrzeit genau dann, ohne Uhrzeit mit dem Beginn des Tages danach. */
function fristEnd(frist: TaskDateParts): number {
  return frist.time ? taskDateTime(frist, '00:00') : addDays(taskDateDay(frist), 1);
}

function dateText(parts: TaskDateParts, today: number, year: number, isFrist: boolean): string | null {
  const prefix = isFrist ? 'bis ' : '';
  if (taskDateDay(parts) !== today) return prefix + formatTaskDateShort(parts, year);
  if (parts.time) return prefix + formatTime(parts.time);
  return isFrist ? 'bis heute' : null;
}

function compareEntries(a: TimelineEntry, b: TimelineEntry): number {
  return (a.orderAt ?? 0) - (b.orderAt ?? 0) || a.task.createdAt - b.task.createdAt || a.task.id.localeCompare(b.task.id);
}
