// Was die Seitenleiste zeigt (Ticket 77): reine Rechnungen ohne DOM, damit sie sich prüfen lassen.

import { barEntries } from '../../../shared/barEntries';
import type { GroupSnapshot, TabSnapshot } from '../../../shared/types';

/**
 * Ein Eintrag der Seitenleiste, in der Reihenfolge der Tab-Leiste (`barEntries`): ein einzelner Tab oder eine Gruppe
 * mit ihren Tabs. `entry` ist die Position in der Leiste, wie sie `moveTab`, `Ctrl+1` … `Ctrl+9` und `Ctrl+Tab` zählen.
 * `open` heisst: Die Gruppe ist aufgeklappt, ihre Tabs stehen darunter.
 */
export type SideItem =
  | { kind: 'tab'; tab: TabSnapshot; entry: number }
  | { kind: 'group'; group: GroupSnapshot; members: TabSnapshot[]; entry: number; open: boolean };

/**
 * Die Einträge der Seitenleiste. Gruppen in `closed` sind zugeklappt. Kommt eine Gruppe nicht mit (sollte nicht
 * vorkommen), stehen ihre Tabs einzeln da, wie in der Leiste.
 */
export function sideItems(
  tabs: readonly TabSnapshot[],
  groups: readonly GroupSnapshot[],
  closed: ReadonlySet<string>,
): SideItem[] {
  return barEntries(tabs).flatMap((entry, index): SideItem[] => {
    if (entry.kind === 'tab') return [{ kind: 'tab', tab: entry.tab, entry: index }];
    const group = groups.find((g) => g.id === entry.groupId);
    if (!group) return entry.tabs.map((tab) => ({ kind: 'tab', tab, entry: index }));
    return [{ kind: 'group', group, members: entry.tabs, entry: index, open: !closed.has(group.id) }];
  });
}

/**
 * Was ein Klick auf die Kopfzeile einer Gruppe tut, wie ein Klick auf den Gruppen-Tab der Leiste: Zeigt das Fenster
 * ihren gewählten Tab schon, klappt er die Gruppe auf bzw. zu (`toggle`, auch beim Zuschauen, denn das ist nur
 * Ansicht); sonst zeigt er den gewählten Tab (`show`), beim Zuschauen nur, wenn er sich wählen lässt, sonst `denied`.
 * Ein Doppelklick benennt die Gruppe um und nimmt ein `toggle` seines ersten Klicks zurück (`SideGroupHead`).
 */
export type HeadClick = 'toggle' | 'show' | 'denied';

export function headClick(selectedTabId: string, activeTabId: string | null, activates: boolean): HeadClick {
  if (selectedTabId === activeTabId) return 'toggle';
  return activates ? 'show' : 'denied';
}

/**
 * Welche Zeile den angezeigten Tab zeigt und deshalb sichtbar bleiben muss: seine eigene, in einer zugeklappten Gruppe
 * die Kopfzeile der Gruppe; ohne angezeigten Tab keine.
 */
export function shownRow(
  items: readonly SideItem[],
  activeTabId: string | null,
): { kind: 'tab'; tabId: string } | { kind: 'head'; groupId: string } | null {
  if (activeTabId === null) return null;
  for (const item of items) {
    if (item.kind === 'tab' && item.tab.id === activeTabId) return { kind: 'tab', tabId: activeTabId };
    if (item.kind === 'group' && item.members.some((t) => t.id === activeTabId)) {
      return item.open ? { kind: 'tab', tabId: activeTabId } : { kind: 'head', groupId: item.group.id };
    }
  }
  return null;
}
