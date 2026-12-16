// Tooltip einer Gruppe (Tickets 36 und 40), seit Ticket 77 an ihrer Kopfzeile in der Seitenleiste. Reine Funktionen, damit
// sie sich ohne Fenster prüfen lassen; den Status und den Punkt rechnet der Kern aus (`GroupSnapshot.status`,
// `GroupSnapshot.dot`).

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

/** Ein anderer Tab, der den Punkt an der zugeklappten Kopfzeile ergibt, mit seinem Grund. */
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
 * Tooltip der Kopfzeile einer Gruppe: Zahl der Tabs, Name, Ordner, Projekt (Ticket 75) und Shell des gewählten Tabs, als
 * letzte Zeile sein Status (Ticket 40). Hat die Gruppe einen Punkt, nennen die Zeilen darunter die anderen Tabs, die
 * warten, einen API-Fehler haben oder fertig sind, etwa „web wartet auf dich“. Ist der gewählte Tab ein Claude-Tab,
 * nennt eine Zeile ab zwei Konten sein Konto (Ticket 53).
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
    // Ticket 75: das Projekt des gewählten Tabs, dessen Farbe die zugeklappte Kopfzeile trägt.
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
