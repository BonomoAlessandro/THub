// Datumswerte der Aufgaben (Ticket 42): Termin und Frist prüfen und zerlegen, ihren Zeitpunkt bestimmen und Texte mit
// Wochentag bilden. Alles rechnet in der Zeit dieses Rechners: Ändert sich die Zeitzone, bleibt 09:00 bei 09:00.

/** Standard für `reminderTime`: Termine und Fristen ohne Uhrzeit gelten um diese Zeit. */
export const DEFAULT_REMINDER_TIME = '09:00';

/** Kurznamen der Wochentage, nach `Date.getDay()` (Sonntag zuerst). */
const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const;

const TASK_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/;
const TIME_OF_DAY = /^(\d{2}):(\d{2})$/;

export interface TimeOfDay {
  hours: number;
  minutes: number;
}

/** Ein Termin oder eine Frist, zerlegt: ein Kalendertag, mit oder ohne Uhrzeit. */
export interface TaskDateParts {
  year: number;
  /** 1 bis 12. */
  month: number;
  day: number;
  /** Fehlt bei einem Wert ohne Uhrzeit. */
  time?: TimeOfDay;
}

/**
 * Zerlegt `JJJJ-MM-TT` oder `JJJJ-MM-TTTHH:MM`; `null` für alles andere, auch für Tage, die es nicht gibt
 * (`2026-02-30`), und Uhrzeiten über 23:59.
 */
export function parseTaskDate(value: unknown): TaskDateParts | null {
  if (typeof value !== 'string') return null;
  const m = TASK_DATE.exec(value);
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  // `Date` läse Jahre unter 100 als 19xx; so frühe Termine gibt es ohnehin nicht.
  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  if (m[4] === undefined) return { year, month, day };
  const time = toTimeOfDay(Number(m[4]), Number(m[5]));
  return time ? { year, month, day, time } : null;
}

/** Ob `value` ein gültiger Termin oder eine gültige Frist ist. */
export function isTaskDate(value: unknown): value is string {
  return parseTaskDate(value) !== null;
}

/** Zerlegt eine Uhrzeit `HH:MM` (00:00 bis 23:59); `null` für alles andere. */
export function parseTimeOfDay(value: unknown): TimeOfDay | null {
  if (typeof value !== 'string') return null;
  const m = TIME_OF_DAY.exec(value);
  return m ? toTimeOfDay(Number(m[1]), Number(m[2])) : null;
}

/** Ob `value` eine gültige Uhrzeit `HH:MM` ist, etwa für `reminderTime`. */
export function isTimeOfDay(value: unknown): value is string {
  return parseTimeOfDay(value) !== null;
}

/**
 * Zeitpunkt eines Werts in Millisekunden: mit Uhrzeit genau diese, ohne Uhrzeit `reminderTime` an diesem Tag (ist sie
 * ungültig, 09:00).
 */
export function taskDateTime(parts: TaskDateParts, reminderTime: string): number {
  const time = parts.time ?? parseTimeOfDay(reminderTime) ?? (parseTimeOfDay(DEFAULT_REMINDER_TIME) as TimeOfDay);
  return new Date(parts.year, parts.month - 1, parts.day, time.hours, time.minutes).getTime();
}

/** Beginn des Kalendertags des Werts (00:00, lokale Zeit). */
export function taskDateDay(parts: TaskDateParts): number {
  return new Date(parts.year, parts.month - 1, parts.day).getTime();
}

/** Beginn des Kalendertags, in dem `ms` liegt (00:00, lokale Zeit). */
export function startOfDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Beginn des Kalendertags `days` Tage nach dem von `ms`, auch über eine Zeitumstellung hinweg. */
export function addDays(ms: number, days: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
}

/** Der Montag der Woche (Montag bis Sonntag), in der `ms` liegt, um 00:00. */
export function startOfWeek(ms: number): number {
  const d = new Date(ms);
  return addDays(ms, -((d.getDay() + 6) % 7));
}

/** „Di 01.12.2026 10:15“: Wochentag, Datum mit Jahr und Uhrzeit eines Zeitpunkts, wie die Werkzeuge ihn nennen. */
export function formatMoment(ms: number): string {
  const d = new Date(ms);
  return `${WEEKDAYS[d.getDay()]} ${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** „Do 03.12.2026 09:00“, ohne Uhrzeit „Fr 04.12.2026“: ein Termin oder eine Frist mit Wochentag und Jahr. */
export function formatTaskDate(parts: TaskDateParts): string {
  return `${weekdayAndDate(parts)}${parts.year}${parts.time ? ` ${formatTime(parts.time)}` : ''}`;
}

/**
 * Kurzform für die Zeitleiste: „Mi 02.12.“, im Jahr `year` ohne Jahr, sonst mit („Mi 02.12.2027“), jeweils mit Uhrzeit,
 * falls gesetzt.
 */
export function formatTaskDateShort(parts: TaskDateParts, year: number): string {
  const date = `${weekdayAndDate(parts)}${parts.year === year ? '' : parts.year}`;
  return parts.time ? `${date} ${formatTime(parts.time)}` : date;
}

/** „09:00“. */
export function formatTime(time: TimeOfDay): string {
  return `${two(time.hours)}:${two(time.minutes)}`;
}

/** „Mi 02.12.“ */
function weekdayAndDate(parts: TaskDateParts): string {
  return `${WEEKDAYS[new Date(parts.year, parts.month - 1, parts.day).getDay()]} ${two(parts.day)}.${two(parts.month)}.`;
}

function toTimeOfDay(hours: number, minutes: number): TimeOfDay | null {
  return hours <= 23 && minutes <= 59 ? { hours, minutes } : null;
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function two(n: number): string {
  return String(n).padStart(2, '0');
}
