import { SidebarCloseIcon, SidebarOpenIcon } from '../../icons';
import { ComputerSwitcher, type SwitcherProps } from '../../remote/ComputerSwitcher';
import { shortcutHint } from '../../shortcuts';
import { TitleButtons, type TitleButtonsProps } from '../TitleButtons';
import { Tooltip } from '../Tooltip';
import { useTooltip } from '../useTooltip';
import { keepTerminalFocus } from './Sidebar';

interface SideTitleBarProps extends TitleButtonsProps {
  /** Die Seitenleiste ist auf Symbolbreite zugeklappt. */
  collapsed: boolean;
  /** Der Knopf ganz links klappt die Seitenleiste zu bzw. auf. */
  onToggleSidebar(): void;
  /** Umschalter zwischen den Rechnern (Ticket 65), nur wenn dieser Rechner einen anderen steuern kann. */
  switcher?: Omit<SwitcherProps, 'onHover'> | null;
}

/**
 * Die Titelleiste neben der Seitenleiste (Ticket 77, Versuch): ganz links der Knopf, der die Seitenleiste auf
 * Symbolbreite zu- und wieder aufklappt, daneben der Umschalter der Fernsteuerung; rechts dieselben Knöpfe wie bei der
 * Tab-Leiste (`TitleButtons`) vor den nativen Fensterknöpfen. Dazwischen ist alles freie Fläche zum Verschieben des
 * Fensters; ein Doppelklick maximiert es.
 */
export function SideTitleBar({ collapsed, onToggleSidebar, switcher = null, ...buttons }: SideTitleBarProps) {
  const tooltip = useTooltip<{ text: string }>();
  const hideTooltip = tooltip.hide;
  const label = collapsed ? 'Seitenleiste aufklappen' : 'Seitenleiste zuklappen';
  const tip = tooltip.state;
  return (
    <header
      className={buttons.computer.remote ? 'titlebar with-sidebar remote' : 'titlebar with-sidebar'}
      onMouseDown={keepTerminalFocus}
    >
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
      <TitleButtons {...buttons} />
      {tip && <Tooltip anchor={tip.anchor}>{tip.text}</Tooltip>}
    </header>
  );
}
