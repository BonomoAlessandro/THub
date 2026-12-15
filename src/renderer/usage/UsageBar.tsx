import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { accountName, hasSeveralAccounts, type ClaudeAccountSettings } from '../../shared/accounts';
import type { AccountLogin, Computer, TabSnapshot, UsageSnapshot } from '../../shared/types';
import { ChevronIcon, SparkIcon } from '../icons';
import { Menu, type MenuEntry } from '../popup/Menu';
import { Tooltip } from '../tabs/Tooltip';
import { focusTerminal } from '../terminal/terminalViews';
import { useMinuteClock } from '../useMinuteClock';
import { AccountSwitchDialog } from './AccountSwitchDialog';
import {
  accountLabel,
  accountMenuItems,
  accountTooltip,
  otherAccountRows,
  shownAccount,
  switchQuestion,
  type AccountLabel,
} from './accountBar';
import {
  LEVELS,
  SEGMENTS,
  fitLevel,
  usageBarItems,
  usageTooltip,
  type TooltipRow,
  type UsageBarItem,
  type UsageBarLevel,
} from './usageItems';

/** So lange liegt die Maus auf dem Balken, bis sein Tooltip erscheint; wie an den Tabs. */
const TOOLTIP_DELAY_MS = 550;

/**
 * Konten, deren Anmeldestand die Leiste in diesem Fenster schon einmal geholt hat (Ticket 54): Seit dem Start von THub
 * ist er unbekannt, bis jemand die Einstellungen oder die Auswahl öffnet. Die Leiste holt ihn einmal von selbst, damit
 * „· nicht angemeldet“ von Anfang an stimmt; bleibt er unbekannt (etwa ohne `claude`), fragt sie nicht immer wieder.
 * Gemerkt je Rechner und Konto (Ticket 60), mit `refreshedLogin`.
 */
const refreshedLogins = new Set<string>();

/** Eintrag in `refreshedLogins`: das Konto mit dieser Kennung bei diesem Rechner. */
function refreshedLogin(computer: Computer, accountId: string): string {
  return `${computer.id}\n${accountId}`;
}

/**
 * Den Anmeldestand des Kontos einmal holen, solange er seit dem Start unbekannt ist (Ticket 54), damit „· nicht
 * angemeldet“ von Anfang an stimmt; bleibt er unbekannt, fragt niemand immer wieder. Auch für den Fuss der Seitenleiste
 * (Ticket 77, Versuch). `enabled` aus heisst: Der Name ist gar nicht zu sehen.
 */
export function useLoginRefreshOnce(
  computer: Computer,
  accountId: string,
  logins: Readonly<Record<string, AccountLogin>>,
  enabled: boolean,
): void {
  const unknown = logins[accountId] === undefined || (logins[accountId].state === 'unknown' && !logins[accountId].checking);
  useEffect(() => {
    if (!enabled || !unknown || refreshedLogins.has(refreshedLogin(computer, accountId))) return;
    for (const id of Object.keys(logins)) refreshedLogins.add(refreshedLogin(computer, id));
    refreshedLogins.add(refreshedLogin(computer, accountId));
    computer.send({ type: 'accountsRefresh' });
  }, [computer, enabled, unknown, accountId, logins]);
}

interface UsageBarProps {
  /** Der Rechner des Tabs (Ticket 60): Anmeldestand holen und Konto wechseln gehen an ihn. */
  computer: Computer;
  usage: UsageSnapshot;
  /**
   * Der angezeigte Tab, ein Claude-Tab (oder einer, der gerade sein Konto wechselt): Modell, Effort-Level und Kosten
   * kommen von ihm.
   */
  tab: TabSnapshot;
  /** Alle Tabs, für den Namen des Tabs, aus dem der Stand der Limits kommt. */
  tabs: TabSnapshot[];
  /** Die Claude-Konten (Ticket 54): Ab zwei Konten steht links der Name des Kontos des Tabs. */
  accounts: ClaudeAccountSettings;
  /** Der Anmeldestand je Konto, für „· nicht angemeldet“, den Tooltip und die Auswahl. */
  logins: Record<string, AccountLogin>;
  /** „Konten verwalten …“: öffnet die Einstellungen beim Abschnitt „Claude-Konten“. */
  onManageAccounts(): void;
  /**
   * Der Tab lässt sich nur ansehen (Ticket 65: ein entfernter Rechner): Der Kontoname steht da, mit Tooltip, aber ohne
   * Auswahl; das Konto eines Tabs zu wechseln ändert ihn.
   */
  viewOnly?: boolean;
}

/** Die offene Rückfrage vor dem Wechsel: für welchen Tab und auf welches Konto. */
interface PendingSwitch {
  tabId: string;
  accountId: string;
}

/**
 * Verbrauchsbalken (Ticket 38): eine Zeile ganz unten im Fenster, in jedem Claude-Tab (seit Ticket 54 ohne Schalter). Von
 * links, ab zwei Konten der Name des Kontos des Tabs als Knopf mit Pfeil (Ticket 54), dann das Symbol des Claude-Tabs mit
 * dem Modell und seinem Effort-Level (Ticket 57), die Session mit Mini-Balken und Reset, die Kosten zum Listenpreis der
 * API und die Woche mit Mini-Balken und Reset; die Limits sind die des Kontos des Tabs. Wird das Fenster schmal,
 * entfallen zuerst die Resets, dann die Mini-Balken, zuletzt die Kosten; die Zeile bricht nie um. Uhrzeiten und das
 * Gedämpfte nach einem Reset folgen der Uhr, mindestens einmal pro Minute; sonst ändert sich die Zeile nur mit neuen
 * Meldungen.
 *
 * Ein Klick auf den Kontonamen öffnet die Auswahl (Anmeldestand neu geholt); ein anderes Konto zu wählen fragt nach und
 * startet Claude im Tab dann mit diesem Konto neu.
 */
export function UsageBar({ computer, usage, tab, tabs, accounts, logins, onManageAccounts, viewOnly = false }: UsageBarProps) {
  const now = useMinuteClock();
  const accountId = shownAccount(tab);
  const limits = usage.limits[accountId] ?? null;
  const tabUsage = usage.tabs[tab.id];
  const rows = LEVELS.map((_, level) => usageBarItems(tabUsage, limits, now, level as UsageBarLevel));
  const label = accountLabel(accounts, accountId, logins[accountId]);

  // Den Anmeldestand einmal holen, solange er seit dem Start unbekannt ist (nur ab zwei Konten zu sehen).
  useLoginRefreshOnce(computer, accountId, logins, label !== null);

  // Die passende Stufe: Jede Stufe steht unsichtbar im Messbereich; gewählt wird die erste, die in die Fläche rechts des
  // Kontonamens passt.
  const fitRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [level, setLevel] = useState<UsageBarLevel>(0);
  // Eine neue Breite zeichnet neu, und damit wird neu gemessen.
  const [, setResizes] = useState(0);
  useEffect(() => {
    const fit = fitRef.current;
    if (!fit) return;
    const observer = new ResizeObserver(() => setResizes((n) => n + 1));
    observer.observe(fit);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const fit = fitRef.current;
    const measure = measureRef.current;
    if (!fit || !measure) return;
    const widths = [...measure.children].map((row) => (row as HTMLElement).offsetWidth);
    setLevel(fitLevel(widths, fit.clientWidth));
  });

  const tooltip = useDelayedTooltip(rowRect);
  const fromTab = limits ? tabs.find((t) => t.id === limits.tabId)?.name : undefined;
  const others = otherAccountRows(accounts, accountId, usage.limits, now);
  const title = hasSeveralAccounts(accounts) ? `Verbrauch · ${accountName(accounts, accountId)}` : 'Verbrauch';

  return (
    <footer className="usage-bar" data-level={level}>
      {label && (
        <AccountSwitcher
          computer={computer}
          tab={tab}
          label={label}
          accountId={accountId}
          accounts={accounts}
          logins={logins}
          onManageAccounts={onManageAccounts}
          viewOnly={viewOnly}
        />
      )}
      <div
        ref={fitRef}
        className="usage-fit"
        onMouseEnter={(e) => tooltip.schedule(e.currentTarget)}
        onMouseLeave={tooltip.hide}
      >
        <UsageRow items={rows[level]} />
        <div ref={measureRef} className="usage-measure" aria-hidden="true">
          {rows.map((items, i) => (
            <UsageRow key={i} items={items} />
          ))}
        </div>
      </div>
      {tooltip.anchor && (
        <Tooltip anchor={tooltip.anchor} placement="above">
          <UsageTooltipContent title={title} tooltip={usageTooltip(tabUsage, limits, now, fromTab)} others={others} />
        </Tooltip>
      )}
    </footer>
  );
}

interface AccountSwitcherProps {
  computer: Computer;
  tab: TabSnapshot;
  label: AccountLabel;
  accountId: string;
  accounts: ClaudeAccountSettings;
  logins: Record<string, AccountLogin>;
  onManageAccounts(): void;
  /** Nur ansehen (Ticket 65): ohne Pfeil und ohne Auswahl. */
  viewOnly?: boolean;
}

/**
 * Der Kontoname links im Balken (Ticket 54): ein Knopf mit Pfeil, Tooltip mit E-Mail-Adresse und Organisation; ein Klick
 * öffnet die Auswahl, ein anderes Konto die Rückfrage. Während eines Wechsels ruht er; nur zum Ansehen (Ticket 65) zeigt
 * er nur Namen und Tooltip.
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
  const tooltip = useDelayedTooltip((el) => el.getBoundingClientRect());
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
        onMouseEnter={(e) => tooltip.schedule(e.currentTarget)}
        onMouseLeave={tooltip.hide}
      >
        <span className="usage-account-name">{label.text}</span>
        {!viewOnly && <ChevronIcon />}
      </button>
      <span className="usage-sep" />
      {tooltip.anchor && (
        <Tooltip anchor={tooltip.anchor} placement="above">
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

function UsageRow({ items }: { items: UsageBarItem[] }) {
  return (
    <div className="usage-row">
      {items.map((item, i) => (
        <Fragment key={i}>
          {i > 0 && item.kind !== 'note' && <span className="usage-sep" />}
          <UsageItem item={item} />
        </Fragment>
      ))}
    </div>
  );
}

function UsageItem({ item }: { item: UsageBarItem }) {
  switch (item.kind) {
    case 'model':
      return (
        <span className="usage-item usage-model">
          <span className="usage-star">
            <SparkIcon />
          </span>
          {item.name && <span className="usage-value">{item.name}</span>}
          {item.effort && <span className="usage-effort">· {item.effort}</span>}
        </span>
      );
    case 'limit':
      return (
        <span className="usage-item" data-warn={item.warn || undefined} data-expired={item.expired || undefined}>
          <span className="usage-label">{item.label}</span>
          {item.segments !== undefined && <MiniBar filled={item.segments} />}
          <span className="usage-value usage-pct">{item.percent}</span>
          {item.reset && <span className="usage-reset">{item.reset}</span>}
        </span>
      );
    case 'cost':
      return (
        <span className="usage-item">
          <span className="usage-label">API</span>
          <span className="usage-value">{item.value}</span>
        </span>
      );
    case 'note':
      return <span className="usage-item usage-note">{item.text}</span>;
  }
}

/** Mini-Balken mit 12 Segmenten; die gefüllten in der Farbe des Werts. */
function MiniBar({ filled }: { filled: number }) {
  return (
    <span className="usage-mini" aria-hidden="true">
      {Array.from({ length: SEGMENTS }, (_, i) => (
        <span key={i} className={i < filled ? 'on' : undefined} />
      ))}
    </span>
  );
}

/**
 * Der Tooltip des Balkens: der Stand des Kontos des Tabs, ab zwei Konten darunter der letzte Stand der anderen Konten
 * (Ticket 54), zuletzt der Hinweis, woher die Limits kommen.
 */
export function UsageTooltipContent({
  title,
  tooltip,
  others,
}: {
  title: string;
  tooltip: ReturnType<typeof usageTooltip>;
  others: TooltipRow[];
}) {
  return (
    <>
      <b>{title}</b>
      {tooltip.rows.length > 0 && <TipRows rows={tooltip.rows} />}
      {others.length > 0 && (
        <>
          <div className="tip-sub">Andere Konten</div>
          <TipRows rows={others} />
        </>
      )}
      <p className="tip-note">{tooltip.note}</p>
    </>
  );
}

function TipRows({ rows }: { rows: TooltipRow[] }) {
  return (
    <dl>
      {rows.map((row) => (
        <Fragment key={row.label}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

/** Tooltip über einem Element des Balkens, nach einer kurzen Verzögerung; `place` bestimmt, woran er ansetzt. */
function useDelayedTooltip(place: (el: HTMLElement) => DOMRect) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return {
    anchor,
    schedule(el: HTMLElement) {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        if (el.isConnected) setAnchor(place(el));
      }, TOOLTIP_DELAY_MS);
    },
    hide() {
      window.clearTimeout(timer.current);
      setAnchor(null);
    },
  };
}

/** Lage der sichtbaren Zeile im Balken: Der Tooltip steht links an ihrem Anfang. */
function rowRect(fit: HTMLElement): DOMRect {
  const row = fit.querySelector('.usage-row');
  return (row ?? fit).getBoundingClientRect();
}
