import type { ReactNode } from 'react';
import type { ClaudeAccountSettings } from '../../../shared/accounts';
import type { AccountLogin, Computer, TabSnapshot, UsageSnapshot } from '../../../shared/types';
import { SparkIcon } from '../../icons';
import { AccountSwitcher } from '../../usage/AccountSwitcher';
import { otherAccountRows } from '../../usage/usageAccount';
import { NO_DATA_TEXT, SEGMENTS, usageTooltip, type UsageLimitItem } from '../../usage/usageItems';
import { UsageTooltipContent } from '../../usage/UsageTooltipContent';
import { useLoginRefreshOnce } from '../../usage/useLoginRefreshOnce';
import { Tooltip } from '../Tooltip';
import { useTooltip } from '../useTooltip';
import {
  footAccountText,
  footClaude,
  footClaudeText,
  footForm,
  footTipShown,
  footUsage,
  type FootClaude,
  type FootTip,
} from './sideFooterView';

interface SideFooterProps {
  /** Der angezeigte Rechner: Anmeldestand holen und Konto wechseln gehen an ihn. */
  computer: Computer;
  /** „Konten verwalten …“ in der Auswahl: öffnet die Einstellungen beim Abschnitt „Claude-Konten“. */
  onManageAccounts(): void;
  /** Zuschauen (Ticket 67): Das Konto steht da, lässt sich aber nicht wechseln (ausser im Aufgaben-Tab). */
  viewOnly: boolean;
  /** Die Seitenleiste ist auf Symbolbreite zugeklappt: zwei schmale senkrechte Balken, alles Weitere im Tooltip. */
  collapsed: boolean;
  /** Jetzt (ms seit 1970), neu zu Beginn jeder Minute; für abgelaufene Limits. */
  now: number;
  // Der Verbrauch des angezeigten Rechners.
  usage: UsageSnapshot;
  tabs: readonly TabSnapshot[];
  activeTabId: string | null;
  accounts: ClaudeAccountSettings;
  /** Anmeldestand der Konten, für „nicht angemeldet“. */
  logins: Readonly<Record<string, AccountLogin>>;
}

/**
 * Der Fuss der Seitenleiste (Ticket 77): unten angedockt, durch eine feine Linie von der Liste getrennt, die darüber
 * scrollt. Er ersetzt den Verbrauchsbalken und steht wie dieser nur, wenn der angezeigte Tab ein Claude-Tab ist:
 * - oben ab zwei Konten das Konto als Knopf mit Auswahl und Rückfrage (`AccountSwitcher`, Ticket 54), dahinter
 *   Modell und Effort-Level, gedämpft; mit einem Konto nur Modell und Effort-Level;
 * - darunter Session und Woche mit Mini-Balken, Prozent und, gedämpft, dem Zeitpunkt des Resets, dann die Kosten der
 *   Session; im Tooltip die Resets mit Restzeit.
 *
 * Auf Symbolbreite stehen zwei schmale senkrechte Balken; Konto, Modell und Kosten nennt dann der Tooltip rechts daneben,
 * wechseln lässt sich dort nicht.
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
  const tooltip = useTooltip<FootTip>();
  const hide = tooltip.hide;
  const view = footUsage(usage, tabs, activeTabId, accounts, now);
  const form = footForm(view, collapsed);
  const claude = footClaude(view, usage, accounts, logins);
  const accountText = footAccountText(claude);
  // Den Anmeldestand einmal holen, sobald der Name zu sehen ist.
  useLoginRefreshOnce(computer, view.accountId, logins, view.tab !== undefined && accountText !== undefined);
  const usageHandlers = {
    onMouseEnter: (e: { currentTarget: HTMLElement }) => tooltip.schedule(e.currentTarget, { form, el: e.currentTarget }),
    onMouseLeave: hide,
  };

  // Nur in einem Claude-Tab: In einem normalen Terminal ergeben Limits und Modell keinen Sinn; die Liste der Tabs reicht
  // dann bis unten.
  const tab = view.tab;
  if (!tab) return null;

  // Der Tooltip gilt nur, solange der Fuss in seiner Form steht und das überfahrene Element noch da ist.
  const tip = footTipShown(tooltip.state, form) ? tooltip.state : null;
  const placement = collapsed ? 'right' : 'above';
  const fromTab = view.limits ? tabs.find((t) => t.id === view.limits?.tabId)?.name : undefined;
  // Ohne Kontoname (ein Konto) und ohne Modell (noch nicht gemeldet) gibt es keine Kopfzeile; der Stern steht dann vorne.
  const header = accountText !== undefined || claude.model !== undefined;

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
        {header && (
          <ClaudeLine
            claude={claude}
            switcher={
              accountText !== undefined && (
                <AccountSwitcher
                  computer={computer}
                  tab={tab}
                  label={{ text: accountText, loggedOut: claude.loggedOut }}
                  accountId={view.accountId}
                  accounts={accounts}
                  logins={logins}
                  onManageAccounts={onManageAccounts}
                  viewOnly={viewOnly && tab.special === undefined}
                />
              )
            }
          />
        )}
        <div
          className={view.items.length === 0 && !view.cost ? 'foot-usage empty' : 'foot-usage'}
          role="group"
          aria-label="Claude-Verbrauch"
          {...usageHandlers}
        >
          {view.items.length === 0 && !view.cost ? (
            <>
              <span className="foot-ic">{!header && <SparkIcon />}</span>
              <span className="foot-note">{NO_DATA_TEXT}</span>
            </>
          ) : (
            view.items.map((item, i) => (
              <div
                key={item.label}
                className="foot-limit"
                data-warn={item.warn || undefined}
                data-expired={item.expired || undefined}
              >
                <span className="foot-ic">{!header && i === 0 && <SparkIcon />}</span>
                <span className="foot-label">{item.label}</span>
                <MiniBar filled={item.segments} />
                <span className="foot-pct">{item.percent}</span>
                <span className="foot-reset" title={item.resetTime && `Reset ${item.resetTime}`}>
                  {item.resetTime}
                </span>
              </div>
            ))
          )}
          {view.cost && (
            <div className="foot-limit foot-cost">
              <span className="foot-ic" />
              <span className="foot-label">API</span>
              <span />
              <span className="foot-pct">{view.cost}</span>
              <span />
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
 * Konto und Modell über Session und Woche: Stern, ab zwei Konten das Konto als Knopf mit Auswahl (`switcher`), dahinter
 * Modell und Effort-Level, gedämpft, wenn das Konto davor steht. Zu Langes endet mit „…“.
 */
function ClaudeLine({ claude, switcher }: { claude: FootClaude; switcher: ReactNode }) {
  return (
    <div className="foot-claude">
      <span className="foot-ic">
        <SparkIcon />
      </span>
      {switcher}
      {claude.model && <span className="foot-model">{claude.model}</span>}
    </div>
  );
}

/** Mini-Balken mit 12 Segmenten; in einer schmalen Seitenleiste werden die Segmente schmaler. */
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
function VerticalBar({ item }: { item: UsageLimitItem | undefined }) {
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
function usageLabel(items: readonly UsageLimitItem[]): string {
  if (items.length === 0) return `Claude-Verbrauch: ${NO_DATA_TEXT}`;
  return `Claude-Verbrauch: ${items.map((item) => `${item.label} ${item.percent}`).join(', ')}`;
}
