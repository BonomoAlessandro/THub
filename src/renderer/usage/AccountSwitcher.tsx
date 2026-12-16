import { useState } from 'react';
import type { ClaudeAccountSettings } from '../../shared/accounts';
import type { AccountLogin, Computer, TabSnapshot } from '../../shared/types';
import { ChevronIcon } from '../icons';
import { Menu, type MenuEntry } from '../popup/Menu';
import { Tooltip } from '../tabs/Tooltip';
import { useTooltip } from '../tabs/useTooltip';
import { focusTerminal } from '../terminal/terminalViews';
import { AccountSwitchDialog } from './AccountSwitchDialog';
import { accountMenuItems, accountTooltip, switchQuestion, type AccountLabel } from './usageAccount';

interface AccountSwitcherProps {
  /** Der Rechner des Tabs (Ticket 60): Anmeldestand holen und Konto wechseln gehen an ihn. */
  computer: Computer;
  /** Der angezeigte Claude-Tab (oder einer, der gerade sein Konto wechselt). */
  tab: TabSnapshot;
  label: AccountLabel;
  /** Das Konto, das der Knopf nennt (`shownAccount`). */
  accountId: string;
  accounts: ClaudeAccountSettings;
  /** Der Anmeldestand je Konto, für den Tooltip und die Auswahl. */
  logins: Readonly<Record<string, AccountLogin>>;
  /** „Konten verwalten …“: öffnet die Einstellungen beim Abschnitt „Claude-Konten“. */
  onManageAccounts(): void;
  /** Nur ansehen (Tickets 65 und 67): ohne Pfeil und ohne Auswahl. */
  viewOnly?: boolean;
}

/** Die offene Rückfrage vor dem Wechsel: für welchen Tab und auf welches Konto. */
interface PendingSwitch {
  tabId: string;
  accountId: string;
}

/**
 * Das Konto eines Claude-Tabs als Knopf (Ticket 54, seit Ticket 77 im Fuss der Seitenleiste): Name mit Pfeil, Tooltip
 * mit E-Mail-Adresse und Organisation; ein Klick öffnet die Auswahl (Anmeldestand neu geholt), ein anderes Konto die
 * Rückfrage, danach startet Claude im Tab mit diesem Konto neu. Während eines Wechsels ruht er; nur zum Ansehen
 * (Ticket 65) zeigt er nur Namen und Tooltip.
 */
export function AccountSwitcher({
  computer,
  tab,
  label,
  accountId,
  accounts,
  logins,
  onManageAccounts,
  viewOnly = false,
}: AccountSwitcherProps) {
  /** Die offene Auswahl: woran sie hängt und ob sie per Tastatur aufging (dann ist der erste Eintrag hervorgehoben). */
  const [menu, setMenu] = useState<{ anchor: HTMLElement; byKeyboard: boolean } | null>(null);
  const [pending, setPending] = useState<PendingSwitch | null>(null);
  const tooltip = useTooltip<object>();
  const switching = tab.switchingTo !== undefined;

  const openMenu = (anchor: HTMLElement, byKeyboard: boolean) => {
    tooltip.hide();
    // Der Anmeldestand wird beim Öffnen neu geholt; die Konten eines entfernten Rechners holt dieser selbst (Ticket 67).
    if (!computer.remote) computer.send({ type: 'accountsRefresh' });
    setMenu({ anchor, byKeyboard });
  };
  const closeMenu = () => {
    setMenu(null);
    focusTerminal(computer, tab.id);
  };
  const answer = (confirmed: boolean) => {
    if (confirmed && pending) computer.send({ type: 'accountSwitch', tabId: pending.tabId, accountId: pending.accountId });
    setPending(null);
    focusTerminal(computer, tab.id);
  };

  // Die Konten eines entfernten Rechners verwaltet man dort (Ticket 67): ohne „Konten verwalten …“.
  const items = accountMenuItems(accounts, accountId, logins, { manage: !computer.remote });
  const entries: MenuEntry[] = items.map((item): MenuEntry => {
    switch (item.kind) {
      case 'separator':
        return { kind: 'separator' };
      case 'manage':
        return { kind: 'item', label: item.label, run: onManageAccounts };
      case 'account':
        return {
          kind: 'item',
          label: item.label,
          sub: item.sub,
          checked: item.checked,
          run: () => {
            if (!item.checked) setPending({ tabId: tab.id, accountId: item.accountId });
          },
        };
    }
  });
  // Eine Rückfrage gilt nur für den Tab, für den sie gestellt ist.
  const question =
    pending && pending.tabId === tab.id ? switchQuestion(accounts, accountId, pending.accountId, tab.status) : null;

  return (
    <>
      <button
        type="button"
        className="usage-account"
        data-logged-out={label.loggedOut || undefined}
        aria-haspopup={viewOnly ? undefined : 'menu'}
        aria-expanded={viewOnly ? undefined : menu !== null}
        aria-label={`Claude-Konto: ${label.text}`}
        disabled={switching}
        data-view-only={viewOnly || undefined}
        // Ein Klick ohne Maus (Enter, Leertaste) hat `detail` 0.
        onClick={(e) => {
          if (viewOnly) return;
          if (menu) closeMenu();
          else openMenu(e.currentTarget, e.detail === 0);
        }}
        onMouseEnter={(e) => tooltip.schedule(e.currentTarget, {})}
        onMouseLeave={tooltip.hide}
      >
        <span className="usage-account-name">{label.text}</span>
        {!viewOnly && <ChevronIcon />}
      </button>
      {tooltip.state && (
        <Tooltip anchor={tooltip.state.anchor} placement="above">
          {accountTooltip(logins[accountId])}
        </Tooltip>
      )}
      {menu && (
        <Menu
          label="Claude-Konto"
          entries={entries}
          anchor={menu.anchor}
          highlightFirst={menu.byKeyboard}
          onClose={closeMenu}
        />
      )}
      {question && <AccountSwitchDialog question={question} onAnswer={answer} />}
    </>
  );
}
