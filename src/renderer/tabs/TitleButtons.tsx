import { useRef, useState } from 'react';
import type { Computer, KeepAwakeMode, KeepAwakeState } from '../../shared/types';
import { setKeepAwake } from '../commands';
import { ChevronIcon, GearIcon } from '../icons';
import { Menu } from '../popup/Menu';
import { SharingButton, sharingTooltip, type SharingIndicator } from '../remote/SharingButton';
import { TasksButton } from '../tasks/TasksButton';
import { tasksButtonTooltip, type TasksDue } from '../tasks/tasksOverview';
import { focusTerminal } from '../terminal/terminalViews';
import { keepAwakeMenuEntries, KeepAwakeModeIcon, keepAwakeTooltip } from './keepAwakeMenu';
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
 * gehören immer zum eigenen Rechner. Seit Ticket 77 ein eigener Teil, damit Tab-Leiste und Titelleiste mit Seitenleiste
 * dieselben Knöpfe zeigen.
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
  const keepAwakeChevronRef = useRef<HTMLButtonElement>(null);
  /** Das offene Pfeil-Menü am Schalter „Rechner wach halten“, und ob es per Tastatur geöffnet wurde. */
  const [keepAwakeMenu, setKeepAwakeMenu] = useState<{ viaKeyboard: boolean } | null>(null);
  const tooltip = useTooltip<ButtonTip>();
  const hideTooltip = tooltip.hide;

  // Ein zweiter Klick auf den Pfeil schliesst das Menü wieder.
  const toggleKeepAwakeMenu = (viaKeyboard: boolean) => {
    hideTooltip();
    if (keepAwakeMenu) closeKeepAwakeMenu();
    else setKeepAwakeMenu({ viaKeyboard });
  };

  const closeKeepAwakeMenu = () => {
    setKeepAwakeMenu(null);
    focusTerminal(computer, activeTabId);
  };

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
      {/* Rechner wach halten (Ticket 28): Symbol und kleiner Schalter sind eine Schaltfläche; der Pfeil wählt die Stufe. */}
      <div className="keepawake">
        <button
          className={keepAwake ? 'icon-btn ka-switch on' : 'icon-btn ka-switch'}
          role="switch"
          aria-checked={keepAwake}
          aria-label="Rechner wach halten"
          onClick={() => {
            hideTooltip();
            setKeepAwake(!keepAwake);
          }}
          onMouseEnter={(e) =>
            tooltip.schedule(e.currentTarget, { kind: 'text', text: keepAwakeTooltip(keepAwake, keepAwakeMode, keepAwakeState) })
          }
          onMouseLeave={hideTooltip}
          onMouseDown={hideTooltip}
        >
          <KeepAwakeModeIcon mode={keepAwakeMode} />
          <span className="ka-track" aria-hidden="true" />
        </button>
        <button
          ref={keepAwakeChevronRef}
          className={keepAwakeMenu ? 'icon-btn chevron open' : 'icon-btn chevron'}
          aria-label="Stufe wählen"
          aria-haspopup="menu"
          aria-expanded={keepAwakeMenu !== null}
          // Per Tastatur ausgelöst (Enter, Leertaste) ist `detail` 0: dann gleich den ersten Eintrag hervorheben.
          onClick={(e) => toggleKeepAwakeMenu(e.detail === 0)}
          onMouseEnter={(e) => !keepAwakeMenu && tooltip.schedule(e.currentTarget, { kind: 'text', text: 'Stufe wählen' })}
          onMouseLeave={hideTooltip}
          onMouseDown={hideTooltip}
        >
          <ChevronIcon />
        </button>
      </div>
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

      {keepAwakeMenu && keepAwakeChevronRef.current && (
        <Menu
          label="Stufe wählen"
          entries={keepAwakeMenuEntries(keepAwakeMode)}
          anchor={keepAwakeChevronRef.current}
          highlightFirst={keepAwakeMenu.viaKeyboard}
          onClose={closeKeepAwakeMenu}
        />
      )}
      {tip?.kind === 'text' && <Tooltip anchor={tip.anchor}>{tip.text}</Tooltip>}
      {tip?.kind === 'tasks' && <Tooltip anchor={tip.anchor}>{tasksButtonTooltip(tasksDue)}</Tooltip>}
    </>
  );
}
