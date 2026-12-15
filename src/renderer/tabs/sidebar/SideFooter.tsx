import type { ClaudeAccountSettings } from '../../../shared/accounts';
import type { TabSnapshot, UsageSnapshot } from '../../../shared/types';
import { SparkIcon } from '../../icons';
import { otherAccountRows } from '../../usage/accountBar';
import { UsageTooltipContent } from '../../usage/UsageBar';
import { NO_DATA_TEXT, SEGMENTS, usageTooltip } from '../../usage/usageItems';
import { Tooltip } from '../Tooltip';
import { useTooltip } from '../useTooltip';
import { footUsage, footUsageTitle, type FootLimit } from './sideFooterView';

interface SideFooterProps {
  /** Die Seitenleiste ist auf Symbolbreite zugeklappt: zwei schmale senkrechte Balken, alles Weitere im Tooltip. */
  collapsed: boolean;
  /** Jetzt (ms seit 1970), neu zu Beginn jeder Minute; für abgelaufene Limits. */
  now: number;
  // Der Verbrauch des angezeigten Rechners, wie beim Verbrauchsbalken.
  usage: UsageSnapshot;
  tabs: readonly TabSnapshot[];
  activeTabId: string | null;
  accounts: ClaudeAccountSettings;
}

/**
 * Der Fuss der Seitenleiste (Ticket 77, Ergänzung nach dem ersten Ausprobieren): unten angedockt, durch eine feine Linie
 * von der Liste getrennt, die darüber scrollt. Er zeigt immer, auch in normalen Terminals, den Claude-Verbrauch: Session
 * und Woche mit Mini-Balken und Prozent, im Tooltip die Resets. Aufgaben, Wachhalten und Zahnrad bleiben nach dem zweiten
 * Ausprobieren in der Titelleiste.
 *
 * Auf Symbolbreite stehen zwei schmale senkrechte Balken; der Tooltip steht rechts daneben.
 */
export function SideFooter({ collapsed, now, usage, tabs, activeTabId, accounts }: SideFooterProps) {
  const tooltip = useTooltip<{ usage: true }>();
  const hide = tooltip.hide;
  const view = footUsage(usage, tabs, activeTabId, accounts, now);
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
          aria-label={usageLabel(view.items)}
          {...usageHandlers}
        >
          {(['Session', 'Woche'] as const).map((label) => (
            <VerticalBar key={label} item={view.items.find((item) => item.label === label)} />
          ))}
        </div>
      ) : (
        <div
          className={view.items.length === 0 ? 'foot-usage empty' : 'foot-usage'}
          role="group"
          aria-label="Claude-Verbrauch"
          {...usageHandlers}
        >
          {view.items.length === 0 ? (
            <>
              <span className="foot-ic">
                <SparkIcon />
              </span>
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
                <span className="foot-ic">{i === 0 && <SparkIcon />}</span>
                <span className="foot-label">{item.label}</span>
                <MiniBar filled={item.segments ?? 0} />
                <span className="foot-pct">{item.percent}</span>
              </div>
            ))
          )}
        </div>
      )}

      {tip && (
        <Tooltip anchor={tip.anchor} placement={placement}>
          <UsageTooltipContent
            title={footUsageTitle(accounts, view)}
            tooltip={usageTooltip(undefined, view.limits, now, fromTab)}
            others={otherAccountRows(accounts, view.accountId, usage.limits, now)}
          />
        </Tooltip>
      )}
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
