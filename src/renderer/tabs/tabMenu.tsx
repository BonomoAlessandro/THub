import type { Computer, GroupSnapshot, TabSnapshot } from '../../shared/types';
import { closeOtherTabs, closeTab, createGroup, removeFromGroup } from '../commands';
import {
  CloseIcon,
  CloseOthersIcon,
  CopyIcon,
  DuplicateIcon,
  FolderInputIcon,
  FolderOpenIcon,
  FolderOutputIcon,
  FolderPlusIcon,
  PencilIcon,
} from '../icons';
import { ownApi } from '../ownComputer';
import type { MenuEntry } from '../popup/Menu';
import { shortcutHint } from '../shortcuts';
import { projectColorMenuEntry } from './projectColor';

/**
 * Einträge des Rechtsklick-Menüs am Tab, wie im Prototyp. Ordner und Pfad sind der aktuelle Ordner des Tabs, wie im
 * Tooltip. Schliessen und „Andere Tabs schliessen“ wirken wie über Tastenkürzel und Palette; ob sie erst nachfragen,
 * entscheidet der Kern. Kein Claude-Eintrag.
 *
 * Gruppen (Ticket 36): „Neue Gruppe“ bei einem einzelnen Tab, „In Gruppe „…““ für jede andere Gruppe (flach, das Menü
 * kennt keine Untermenüs) und „Aus Gruppe nehmen“ bei einem Tab in einer Gruppe. Dasselbe Menü öffnet ein Rechtsklick
 * auf einen Tab in der Liste einer Gruppe.
 * Der Aufgaben-Tab (Ticket 44) heisst fest „Aufgaben“, kommt in keine Gruppe und gibt es nur einmal: Bei ihm fehlen
 * Umbenennen, Duplizieren und die Einträge zu Gruppen.
 * Befehle zum Tab gehen an seinen Rechner (Ticket 60); „Pfad kopieren“ legt den Pfad in die eigene Zwischenablage.
 * „Ordner im Explorer öffnen“ gibt es nur beim eigenen Rechner; der Hauptprozess kennt nur dessen Tabs.
 * Lassen sich die Tabs nur ansehen (Ticket 65: die eines entfernten Rechners), bleibt allein „Pfad kopieren“.
 * „Farbe des Projekts ▸“ (Ticket 75) steht nach „Duplizieren“, nur bei einem Tab mit Projekt und nie beim Aufgaben-Tab.
 * @param computer der Rechner, zu dem der Tab gehört
 * @param groups alle Gruppen, in der Reihenfolge der Leiste
 * @param onRename startet das Umbenennen des Tabs, wie Doppelklick oder F2
 * @param options.onProjectColor öffnet an derselben Stelle das Menü mit den Farben des Projekts; ohne Angabe fehlt der
 *   Eintrag
 */
export function tabMenuEntries(
  computer: Computer,
  tab: TabSnapshot,
  groups: readonly GroupSnapshot[],
  onRename: () => void,
  options: { viewOnly?: boolean; onProjectColor?: () => void } = {},
): MenuEntry[] {
  const copyPath: MenuEntry = {
    kind: 'item',
    label: 'Pfad kopieren',
    icon: <CopyIcon />,
    run: () => void ownApi.writeClipboard(tab.cwd),
  };
  if (options.viewOnly) return [copyPath];
  const projectColor = options.onProjectColor ? projectColorMenuEntry(tab, options.onProjectColor) : null;
  const own: MenuEntry[] = tab.special
    ? []
    : [
        { kind: 'item', label: 'Umbenennen', icon: <PencilIcon />, kbd: shortcutHint('renameTab'), run: onRename },
        {
          kind: 'item',
          label: 'Duplizieren',
          icon: <DuplicateIcon />,
          run: () => computer.send({ type: 'duplicateTab', tabId: tab.id }),
        },
        ...(projectColor ? [projectColor] : []),
        { kind: 'separator' },
        ...groupEntries(computer, tab, groups),
        { kind: 'separator' },
      ];
  const explorer: MenuEntry[] = computer.remote
    ? []
    : [
        {
          kind: 'item',
          label: 'Ordner im Explorer öffnen',
          icon: <FolderOpenIcon />,
          run: () => void ownApi.openTabFolder(tab.id),
        },
      ];
  return [
    ...own,
    ...explorer,
    copyPath,
    { kind: 'separator' },
    {
      kind: 'item',
      label: 'Schliessen',
      icon: <CloseIcon />,
      kbd: shortcutHint('closeTab'),
      run: () => closeTab(computer, tab.id),
    },
    {
      kind: 'item',
      label: 'Andere Tabs schliessen',
      icon: <CloseOthersIcon />,
      run: () => closeOtherTabs(computer, tab.id),
    },
  ];
}

/** Die Einträge zu Gruppen: neue Gruppe, in eine andere Gruppe, aus der Gruppe. */
function groupEntries(computer: Computer, tab: TabSnapshot, groups: readonly GroupSnapshot[]): MenuEntry[] {
  const entries: MenuEntry[] = [];
  // Gruppen in Gruppen gibt es nicht: Eine neue Gruppe entsteht nur aus einem einzelnen Tab.
  if (tab.groupId === undefined) {
    entries.push({ kind: 'item', label: 'Neue Gruppe', icon: <FolderPlusIcon />, run: () => createGroup(computer, tab.id) });
  }
  for (const group of groups) {
    if (group.id === tab.groupId) continue;
    entries.push({
      kind: 'item',
      label: `In Gruppe „${group.name}“`,
      icon: <FolderInputIcon />,
      run: () => computer.send({ type: 'moveTabToGroup', tabId: tab.id, groupId: group.id }),
    });
  }
  if (tab.groupId !== undefined) {
    entries.push({
      kind: 'item',
      label: 'Aus Gruppe nehmen',
      icon: <FolderOutputIcon />,
      run: () => removeFromGroup(computer, tab.id),
    });
  }
  return entries;
}
