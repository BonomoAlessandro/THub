// Konto zum Verbrauch (Ticket 54), im Verbrauchsbalken der Tab-Leiste und im Fuss der Seitenleiste (Ticket 77): zu
// welchem Claude-Tab Balken bzw. Fuss stehen, welches Konto sie nennen, Beschriftung und Tooltip des Kontonamens, die
// Einträge der Auswahl, die Rückfrage beim Wechsel und die Stände der anderen Konten im Tooltip, als reine Funktionen
// ohne DOM. Die Zeit kommt von aussen (`now`, ms seit 1970).

import {
  accountEntries,
  accountName,
  hasSeveralAccounts,
  STANDARD_ACCOUNT_ID,
  type ClaudeAccountSettings,
} from '../../shared/accounts';
import { shownLimit } from '../../shared/usage';
import type { AccountLimits, AccountLogin, TabSnapshot, TabStatus, UsageLimit } from '../../shared/types';
import { loginText } from '../settings/accountsText';
import { formatPercent, formatTime, type TooltipRow } from './usageItems';

/**
 * Der Claude-Tab, zu dem der Verbrauchsbalken bzw. der Fuss der Seitenleiste steht: der angezeigte Tab, wenn er eine
 * Claude-Session hat (Claude-Tab, auch pausiert und der Aufgaben-Tab) oder gerade sein Konto wechselt, sonst keiner.
 * Eine Einstellung zählt nicht: Den Schalter „Verbrauchsbalken anzeigen“ gibt es seit Ticket 54 nicht mehr.
 */
export function usageTab(tabs: readonly TabSnapshot[], activeTabId: string | null): TabSnapshot | undefined {
  const tab = tabs.find((t) => t.id === activeTabId);
  return tab && (tab.kind === 'claude' || tab.switchingTo !== undefined) ? tab : undefined;
}

/** Das Konto, das Balken bzw. Fuss für den Tab nennen: während eines Wechsels das neue, sonst das der Session. */
export function shownAccount(tab: TabSnapshot): string {
  return tab.switchingTo ?? tab.accountId ?? STANDARD_ACCOUNT_ID;
}

/** Wie der Knopf mit dem Konto beschriftet ist: der Name des Kontos und ob es nicht angemeldet ist. */
export interface AccountLabel {
  /** „Privat“, bei einem nicht angemeldeten Konto „Privat · nicht angemeldet“. */
  text: string;
  /** Das Konto ist nicht angemeldet (gedämpft hervorgehoben). */
  loggedOut: boolean;
}

/**
 * Der Kontoname links im Verbrauchsbalken; mit nur einem Konto keiner, der Balken sieht dann aus wie vor Ticket 54. Den
 * Fuss der Seitenleiste beschriftet `footAccountText` (`tabs/sidebar/sideFooterView.ts`).
 */
export function accountLabel(
  accounts: ClaudeAccountSettings,
  accountId: string,
  login: AccountLogin | undefined,
): AccountLabel | null {
  if (!hasSeveralAccounts(accounts)) return null;
  const loggedOut = login?.state === 'loggedOut';
  return { text: accountLabelText(accountName(accounts, accountId), loggedOut), loggedOut };
}

/** Wie der Knopf ein Konto nennt, im Balken wie im Fuss: „Privat“, nicht angemeldet „Privat · nicht angemeldet“. */
export function accountLabelText(name: string, loggedOut: boolean): string {
  return loggedOut ? `${name} · nicht angemeldet` : name;
}

/**
 * Der Tooltip des Kontonamens: E-Mail-Adresse und Organisation, wie Claude sie meldet („privat@example.com · Beispiel
 * AG“), bzw. „nicht angemeldet“; ohne Angaben der Stand („angemeldet“, „wird geprüft …“, „Stand unbekannt“).
 */
export function accountTooltip(login: AccountLogin | undefined): string {
  const { identity, state } = loginText(login);
  return identity || state;
}

/** Ein Eintrag der Auswahl des Kontos, ohne Bezug auf das Menü selbst. */
export type AccountMenuItem =
  | { kind: 'account'; accountId: string; label: string; sub?: string; checked: boolean }
  | { kind: 'separator' }
  | { kind: 'manage'; label: string };

/** Der Eintrag, der die Einstellungen beim Abschnitt „Claude-Konten“ öffnet. */
export const MANAGE_ACCOUNTS_LABEL = 'Konten verwalten …';

/**
 * Die Auswahl, die ein Klick auf den Kontonamen öffnet: alle Konten (das heutige zuerst, das aktuelle mit Haken), darunter
 * die E-Mail-Adresse bzw. „nicht angemeldet“, wie Claude es meldet; ein Trenner; „Konten verwalten …“. Bei einem
 * entfernten Rechner (Ticket 67) ohne den Trenner und „Konten verwalten …“ (`manage` falsch): Seine Konten verwaltet man
 * dort.
 */
export function accountMenuItems(
  accounts: ClaudeAccountSettings,
  currentId: string,
  logins: Record<string, AccountLogin>,
  options: { manage?: boolean } = {},
): AccountMenuItem[] {
  const items: AccountMenuItem[] = accountEntries(accounts).map((entry) => {
    const login = logins[entry.id];
    const sub = login?.state === 'loggedOut' ? 'nicht angemeldet' : loginText(login).identity;
    const item: AccountMenuItem = { kind: 'account', accountId: entry.id, label: entry.name, checked: entry.id === currentId };
    if (sub) item.sub = sub;
    return item;
  });
  if (options.manage === false) return items;
  return [...items, { kind: 'separator' }, { kind: 'manage', label: MANAGE_ACCOUNTS_LABEL }];
}

/** Die Rückfrage vor dem Wechsel: Titel, Frage, Zusatz und, falls Claude gerade etwas tut, eine Warnung. */
export interface SwitchQuestion {
  title: string;
  question: string;
  hint: string;
  warning?: string;
}

/**
 * Was die Rückfrage sagt, wenn der Wechsel etwas abbricht: Claude arbeitet gerade oder wartet auf eine Antwort, oder es
 * läuft ein Programm, das Claude gestartet hat (in einem Claude-Tab heisst „Prozesse laufen“ genau das: Nachfahren von
 * Claude nach dem letzten Prompt). Der Wechsel beendet Claude samt diesen Programmen.
 */
const SWITCH_WARNINGS: Partial<Record<TabStatus, string>> = {
  working: 'Claude arbeitet gerade. Die laufende Antwort wird abgebrochen.',
  waiting: 'Claude wartet auf deine Antwort. Die laufende Antwort wird abgebrochen.',
  processes: 'Es läuft noch ein Programm, das Claude gestartet hat. Es wird beim Wechsel beendet.',
};

/**
 * Die Rückfrage beim Wechsel auf das Konto `to`: „Claude in diesem Tab mit dem Konto „Privat“ neu starten? Das Gespräch
 * beginnt neu.“ Das alte Gespräch bleibt im bisherigen Konto. Arbeitet Claude gerade, wartet es auf eine Antwort oder
 * läuft ein Programm, das Claude gestartet hat, steht eine Warnung dabei.
 */
export function switchQuestion(accounts: ClaudeAccountSettings, from: string, to: string, status: TabStatus): SwitchQuestion {
  const target = accountName(accounts, to);
  const question: SwitchQuestion = {
    title: `Zum Konto „${target}“ wechseln?`,
    question: `Claude in diesem Tab mit dem Konto „${target}“ neu starten? Das Gespräch beginnt neu.`,
    hint: `Das bisherige Gespräch bleibt im Konto „${accountName(accounts, from)}“; THub setzt es nicht mehr fort.`,
  };
  const warning = SWITCH_WARNINGS[status];
  if (warning) question.warning = warning;
  return question;
}

/** Text im Tooltip für ein Konto ohne Stand. */
export const NO_ACCOUNT_DATA_TEXT = 'noch keine Angaben';

/**
 * Die Stände der anderen Konten im Tooltip des Fusses (ab zwei Konten): je Konto, ausser dem gezeigten, in der
 * Reihenfolge der Liste „Session 40 %, Woche 12 % · Stand 10:45“, bzw. „noch keine Angaben“. Ein abgelaufenes Limit
 * zählt mit 0 % wie im Fuss.
 */
export function otherAccountRows(
  accounts: ClaudeAccountSettings,
  shownId: string,
  limits: Record<string, AccountLimits>,
  now: number,
): TooltipRow[] {
  if (!hasSeveralAccounts(accounts)) return [];
  return accountEntries(accounts)
    .filter((entry) => entry.id !== shownId)
    .map((entry) => ({ label: entry.name, value: accountSummary(limits[entry.id], now) }));
}

function accountSummary(limits: AccountLimits | undefined, now: number): string {
  if (!limits) return NO_ACCOUNT_DATA_TEXT;
  const parts: string[] = [];
  if (limits.session) parts.push(`Session ${percentNow(limits.session, now)}`);
  if (limits.week) parts.push(`Woche ${percentNow(limits.week, now)}`);
  const stand = `Stand ${formatTime(limits.reportedAt, now)}`;
  return parts.length > 0 ? `${parts.join(', ')} · ${stand}` : stand;
}

function percentNow(limit: UsageLimit, now: number): string {
  return formatPercent(shownLimit(limit, now).percent);
}
