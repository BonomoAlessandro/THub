// Verbrauch in Claude-Tabs (Ticket 38, bis Ticket 77 im Verbrauchsbalken, seither im Fuss der Seitenleiste): Limits,
// Uhrzeiten, Kosten und der Tooltip, als reine Funktionen ohne DOM. Die Zeit kommt von aussen (`now`, ms seit 1970);
// Uhrzeiten stehen in der Zeit dieses Rechners.

import { shownLimit } from '../../shared/usage';
import type { AccountLimits, TabUsage, UsageExtraLimit, UsageLimit } from '../../shared/types';

/** Segmente eines Mini-Balkens. */
export const SEGMENTS = 12;
/** Ab diesem Verbrauch ist ein Limit hervorgehoben (Farbe für Warnungen). */
export const WARN_PERCENT = 90;
/** Text ohne Angaben, gedämpft. */
export const NO_DATA_TEXT = 'Noch keine Angaben von Claude';
/**
 * Hinweis im Tooltip, woher die Limits kommen. „der Balken“ stammt aus der Zeit des Verbrauchsbalkens (Ticket 38); der
 * Wortlaut bleibt, weil Ticket 78 nichts Sichtbares ändert, und passt auch auf die Mini-Balken im Fuss.
 */
export const LIMITS_NOTE =
  'Die Limits stammen aus der letzten Antwort an Claude. Verbrauch an einem anderen Ort zeigt der Balken erst nach der nächsten Antwort.';

/** Ein Limit, wie der Fuss es zeigt: Session oder Woche, jeweils des Kontos des angezeigten Claude-Tabs. */
export interface UsageLimitItem {
  label: 'Session' | 'Woche';
  /** Gezeigter Verbrauch, gerundet, z.B. „38 %“; nach dem Reset „0 %“. */
  percent: string;
  /** Gefüllte Segmente des Mini-Balkens (`filledSegments`). */
  segments: number;
  /**
   * Der Zeitpunkt des Resets als Uhrzeit (`formatTime`), etwa „15:40“ oder „Mo 09:00“; fehlt nach dem Reset und ohne
   * bekannten Reset.
   */
  resetTime?: string;
  /** Hervorgehoben: ab 90 %. */
  warn: boolean;
  /** Gedämpft: Der Reset ist vorbei, bis Claude einen neuen Stand meldet. */
  expired: boolean;
}

/**
 * Session- und Wochenlimit des Kontos, soweit gemeldet, in dieser Reihenfolge; ohne Stand (etwa ohne Abo) keine. Ein
 * Reset, der vorbei ist, zählt mit 0 %, gedämpft.
 */
export function usageLimits(limits: AccountLimits | null, now: number): UsageLimitItem[] {
  const items: UsageLimitItem[] = [];
  if (limits?.session) items.push(limitItem('Session', limits.session, now));
  if (limits?.week) items.push(limitItem('Woche', limits.week, now));
  return items;
}

function limitItem(label: UsageLimitItem['label'], limit: UsageLimit, now: number): UsageLimitItem {
  const shown = shownLimit(limit, now);
  const item: UsageLimitItem = {
    label,
    percent: formatPercent(shown.percent),
    segments: filledSegments(shown.percent),
    warn: !shown.expired && shown.percent >= WARN_PERCENT,
    expired: shown.expired,
  };
  if (!shown.expired && limit.resetsAt !== undefined) item.resetTime = formatTime(limit.resetsAt, now);
  return item;
}

/**
 * Gefüllte Segmente eines Mini-Balkens mit 12 Segmenten: gerundet, aber mit Verbrauch über 0 % mindestens eines und unter
 * 100 % höchstens elf, damit „etwas“ und „alles“ zu unterscheiden bleiben.
 */
export function filledSegments(percent: number): number {
  if (!(percent > 0)) return 0;
  if (percent >= 100) return SEGMENTS;
  return Math.min(SEGMENTS - 1, Math.max(1, Math.round((percent / 100) * SEGMENTS)));
}

/** Prozent gerundet, mit geschütztem Leerzeichen: „38 %“. */
export function formatPercent(percent: number): string {
  return `${Math.round(percent)} %`;
}

/** Kosten in US-Dollar mit zwei Nachkommastellen: „$4.12“. */
export function formatCost(usd: number): string {
  return `$${usd.toFixed(2)}`;
}

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

/**
 * Ein Zeitpunkt als Uhrzeit: „15:40“ am selben Tag wie `now`, sonst mit Wochentag („Mo 00:40“), auch über Mitternacht;
 * ab einer Woche Abstand mit Datum („3.12. 09:00“), damit kein Wochentag doppeldeutig ist.
 */
export function formatTime(at: number, now: number): string {
  const date = new Date(at);
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const days = Math.abs(calendarDays(at, now));
  if (days === 0) return time;
  if (days < 7) return `${WEEKDAYS[date.getDay()]} ${time}`;
  return `${date.getDate()}.${date.getMonth() + 1}. ${time}`;
}

/** Tage zwischen den Kalendertagen von `now` und `at` (Zeit dieses Rechners), positiv, wenn `at` später ist. */
function calendarDays(at: number, now: number): number {
  const day = (ms: number) => {
    const d = new Date(ms);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  };
  return Math.round((day(at) - day(now)) / 86_400_000);
}

/** Restzeit bis `at`: „noch 2 h 10 min“, „noch 45 min“, „noch 3 Tage 4 h“; vorbei „vorbei“. */
export function formatRemaining(at: number, now: number): string {
  const minutes = Math.ceil((at - now) / 60_000);
  if (minutes <= 0) return 'vorbei';
  if (minutes < 60) return `noch ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `noch ${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
  const days = Math.floor(hours / 24);
  return `noch ${days} ${days === 1 ? 'Tag' : 'Tage'}${hours % 24 ? ` ${hours % 24} h` : ''}`;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Eine Zeile des Tooltips: Bezeichnung und Wert. */
export interface TooltipRow {
  label: string;
  value: string;
}

export interface UsageTooltip {
  rows: TooltipRow[];
  /** Hinweis unter den Zeilen, gedämpft. */
  note: string;
}

/** Bezeichnungen weiterer Limits, nach ihrem Schlüssel; unbekannte stehen mit ihrem Schlüssel da. */
const EXTRA_LABELS: Record<string, string> = {
  spend_limit: 'Ausgabenlimit',
  seven_day_opus: 'Woche Opus',
  seven_day_sonnet: 'Woche Sonnet',
  extra_usage: 'Zusatznutzung',
};

/**
 * Der Tooltip des Fusses: Modell-Kennung, Effort-Level und womit man es ändert, Kosten, die Limits mit Restzeit bis zum
 * Reset, weitere Limits, der Stand („Stand 10:45 aus Tab „web““) und der Hinweis, woher die Limits kommen.
 * @param tabName Name des Tabs, aus dem der Stand kommt, wie er jetzt heisst; ohne ihn der gespeicherte
 */
export function usageTooltip(
  tab: TabUsage | undefined,
  limits: AccountLimits | null,
  now: number,
  tabName?: string,
): UsageTooltip {
  const rows: TooltipRow[] = [];
  if (tab?.modelId) rows.push({ label: 'Modell', value: tab.modelId });
  if (tab?.modelName && tab.effort) rows.push({ label: 'Effort', value: `${tab.effort} · ändern mit /effort` });
  if (tab?.costUsd !== undefined) rows.push({ label: 'API', value: `${formatCost(tab.costUsd)} für diese Session` });
  if (!limits) {
    return { rows, note: rows.length > 0 ? 'Ohne Abo meldet Claude keine Limits.' : `${NO_DATA_TEXT}.` };
  }
  if (limits.session) rows.push({ label: 'Session', value: limitText(limits.session, now) });
  if (limits.week) rows.push({ label: 'Woche', value: limitText(limits.week, now) });
  for (const extra of limits.extra) rows.push({ label: EXTRA_LABELS[extra.key] ?? extra.key, value: extraText(extra, now) });
  const from = tabName || limits.tabName;
  rows.push({ label: 'Stand', value: `${formatTime(limits.reportedAt, now)}${from ? ` aus Tab „${from}“` : ''}` });
  return { rows, note: LIMITS_NOTE };
}

function limitText(limit: UsageLimit, now: number): string {
  const shown = shownLimit(limit, now);
  if (shown.expired) return `${formatPercent(0)} · zurückgesetzt, neuer Stand mit der nächsten Antwort`;
  if (limit.resetsAt === undefined) return formatPercent(shown.percent);
  return `${formatPercent(shown.percent)} · Reset ${formatTime(limit.resetsAt, now)}, ${formatRemaining(limit.resetsAt, now)}`;
}

function extraText(extra: UsageExtraLimit, now: number): string {
  const text = limitText(extra, now);
  if (extra.usedUsd === undefined || extra.limitUsd === undefined) return text;
  return `${text} (${formatCost(extra.usedUsd)} von ${formatCost(extra.limitUsd)})`;
}
