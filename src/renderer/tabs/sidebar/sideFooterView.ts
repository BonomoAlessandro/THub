// Was der Fuss der Seitenleiste zeigt (Ticket 77, Ergänzung nach dem ersten Ausprobieren): welche Werte des Verbrauchs
// er zeigt und, seit dem dritten Ausprobieren, Konto und Modell darüber, als reine Funktionen ohne DOM. Die Zeit kommt von
// aussen (`now`, ms seit 1970), wie beim Verbrauchsbalken.

import { accountName, type ClaudeAccountSettings } from '../../../shared/accounts';
import type { AccountLimits, AccountLogin, TabSnapshot, TabUsage, UsageSnapshot } from '../../../shared/types';
import { shownAccount, usageBarTab } from '../../usage/accountBar';
import { usageBarItems, type UsageBarItem } from '../../usage/usageItems';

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
  /** Session- und Wochenlimit, soweit gemeldet, in dieser Reihenfolge. */
  items: FootLimit[];
  /** Modell, Effort-Level und Kosten des angezeigten Claude-Tabs, soweit er sie gemeldet hat. */
  tabUsage?: TabUsage;
  /** Kosten der Session zum Listenpreis der API, etwa „$4.12“, wie im Verbrauchsbalken. */
  cost?: string;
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
  const tabUsage = tab ? usage.tabs[tab.id] : undefined;
  const all = usageBarItems(tabUsage, limits, now);
  const items = all.filter((item): item is FootLimit => item.kind === 'limit');
  const cost = all.find((item) => item.kind === 'cost');
  const view: FootUsage = tab ? { accountId, tab, limits, items } : { accountId, limits, items };
  if (tabUsage) view.tabUsage = tabUsage;
  if (cost?.kind === 'cost') view.cost = cost.value;
  return view;
}

/** Die Zeile über Session und Woche: welches Konto und welches Modell (nach dem dritten Ausprobieren). */
export interface FootClaude {
  /** Name des Kontos, dessen Limits der Fuss zeigt, auch mit nur einem Konto. */
  account: string;
  /** Kein Claude-Tab angezeigt: Es ist das Standard-Konto, mit dem neue Sessions ohne Regel starten. */
  byDefault: boolean;
  /** Das Konto ist nicht angemeldet. */
  loggedOut: boolean;
  /** Anzeigename des Modells mit Effort-Level, etwa „Opus 5.5 · high“; fehlt ohne Claude-Tab und bevor Claude es meldet. */
  model?: string;
}

/**
 * Konto und Modell zu den Werten des Fusses: das Konto aus `footUsage`, das Modell mit Effort-Level vom angezeigten
 * Claude-Tab, wie der Verbrauchsbalken sie nennt (Effort-Level nie ohne Modell). Anders als im Balken steht das Konto
 * auch mit nur einem Konto da, damit die Seitenleiste immer sagt, welches arbeitet.
 */
export function footClaude(
  view: Pick<FootUsage, 'accountId' | 'tab'>,
  usage: UsageSnapshot,
  accounts: ClaudeAccountSettings,
  logins: Readonly<Record<string, AccountLogin>>,
): FootClaude {
  const tabUsage = view.tab ? usage.tabs[view.tab.id] : undefined;
  const model = tabUsage?.modelName && (tabUsage.effort ? `${tabUsage.modelName} · ${tabUsage.effort}` : tabUsage.modelName);
  const result: FootClaude = {
    account: accountName(accounts, view.accountId),
    byDefault: view.tab === undefined,
    loggedOut: logins[view.accountId]?.state === 'loggedOut',
  };
  return model ? { ...result, model } : result;
}

/** Als ein Text für Tooltip und Screenreader: „Privat · Opus 5.5 · high“, „Privat (Standard-Konto)“. */
export function footClaudeText(claude: FootClaude): string {
  const account = claude.loggedOut ? `${claude.account} · nicht angemeldet` : claude.account;
  const parts = [claude.byDefault ? `${account} (Standard-Konto)` : account];
  if (claude.model) parts.push(claude.model);
  return parts.join(' · ');
}
