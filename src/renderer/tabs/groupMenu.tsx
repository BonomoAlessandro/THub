import type { Computer, GroupSnapshot } from '../../shared/types';
import { dissolveGroup, newTabInGroup } from '../commands';
import { CloseIcon, PencilIcon, PlusIcon, UngroupIcon } from '../icons';
import type { MenuEntry } from '../popup/Menu';

/**
 * Rechtsklick-Menü an der Kopfzeile einer Gruppe (Ticket 36, seit Ticket 77 in der Seitenleiste): umbenennen, neues
 * Terminal in der Gruppe, auflösen und schliessen. Ob „Gruppe schliessen“ erst nachfragt, entscheidet der Kern, wie bei
 * „Andere Tabs schliessen“.
 * @param computer der Rechner, zu dem die Gruppe gehört (Ticket 60)
 * @param onRename startet das Umbenennen der Gruppe, wie ein Doppelklick auf die Kopfzeile
 */
export function groupMenuEntries(computer: Computer, group: GroupSnapshot, onRename: () => void): MenuEntry[] {
  return [
    { kind: 'item', label: 'Gruppe umbenennen', icon: <PencilIcon />, run: onRename },
    {
      kind: 'item',
      label: 'Neues Terminal in der Gruppe',
      icon: <PlusIcon />,
      run: () => newTabInGroup(computer, group.id),
    },
    { kind: 'separator' },
    { kind: 'item', label: 'Gruppe auflösen', icon: <UngroupIcon />, run: () => dissolveGroup(computer, group.id) },
    {
      kind: 'item',
      label: 'Gruppe schliessen',
      icon: <CloseIcon />,
      run: () => computer.send({ type: 'closeGroup', groupId: group.id }),
    },
  ];
}
