import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CheckIcon } from '../icons';
import { menuKey } from './menuKeys';
import { useMenuOpenMark } from './menuOpenMark';
import { usePopupOpen } from './popups';

/** Ein Eintrag im Menü: Überschrift eines Abschnitts, Trennlinie, gedämpfter oder wählbarer Eintrag. */
export type MenuEntry =
  | { kind: 'header'; label: string }
  | { kind: 'separator' }
  /**
   * Ein Eintrag, der sich gerade nicht wählen lässt, gedämpft, etwa ein nicht erreichbarer Rechner mit seinem Grund
   * (Ticket 65). Maus und Tastatur übergehen ihn.
   */
  | { kind: 'muted'; label: string; icon?: ReactNode }
  | {
      kind: 'item';
      label: string;
      /** Zweite, kleinere Zeile, z.B. der volle Pfad eines Ordners. */
      sub?: string;
      icon?: ReactNode;
      /** Kleines Etikett rechts, z.B. „Standard“ bei der Standard-Shell. */
      badge?: string;
      /** Tastenkürzel rechts, z.B. „F2“. */
      kbd?: string;
      /**
       * Eintrag einer Auswahl (z.B. die Stufe beim Wachhalten): `true` zeigt rechts ein Häkchen. Ohne Angabe ist es ein
       * gewöhnlicher Eintrag.
       */
      checked?: boolean;
      /**
       * Der Eintrag öffnet ein weiteres Menü an derselben Stelle (Ticket 75: „Farbe des Projekts“); rechts steht ein
       * Pfeil. Untermenüs, die neben dem Menü aufgehen, kennt das Menü nicht.
       */
      submenu?: boolean;
      /** Eine kleine farbige Marke am linken Rand des Eintrags, als CSS-Farbe (Ticket 75: Projekt eines Tabs). */
      mark?: string;
      run(): void;
      /**
       * Rechtsklick auf den Eintrag, etwa auf einen Tab in der Liste einer Gruppe (Ticket 36): Das Menü schliesst sich,
       * dann läuft dies mit der Stelle des Klicks. Ohne Angabe tut ein Rechtsklick nichts.
       */
      context?(at: MenuPoint): void;
      /**
       * Ticket 76, nur in der Liste einer Gruppe: Der Eintrag lässt sich ziehen, wenn das Menü `drag` hat; dies ist seine
       * Kennung (die des Tabs). Ein Klick ohne Bewegung und der Rechtsklick bleiben, wie sie sind.
       */
      dragId?: string;
    };

type MenuItem = Extract<MenuEntry, { kind: 'item' }>;

/** Ein Punkt im Fenster, an dem ein Menü aufgeht, etwa die Stelle eines Rechtsklicks. */
export interface MenuPoint {
  x: number;
  y: number;
}

/**
 * Ziehen in einem Menü (Ticket 76): nur die Liste einer Gruppe hat es, alle anderen Menüs nicht. Das Ziehen selbst
 * (Schwelle, Abbild, Ziel, Ablegen) regelt der Aufrufer; das Menü reicht den Druck auf einen Eintrag mit `dragId` weiter
 * und zeigt, was gerade gezogen wird.
 */
export interface MenuDrag {
  /** Druck auf einen Eintrag mit `dragId`; daraus kann ein Ziehen werden. `menu` ist das Element des Menüs. */
  onPointerDown(e: PointerEvent<HTMLElement>, dragId: string, menu: HTMLElement): void;
  /**
   * Der Eintrag, der gerade gezogen wird; er steht blass da. `null`, solange nicht gezogen wird. Während des Ziehens
   * ruhen die Tasten des Menüs, damit Escape nur das Ziehen abbricht.
   */
  draggingId: string | null;
  /** Wo die waagrechte Einfügemarke beginnt, in px ab dem Anfang des Inhalts; `null` ohne Marke. */
  markTop: number | null;
}

/** Abstand des Menüs zum Fensterrand und zum Element darüber. */
const MARGIN = 6;
const GAP = 4;

interface MenuProps {
  /** Name des Menüs für Screenreader. */
  label: string;
  entries: MenuEntry[];
  /**
   * Wo das Menü aufgeht: unter einem Element, oder mit der linken oberen Ecke an einem Punkt (Rechtsklick). Ein Klick auf
   * das Element schliesst das Menü nicht; das regelt das Element selbst.
   */
  anchor: HTMLElement | MenuPoint;
  /** Den ersten Eintrag gleich hervorheben, etwa wenn das Menü per Tastatur geöffnet wurde. */
  highlightFirst?: boolean;
  /**
   * Das Menü schliesst sich (Escape, Klick daneben, auch auf die freie Fläche der Titelleiste, Fenster verliert den
   * Fokus, Grössenänderung, Eintrag gewählt).
   */
  onClose(): void;
  /** Ticket 76: Einträge mit `dragId` lassen sich ziehen (nur die Liste einer Gruppe). */
  drag?: MenuDrag;
}

/**
 * Menü wie im Prototyp, unter einem Element oder an einem Punkt. Bedienung mit der Maus oder mit Pfeiltasten, Enter und
 * Escape.
 * Das Menü hält den Fokus, solange es offen ist; danach gibt `onClose` ihn zurück. Ein gewählter Eintrag
 * läuft erst, nachdem sich das Menü geschlossen hat.
 * Solange es offen ist, ist die Titelleiste keine Zieh-Fläche (Ticket 39, `menuOpenMark.ts`): Auch ein Klick auf ihre
 * freie Fläche erreicht die Seite und schliesst das Menü.
 */
export function Menu({ label, entries, anchor, highlightFirst = false, onClose, drag }: MenuProps) {
  usePopupOpen();
  useMenuOpenMark();
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const items = entries.filter((e): e is MenuItem => e.kind === 'item');
  const [highlighted, setHighlighted] = useState(highlightFirst && items.length > 0 ? 0 : -1);

  // Für die Handler am Fenster: immer der zuletzt angezeigte Stand.
  const dragging = drag !== undefined && drag.draggingId !== null;
  const current = useRef({ highlighted, items, onClose, dragging });
  current.current = { highlighted, items, onClose, dragging };

  const choose = (item: MenuItem) => {
    current.current.onClose();
    item.run();
  };

  // Unter dem Element bzw. am Punkt aufgehen, im Fenster gehalten; dann den Fokus übernehmen, damit Tasten nicht ins
  // Terminal gehen.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const corner = preferredCorner(anchor);
    // Reicht der Platz unter dem Element nicht, geht es darüber auf (Ticket 47, für „Später ▾“, als die Erinnerungen
    // noch unten rechts standen); sonst läge es auf dem Element. Seit Ticket 73 stehen sie oben rechts, und es geht
    // unter dem Knopf auf.
    if (anchor instanceof HTMLElement && corner.y + el.offsetHeight + MARGIN > window.innerHeight) {
      const above = anchor.getBoundingClientRect().top - GAP - el.offsetHeight;
      if (above >= MARGIN) corner.y = above;
    }
    const top = clamp(corner.y, MARGIN, window.innerHeight - el.offsetHeight - MARGIN);
    el.style.left = `${clamp(corner.x, MARGIN, rightLimit(top) - el.offsetWidth)}px`;
    el.style.top = `${top}px`;
    el.focus({ preventScroll: true });
  }, [anchor]);

  // Tasten in der Capture-Phase, vor xterm.js; Klick daneben, Fokusverlust und Grössenänderung schliessen. Ein Klick auf
  // die freie Fläche der Titelleiste kommt als mousedown an, weil sie bei offenem Menü keine Zieh-Fläche ist.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Während ein Eintrag gezogen wird (Ticket 76), gehört Escape dem Ziehen.
      if (current.current.dragging) return;
      const { highlighted: h, items: list } = current.current;
      const action = menuKey(e.key, h, list.length);
      if (!action) return;
      e.preventDefault();
      e.stopPropagation();
      if (action.type === 'highlight') setHighlighted(action.index);
      else if (action.type === 'choose') choose(list[action.index]);
      else current.current.onClose();
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const onAnchor = anchor instanceof HTMLElement && anchor.contains(target);
      if (!ref.current?.contains(target) && !onAnchor) current.current.onClose();
    };
    const close = () => current.current.onClose();
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
    };
    // `choose` liest nur aus `current` und braucht deshalb keine Abhängigkeit.
  }, [anchor]);

  const itemId = (index: number) => `${id}-${index}`;
  let index = -1;

  return createPortal(
    <div
      ref={ref}
      className="menu"
      role="menu"
      aria-label={label}
      tabIndex={-1}
      aria-activedescendant={highlighted >= 0 ? itemId(highlighted) : undefined}
      // Klicks ins Menü lassen den Fokus beim Menü.
      onMouseDown={(e) => e.preventDefault()}
      // Nie das Kontextmenü von Chromium; Einträge mit eigenem Rechtsklick regeln ihn selbst.
      onContextMenu={(e) => e.preventDefault()}
    >
      {entries.map((entry, i) => {
        if (entry.kind === 'header') {
          return (
            <div key={i} className="menu-h" role="presentation">
              {entry.label}
            </div>
          );
        }
        if (entry.kind === 'separator') return <div key={i} className="menu-sep" role="separator" />;
        if (entry.kind === 'muted') {
          return (
            <div key={i} className="mi muted" role="menuitem" aria-disabled="true">
              <span className="mi-ic">{entry.icon}</span>
              <span className="mi-label">{entry.label}</span>
            </div>
          );
        }
        const own = ++index;
        const dragId = drag ? entry.dragId : undefined;
        const dragged = dragId !== undefined && dragId === drag?.draggingId;
        const className = ['mi', own === highlighted && 'focus', dragged && 'dragging'].filter(Boolean).join(' ');
        return (
          <button
            key={i}
            id={itemId(own)}
            type="button"
            role={entry.checked === undefined ? 'menuitem' : 'menuitemradio'}
            aria-checked={entry.checked}
            aria-haspopup={entry.submenu ? 'menu' : undefined}
            tabIndex={-1}
            className={className}
            data-drag-id={dragId}
            onPointerDown={
              drag && dragId !== undefined
                ? (e) => {
                    if (ref.current) drag.onPointerDown(e, dragId, ref.current);
                  }
                : undefined
            }
            onMouseMove={() => setHighlighted(own)}
            onClick={() => choose(entry)}
            onContextMenu={(e) => {
              e.preventDefault();
              if (!entry.context) return;
              current.current.onClose();
              entry.context({ x: e.clientX, y: e.clientY });
            }}
          >
            {entry.mark && <span className="mi-mark" style={{ background: entry.mark }} aria-hidden="true" />}
            <span className="mi-ic">{entry.icon}</span>
            <span className="mi-label">
              {entry.label}
              {entry.sub && <small>{entry.sub}</small>}
            </span>
            {entry.badge && <span className="mi-badge">{entry.badge}</span>}
            {entry.kbd && <span className="mi-kbd">{entry.kbd}</span>}
            {entry.submenu && (
              <span className="mi-sub" aria-hidden="true">
                ›
              </span>
            )}
            {entry.checked !== undefined && <span className="mi-check">{entry.checked && <CheckIcon />}</span>}
          </button>
        );
      })}
      {/* Ticket 76: Hier landet der gezogene Tab in der Liste. */}
      {drag?.markTop != null && <div className="menu-drop-mark" style={{ top: drag.markTop }} />}
    </div>,
    document.body,
  );
}

/** Wo die linke obere Ecke des Menüs hin möchte: unter dem Element bzw. am Punkt. */
function preferredCorner(anchor: HTMLElement | MenuPoint): MenuPoint {
  if (!(anchor instanceof HTMLElement)) return anchor;
  const r = anchor.getBoundingClientRect();
  return { x: r.left, y: r.bottom + GAP };
}

/** Die nativen Fensterknöpfe als Overlay über der Seite (Window Controls Overlay), soweit hier gebraucht. */
interface ControlsOverlay {
  visible: boolean;
  /** Die Titelleiste links der Fensterknöpfe. */
  getTitlebarAreaRect(): DOMRect;
}

/**
 * Wie weit rechts das Menü reichen darf. Beginnt es noch in der Höhe der Titelleiste, endet es links der
 * nativen Fensterknöpfe; die lägen sonst über seiner oberen Kante.
 */
function rightLimit(top: number): number {
  const limit = window.innerWidth - MARGIN;
  const overlay = (navigator as Navigator & { windowControlsOverlay?: ControlsOverlay }).windowControlsOverlay;
  if (!overlay?.visible) return limit;
  const area = overlay.getTitlebarAreaRect();
  return top < area.bottom ? Math.min(limit, area.right - MARGIN) : limit;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}
