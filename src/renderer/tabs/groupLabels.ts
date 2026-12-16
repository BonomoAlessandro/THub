// Texte einer Gruppe (Tickets 36 und 40): der Tooltip am Gruppen-Tab der Tab-Leiste bzw. an der Kopfzeile in der
// Seitenleiste (Ticket 77) und die Beschriftung des Pfeils am Gruppen-Tab. Reine Funktionen, damit sie sich ohne
// Fenster prüfen lassen; den Status und den Punkt rechnet der Kern aus (`GroupSnapshot.status`, `GroupSnapshot.dot`).

import type { ClaudeAccountSettings } from '../../shared/accounts';
import type { GroupSnapshot, TabSnapshot } from '../../shared/types';
import { projectTipRow } from './projectColor';
import { STATUS_TEXT, tabStatusText } from './TabIcon';
import { accountTipRow } from './TabTip';

/** Eine Zeile im Tooltip: Bezeichnung links (leer, wenn die Zeile die vorige fortsetzt), Wert rechts. */
export interface TipRow {
  label: string;
  value: string;
  /** Wert in Festbreitenschrift (Ordner). */
  mono?: boolean;
}

/** Ein anderer Tab, der den Punkt am Gruppen-Tab bzw. an der zugeklappten Kopfzeile ergibt, mit seinem Grund. */
interface DotTab {
  tab: TabSnapshot;
  status: 'waiting' | 'error' | 'finished';
}

/**
 * Die anderen Tabs der Gruppe, die auf dich warten, einen API-Fehler haben (Ticket 49) oder fertig sind: zuerst die
 * wartenden, dann die mit Fehler, dann die fertigen, je in der Reihenfolge der Gruppe. Nie der gewählte Tab; ohne Punkt
 * keiner.
 */
function dotTabs(group: GroupSnapshot, tabs: readonly TabSnapshot[]): DotTab[] {
  if (group.dot === 'none') return [];
  const others = group.tabIds
    .filter((id) => id !== group.selectedTabId)
    .map((id) => tabs.find((t) => t.id === id))
    .filter((tab): tab is TabSnapshot => tab !== undefined);
  const withStatus = (status: DotTab['status']): DotTab[] =>
    others.filter((tab) => tab.status === status).map((tab) => ({ tab, status }));
  return [...withStatus('waiting'), ...withStatus('error'), ...withStatus('finished')];
}

const DOT_TEXT: Record<DotTab['status'], string> = {
  waiting: 'wartet auf dich',
  error: 'hat einen API-Fehler',
  finished: 'ist fertig',
};

/**
 * Tooltip einer Gruppe, am Gruppen-Tab bzw. an der Kopfzeile: Zahl der Tabs, Name, Ordner, Projekt (Ticket 75) und
 * Shell des gewählten Tabs, als letzte Zeile sein Status (Ticket 40). Hat die Gruppe einen Punkt, nennen die Zeilen
 * darunter die anderen Tabs, die warten, einen API-Fehler haben oder fertig sind, etwa „web wartet auf dich“. Ist der
 * gewählte Tab ein Claude-Tab, nennt eine Zeile ab zwei Konten sein Konto (Ticket 53).
 */
export function groupTipRows(
  group: GroupSnapshot,
  selected: TabSnapshot,
  tabs: readonly TabSnapshot[],
  accounts?: ClaudeAccountSettings,
): TipRow[] {
  const account = accountTipRow(selected, accounts);
  const project = projectTipRow(selected);
  const rows: TipRow[] = [
    { label: 'Tabs', value: String(group.tabIds.length) },
    { label: 'Gewählt', value: selected.name },
    { label: 'Ordner', value: selected.cwd, mono: true },
    // Ticket 75: das Projekt des gewählten Tabs, dessen Farbe der Gruppen-Tab bzw. die zugeklappte Kopfzeile trägt.
    ...(project ? [project] : []),
    { label: 'Shell', value: selected.shellName },
    ...(account ? [account] : []),
    // Hat der gewählte Tab einen API-Fehler, mit dessen Art wie im Tooltip des Tabs (Ticket 49).
    { label: 'Status', value: group.status === selected.status ? tabStatusText(selected) : STATUS_TEXT[group.status] },
  ];
  dotTabs(group, tabs).forEach(({ tab, status }, i) => {
    rows.push({ label: i === 0 ? 'Andere' : '', value: `${tab.name} ${DOT_TEXT[status]}` });
  });
  return rows;
}

/**
 * Beschriftung des Pfeils am Gruppen-Tab für Bildschirmleser: was er tut, und trägt er einen Punkt, dessen Grund, etwa
 * „Tabs der Gruppe, ein anderer Tab wartet auf dich“.
 */
export function groupListLabel(group: GroupSnapshot, tabs: readonly TabSnapshot[]): string {
  const base = 'Tabs der Gruppe';
  if (group.dot === 'none') return base;
  const count = dotTabs(group, tabs).filter(({ status }) => status === group.dot).length;
  if (group.dot === 'waiting') {
    return count > 1 ? `${base}, ${count} andere Tabs warten auf dich` : `${base}, ein anderer Tab wartet auf dich`;
  }
  if (group.dot === 'error') {
    return count > 1 ? `${base}, ${count} andere Tabs haben einen API-Fehler` : `${base}, ein anderer Tab hat einen API-Fehler`;
  }
  return count > 1 ? `${base}, ${count} andere Tabs sind fertig` : `${base}, ein anderer Tab ist fertig`;
}
