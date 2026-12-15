// Was der Fuss der Seitenleiste zeigt (Ticket 77, Ergänzung nach dem ersten Ausprobieren): welche Werte des Verbrauchs
// er zeigt, als reine Funktionen ohne DOM. Die Zeit kommt von aussen (`now`, ms seit 1970), wie beim Verbrauchsbalken.

import { accountName, hasSeveralAccounts, type ClaudeAccountSettings } from '../../../shared/accounts';
import type { AccountLimits, TabSnapshot, UsageSnapshot } from '../../../shared/types';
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
