import type { Computer, RecentDir, ShellOption } from '../../shared/types';
import { pickFolderForNewTab } from '../commands';
import { FolderIcon, FolderPlusIcon, TerminalIcon } from '../icons';
import type { MenuEntry } from '../popup/Menu';

/**
 * Einträge des Pfeil-Menüs neben `+`, wie im Prototyp: zuerst „Shell“ mit den erkannten Shells (die
 * Standard-Shell mit dem Etikett „Standard“), ein Klick öffnet einen Tab mit dieser Shell im Standardordner;
 * nach einer Trennlinie „Neues Terminal in …“ mit den zuletzt benutzten Ordnern (Name, darunter klein der
 * Pfad) und „Ordner wählen …“. Der neue Tab entsteht beim Rechner, dessen Tabs gezeigt werden (Ticket 60). Der
 * Ordner-Dialog von Windows zeigt die eigenen Ordner; beim entfernten Rechner öffnet „Ordner wählen …“ deshalb ein Feld
 * mit Vorschlägen von ihm (Ticket 68), nur wenn er sie liefern kann (`suggestFolders`).
 */
export function newTabMenuEntries(
  computer: Computer,
  shells: ShellOption[],
  defaultShellId: string,
  recentDirs: RecentDir[],
): MenuEntry[] {
  const pickFolder: MenuEntry[] =
    computer.remote && !computer.suggestFolders
      ? []
      : [{ kind: 'item', label: 'Ordner wählen …', icon: <FolderPlusIcon />, run: () => void pickFolderForNewTab(computer) }];
  return [
    { kind: 'header', label: 'Shell' },
    ...shells.map(
      (shell): MenuEntry => ({
        kind: 'item',
        label: shell.name,
        icon: <TerminalIcon />,
        badge: shell.id === defaultShellId ? 'Standard' : undefined,
        run: () => computer.send({ type: 'createTab', shellId: shell.id }),
      }),
    ),
    { kind: 'separator' },
    { kind: 'header', label: 'Neues Terminal in …' },
    ...recentDirs.map(
      (dir): MenuEntry => ({
        kind: 'item',
        label: dir.name,
        sub: dir.path,
        icon: <FolderIcon />,
        run: () => computer.send({ type: 'createTab', cwd: dir.path }),
      }),
    ),
    ...pickFolder,
  ];
}
