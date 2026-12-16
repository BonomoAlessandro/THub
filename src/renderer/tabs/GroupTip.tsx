import type { ClaudeAccountSettings } from '../../shared/accounts';
import type { GroupSnapshot, TabSnapshot } from '../../shared/types';
import { groupTipRows } from './groupLabels';
import { TipRows } from './TabTip';

/**
 * Inhalt des Tooltips einer Gruppe, am Gruppen-Tab der Tab-Leiste wie an der Kopfzeile in der Seitenleiste: ihr Name,
 * darunter die Zeilen aus `groupTipRows` (Tickets 36 und 40).
 */
export function GroupTipContent({
  group,
  selected,
  tabs,
  accounts,
}: {
  group: GroupSnapshot;
  /** Der gewählte Tab der Gruppe. */
  selected: TabSnapshot;
  tabs: readonly TabSnapshot[];
  accounts: ClaudeAccountSettings;
}) {
  return (
    <>
      <b>{group.name}</b>
      <TipRows rows={groupTipRows(group, selected, tabs, accounts)} />
    </>
  );
}
