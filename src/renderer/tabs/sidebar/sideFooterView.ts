// Was der Fuss der Seitenleiste zeigt (Ticket 77): welche Werte des Verbrauchs er zeigt und Konto und Modell darüber,
// als reine Funktionen ohne DOM. Die Zeit kommt von aussen (`now`, ms seit 1970), wie beim Verbrauchsbalken.

import { accountName, hasSeveralAccounts, type ClaudeAccountSettings } from '../../../shared/accounts';
import type { AccountLimits, AccountLogin, TabSnapshot, TabUsage, UsageSnapshot } from '../../../shared/types';
import { shownAccount, usageBarTab } from '../../usage/accountBar';
import { formatTime, usageBarItems, type UsageBarItem } from '../../usage/usageItems';

/**
 * Ein Limit, wie der Verbrauchsbalken es zeigt (Prozent, Mini-Balken, Reset, Warnung, abgelaufen), dazu der Reset als
 * Uhrzeit ohne „Reset“ davor, etwa „14:40“ oder „Mo 09:00“; fehlt wie im Balken nach dem Reset
 * und ohne bekannten Zeitpunkt.
 */
export type FootLimit = Extract<UsageBarItem, { kind: 'limit' }> & { resetTime?: string };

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
 * des neuen), wie früher der Verbrauchsbalken (`usageBarTab`, `shownAccount`). Ohne Claude-Tab fehlt `tab`, und der
 * Fuss zeigt nichts; die Werte sind dann die des Standard-Kontos (`defaultId`). Die Limits kommen aus dem Stand, den der
 * Kern je Konto meldet (`UsageSnapshot.limits`); ein Reset, der vorbei ist, zählt wie im Balken mit 0 %, gedämpft.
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
  const items = all
    .filter((item): item is Extract<UsageBarItem, { kind: 'limit' }> => item.kind === 'limit')
    .map((item): FootLimit => {
      const limit = item.label === 'Session' ? limits?.session : limits?.week;
      return item.reset && limit?.resetsAt !== undefined ? { ...item, resetTime: formatTime(limit.resetsAt, now) } : item;
    });
  const cost = all.find((item) => item.kind === 'cost');
  const view: FootUsage = tab ? { accountId, tab, limits, items } : { accountId, limits, items };
  if (tabUsage) view.tabUsage = tabUsage;
  if (cost?.kind === 'cost') view.cost = cost.value;
  return view;
}

/** Die Zeile über Session und Woche: welches Konto und welches Modell. */
export interface FootClaude {
  /** Name des Kontos, dessen Limits der Fuss zeigt; nur ab zwei Konten, wie früher im Verbrauchsbalken. */
  account?: string;
  /** Das Konto ist nicht angemeldet. */
  loggedOut: boolean;
  /** Anzeigename des Modells mit Effort-Level, etwa „Opus 5.5 · high“; fehlt, bevor Claude es meldet. */
  model?: string;
}

/**
 * Konto und Modell zu den Werten des Fusses: das Konto aus `footUsage` (ab zwei Konten), das Modell mit Effort-Level vom
 * angezeigten Claude-Tab, wie der Verbrauchsbalken sie nennt (Effort-Level nie ohne Modell).
 */
export function footClaude(
  view: Pick<FootUsage, 'accountId' | 'tab'>,
  usage: UsageSnapshot,
  accounts: ClaudeAccountSettings,
  logins: Readonly<Record<string, AccountLogin>>,
): FootClaude {
  const tabUsage = view.tab ? usage.tabs[view.tab.id] : undefined;
  const model = tabUsage?.modelName && (tabUsage.effort ? `${tabUsage.modelName} · ${tabUsage.effort}` : tabUsage.modelName);
  const result: FootClaude = { loggedOut: logins[view.accountId]?.state === 'loggedOut' };
  if (hasSeveralAccounts(accounts)) result.account = accountName(accounts, view.accountId);
  if (model) result.model = model;
  return result;
}

/** Das Konto, wie der Fuss es nennt: „Privat“ bzw. „Privat · nicht angemeldet“; ohne Konto `undefined`. */
export function footAccountText(claude: FootClaude): string | undefined {
  if (claude.account === undefined) return undefined;
  return claude.loggedOut ? `${claude.account} · nicht angemeldet` : claude.account;
}

/** Als ein Text für Tooltip und Screenreader: „Privat · Opus 5.5 · high“, mit einem Konto „Opus 5.5 · high“. */
export function footClaudeText(claude: FootClaude): string {
  const parts = [footAccountText(claude), claude.model].filter((part): part is string => part !== undefined);
  return parts.length > 0 ? parts.join(' · ') : 'Claude';
}

/** In welcher Form der Fuss steht: aufgeklappt mit Zeilen, auf Symbolbreite mit zwei Balken; ohne Claude-Tab gar nicht. */
export type FootForm = 'rows' | 'bars' | null;

export function footForm(view: Pick<FootUsage, 'tab'>, collapsed: boolean): FootForm {
  if (!view.tab) return null;
  return collapsed ? 'bars' : 'rows';
}

/** Ein Tooltip des Fusses: über welchem Element und in welcher Form des Fusses er aufging. */
export interface FootTip {
  form: FootForm;
  el: { readonly isConnected: boolean };
}

/**
 * Ob ein Tooltip des Fusses noch steht (Nacharbeit nach dem Review): nur in derselben Form des Fusses und solange das
 * Element, über dem er aufging, noch im Fenster ist. Verschwindet der Fuss (kein Claude-Tab) oder wechselt er die Form
 * (Zu- und Aufklappen), ist das überfahrene Element ohne `mouseleave` weg; sonst bliebe der Tooltip stehen oder käme
 * zurück im Claude-Tab ungefragt an der alten Stelle wieder.
 */
export function footTipShown(tip: FootTip | null, form: FootForm): boolean {
  return tip !== null && form !== null && tip.form === form && tip.el.isConnected;
}
