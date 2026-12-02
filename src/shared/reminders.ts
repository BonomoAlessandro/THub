// Reine Regeln der Erinnerungen (Ticket 47, Spezifikation „Aufgaben“, Abschnitt „Erinnerungen“): Zeitpunkt eines Werts,
// Fälligkeit, wann eine Erinnerung als quittiert gilt, „Später“, Bündeln und die Texte von Hinweis und
// Windows-Benachrichtigung. Ohne Electron und ohne Uhr; der Aufgaben-Kern (`taskReminders.ts`) bringt „jetzt“ mit, die
// Oberfläche nimmt Texte und die Zeiten von „Später“ für ihr Menü.
//
// Ticket 51: Eine Aufgabe hat beliebig viele Termine, und jeder erinnert für sich. Pro Aufgabe und Prüfung gibt es
// trotzdem höchstens eine Erinnerung; sie gehört zu allen Terminen (und der Frist), die darin fällig werden.

import { addDays, DEFAULT_REMINDER_TIME, isTaskDate, parseTaskDate, taskDateTime } from './taskDates';
import { isOpen, normalizeTermine, type Task } from './tasks';

/** Art einer Erinnerung: zum Termin (normal) oder zur Frist (orange, „Frist erreicht“). */
export type ReminderKind = 'termin' | 'frist';

export const REMINDER_KINDS: readonly ReminderKind[] = ['termin', 'frist'];

/**
 * Die Werte, zu denen eine Erinnerung gehört: Termine (Ticket 51: einer oder mehrere) und Frist. Quittieren speichert
 * genau diese in `acknowledged`; Termine, die die Aufgabe inzwischen nicht mehr hat, fallen dabei weg, die Frist bleibt
 * auch mit einem früheren Wert. Eine Frist-Erinnerung, die zugleich für Termine steht, hat beides.
 */
export interface ReminderValues {
  /** Die Termine, nie leer. */
  termine?: string[];
  frist?: string;
}

/** Eine Erinnerung, die jetzt fällig wird. */
export interface DueReminder {
  taskId: string;
  /** `frist`, sobald sie zur Frist gehört, sonst `termin`. */
  kind: ReminderKind;
  values: ReminderValues;
  /** Ihr Zeitpunkt in Millisekunden; bei mehreren Werten der späteste. */
  at: number;
}

/** Ob für diesen Wert einer Aufgabe schon eine Erinnerung steht; der Aufgaben-Kern kennt die stehenden. */
export type ReminderOpen = (taskId: string, kind: ReminderKind, value: string) => boolean;

/**
 * Zeitpunkt eines Werts in Millisekunden: mit Uhrzeit genau diese, ohne Uhrzeit `reminderTime` an diesem Tag (ist sie
 * ungültig, 09:00). `null` ohne Wert oder für einen ungültigen.
 */
export function reminderAt(value: string | null, reminderTime: string): number | null {
  const parts = parseTaskDate(value);
  return parts ? taskDateTime(parts, reminderTime) : null;
}

/**
 * Die Erinnerungen, die jetzt fällig werden, der frühere Zeitpunkt zuerst, bei Gleichstand nach Erfassung. Fällig ist
 * ein Wert (jeder Termin für sich, die Frist), wenn die Aufgabe offen ist, sein Zeitpunkt erreicht ist und `acknowledged`
 * ihn nicht hält (bei den Terminen: nicht unter den quittierten, bei der Frist: nicht genau diesen Wert). Ein Wert, für
 * den schon eine Erinnerung steht (`open`), zählt nicht noch einmal.
 *
 * Pro Aufgabe gibt es in einer Prüfung höchstens eine Erinnerung: Werden mehrere Termine und die Frist zugleich fällig
 * (gleicher Zeitpunkt, verpasst oder nach einem Ruhezustand), gehört sie zu allen; mit der Frist ist es die
 * Frist-Erinnerung.
 */
export function dueReminders(
  tasks: readonly Task[],
  reminderTime: string,
  now: number,
  open: ReminderOpen = () => false,
): DueReminder[] {
  const due: (DueReminder & { createdAt: number })[] = [];
  for (const task of tasks) {
    if (!isOpen(task)) continue;
    const values: ReminderValues = {};
    let latest = -Infinity;
    const termine: string[] = [];
    for (const value of task.termine) {
      const time = reminderAt(value, reminderTime);
      if (time === null || time > now) continue;
      if (task.acknowledged.termine.includes(value) || open(task.id, 'termin', value)) continue;
      termine.push(value);
      latest = Math.max(latest, time);
    }
    if (termine.length > 0) values.termine = termine;
    const frist = task.frist;
    const fristAt = reminderAt(frist, reminderTime);
    if (frist !== null && fristAt !== null && fristAt <= now && task.acknowledged.frist !== frist && !open(task.id, 'frist', frist)) {
      values.frist = frist;
      latest = Math.max(latest, fristAt);
    }
    if (values.termine === undefined && values.frist === undefined) continue;
    const kind: ReminderKind = values.frist !== undefined ? 'frist' : 'termin';
    due.push({ taskId: task.id, kind, values, at: latest, createdAt: task.createdAt });
  }
  return due
    .sort((a, b) => a.at - b.at || a.createdAt - b.createdAt)
    .map(({ createdAt: _createdAt, ...reminder }) => reminder);
}

/**
 * Der nächste Zeitpunkt nach `now`, an dem eine Erinnerung fällig wird: der früheste Wert einer offenen Aufgabe (jeder
 * Termin, die Frist), der noch nicht quittiert ist. `null`, wenn keiner kommt.
 */
export function nextReminderAt(tasks: readonly Task[], reminderTime: string, now: number): number | null {
  let next: number | null = null;
  const consider = (time: number | null) => {
    if (time !== null && time > now && (next === null || time < next)) next = time;
  };
  for (const task of tasks) {
    if (!isOpen(task)) continue;
    for (const value of task.termine) {
      if (!task.acknowledged.termine.includes(value)) consider(reminderAt(value, reminderTime));
    }
    if (task.frist !== null && task.acknowledged.frist !== task.frist) consider(reminderAt(task.frist, reminderTime));
  }
  return next;
}

/**
 * Ob eine offene Erinnerung überholt ist und damit als quittiert gilt: Die Aufgabe ist erledigt oder gelöscht
 * (`undefined`), einer ihrer Termine ist weggefallen oder geändert, oder ihre Frist hat sich geändert. Andere Werte zählen
 * nicht: Weitere Termine und eine neue Frist lassen eine Erinnerung zu Terminen stehen.
 */
export function reminderOutdated(values: ReminderValues, task: Task | undefined): boolean {
  if (!task || !isOpen(task)) return true;
  if (values.termine?.some((value) => !task.termine.includes(value))) return true;
  return values.frist !== undefined && values.frist !== task.frist;
}

/** Die Werte zweier Erinnerungen an dieselbe Aufgabe zusammen, etwa wenn ein weiterer Termin fällig wird (Ticket 51). */
export function mergeReminderValues(a: ReminderValues, b: ReminderValues): ReminderValues {
  const merged: ReminderValues = {};
  const termine = normalizeTermine([...(a.termine ?? []), ...(b.termine ?? [])]);
  if (termine.length > 0) merged.termine = termine;
  const frist = b.frist ?? a.frist;
  if (frist !== undefined) merged.frist = frist;
  return merged;
}

/** Die Art einer Erinnerung mit diesen Werten: `frist`, sobald sie zur Frist gehört. */
export function reminderKindOf(values: ReminderValues): ReminderKind {
  return values.frist !== undefined ? 'frist' : 'termin';
}

// ---------- Später ----------

/** Die Zeiten von „Später“: in 1 Stunde, in 3 Stunden, morgen früh, nächsten Montag früh. */
export type LaterChoice = 'hour' | 'threeHours' | 'tomorrow' | 'monday';

/** Die Zeiten im Menü „Später ▾“, in dieser Reihenfolge. */
export const LATER_CHOICES: readonly { choice: LaterChoice; label: string }[] = [
  { choice: 'hour', label: 'In 1 Stunde' },
  { choice: 'threeHours', label: 'In 3 Stunden' },
  { choice: 'tomorrow', label: 'Morgen früh' },
  { choice: 'monday', label: 'Nächsten Montag früh' },
];

export function isLaterChoice(value: unknown): value is LaterChoice {
  return LATER_CHOICES.some((c) => c.choice === value);
}

const HOUR_MS = 3_600_000;

/**
 * Der neue Termin für „Später“, immer mit Uhrzeit (`JJJJ-MM-TTTHH:MM`, lokale Zeit):
 * - in 1 bzw. 3 Stunden: ab jetzt, auf die Minute (Sekunden fallen weg);
 * - morgen früh: morgen um `reminderTime`;
 * - nächsten Montag früh: der nächste Montag nach heute um `reminderTime`, an einem Montag also eine Woche später.
 */
export function laterTermin(choice: LaterChoice, now: number, reminderTime: string): string {
  switch (choice) {
    case 'hour':
      return localTaskDate(now + HOUR_MS);
    case 'threeHours':
      return localTaskDate(now + 3 * HOUR_MS);
    case 'tomorrow':
      return atReminderTime(addDays(now, 1), reminderTime);
    case 'monday': {
      // Tage bis zum nächsten Montag nach heute: von Montag 7, von Dienstag 6 … von Sonntag 1.
      const days = 7 - ((new Date(now).getDay() + 6) % 7);
      return atReminderTime(addDays(now, days), reminderTime);
    }
  }
}

/**
 * Termine und Quittierung einer Aufgabe nach „Später“ (Ticket 51), nachdem die Erinnerung quittiert ist. Der neue Termin
 * `termin` (aus `laterTermin`):
 * - ersetzt an einer Termin-Erinnerung die Termine, zu denen sie gehört;
 * - ersetzt an einer Frist-Erinnerung die Termine, zu denen sie zusätzlich gehört, sonst kommt er dazu;
 * - steht, wenn es ihn schon gibt, einmal da und ist scharf (nicht quittiert).
 * Die übrigen Termine und die Frist bleiben, wie sie sind.
 */
export function postponed(
  task: Pick<Task, 'termine' | 'acknowledged'>,
  values: ReminderValues,
  termin: string,
): Pick<Task, 'termine' | 'acknowledged'> {
  const replaced = values.termine ?? [];
  const termine = normalizeTermine([...task.termine.filter((v) => !replaced.includes(v)), termin]);
  return {
    termine,
    acknowledged: {
      termine: task.acknowledged.termine.filter((v) => termine.includes(v) && v !== termin),
      frist: task.acknowledged.frist,
    },
  };
}

/** Ein Kalendertag (`addDays`, Beginn in lokaler Zeit) mit `reminderTime` als Termin; eine ungültige Zeit gilt als 09:00. */
function atReminderTime(day: number, reminderTime: string): string {
  const date = localTaskDate(day).slice(0, 10);
  return isTaskDate(`${date}T${reminderTime}`) ? `${date}T${reminderTime}` : `${date}T${DEFAULT_REMINDER_TIME}`;
}

/** `JJJJ-MM-TTTHH:MM` eines Zeitpunkts in der Zeit dieses Rechners, ohne Sekunden. */
function localTaskDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
}

function two(n: number): string {
  return String(n).padStart(2, '0');
}

// ---------- Bündeln ----------

/**
 * Ob so viele Erinnerungen aus derselben Prüfung einen Sammelhinweis ergeben: bis zu drei kommen einzeln, ab vier
 * gesammelt. Beim Start (verpasst, weil THub geschlossen war) kommt eine einzeln, ab zwei gesammelt.
 */
export function remindersBundled(count: number, missed: boolean): boolean {
  return count >= (missed ? 2 : 4);
}

// ---------- Texte ----------

/** Titel von Hinweis und Windows-Benachrichtigung einer Erinnerung. */
export function reminderTitle(kind: ReminderKind): string {
  return kind === 'frist' ? 'Frist erreicht' : 'Aufgabe fällig';
}

/** Titel des Sammelhinweises und der Sammel-Benachrichtigung: „5 Aufgaben fällig“, beim Start „3 verpasste Erinnerungen“. */
export function reminderBatchTitle(count: number, missed: boolean): string {
  if (missed) return count === 1 ? '1 verpasste Erinnerung' : `${count} verpasste Erinnerungen`;
  return count === 1 ? '1 Aufgabe fällig' : `${count} Aufgaben fällig`;
}

/** So viele Titel nennt ein Sammelhinweis bzw. eine Sammel-Benachrichtigung höchstens. */
export const BATCH_SHOWN_TITLES = 3;

/** Text der Sammel-Benachrichtigung: „Installer testen, Formular ausfüllen, Zertifikat erneuern und 2 weitere“. */
export function reminderBatchBody(titles: readonly string[]): string {
  const shown = titles.slice(0, BATCH_SHOWN_TITLES).join(', ');
  const more = titles.length - BATCH_SHOWN_TITLES;
  return more > 0 ? `${shown} und ${more} weitere` : shown;
}

/** Text der Windows-Benachrichtigung einer Erinnerung: „Installer testen · THub“. */
export function reminderBody(title: string, listName: string): string {
  return listName ? `${title} · ${listName}` : title;
}
