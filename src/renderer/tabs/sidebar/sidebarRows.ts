// Was die Seitenleiste zeigt (Ticket 77, Versuch): reine Rechnungen ohne DOM, damit sie sich prüfen lassen.

import { barEntries } from '../../../shared/barEntries';
import type { GroupSnapshot, TabSnapshot, TabStatus } from '../../../shared/types';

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

/** Der Status als Text in der zweiten Zeile, gedämpft; „Ruht“ hat keinen, dann steht dort der Ordner. */
const STATUS_LINE: Record<Exclude<TabStatus, 'idle'>, string> = {
  waiting: 'wartet auf dich',
  working: 'arbeitet',
  finished: 'fertig',
  error: 'API-Fehler',
  processes: 'Prozesse laufen',
  paused: 'pausiert',
};

/** Die zweite Zeile eines Tabs: der Status, wenn etwas los ist, sonst `null` (dann der Ordner, `folderParts`). */
export function statusLine(status: TabStatus): string | null {
  return status === 'idle' ? null : STATUS_LINE[status];
}

/**
 * Der Ordner in zwei Teilen, damit die Zeile ihn in der Mitte kürzt: vorne der Weg bis vor den letzten Trenner (wird mit
 * „…“ gekürzt), hinten der Trenner mit dem letzten Ordner (bleibt stehen), etwa „C:\wor…\termhub“. Ein abschliessender
 * Trenner zählt nicht, ausser bei einer Laufwerkswurzel (`C:\`).
 */
export function folderParts(cwd: string): { head: string; tail: string } {
  const trimmed = /^[A-Za-z]:[\\/]?$/.test(cwd) ? cwd : cwd.replace(/[\\/]+$/, '');
  const cut = Math.max(trimmed.lastIndexOf('\\'), trimmed.lastIndexOf('/'));
  if (cut <= 0 || cut === trimmed.length - 1) return { head: '', tail: trimmed };
  return { head: trimmed.slice(0, cut), tail: trimmed.slice(cut) };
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
