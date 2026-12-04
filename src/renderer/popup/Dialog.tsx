import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { usePopupOpen } from './popups';

/** Was sich in einem Dialog mit Tab erreichen lässt. */
const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])';

/**
 * Die offenen Dialoge, der zuletzt geöffnete hinten (Ticket 53: eine Rückfrage über den Einstellungen). Escape und Tab
 * gehören nur dem obersten; sonst schlösse Escape beide.
 */
const openDialogs: object[] = [];

/**
 * Ein Feld, das Escape selbst behandelt (etwa „verwerfen“ beim Umbenennen eines Kontos, Ticket 53), trägt dieses
 * Merkmal; Escape darin schliesst den Dialog nicht.
 */
export const OWN_ESCAPE = 'data-own-escape';

interface DialogProps {
  title: string;
  /** Eine eigene Form für einen bestimmten Dialog, etwa `settings` für die Einstellungen mit Seitenleiste (Ticket 56). */
  className?: string;
  children: ReactNode;
  /**
   * Knöpfe in der Fusszeile. Den Fokus beim Öffnen bekommt das erste Element mit `data-autofocus`, auch im Inhalt, sonst
   * der letzte Knopf.
   */
  actions: ReactNode;
  /** Escape, Klick auf den abgedunkelten Hintergrund oder ein Knopf schliesst den Dialog. */
  onClose(): void;
}

/**
 * Dialog wie im Prototyp: deckende Karte über abgedunkeltem Fenster, Titel, Inhalt, Knöpfe unten rechts.
 * Escape schliesst ihn; Tab bleibt im Dialog. Den Fokus gibt danach `onClose` zurück.
 */
export function Dialog({ title, className, children, actions, onClose }: DialogProps) {
  usePopupOpen();
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    const el = ref.current;
    const target =
      el?.querySelector<HTMLElement>('[data-autofocus]') ?? el?.querySelector<HTMLElement>('.dlg-actions button:last-child');
    target?.focus();
  }, []);

  // In der Capture-Phase, vor den Tastenkürzeln der App und vor xterm.js. Nur der oberste Dialog reagiert.
  useEffect(() => {
    const token = {};
    openDialogs.push(token);
    const onKeyDown = (e: KeyboardEvent) => {
      if (openDialogs.at(-1) !== token) return;
      const active = document.activeElement;
      if (e.key === 'Escape' && active instanceof Element && active.closest(`[${OWN_ESCAPE}]`)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
      } else if (e.key === 'Tab' && ref.current) {
        keepFocusInside(e, ref.current);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      openDialogs.splice(openDialogs.indexOf(token), 1);
    };
  }, []);

  return createPortal(
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        closeRef.current();
      }}
    >
      <div
        ref={ref}
        className={className ? `dialog ${className}` : 'dialog'}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="dlg-head" id={titleId}>
          {title}
        </div>
        <div className="dlg-body">{children}</div>
        <div className="dlg-actions">{actions}</div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Tab und Shift+Tab laufen im Dialog im Kreis, statt ins Terminal dahinter zu springen. Es zählt nur, was Tab wirklich
 * erreicht: sichtbar und nicht mit `tabIndex` -1, etwa nicht die übrigen Reiter und die verborgenen Bereiche der
 * Einstellungen (Ticket 56).
 */
function keepFocusInside(e: KeyboardEvent, dialog: HTMLElement): void {
  const focusable = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => el.tabIndex >= 0 && el.getClientRects().length > 0,
  );
  if (focusable.length === 0) {
    e.preventDefault();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;
  const inside = active instanceof Node && dialog.contains(active);
  if (!inside || (e.shiftKey && active === first) || (!e.shiftKey && active === last)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  }
}
