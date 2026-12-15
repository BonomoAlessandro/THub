import type { Computer } from '../../../shared/types';
import { SidebarCloseIcon, SidebarOpenIcon } from '../../icons';
import { ComputerSwitcher, type SwitcherProps } from '../../remote/ComputerSwitcher';
import { SharingButton, sharingTooltip, type SharingIndicator } from '../../remote/SharingButton';
import { shortcutHint } from '../../shortcuts';
import { focusTerminal } from '../../terminal/terminalViews';
import { Tooltip } from '../Tooltip';
import { useTooltip } from '../useTooltip';
import { keepTerminalFocus } from './Sidebar';

interface SideTitleBarProps {
  /** Der Rechner, dessen Tabs das Fenster zeigt: Nach einem Menü geht der Fokus in das Terminal seines aktiven Tabs. */
  computer: Computer;
  activeTabId: string | null;
  /** Die Seitenleiste ist auf Symbolbreite zugeklappt. */
  collapsed: boolean;
  /** Der Knopf ganz links klappt die Seitenleiste zu bzw. auf. */
  onToggleSidebar(): void;
  /** Umschalter zwischen den Rechnern (Ticket 65), nur wenn dieser Rechner einen anderen steuern kann. */
  switcher?: Omit<SwitcherProps, 'onHover'> | null;
  /**
   * Symbol der Freigabe (Ticket 64) rechts vor den Fensterknöpfen, nur bei eingeschalteter Freigabe; ohne Angabe oder
   * `null` gibt es keines. Gehört immer zum eigenen Rechner.
   */
  sharing?: SharingIndicator | null;
  onTurnOffSharing?(): void;
  onOpenRemoteSettings?(): void;
}

/**
 * Die Titelleiste neben der Seitenleiste (Ticket 77, Versuch): ganz links der Knopf, der die Seitenleiste auf
 * Symbolbreite zu- und wieder aufklappt, daneben der Umschalter der Fernsteuerung; rechts bei eingeschalteter Freigabe ihr
 * Symbol vor den nativen Fensterknöpfen. Dazwischen ist alles freie Fläche zum Verschieben des Fensters; ein Doppelklick
 * maximiert es. Wachhalten, Aufgaben und Zahnrad stehen seit der Ergänzung nach dem ersten Ausprobieren im Fuss der
 * Seitenleiste (`SideFooter`).
 */
export function SideTitleBar({
  computer,
  activeTabId,
  collapsed,
  onToggleSidebar,
  switcher = null,
  sharing = null,
  onTurnOffSharing,
  onOpenRemoteSettings,
}: SideTitleBarProps) {
  const tooltip = useTooltip<{ text: string }>();
  const hideTooltip = tooltip.hide;
  const label = collapsed ? 'Seitenleiste aufklappen' : 'Seitenleiste zuklappen';
  const tip = tooltip.state;
  return (
    <header className={computer.remote ? 'titlebar with-sidebar remote' : 'titlebar with-sidebar'} onMouseDown={keepTerminalFocus}>
      <button
        className="icon-btn side-toggle"
        aria-label={label}
        aria-expanded={!collapsed}
        onClick={() => {
          hideTooltip();
          onToggleSidebar();
        }}
        onMouseEnter={(e) => tooltip.schedule(e.currentTarget, { text: label })}
        onMouseLeave={hideTooltip}
        onMouseDown={hideTooltip}
      >
        {collapsed ? <SidebarOpenIcon /> : <SidebarCloseIcon />}
      </button>
      {switcher && (
        <ComputerSwitcher
          {...switcher}
          onHover={(el) =>
            el ? tooltip.schedule(el, { text: `Rechner wechseln (${shortcutHint('switchComputer')})` }) : hideTooltip()
          }
        />
      )}
      {/* Freie Fläche zum Verschieben des Fensters; Doppelklick maximiert. */}
      <div className="titlebar-space" />
      {sharing && (
        <SharingButton
          sharing={sharing}
          onTurnOff={() => onTurnOffSharing?.()}
          onOpenSettings={() => onOpenRemoteSettings?.()}
          onHover={(el) => (el ? tooltip.schedule(el, { text: sharingTooltip(sharing) }) : hideTooltip())}
          onMenuClosed={() => focusTerminal(computer, activeTabId)}
        />
      )}
      {tip && <Tooltip anchor={tip.anchor}>{tip.text}</Tooltip>}
    </header>
  );
}
