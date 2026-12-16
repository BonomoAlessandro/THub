import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import type { WorkspaceCommand } from '../../../shared/types';
import {
  autoScrollStep,
  currentDragged,
  inBox,
  sideCommand,
  sideMark,
  SideAimTracker,
  startsDrag,
  type Point,
  type SideDragged,
  type SideDrop,
  type SideRow,
} from './sideDrag';

/** Was die Seitenleiste vom Ziehen anzeigt. */
export interface SideDragState {
  /** Was gezogen wird (Kennung des Tabs bzw. der Gruppe); es steht blass an seinem Platz. `null`, solange keines. */
  draggingId: string | null;
  /** Die waagrechte Einfügemarke: px ab dem Anfang des Inhalts der Liste, eingerückt in einer Gruppe; sonst `null`. */
  mark: { top: number; inGroup: boolean } | null;
  /** Die Gruppe, ans Ende derer der Tab beim Loslassen käme; ihre Kopfzeile ist hervorgehoben. */
  intoGroupId: string | null;
  /** Der einzelne Tab, mit dem der gezogene nach dem Verweilen eine Gruppe bildete; er ist hervorgehoben. */
  intoTabId: string | null;
}

const IDLE: SideDragState = { draggingId: null, mark: null, intoGroupId: null, intoTabId: null };

/** Was nach dem Loslassen geschieht: der Befehl an den Kern, und dass das Ziehen beginnt (etwa den Tooltip schliessen). */
export interface SideDragHandlers {
  onCommand(command: WorkspaceCommand): void;
  onStart(): void;
}

/**
 * Ziehen in der Seitenleiste (Ticket 77), gebaut wie früher das Ziehen in der Tab-Leiste: ab 4 px Bewegung mit
 * gedrückter linker Taste folgt ein Abbild der Maus, die Zeile steht blass da, und eine waagrechte Marke zeigt die Einfügestelle; über
 * einer Kopfzeile bzw. nach dem Verweilen über einem einzelnen Tab ist das Ziel hervorgehoben. Am oberen und unteren Rand
 * der Liste scrollt sie von selbst. Abgelegt wird nur über der Liste und nur auf das angezeigte Ziel (`SideAimTracker`);
 * anderswo, mit Escape oder bei Fokusverlust bricht es ab. Was wohin fällt, rechnet `sideDrag.ts`.
 * @param listRef die Liste der Seitenleiste; ihre Zeilen tragen `data-row`
 */
export function useSideDrag(
  listRef: RefObject<HTMLDivElement | null>,
  handlers: SideDragHandlers,
): { state: SideDragState; startDrag(e: ReactPointerEvent<HTMLElement>, dragged: SideDragged): void } {
  const [state, setState] = useState<SideDragState>(IDLE);
  const cancelRef = useRef<(() => void) | null>(null);
  const callbacks = useRef(handlers);
  callbacks.current = handlers;

  useEffect(() => () => cancelRef.current?.(), []);

  const startDrag = useCallback(
    (e: ReactPointerEvent<HTMLElement>, dragged: SideDragged) => {
      const list = listRef.current;
      // Nur mit der linken Taste, nicht auf einem Knopf (×, Pfeil einer Gruppe) oder im Eingabefeld beim Umbenennen.
      if (!list || e.button !== 0 || !e.isPrimary || (e.target as Element).closest('button, input')) return;
      cancelRef.current?.();

      const el = e.currentTarget;
      const { pointerId } = e;
      const start: Point = { x: e.clientX, y: e.clientY };
      const draggedId = dragged.kind === 'group' ? dragged.groupId : dragged.tabId;
      let pointer = start;
      let dragging = false;
      let ghost: HTMLElement | null = null;
      let grab: Point = { x: 0, y: 0 };
      let frame = 0;
      const tracker = new SideAimTracker();
      let dwellTimer = 0;

      // Ob die Maus über der Liste steht und wohin der Eintrag dort fiele; beim Loslassen das zuletzt angezeigte Ziel.
      const aim = (release = false): { drop: SideDrop; rows: SideRow[] } | null => {
        window.clearTimeout(dwellTimer);
        if (!inBox(pointer, list.getBoundingClientRect())) {
          tracker.clear();
          return null;
        }
        const rows = readRows(list);
        if (release) return { drop: tracker.release(pointer.y, rows, dragged), rows };
        const result = tracker.update(pointer.y, rows, dragged, performance.now());
        if (result.wait !== null) dwellTimer = window.setTimeout(update, result.wait);
        return { drop: result.drop, rows };
      };

      const show = (next: Omit<SideDragState, 'draggingId'>) =>
        setState((prev) => {
          if (
            prev.intoGroupId === next.intoGroupId &&
            prev.intoTabId === next.intoTabId &&
            prev.mark?.top === next.mark?.top &&
            prev.mark?.inGroup === next.mark?.inGroup
          ) {
            return prev;
          }
          return { ...prev, ...next };
        });

      // Marke bzw. Ziel nachführen: nach jeder Bewegung, jedem Scrollen der Liste und wenn das Verweilen gilt.
      const update = () => {
        const target = aim();
        const drop = target?.drop ?? { kind: 'none' };
        // Über einem Ziel scheint das Abbild durch, sonst verdeckte es die Hervorhebung (Ticket 76).
        ghost?.classList.toggle('over-target', drop.kind === 'group' || drop.kind === 'tab');
        const mark = target ? sideMark(drop, target.rows) : null;
        const box = list.getBoundingClientRect();
        show({
          mark: mark && {
            top: Math.max(0, Math.min(mark.y - 1 - box.top - list.clientTop + list.scrollTop, list.scrollHeight - 2)),
            inGroup: mark.inGroup,
          },
          intoGroupId: drop.kind === 'group' ? drop.groupId : null,
          intoTabId: drop.kind === 'tab' ? drop.tabId : null,
        });
      };

      // Am Rand der Liste von selbst weiterscrollen, solange die Maus dort steht und es weitergeht.
      const scrollFrame = () => {
        frame = 0;
        const box = list.getBoundingClientRect();
        if (!inBox(pointer, box)) return;
        const step = autoScrollStep(pointer.y, { left: box.top, right: box.bottom });
        const before = list.scrollTop;
        if (step !== 0) list.scrollTop += step;
        if (list.scrollTop !== before) frame = requestAnimationFrame(scrollFrame);
      };

      const startDragging = () => {
        dragging = true;
        try {
          el.setPointerCapture(pointerId);
        } catch {
          // Die Taste ist schon losgelassen; das pointerup kommt gleich.
        }
        const rect = el.getBoundingClientRect();
        grab = { x: start.x - rect.left, y: start.y - rect.top };
        ghost = createGhost(el, rect);
        // Auf Symbolbreite zeigt auch das Abbild nur Symbol und Farbe.
        if (el.closest('.sidebar.collapsed')) ghost.classList.add('icon-only');
        setState({ ...IDLE, draggingId: draggedId });
        callbacks.current.onStart();
      };

      const onPointerMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        pointer = { x: ev.clientX, y: ev.clientY };
        if (!dragging) {
          if (!startsDrag(start, pointer)) return;
          startDragging();
        }
        if (ghost) ghost.style.transform = `translate(${pointer.x - grab.x}px, ${pointer.y - grab.y}px)`;
        update();
        if (!frame) frame = requestAnimationFrame(scrollFrame);
      };
      const onPointerUp = (ev: PointerEvent) => {
        if (ev.pointerId === pointerId) finish(true);
      };
      const onPointerCancel = (ev: PointerEvent) => {
        if (ev.pointerId === pointerId) finish(false);
      };
      const onLostCapture = () => finish(false);
      // Escape bricht ab und geht nicht ans Terminal.
      const onKeyDown = (ev: KeyboardEvent) => {
        if (!dragging || ev.key !== 'Escape') return;
        ev.preventDefault();
        ev.stopPropagation();
        finish(false);
      };
      const onBlur = () => finish(false);
      const onScroll = () => {
        if (dragging) update();
      };

      const finish = (drop: boolean) => {
        window.removeEventListener('pointermove', onPointerMove, true);
        window.removeEventListener('pointerup', onPointerUp, true);
        window.removeEventListener('pointercancel', onPointerCancel, true);
        window.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('blur', onBlur);
        list.removeEventListener('scroll', onScroll);
        el.removeEventListener('lostpointercapture', onLostCapture);
        cancelAnimationFrame(frame);
        ghost?.remove();
        if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId);
        cancelRef.current = null;
        const target = dragging && drop ? aim(true) : null;
        window.clearTimeout(dwellTimer);
        if (!dragging) return;
        setState(IDLE);
        swallowNextClick();
        if (!target) return;
        // Mit der Lage beim Loslassen: Inzwischen kann ein Tab dazugekommen oder verschwunden sein.
        const now = currentDragged(dragged, target.rows);
        const command = now ? sideCommand(now, target.drop) : null;
        if (command) callbacks.current.onCommand(command);
      };

      window.addEventListener('pointermove', onPointerMove, true);
      window.addEventListener('pointerup', onPointerUp, true);
      window.addEventListener('pointercancel', onPointerCancel, true);
      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('blur', onBlur);
      list.addEventListener('scroll', onScroll);
      el.addEventListener('lostpointercapture', onLostCapture);
      cancelRef.current = () => finish(false);
    },
    [listRef],
  );

  return { state, startDrag };
}

/** Die Zeilen der Liste, wie das Ziehen sie sieht, aus ihren `data-`Angaben und ihrer Lage im Fenster. */
function readRows(list: HTMLElement): SideRow[] {
  const rows: SideRow[] = [];
  for (const el of list.querySelectorAll<HTMLElement>('[data-row]')) {
    const { top, bottom } = el.getBoundingClientRect();
    const d = el.dataset;
    const entry = Number(d.entry);
    if (d.row === 'tab' && d.tabId) {
      rows.push({ kind: 'tab', tabId: d.tabId, entry, special: d.special !== undefined, top, bottom });
    } else if (d.row === 'head' && d.groupId) {
      rows.push({ kind: 'head', groupId: d.groupId, entry, open: d.open !== undefined, top, bottom });
    } else if (d.row === 'member' && d.tabId && d.groupId) {
      rows.push({
        kind: 'member',
        tabId: d.tabId,
        groupId: d.groupId,
        entry,
        index: Number(d.index),
        last: d.last !== undefined,
        top,
        bottom,
      });
    }
  }
  return rows;
}

/**
 * Ein Abbild der Zeile, das beim Ziehen der Maus folgt, wie das Ziehbild im Prototyp: eine Kopie ohne Kennungen und
 * Rollen, für Bildschirmleser stumm, fest positioniert über allem (`.tab-ghost.side-ghost` in sidebar.css; die Regel
 * gewinnt gegen die Klassen der Zeile, die die Kopie mitbringt).
 */
function createGhost(el: HTMLElement, rect: DOMRect): HTMLElement {
  const ghost = el.cloneNode(true) as HTMLElement;
  for (const attr of ['id', 'data-tab-id', 'data-group-id', 'role', 'aria-selected']) ghost.removeAttribute(attr);
  ghost.classList.remove('dragging');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  ghost.classList.add('tab-ghost', 'side-ghost');
  ghost.style.width = `${rect.width}px`;
  ghost.style.transform = `translate(${rect.left}px, ${rect.top}px)`;
  document.body.appendChild(ghost);
  return ghost;
}

/**
 * Der Klick, den der Browser nach dem Loslassen noch schickt, gehört zum Ziehen: Er zeigt den Tab nicht an und klappt
 * keine Gruppe. Er kommt gleich nach dem pointerup, noch vor dem nächsten Zeitgeber.
 */
function swallowNextClick(): void {
  const swallow = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
}
