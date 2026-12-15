import { useId } from 'react';
import type { ClaudeAccountSettings } from '../../../shared/accounts';
import type { Timeline } from '../../../shared/timeline';
import type { KeepAwakeMode, KeepAwakeState, TabSnapshot, UsageSnapshot } from '../../../shared/types';
import { GearIcon, SparkIcon, TasksIcon } from '../../icons';
import { tasksButtonTooltip, tasksDue } from '../../tasks/tasksOverview';
import { otherAccountRows } from '../../usage/accountBar';
import { UsageTooltipContent } from '../../usage/UsageBar';
import { NO_DATA_TEXT, SEGMENTS, usageTooltip } from '../../usage/usageItems';
import { KeepAwakeSwitch } from '../KeepAwakeSwitch';
import { Tooltip } from '../Tooltip';
import { useTooltip } from '../useTooltip';
import { footUsage, footUsageTitle, nextTask, tasksLine, tasksLineText, type FootLimit, type NextTask } from './sideFooterView';

interface SideFooterProps {
  /** Die Seitenleiste ist auf Symbolbreite zugeklappt: nur Symbole untereinander, alles Weitere im Tooltip. */
  collapsed: boolean;

  // ---------- Aufgaben: immer die des eigenen Rechners ----------
  /** Die Zeitleiste der Aufgaben, wie für den Aufgaben-Tab gerechnet (Ticket 45). */
  timeline: Timeline;
  /** „Erinnern ohne Uhrzeit um“: für die Uhrzeit der nächsten Aufgabe. */
  reminderTime: string;
  /** Jetzt (ms seit 1970), neu zu Beginn jeder Minute; für die nächste Aufgabe und abgelaufene Limits. */
  now: number;
  /** Der Aufgaben-Tab des eigenen Rechners wird angezeigt; die Aufgaben sind dann hervorgehoben. */
  tasksActive: boolean;
  /** Öffnet den Aufgaben-Tab oder springt zu ihm (schaltet bei Bedarf zum eigenen Rechner zurück). */
  onOpenTasks(): void;

  // ---------- Verbrauch: der angezeigte Rechner, wie beim Verbrauchsbalken ----------
  usage: UsageSnapshot;
  tabs: readonly TabSnapshot[];
  activeTabId: string | null;
  accounts: ClaudeAccountSettings;

  // ---------- Wachhalten und Einstellungen: immer der eigene Rechner ----------
  keepAwake: boolean;
  keepAwakeMode: KeepAwakeMode;
  keepAwakeState?: KeepAwakeState;
  onOpenSettings(): void;
  /** Nach dem Pfeil-Menü des Wachhaltens: der Fokus geht zurück ins Terminal. */
  onMenuClosed(): void;
}

/** Was der Tooltip zeigt: die Aufgaben, den Verbrauch oder einen Text. */
type FootTip = { kind: 'tasks' } | { kind: 'usage' } | { kind: 'text'; text: string };

/**
 * Der Fuss der Seitenleiste (Ticket 77, Ergänzung nach dem ersten Ausprobieren): unten angedockt, durch eine feine Linie
 * von der Liste getrennt, die darüber scrollt. Er zeigt immer, auch in normalen Terminals:
 * - die Aufgaben: dieselbe Zahl wie früher am Knopf „Aufgaben“ als Text, darunter gedämpft die nächste anstehende Aufgabe;
 *   ein Klick öffnet den Aufgaben-Tab;
 * - den Claude-Verbrauch: Session und Woche mit Mini-Balken und Prozent, im Tooltip die Resets;
 * - ganz unten den Schalter „Rechner wach halten“ mit Pfeil-Menü und das Zahnrad, die dafür aus der Titelleiste kommen.
 *
 * Auf Symbolbreite stehen nur Symbole untereinander: Aufgaben mit der Zahl als Abzeichen, zwei schmale senkrechte Balken,
 * der Schalter als Symbol mit seinem Zustand und das Zahnrad; Tooltips rechts daneben.
 */
export function SideFooter(props: SideFooterProps) {
  const { collapsed, timeline, reminderTime, now, usage, tabs, activeTabId, accounts } = props;
  const tooltip = useTooltip<FootTip>();
  const hide = tooltip.hide;
  const lineId = useId();

  const due = tasksDue(timeline);
  const line = tasksLine(due);
  const next = nextTask(timeline, reminderTime, now);
  const view = footUsage(usage, tabs, activeTabId, accounts, now);

  const tasksHandlers = {
    onClick: () => {
      hide();
      props.onOpenTasks();
    },
    onMouseEnter: (e: { currentTarget: HTMLElement }) => tooltip.schedule(e.currentTarget, { kind: 'tasks' }),
    onMouseLeave: hide,
    onMouseDown: hide,
  };
  const usageHandlers = {
    onMouseEnter: (e: { currentTarget: HTMLElement }) => tooltip.schedule(e.currentTarget, { kind: 'usage' }),
    onMouseLeave: hide,
  };

  const tip = tooltip.state;
  const placement = collapsed ? 'right' : 'above';
  const fromTab = view.limits ? tabs.find((t) => t.id === view.limits?.tabId)?.name : undefined;

  return (
    <div className={collapsed ? 'side-foot collapsed' : 'side-foot'}>
      {collapsed ? (
        <button
          type="button"
          className={props.tasksActive ? 'icon-btn foot-tasks on' : 'icon-btn foot-tasks'}
          aria-label="Aufgaben"
          aria-description={tasksLineText(line)}
          aria-current={props.tasksActive ? 'page' : undefined}
          {...tasksHandlers}
        >
          <TasksIcon />
          {line.count > 0 && (
            <span className="foot-badge" data-overdue={line.overdue || undefined}>
              {line.count}
            </span>
          )}
        </button>
      ) : (
        <button
          type="button"
          className={props.tasksActive ? 'foot-tasks on' : 'foot-tasks'}
          aria-label="Aufgaben"
          aria-describedby={lineId}
          aria-current={props.tasksActive ? 'page' : undefined}
          {...tasksHandlers}
        >
          <span className="foot-ic">
            <TasksIcon />
          </span>
          <span className="foot-text" id={lineId}>
            <span className="foot-line" data-none={line.count === 0 || undefined}>
              {line.count > 0 && (
                <>
                  <span className="foot-count" data-overdue={line.overdue || undefined}>
                    {line.count}
                  </span>{' '}
                </>
              )}
              {line.label}
            </span>
            {next && <NextTaskLine next={next} />}
          </span>
        </button>
      )}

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

      <div className="foot-buttons">
        <KeepAwakeSwitch
          compact={collapsed}
          keepAwake={props.keepAwake}
          keepAwakeMode={props.keepAwakeMode}
          keepAwakeState={props.keepAwakeState}
          onHover={(el, text) => (el && text ? tooltip.schedule(el, { kind: 'text', text }) : hide())}
          onMenuClosed={props.onMenuClosed}
        />
        <button
          type="button"
          className="icon-btn"
          aria-label="Einstellungen"
          aria-haspopup="dialog"
          onClick={() => {
            hide();
            props.onOpenSettings();
          }}
          onMouseEnter={(e) => tooltip.schedule(e.currentTarget, { kind: 'text', text: 'Einstellungen' })}
          onMouseLeave={hide}
          onMouseDown={hide}
        >
          <GearIcon />
        </button>
      </div>

      {tip?.kind === 'text' && (
        <Tooltip anchor={tip.anchor} placement={placement}>
          {tip.text}
        </Tooltip>
      )}
      {tip?.kind === 'tasks' && (
        <Tooltip anchor={tip.anchor} placement={placement}>
          {tasksButtonTooltip(due)}
          {collapsed && next && <p className="tip-note">{nextTaskText(next)}</p>}
        </Tooltip>
      )}
      {tip?.kind === 'usage' && (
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

/** Die nächste anstehende Aufgabe unter der Zeile: Uhrzeit (falls heute mit Uhrzeit) und Titel, gedämpft. */
function NextTaskLine({ next }: { next: NextTask }) {
  return (
    <span className="foot-next" data-task-id={next.taskId} data-overdue={next.overdue || undefined}>
      {next.time && <span className="foot-time">{next.time}</span>}
      <span className="foot-title">{next.title}</span>
    </span>
  );
}

function nextTaskText(next: NextTask): string {
  return next.time ? `${next.time} ${next.title}` : next.title;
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
