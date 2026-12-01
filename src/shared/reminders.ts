// Reine Regeln der Erinnerungen (Ticket 47, Spezifikation „Aufgaben“, Abschnitt „Erinnerungen“): Zeitpunkt eines Werts,
// Fälligkeit, wann eine Erinnerung als quittiert gilt, „Später“, Bündeln und die Texte von Hinweis und
// Windows-Benachrichtigung. Ohne Electron und ohne Uhr; der Aufgaben-Kern (`taskReminders.ts`) bringt „jetzt“ mit, die
// Oberfläche nimmt Texte und die Zeiten von „Später“ für ihr Menü.

import { addDays, DEFAULT_REMINDER_TIME, isTaskDate, parseTaskDate, taskDateTime } from './taskDates';
import { isOpen, type Task } from './tasks';

/** Art einer Erinnerung: zum Termin (normal) oder zur Frist (orange, „Frist erreicht“). */
export type ReminderKind = 'termin' | 'frist';

export const REMINDER_KINDS: readonly ReminderKind[] = ['termin', 'frist'];

/**
 * Die Werte, zu denen eine Erinnerung gehört, je Art. Quittieren speichert genau diese in `acknowledged`, auch wenn sich
 * der Wert inzwischen geändert hat. Eine Frist-Erinnerung, die zugleich für den Termin steht, hat beide.
 */
export type ReminderValues = Partial<Record<ReminderKind, string>>;

/** Eine Erinnerung, die jetzt fällig wird. */
export interface DueReminder {
  taskId: string;
  /** `frist`, sobald sie zur Frist gehört, sonst `termin`. */
  kind: ReminderKind;
  values: ReminderValues;
  /** Ihr Zeitpunkt in Millisekunden; bei Termin und Frist der spätere. */
  at: number;
}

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
 * eine Art, wenn die Aufgabe offen ist, der Wert gesetzt, sein Zeitpunkt erreicht und `acknowledged` für diese Art nicht
 * genau diesen Wert hält. Eine Art, für die schon eine Erinnerung offen ist (`open`), zählt nicht noch einmal.
 *
 * Pro Aufgabe gibt es in einer Prüfung höchstens eine Erinnerung: Werden Termin und Frist zugleich fällig (gleicher
 * Zeitpunkt, verpasst oder nach einem Ruhezustand), ist es die Frist-Erinnerung, und sie gehört zu beiden Werten.
 */
export function dueReminders(
  tasks: readonly Task[],
  reminderTime: string,
  now: number,
  open: (taskId: string, kind: ReminderKind) => boolean = () => false,
): DueReminder[] {
  const due: (DueReminder & { createdAt: number })[] = [];
  for (const task of tasks) {
    if (!isOpen(task)) continue;
    const values: ReminderValues = {};
    let latest = -Infinity;
    for (const kind of REMINDER_KINDS) {
      const value = task[kind];
      const time = reminderAt(value, reminderTime);
      if (value === null || time === null || time > now) continue;
      if (task.acknowledged[kind] === value || open(task.id, kind)) continue;
      values[kind] = value;
      latest = Math.max(latest, time);
    }
    if (values.termin === undefined && values.frist === undefined) continue;
    const kind: ReminderKind = values.frist !== undefined ? 'frist' : 'termin';
    due.push({ taskId: task.id, kind, values, at: latest, createdAt: task.createdAt });
  }
  return due
    .sort((a, b) => a.at - b.at || a.createdAt - b.createdAt)
    .map(({ createdAt: _createdAt, ...reminder }) => reminder);
}

/**
 * Der nächste Zeitpunkt nach `now`, an dem eine Erinnerung fällig wird: der früheste Wert einer offenen Aufgabe, der noch
 * nicht quittiert ist. `null`, wenn keiner kommt.
 */
export function nextReminderAt(tasks: readonly Task[], reminderTime: string, now: number): number | null {
  let next: number | null = null;
  for (const task of tasks) {
    if (!isOpen(task)) continue;
    for (const kind of REMINDER_KINDS) {
      const value = task[kind];
      const time = reminderAt(value, reminderTime);
      if (value === null || time === null || time <= now || task.acknowledged[kind] === value) continue;
      if (next === null || time < next) next = time;
    }
  }
  return next;
}

/**
 * Ob eine offene Erinnerung überholt ist und damit als quittiert gilt: Die Aufgabe ist erledigt oder gelöscht
 * (`undefined`), oder einer der Werte, zu denen sie gehört, hat sich geändert. Andere Werte zählen nicht: Eine neue
 * Frist lässt die Erinnerung zum Termin stehen.
 */
export function reminderOutdated(values: ReminderValues, task: Task | undefined): boolean {
  if (!task || !isOpen(task)) return true;
  return REMINDER_KINDS.some((kind) => values[kind] !== undefined && values[kind] !== task[kind]);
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
