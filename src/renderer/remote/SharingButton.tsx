import { useRef, useState } from 'react';
import type { MachinesView } from '../../shared/remoteMachines';
import { ShareIcon } from '../icons';
import { Menu, type MenuEntry } from '../popup/Menu';

/** Was das Symbol der Freigabe zeigt: die verbundenen Rechner. `null` heisst Freigabe aus, dann gibt es kein Symbol. */
export interface SharingIndicator {
  /** Namen der verbundenen Rechner. */
  connected: string[];
}

/** Aus der Ansicht der Rechner: das Symbol nur bei eingeschalteter Freigabe. */
export function sharingIndicator(machines: MachinesView | null | undefined): SharingIndicator | null {
  if (!machines?.sharing) return null;
  return { connected: machines.guests.filter((g) => g.connected).map((g) => g.name) };
}

/** Tooltip des Symbols. */
export function sharingTooltip(sharing: SharingIndicator): string {
  const n = sharing.connected.length;
  if (n === 0) return 'Freigegeben, kein Rechner verbunden';
  return n === 1 ? `Freigegeben, ${sharing.connected[0]} ist verbunden` : `Freigegeben, ${n} Rechner verbunden`;
}

/** Das Menü des Symbols: die verbundenen Rechner, „Freigabe ausschalten“, „Einstellungen …“. */
export function sharingMenuEntries(sharing: SharingIndicator, actions: { turnOff(): void; openSettings(): void }): MenuEntry[] {
  const names: MenuEntry[] =
    sharing.connected.length === 0
      ? [{ kind: 'header', label: 'Kein Rechner verbunden' }]
      : [{ kind: 'header', label: 'Verbunden' }, ...sharing.connected.map((name): MenuEntry => ({ kind: 'header', label: name }))];
  return [
    ...names,
    { kind: 'separator' },
    { kind: 'item', label: 'Freigabe ausschalten', run: actions.turnOff },
    { kind: 'item', label: 'Einstellungen …', run: actions.openSettings },
  ];
}

interface SharingButtonProps {
  sharing: SharingIndicator;
  /** Schaltet die Freigabe aus (sofort, ohne Rückfrage; Gäste werden getrennt). */
  onTurnOff(): void;
  /** Öffnet die Einstellungen beim Bereich „Fernsteuerung“. */
  onOpenSettings(): void;
  /** Maus über dem Knopf (Element) bzw. nicht mehr (`null`), für den Tooltip. */
  onHover(el: HTMLElement | null): void;
  /** Nach dem Schliessen des Menüs, etwa um den Fokus ins Terminal zu geben. */
  onMenuClosed?(): void;
}

/**
 * Symbol der Freigabe rechts in der Titelleiste neben dem Wachhalten (Ticket 64): nur bei eingeschalteter Freigabe,
 * hervorgehoben, solange ein Rechner verbunden ist. Gehört immer zum eigenen Rechner.
 */
export function SharingButton({ sharing, onTurnOff, onOpenSettings, onHover, onMenuClosed }: SharingButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<{ viaKeyboard: boolean } | null>(null);
  const connected = sharing.connected.length > 0;
  const close = () => {
    setMenu(null);
    onMenuClosed?.();
  };
  return (
    <>
      <button
        ref={ref}
        className={['icon-btn', 'share-btn', connected && 'on', menu && 'open'].filter(Boolean).join(' ')}
        aria-label="Freigabe"
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        data-connected={connected || undefined}
        // Per Tastatur ausgelöst (Enter, Leertaste) ist `detail` 0: dann gleich den ersten Eintrag hervorheben.
        onClick={(e) => {
          onHover(null);
          if (menu) close();
          else setMenu({ viaKeyboard: e.detail === 0 });
        }}
        onMouseEnter={(e) => !menu && onHover(e.currentTarget)}
        onMouseLeave={() => onHover(null)}
        onMouseDown={() => onHover(null)}
      >
        <ShareIcon />
      </button>
      {menu && ref.current && (
        <Menu
          label="Freigabe"
          entries={sharingMenuEntries(sharing, { turnOff: onTurnOff, openSettings: onOpenSettings })}
          anchor={ref.current}
          highlightFirst={menu.viaKeyboard}
          onClose={close}
        />
      )}
    </>
  );
}
