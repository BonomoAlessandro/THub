import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { accountName, hasSeveralAccounts, type ClaudeAccountSettings } from '../../shared/accounts';
import type { AccountLogin, Computer, TabSnapshot, UsageSnapshot } from '../../shared/types';
import { SparkIcon } from '../icons';
import { Tooltip } from '../tabs/Tooltip';
import { useTooltip } from '../tabs/useTooltip';
import { useMinuteClock } from '../useMinuteClock';
import { AccountSwitcher } from './AccountSwitcher';
import { MiniBar } from './MiniBar';
import { accountLabel, otherAccountRows, shownAccount } from './usageAccount';
import { LEVELS, fitLevel, usageBarItems, usageTooltip, type UsageBarItem, type UsageBarLevel } from './usageItems';
import { UsageTooltipContent } from './UsageTooltipContent';
import { useLoginRefreshOnce } from './useLoginRefreshOnce';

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
 *
 * Seit Ticket 80 gehört der Balken zur Tab-Leiste oben; in der Seitenleiste zeigt ihr Fuss dasselbe. Konto mit Auswahl
 * und Rückfrage (`AccountSwitcher`), Inhalt des Tooltips (`UsageTooltipContent`), das einmalige Holen des Anmeldestands
 * (`useLoginRefreshOnce`), die Limits (`usageLimits`) und der Mini-Balken (`MiniBar`) sind dieselben wie dort.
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

  // Der Tooltip steht links am Anfang der sichtbaren Zeile, über dem Balken.
  const tooltip = useTooltip<object>();
  const fromTab = limits ? tabs.find((t) => t.id === limits.tabId)?.name : undefined;
  const others = otherAccountRows(accounts, accountId, usage.limits, now);
  const title = hasSeveralAccounts(accounts) ? `Verbrauch · ${accountName(accounts, accountId)}` : 'Verbrauch';

  return (
    <footer className="usage-bar" data-level={level}>
      {label && (
        <>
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
          <span className="usage-sep" />
        </>
      )}
      <div
        ref={fitRef}
        className="usage-fit"
        onMouseEnter={(e) => {
          const row = e.currentTarget.querySelector<HTMLElement>('.usage-row');
          tooltip.schedule(row ?? e.currentTarget, {});
        }}
        onMouseLeave={tooltip.hide}
      >
        <UsageRow items={rows[level]} />
        <div ref={measureRef} className="usage-measure" aria-hidden="true">
          {rows.map((items, i) => (
            <UsageRow key={i} items={items} />
          ))}
        </div>
      </div>
      {tooltip.state && (
        <Tooltip anchor={tooltip.state.anchor} placement="above">
          <UsageTooltipContent title={title} tooltip={usageTooltip(tabUsage, limits, now, fromTab)} others={others} />
        </Tooltip>
      )}
    </footer>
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
          {item.segments !== undefined && <MiniBar filled={item.segments} className="usage-mini" />}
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
