import type { Computer, KeepAwakeMode, KeepAwakeState } from '../../shared/types';
import { GearIcon } from '../icons';
import { SharingButton, sharingTooltip, type SharingIndicator } from '../remote/SharingButton';
import { TasksButton } from '../tasks/TasksButton';
import { tasksButtonTooltip, type TasksDue } from '../tasks/tasksOverview';
import { focusTerminal } from '../terminal/terminalViews';
import { KeepAwakeSwitch } from './KeepAwakeSwitch';
import { Tooltip } from './Tooltip';
import { useTooltip } from './useTooltip';

export interface TitleButtonsProps {
  /** Der Rechner, dessen Tabs das Fenster zeigt: Nach einem Menü geht der Fokus in das Terminal seines aktiven Tabs. */
  computer: Computer;
  activeTabId: string | null;
  /** Das Zahnrad öffnet die Einstellungen. */
  onOpenSettings(): void;
  /** Rechner wach halten an/aus und die gewählte Stufe (Ticket 28), für den Schalter neben dem Zahnrad. */
  keepAwake: boolean;
  keepAwakeMode: KeepAwakeMode;
  /**
   * Ticket 70: Wachhalten durch die Freigabe und Aussetzen durch einen Gast; der Schalter zeigt weiter nur die eigene
   * Wahl, sein Tooltip nennt das dazu. Ohne Angabe nichts.
   */
  keepAwakeState?: KeepAwakeState;
  /** Der Aufgaben-Tab wird angezeigt (Ticket 44); der Knopf „Aufgaben“ ist dann hervorgehoben. */
  tasksActive: boolean;
  /** Überfällige und heute fällige Aufgaben für die Zahl am Knopf „Aufgaben“ und seinen Tooltip (Ticket 45). */
  tasksDue: TasksDue;
  /** Der Knopf „Aufgaben“ öffnet den Aufgaben-Tab oder springt zu ihm. */
  onOpenTasks(): void;
  /**
   * Symbol der Freigabe (Ticket 64) links neben dem Wachhalten, nur bei eingeschalteter Freigabe; ohne Angabe oder `null`
   * gibt es keines. Gehört wie Wachhalten, Aufgaben und Zahnrad immer zum eigenen Rechner.
   */
  sharing?: SharingIndicator | null;
  onTurnOffSharing?(): void;
  onOpenRemoteSettings?(): void;
}

/** Was der Tooltip eines Knopfs zeigt; beim Knopf „Aufgaben“ die Zahlen zur Zeit des Zeichnens (Ticket 45). */
type ButtonTip = { kind: 'tasks' } | { kind: 'text'; text: string };

/**
 * Die Knöpfe rechts in der Titelleiste, links der nativen Fensterknöpfe: bei eingeschalteter Freigabe ihr Symbol
 * (Ticket 64), Schalter „Rechner wach halten“ mit Pfeil-Menü (Ticket 28), „Aufgaben“ (Ticket 44) und das Zahnrad. Sie
 * gehören immer zum eigenen Rechner. Seit Ticket 77 ein eigener Teil der Tab-Leiste; im Versuch mit Seitenleiste stehen
 * Wachhalten (`KeepAwakeSwitch`), Aufgaben und Zahnrad im Fuss der Seitenleiste, die Freigabe in ihrer Titelleiste.
 */
export function TitleButtons({
  computer,
  activeTabId,
  onOpenSettings,
  keepAwake,
  keepAwakeMode,
  keepAwakeState,
  tasksActive,
  tasksDue,
  onOpenTasks,
  sharing = null,
  onTurnOffSharing,
  onOpenRemoteSettings,
}: TitleButtonsProps) {
  const tooltip = useTooltip<ButtonTip>();
  const hideTooltip = tooltip.hide;

  const tip = tooltip.state;
  return (
    <>
      {sharing && (
        <SharingButton
          sharing={sharing}
          onTurnOff={() => onTurnOffSharing?.()}
          onOpenSettings={() => onOpenRemoteSettings?.()}
          onHover={(el) => (el ? tooltip.schedule(el, { kind: 'text', text: sharingTooltip(sharing) }) : hideTooltip())}
          onMenuClosed={() => focusTerminal(computer, activeTabId)}
        />
      )}
      {/* Rechner wach halten (Ticket 28): seit Ticket 77 ein eigener Teil, den auch der Fuss der Seitenleiste zeigt. */}
      <KeepAwakeSwitch
        keepAwake={keepAwake}
        keepAwakeMode={keepAwakeMode}
        keepAwakeState={keepAwakeState}
        onHover={(el, text) => (el && text ? tooltip.schedule(el, { kind: 'text', text }) : hideTooltip())}
        onMenuClosed={() => focusTerminal(computer, activeTabId)}
      />
      <TasksButton
        active={tasksActive}
        due={tasksDue}
        onClick={onOpenTasks}
        onHover={(el) => (el ? tooltip.schedule(el, { kind: 'tasks' }) : hideTooltip())}
      />
      <button
        className="icon-btn"
        aria-label="Einstellungen"
        aria-haspopup="dialog"
        onClick={() => {
          hideTooltip();
          onOpenSettings();
        }}
        onMouseEnter={(e) => tooltip.schedule(e.currentTarget, { kind: 'text', text: 'Einstellungen' })}
        onMouseLeave={hideTooltip}
        onMouseDown={hideTooltip}
      >
        <GearIcon />
      </button>

      {tip?.kind === 'text' && <Tooltip anchor={tip.anchor}>{tip.text}</Tooltip>}
      {tip?.kind === 'tasks' && <Tooltip anchor={tip.anchor}>{tasksButtonTooltip(tasksDue)}</Tooltip>}
    </>
  );
}
