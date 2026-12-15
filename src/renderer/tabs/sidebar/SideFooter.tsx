import type { ReactNode } from 'react';
import type { ClaudeAccountSettings } from '../../../shared/accounts';
import type { AccountLogin, Computer, TabSnapshot, UsageSnapshot } from '../../../shared/types';
import { SparkIcon } from '../../icons';
import { otherAccountRows } from '../../usage/accountBar';
import { AccountSwitcher, UsageTooltipContent, useLoginRefreshOnce } from '../../usage/UsageBar';
import { NO_DATA_TEXT, SEGMENTS, usageTooltip } from '../../usage/usageItems';
import { Tooltip } from '../Tooltip';
import { useTooltip } from '../useTooltip';
import { footClaude, footClaudeText, footUsage, type FootClaude, type FootLimit } from './sideFooterView';

interface SideFooterProps {
  /** Der angezeigte Rechner: Anmeldestand holen und Konto wechseln gehen an ihn, wie beim Verbrauchsbalken. */
  computer: Computer;
  /** „Konten verwalten …“ in der Auswahl: öffnet die Einstellungen beim Abschnitt „Claude-Konten“. */
  onManageAccounts(): void;
  /** Zuschauen (Ticket 67): Das Konto steht da, lässt sich aber nicht wechseln (ausser im Aufgaben-Tab). */
  viewOnly: boolean;
  /** Die Seitenleiste ist auf Symbolbreite zugeklappt: zwei schmale senkrechte Balken, alles Weitere im Tooltip. */
  collapsed: boolean;
  /** Jetzt (ms seit 1970), neu zu Beginn jeder Minute; für abgelaufene Limits. */
  now: number;
  // Der Verbrauch des angezeigten Rechners, wie beim Verbrauchsbalken.
  usage: UsageSnapshot;
  tabs: readonly TabSnapshot[];
  activeTabId: string | null;
  accounts: ClaudeAccountSettings;
  /** Anmeldestand der Konten, für „nicht angemeldet“. */
  logins: Readonly<Record<string, AccountLogin>>;
}

/**
 * Der Fuss der Seitenleiste (Ticket 77, Ergänzung nach dem ersten Ausprobieren): unten angedockt, durch eine feine Linie
 * von der Liste getrennt, die darüber scrollt. Seit dem fünften Ausprobieren ersetzt er den Verbrauchsbalken ganz und
 * zeigt immer, auch in normalen Terminals:
 * - oben das Konto und, gedämpft, Modell und Effort-Level; in einem Claude-Tab ist das Konto ein Knopf mit derselben
 *   Auswahl und Rückfrage wie im Balken (Ticket 54);
 * - darunter Session und Woche mit Mini-Balken und Prozent, dann die Kosten der Session; im Tooltip die Resets.
 *
 * Aufgaben, Wachhalten und Zahnrad bleiben nach dem zweiten Ausprobieren in der Titelleiste. Auf Symbolbreite stehen zwei
 * schmale senkrechte Balken; Konto, Modell und Kosten nennt dann der Tooltip rechts daneben, wechseln lässt sich dort nicht.
 */
export function SideFooter({
  computer,
  onManageAccounts,
  viewOnly,
  collapsed,
  now,
  usage,
  tabs,
  activeTabId,
  accounts,
  logins,
}: SideFooterProps) {
  const tooltip = useTooltip<{ usage: true }>();
  const hide = tooltip.hide;
  const view = footUsage(usage, tabs, activeTabId, accounts, now);
  const claude = footClaude(view, usage, accounts, logins);
  // Den Anmeldestand einmal holen, wie der Verbrauchsbalken; hier steht das Konto immer da.
  useLoginRefreshOnce(computer, view.accountId, logins, true);
  const usageHandlers = {
    onMouseEnter: (e: { currentTarget: HTMLElement }) => tooltip.schedule(e.currentTarget, { usage: true }),
    onMouseLeave: hide,
  };

  const tip = tooltip.state;
  const placement = collapsed ? 'right' : 'above';
  const fromTab = view.limits ? tabs.find((t) => t.id === view.limits?.tabId)?.name : undefined;

  return (
    <div className={collapsed ? 'side-foot collapsed' : 'side-foot'}>
      {collapsed ? (
        <div
          className={view.items.length === 0 ? 'foot-vbars empty' : 'foot-vbars'}
          role="img"
          aria-label={`${footClaudeText(claude)} – ${usageLabel(view.items)}`}
          {...usageHandlers}
        >
          {(['Session', 'Woche'] as const).map((label) => (
            <VerticalBar key={label} item={view.items.find((item) => item.label === label)} />
          ))}
        </div>
      ) : (
        <>
        <ClaudeLine
          claude={claude}
          switcher={
            view.tab && (
              <AccountSwitcher
                computer={computer}
                tab={view.tab}
                label={{
                  text: claude.loggedOut ? `${claude.account} · nicht angemeldet` : claude.account,
                  loggedOut: claude.loggedOut,
                }}
                accountId={view.accountId}
                accounts={accounts}
                logins={logins}
                onManageAccounts={onManageAccounts}
                viewOnly={viewOnly && view.tab.special === undefined}
              />
            )
          }
        />
        <div
          className={view.items.length === 0 && !view.cost ? 'foot-usage empty' : 'foot-usage'}
          role="group"
          aria-label="Claude-Verbrauch"
          {...usageHandlers}
        >
          {view.items.length === 0 && !view.cost ? (
            <>
              <span className="foot-ic" />
              <span className="foot-note">{NO_DATA_TEXT}</span>
            </>
          ) : (
            view.items.map((item) => (
              <div
                key={item.label}
                className="foot-limit"
                data-warn={item.warn || undefined}
                data-expired={item.expired || undefined}
              >
                <span className="foot-ic" />
                <span className="foot-label">{item.label}</span>
                <MiniBar filled={item.segments ?? 0} />
                <span className="foot-pct">{item.percent}</span>
              </div>
            ))
          )}
          {view.cost && (
            <div className="foot-limit foot-cost">
              <span className="foot-ic" />
              <span className="foot-label">API</span>
              <span />
              <span className="foot-pct">{view.cost}</span>
            </div>
          )}
        </div>
        </>
      )}

      {tip && (
        <Tooltip anchor={tip.anchor} placement={placement}>
          <UsageTooltipContent
            title={footClaudeText(claude)}
            tooltip={usageTooltip(view.tabUsage, view.limits, now, fromTab)}
            others={otherAccountRows(accounts, view.accountId, usage.limits, now)}
          />
        </Tooltip>
      )}
    </div>
  );
}

/**
 * Konto und Modell über Session und Woche: Stern, das Konto (in einem Claude-Tab als Knopf mit Auswahl, `switcher`; sonst
 * als Text mit gedämpftem „(Standard-Konto)“ bzw. „· nicht angemeldet“), dahinter gedämpft Modell und Effort-Level. Zu
 * Langes endet mit „…“.
 */
function ClaudeLine({ claude, switcher }: { claude: FootClaude; switcher: ReactNode }) {
  return (
    <div className="foot-claude">
      <span className="foot-ic">
        <SparkIcon />
      </span>
      {switcher || (
        <span className="foot-account" data-logged-out={claude.loggedOut || undefined}>
          {claude.account}
          {claude.loggedOut && <span className="foot-model"> · nicht angemeldet</span>}
          {claude.byDefault && <span className="foot-model"> (Standard-Konto)</span>}
        </span>
      )}
      {claude.model && <span className="foot-model">{claude.model}</span>}
    </div>
  );
}

/** Mini-Balken mit 12 Segmenten wie im Verbrauchsbalken; in einer schmalen Seitenleiste werden die Segmente schmaler. */
function MiniBar({ filled }: { filled: number }) {
  return (
    <span className="foot-mini" aria-hidden="true">
      {Array.from({ length: SEGMENTS }, (_, i) => (
        <span key={i} className={i < filled ? 'on' : undefined} />
      ))}
    </span>
  );
}

/** Ein schmaler senkrechter Balken auf Symbolbreite, von unten gefüllt; ohne Angaben leer und gedämpft. */
function VerticalBar({ item }: { item: FootLimit | undefined }) {
  const filled = item?.segments ?? 0;
  return (
    <span
      className="foot-vbar"
      data-warn={item?.warn || undefined}
      data-expired={item?.expired || undefined}
      data-none={item === undefined || undefined}
    >
      {Array.from({ length: SEGMENTS }, (_, i) => (
        <span key={i} className={i < filled ? 'on' : undefined} />
      ))}
    </span>
  );
}

/** Für Screenreader auf Symbolbreite: „Claude-Verbrauch: Session 38 %, Woche 21 %“. */
function usageLabel(items: readonly FootLimit[]): string {
  if (items.length === 0) return `Claude-Verbrauch: ${NO_DATA_TEXT}`;
  return `Claude-Verbrauch: ${items.map((item) => `${item.label} ${item.percent}`).join(', ')}`;
}
