// Was der Fuss der Seitenleiste zeigt (Ticket 77, Ergänzung nach dem ersten Ausprobieren): die Zeile der Aufgaben, die
// nächste anstehende Aufgabe und welche Werte des Verbrauchs er zeigt, als reine Funktionen ohne DOM. Die Zeit kommt von
// aussen (`now`, ms seit 1970), wie bei Zeitleiste und Verbrauchsbalken.

import { accountName, hasSeveralAccounts, type ClaudeAccountSettings } from '../../../shared/accounts';
import { formatTime, parseTaskDate, startOfDay, taskDateDay, taskDateTime, type TaskDateParts } from '../../../shared/taskDates';
import type { Timeline, TimelineEntry } from '../../../shared/timeline';
import type { AccountLimits, TabSnapshot, UsageSnapshot } from '../../../shared/types';
import type { TasksDue } from '../../tasks/tasksOverview';
import { shownAccount, usageBarTab } from '../../usage/accountBar';
import { usageBarItems, type UsageBarItem } from '../../usage/usageItems';

/** Text, wenn nichts überfällig und nichts heute fällig ist. */
export const NOTHING_DUE_TEXT = 'Nichts fällig';

/**
 * Die Zeile der Aufgaben: dieselbe Zahl wie am Knopf „Aufgaben“ (Ticket 45), also die Aufgaben der Gruppen „Überfällig“
 * und „Heute“, und dahinter, was sie zählt. `count` 0 heisst: nichts fällig, dann steht nur `label` da.
 */
export interface TasksLine {
  count: number;
  /** „heute fällig“, „überfällig“, „fällig, davon 1 überfällig“; ohne Zahl „Nichts fällig“. */
  label: string;
  /** Mindestens eine Aufgabe ist überfällig: Die Zahl ist rot wie am Knopf. */
  overdue: boolean;
}

/**
 * Die Zeile zu den Zahlen der Zeitleiste:
 * - nur „Heute“: „3 heute fällig“;
 * - nur „Überfällig“: „2 überfällig“;
 * - beides: „3 fällig, davon 1 überfällig“, damit die Zahl dieselbe bleibt wie am Knopf;
 * - nichts: „Nichts fällig“.
 */
export function tasksLine(due: TasksDue): TasksLine {
  const count = due.overdue + due.today;
  const overdue = due.overdue > 0;
  if (count === 0) return { count, label: NOTHING_DUE_TEXT, overdue };
  if (!overdue) return { count, label: 'heute fällig', overdue };
  if (due.today === 0) return { count, label: 'überfällig', overdue };
  return { count, label: `fällig, davon ${due.overdue} überfällig`, overdue };
}

/** Die Zeile als ein Text, etwa für Tooltip und Screenreader: „3 heute fällig“ bzw. „Nichts fällig“. */
export function tasksLineText(line: TasksLine): string {
  return line.count === 0 ? line.label : `${line.count} ${line.label}`;
}

/** Die nächste anstehende Aufgabe unter der Zeile, gedämpft: Uhrzeit (falls heute mit Uhrzeit) und Titel. */
export interface NextTask {
  taskId: string;
  title: string;
  /** „14:00“ für einen Termin, „bis 14:00“ für eine Frist; `null` ohne Uhrzeit heute, dann nur der Titel. */
  time: string | null;
  /** Die Frist ist vorbei (Gruppe „Überfällig“). */
  overdue: boolean;
}

/**
 * Die nächste anstehende Aufgabe: die oberste Zeile der Übersicht im Aufgaben-Tab, soweit sie zur Zahl zählt, also der
 * erste Eintrag von „Überfällig“, sonst von „Heute“. Die Zeitleiste ordnet genau so: zuerst Überfälliges, in jeder
 * Gruppe zuerst, was früher ansteht (Ordnungswert, dann Erfassung). Ohne fällige Aufgabe `null`; dann steht nur „Nichts
 * fällig“ da, ohne Ausblick auf morgen.
 *
 * Die Uhrzeit gehört zu dem Wert, der die Aufgabe einordnet: bei einer überfälligen die Frist, sonst der frühere von
 * massgeblichem Termin und Frist (bei Gleichstand die Frist, wie bei den Erinnerungen). Sie steht nur da, wenn dieser Wert
 * heute mit Uhrzeit ist: „14:00“ bzw. „bis 14:00“. Sonst steht nur der Titel da.
 */
export function nextTask(timeline: Timeline, reminderTime: string, now: number): NextTask | null {
  const entry = timeline.groups.find((g) => g.id === 'overdue' || g.id === 'today')?.entries[0];
  if (!entry) return null;
  return { taskId: entry.task.id, title: entry.task.title, time: nextTime(entry, reminderTime, now), overdue: entry.overdue };
}

function nextTime(entry: TimelineEntry, reminderTime: string, now: number): string | null {
  const termin = parseTaskDate(entry.termin);
  const frist = parseTaskDate(entry.task.frist);
  const at = (parts: TaskDateParts) => taskDateTime(parts, reminderTime);
  const byFrist = frist !== null && (entry.overdue || termin === null || at(frist) <= at(termin));
  const deciding = byFrist ? frist : termin;
  if (!deciding?.time || taskDateDay(deciding) !== startOfDay(now)) return null;
  return byFrist ? `bis ${formatTime(deciding.time)}` : formatTime(deciding.time);
}

/** Ein Limit, wie der Verbrauchsbalken es zeigt (Prozent, Mini-Balken, Reset, Warnung, abgelaufen). */
export type FootLimit = Extract<UsageBarItem, { kind: 'limit' }>;

/** Was der Fuss zum Verbrauch zeigt. */
export interface FootUsage {
  /** Das Konto, dessen Limits er zeigt. */
  accountId: string;
  /**
   * Der Claude-Tab, dessen Konto es ist (der angezeigte, wie beim Verbrauchsbalken); fehlt in einem normalen Terminal,
   * dann ist es das Standard-Konto.
   */
  tab?: TabSnapshot;
  /** Der letzte bekannte Stand dieses Kontos; `null` ohne Angaben. */
  limits: AccountLimits | null;
  /** Session- und Wochenlimit, soweit gemeldet, in dieser Reihenfolge; leer heisst „Noch keine Angaben von Claude“. */
  items: FootLimit[];
}

/**
 * Welche Werte der Fuss zeigt: in einem Claude-Tab die des angezeigten Tabs, also seines Kontos (während eines Wechsels
 * des neuen), genau wie der Verbrauchsbalken darunter (`usageBarTab`, `shownAccount`); sonst die zuletzt bekannten des
 * Standard-Kontos (`defaultId`, mit dem neue Sessions ohne Regel starten). Die Limits kommen aus dem Stand, den der Kern
 * schon für den Balken meldet (`UsageSnapshot.limits`); ein Reset, der vorbei ist, zählt wie im Balken mit 0 %, gedämpft.
 */
export function footUsage(
  usage: UsageSnapshot,
  tabs: readonly TabSnapshot[],
  activeTabId: string | null,
  accounts: ClaudeAccountSettings,
  now: number,
): FootUsage {
  const tab = usageBarTab(tabs, activeTabId);
  const accountId = tab ? shownAccount(tab) : accounts.defaultId;
  const limits = usage.limits[accountId] ?? null;
  const items = usageBarItems(undefined, limits, now).filter((item): item is FootLimit => item.kind === 'limit');
  return tab ? { accountId, tab, limits, items } : { accountId, limits, items };
}

/**
 * Titel des Tooltips: „Verbrauch“ mit einem Konto; ab zwei Konten mit seinem Namen wie beim Balken, in einem normalen
 * Terminal mit dem Zusatz „Standard-Konto“, weil dort kein Tab sagt, welches Konto gemeint ist.
 */
export function footUsageTitle(accounts: ClaudeAccountSettings, view: Pick<FootUsage, 'accountId' | 'tab'>): string {
  if (!hasSeveralAccounts(accounts)) return 'Verbrauch';
  const name = accountName(accounts, view.accountId);
  return view.tab ? `Verbrauch · ${name}` : `Verbrauch · ${name} (Standard-Konto)`;
}
