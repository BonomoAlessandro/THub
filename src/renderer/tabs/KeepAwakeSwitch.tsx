import { useRef, useState } from 'react';
import type { KeepAwakeMode, KeepAwakeState } from '../../shared/types';
import { setKeepAwake } from '../commands';
import { ChevronIcon } from '../icons';
import { Menu } from '../popup/Menu';
import { keepAwakeMenuEntries, KeepAwakeModeIcon, keepAwakeTooltip } from './keepAwakeMenu';

interface KeepAwakeSwitchProps {
  /** Rechner wach halten an/aus und die gewählte Stufe (Ticket 28), immer die des eigenen Rechners. */
  keepAwake: boolean;
  keepAwakeMode: KeepAwakeMode;
  /** Ticket 70: Wachhalten durch die Freigabe und Aussetzen durch einen Gast, für den Tooltip. */
  keepAwakeState?: KeepAwakeState;
  /** Maus über einem Teil (Element und Text des Tooltips) bzw. nicht mehr (`null`); den Tooltip zeigt der Aufrufer. */
  onHover(el: HTMLElement | null, text?: string): void;
  /** Nach dem Schliessen des Pfeil-Menüs, etwa um den Fokus ins Terminal zu geben. */
  onMenuClosed(): void;
  /**
   * Ticket 77 (Versuch): auf Symbolbreite nur Symbol und kleiner Schalter, ohne Pfeil. Ein Klick schaltet wie sonst; die
   * Stufe wählt dann ein Rechtsklick (dasselbe Menü) oder die Befehlspalette.
   */
  compact?: boolean;
}

/**
 * Schalter „Rechner wach halten“ mit Pfeil-Menü (Ticket 28): Symbol der Stufe und kleiner Schalter sind eine
 * Schaltfläche, der Pfeil wählt die Stufe. Seit Ticket 77 ein eigener Teil, damit die Titelleiste der Tab-Leiste und der
 * Fuss der Seitenleiste denselben Schalter zeigen. Das Menü geht unter dem Pfeil auf, am unteren Fensterrand darüber.
 */
export function KeepAwakeSwitch({
  keepAwake,
  keepAwakeMode,
  keepAwakeState,
  onHover,
  onMenuClosed,
  compact = false,
}: KeepAwakeSwitchProps) {
  const switchRef = useRef<HTMLButtonElement>(null);
  const chevronRef = useRef<HTMLButtonElement>(null);
  /** Das offene Pfeil-Menü, und ob es per Tastatur geöffnet wurde. */
  const [menu, setMenu] = useState<{ viaKeyboard: boolean } | null>(null);

  // Ein zweiter Klick auf den Pfeil schliesst das Menü wieder.
  const toggleMenu = (viaKeyboard: boolean) => {
    onHover(null);
    if (menu) closeMenu();
    else setMenu({ viaKeyboard });
  };
  const closeMenu = () => {
    setMenu(null);
    onMenuClosed();
  };

  const anchor = compact ? switchRef.current : chevronRef.current;
  return (
    <div className={compact ? 'keepawake compact' : 'keepawake'}>
      <button
        ref={switchRef}
        className={keepAwake ? 'icon-btn ka-switch on' : 'icon-btn ka-switch'}
        role="switch"
        aria-checked={keepAwake}
        aria-label="Rechner wach halten"
        onClick={() => {
          onHover(null);
          setKeepAwake(!keepAwake);
        }}
        onContextMenu={
          compact
            ? (e) => {
                e.preventDefault();
                toggleMenu(false);
              }
            : undefined
        }
        // Auf Symbolbreite hängt das Menü am Schalter selbst; solange es offen ist, bleibt dort der Tooltip weg.
        onMouseEnter={(e) =>
          !(compact && menu) && onHover(e.currentTarget, keepAwakeTooltip(keepAwake, keepAwakeMode, keepAwakeState))
        }
        onMouseLeave={() => onHover(null)}
        onMouseDown={() => onHover(null)}
      >
        <KeepAwakeModeIcon mode={keepAwakeMode} />
        <span className="ka-track" aria-hidden="true" />
      </button>
      {!compact && (
        <button
          ref={chevronRef}
          className={menu ? 'icon-btn chevron open' : 'icon-btn chevron'}
          aria-label="Stufe wählen"
          aria-haspopup="menu"
          aria-expanded={menu !== null}
          // Per Tastatur ausgelöst (Enter, Leertaste) ist `detail` 0: dann gleich den ersten Eintrag hervorheben.
          onClick={(e) => toggleMenu(e.detail === 0)}
          onMouseEnter={(e) => !menu && onHover(e.currentTarget, 'Stufe wählen')}
          onMouseLeave={() => onHover(null)}
          onMouseDown={() => onHover(null)}
        >
          <ChevronIcon />
        </button>
      )}
      {menu && anchor && (
        <Menu
          label="Stufe wählen"
          entries={keepAwakeMenuEntries(keepAwakeMode)}
          anchor={anchor}
          highlightFirst={menu.viaKeyboard}
          onClose={closeMenu}
        />
      )}
    </div>
  );
}
