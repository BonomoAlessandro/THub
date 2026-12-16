import type { Computer } from '../../shared/types';
import { ChevronIcon, PlusIcon } from '../icons';

interface NewTabButtonsProps {
  /** Der Rechner, bei dem der neue Tab entsteht (Ticket 60). */
  computer: Computer;
  /** Nur ansehen (Tickets 65 und 67): beide Knöpfe aus. */
  disabled: boolean;
  /** Das Pfeil-Menü ist offen (`useTabMenus`). */
  menuOpen: boolean;
  /** Klick auf den Pfeil: Menü öffnen bzw. schliessen; `viaKeyboard`, wenn per Enter oder Leertaste ausgelöst. */
  onToggleMenu(anchor: HTMLElement, viaKeyboard: boolean): void;
  /** Tooltip mit diesem Text unter dem Knopf zeigen bzw. (`null`) schliessen. */
  onTip(el: HTMLElement | null, text?: string): void;
}

/**
 * `+` für ein neues Terminal mit der Standard-Shell und daneben der Pfeil „Shell oder Ordner wählen“, als geteilter
 * Knopf (`.newtab`): rechts neben der Tab-Leiste bzw. oben in der Seitenleiste (Ticket 77). Das Menü des Pfeils hält
 * `useTabMenus`.
 */
export function NewTabButtons({ computer, disabled, menuOpen, onToggleMenu, onTip }: NewTabButtonsProps) {
  const hide = () => onTip(null);
  return (
    <div className="newtab">
      <button
        className="icon-btn"
        aria-label="Neues Terminal"
        disabled={disabled}
        onClick={() => computer.send({ type: 'createTab' })}
        onMouseEnter={(e) => onTip(e.currentTarget, 'Neues Terminal (Ctrl+Shift+T)')}
        onMouseLeave={hide}
        onMouseDown={hide}
      >
        <PlusIcon />
      </button>
      {/* Pfeil-Menü: eine Shell oder einen Ordner für das neue Terminal wählen. */}
      <button
        className={menuOpen ? 'icon-btn chevron open' : 'icon-btn chevron'}
        aria-label="Shell oder Ordner wählen"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        disabled={disabled}
        // Per Tastatur ausgelöst (Enter, Leertaste) ist `detail` 0: dann gleich den ersten Eintrag hervorheben.
        onClick={(e) => onToggleMenu(e.currentTarget, e.detail === 0)}
        onMouseEnter={(e) => !menuOpen && onTip(e.currentTarget, 'Shell oder Ordner wählen')}
        onMouseLeave={hide}
        onMouseDown={hide}
      >
        <ChevronIcon />
      </button>
    </div>
  );
}
