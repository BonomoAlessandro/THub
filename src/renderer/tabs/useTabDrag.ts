import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import {
  autoScrollStep,
  BarAimTracker,
  dropTarget,
  entryTargets,
  inBox,
  leaveIndex,
  listSlot,
  markLeft,
  markTop,
  overStrip,
  startsDrag,
  type Dragged,
  type DropPoint,
  type EntryInfo,
  type Point,
} from './tabDrag';

/** Ein Eintrag der Leiste, der gezogen wird: ein einzelner Tab oder eine Gruppe (Ticket 36). */
export interface DragEntry {
  kind: 'tab' | 'group';
  /** Kennung des Tabs bzw. der Gruppe. */
  id: string;
  /** Ein Tab, der in keine Gruppe kommt (der Aufgaben-Tab, Ticket 44): Er wird nur umsortiert. */
  solo?: boolean;
}

/** Ein Tab, der aus der Liste seiner Gruppe gezogen wird (Ticket 76). */
export interface ListDragItem {
  tabId: string;
  groupId: string;
  /** Die Liste der Gruppe; ihre Einträge mit `data-drag-id` sind die Tabs der Gruppe in ihrer Reihenfolge. */
  list: HTMLElement;
}

/** Was Tab-Leiste und Liste einer Gruppe vom Ziehen anzeigen. */
export interface TabDragState {
  /** Der gezogene Eintrag der Leiste (Tab oder Gruppe), solange gezogen wird; er steht blass an seinem Platz. */
  draggingId: string | null;
  /** Wo die Einfügemarke beginnt, in px ab dem Anfang des Inhalts der Leiste; `null` ausserhalb der Leiste. */
  markLeft: number | null;
  /** Die Gruppe, in die der gezogene Tab beim Loslassen käme (Ticket 36); sie ist als Ziel hervorgehoben. */
  intoGroupId: string | null;
  /**
   * Der einzelne Tab, mit dem der gezogene beim Loslassen eine neue Gruppe bildete, nachdem die Maus über seiner Mitte
   * verweilt hat (Ticket 76); er ist als Ziel hervorgehoben wie ein Gruppen-Tab.
   */
  intoTabId: string | null;
  /**
   * Ziehen aus der Liste einer Gruppe (Ticket 76): der gezogene Tab, der in der Liste blass steht, und wo die waagrechte
   * Einfügemarke in der Liste beginnt (px ab dem Anfang ihres Inhalts, `null` ausserhalb der Liste); sonst `null`.
   */
  list: { tabId: string; markTop: number | null } | null;
}

/** Was mit einem abgelegten Eintrag geschieht; die Reihenfolge ändert der Kern. */
export interface TabDragHandlers {
  /** Der Eintrag der Leiste soll an Position `index` der Leiste (Einträge, ab 0). */
  onMove(entry: DragEntry, index: number): void;
  /** Der Tab wurde auf die Mitte eines Gruppen-Tabs gezogen: ans Ende dieser Gruppe (Ticket 36). */
  onDropIntoGroup(tabId: string, groupId: string): void;
  /** Der Tab hat über der Mitte des einzelnen Tabs `targetTabId` verweilt: Beide bilden eine neue Gruppe (Ticket 76). */
  onGroupWith(targetTabId: string, tabId: string): void;
  /** Ein Tab aus der Liste wurde in der Liste abgelegt: an Position `index` seiner Gruppe (Ticket 76). */
  onMoveInGroup(tabId: string, groupId: string, index: number): void;
  /** Ein Tab aus der Liste wurde über der Leiste abgelegt: einzeln an Position `index` der Leiste (Ticket 76). */
  onLeaveGroup(tabId: string, index: number): void;
  /** Ein Ziehen aus der Liste endete mit Loslassen ausserhalb der Liste, abgelegt oder nicht (Ticket 76). */
  onListLeft(): void;
  /** Das Ziehen beginnt (etwa um den Tooltip zu schliessen). */
  onStart(): void;
}

const IDLE: TabDragState = { draggingId: null, markLeft: null, intoGroupId: null, intoTabId: null, list: null };

/** Was die Leiste bzw. die Liste gerade anzeigt; das Übrige des Zustands bleibt. */
interface DragView {
  markLeft: number | null;
  intoGroupId: string | null;
  intoTabId: string | null;
  listMark: number | null;
}

const NOTHING: DragView = { markLeft: null, intoGroupId: null, intoTabId: null, listMark: null };

/** Wo der gezogene Tab gerade hinzielt: an eine Stelle der Liste, in die Leiste oder nirgends. */
type Aim =
  | { zone: 'list'; slot: number; items: HTMLElement[] }
  | { zone: 'bar'; drop: DropPoint; els: HTMLElement[] }
  | { zone: 'none' };

/**
 * Umsortieren per Ziehen in der Tab-Leiste. Ab einigen Pixeln Bewegung mit gedrückter linker Taste wird ein Eintrag (ein
 * Tab oder ein Gruppen-Tab) gezogen: Ein Abbild folgt der Maus, der Eintrag selbst bleibt blass stehen, und über der
 * Leiste zeigt eine Marke, wo er landet. Ein einzelner Tab über der Mitte eines Gruppen-Tabs kommt beim Loslassen in
 * diese Gruppe; über der Mitte eines einzelnen Tabs bildet er mit ihm eine neue Gruppe, sobald die Maus dort rund 400 ms
 * verweilt hat (Ticket 76). Das Ziel ist dann hervorgehoben, eine Marke gibt es nicht. Am Rand einer überlaufenden
 * Leiste scrollt sie von selbst weiter, das Mausrad scrollt sie auch. Losgelassen über der Leiste, ändert der Kern die
 * Reihenfolge; losgelassen anderswo (Fensterknöpfe, freie Fläche, Terminal, ausserhalb des Fensters), mit Escape oder
 * wenn das Fenster den Fokus verliert, bricht das Ziehen ab, ohne etwas zu ändern.
 *
 * Seit Ticket 76 auch aus der Liste einer Gruppe (`startListDrag`): In der Liste zeigt eine waagrechte Marke, wo der Tab
 * in der Gruppe landet; über der Leiste gilt alles wie oben, nur über dem eigenen Gruppen-Tab nichts.
 *
 * Bewusst ohne HTML5 Drag and Drop: Chromium beginnt es nur, wenn das mousedown nicht abgefangen wird, und dann verlöre
 * das Terminal bei jedem Klick auf einen Tab den Fokus (samt Fokus-Meldungen an Programme wie Claude). Ausserdem liesse
 * sich der Tab damit auf andere Programme oder ins Terminal fallen lassen.
 */
export function useTabDrag(
  stripRef: RefObject<HTMLDivElement | null>,
  handlers: TabDragHandlers,
): {
  state: TabDragState;
  startDrag(e: ReactPointerEvent<HTMLElement>, entry: DragEntry): void;
  startListDrag(e: ReactPointerEvent<HTMLElement>, item: ListDragItem): void;
  /** Bricht ein Ziehen aus der Liste ab, etwa wenn die Liste zugeht; ein Ziehen in der Leiste läuft weiter. */
  cancelListDrag(): void;
} {
  const [state, setState] = useState<TabDragState>(IDLE);
  /** Bricht ein laufendes (oder mögliches) Ziehen ab; `null`, wenn keines läuft. */
  const cancelRef = useRef<{ from: 'bar' | 'list'; cancel(): void } | null>(null);
  const callbacks = useRef(handlers);
  callbacks.current = handlers;

  useEffect(() => () => cancelRef.current?.cancel(), []);

  const begin = useCallback(
    (e: ReactPointerEvent<HTMLElement>, source: { entry: DragEntry } | { item: ListDragItem }) => {
      const strip = stripRef.current;
      const list = 'item' in source ? source.item : null;
      // Nur mit der linken Taste; in der Leiste nicht auf einem Knopf (×, Pfeil der Gruppe) oder im Eingabefeld beim
      // Umbenennen. Die Einträge der Liste sind selbst Knöpfe.
      if (!strip || e.button !== 0 || !e.isPrimary) return;
      if (!list && (e.target as Element).closest('button, input')) return;
      // Ein neuer Druck beendet ein liegengebliebenes Ziehen, etwa wenn sein Loslassen nie ankam.
      cancelRef.current?.cancel();

      const el = e.currentTarget;
      const { pointerId } = e;
      const start: Point = { x: e.clientX, y: e.clientY };
      const dragged: Dragged =
        'item' in source
          ? { from: 'list', id: source.item.tabId, groupId: source.item.groupId }
          : { from: 'bar', kind: source.entry.kind, id: source.entry.id, special: source.entry.solo === true };
      let pointer = start;
      let dragging = false;
      let ghost: HTMLElement | null = null;
      let grab: Point = { x: 0, y: 0 };
      let frame = 0;
      /**
       * Verweilen und angezeigtes Ziel in der Leiste, und der Zeitgeber bis das Verweilen gilt (Ticket 76). Abgelegt wird
       * auf das zuletzt angezeigte Ziel (Nacharbeit nach dem Review).
       */
      const tracker = new BarAimTracker();
      let dwellTimer = 0;

      const entryEls = () => [...strip.querySelectorAll<HTMLElement>(':scope > .tab')];
      const listItems = () => (list ? [...list.list.querySelectorAll<HTMLElement>('[data-drag-id]')] : []);

      // Wohin der Tab an der Stelle der Maus fiele. Steht sie über der Mitte eines einzelnen Tabs, läuft das Verweilen,
      // und ein Zeitgeber bestimmt die Lage neu, sobald es gilt. Beim Loslassen (`release`) gilt das zuletzt angezeigte
      // Ziel, nicht die verstrichene Zeit; das gilt auch für einen Tab aus der Liste über der Leiste.
      const aim = (release = false): Aim => {
        window.clearTimeout(dwellTimer);
        if (list && inBox(pointer, list.list.getBoundingClientRect())) {
          tracker.clear();
          const items = listItems();
          return { zone: 'list', slot: listSlot(pointer.y, items.map((item) => item.getBoundingClientRect())), items };
        }
        if (!overStrip(pointer, strip.getBoundingClientRect())) {
          tracker.clear();
          return { zone: 'none' };
        }
        const els = entryEls();
        const targets = entryTargets(els.map(entryInfo), dragged);
        const spans = els.map((x) => x.getBoundingClientRect());
        const ids = els.map((x) => x.dataset.entryId ?? '');
        if (release) return { zone: 'bar', drop: tracker.release(pointer.x, spans, ids, targets), els };
        const result = tracker.update(pointer.x, spans, ids, targets, performance.now());
        if (result.wait !== null) dwellTimer = window.setTimeout(update, result.wait);
        return { zone: 'bar', drop: result.drop, els };
      };

      const show = (view: DragView) =>
        setState((prev) => {
          const listState =
            prev.list && prev.list.markTop !== view.listMark ? { ...prev.list, markTop: view.listMark } : prev.list;
          if (
            prev.markLeft === view.markLeft &&
            prev.intoGroupId === view.intoGroupId &&
            prev.intoTabId === view.intoTabId &&
            listState === prev.list
          ) {
            return prev;
          }
          const { markLeft: mark, intoGroupId, intoTabId } = view;
          return { ...prev, markLeft: mark, intoGroupId, intoTabId, list: listState };
        });

      // Marke bzw. Ziel nachführen: nach jeder Bewegung, jedem Scrollen der Leiste und wenn das Verweilen gilt.
      const update = () => {
        const target = aim();
        // Über einem Ziel scheint das Abbild durch, sonst verdeckte es die Hervorhebung (Ticket 76).
        const onTarget = target.zone === 'bar' && (target.drop.kind === 'group' || target.drop.kind === 'tab');
        ghost?.classList.toggle('over-target', onTarget);
        if (target.zone === 'list' && list) {
          const box = list.list.getBoundingClientRect();
          const origin = box.top + list.list.clientTop - list.list.scrollTop;
          const spans = target.items.map((item) => item.getBoundingClientRect());
          show({ ...NOTHING, listMark: markTop(target.slot, spans, origin, list.list.scrollHeight) });
          return;
        }
        if (target.zone !== 'bar') {
          show(NOTHING);
          return;
        }
        const { drop, els } = target;
        if (drop.kind === 'group') show({ ...NOTHING, intoGroupId: els[drop.index].dataset.groupId ?? null });
        else if (drop.kind === 'tab') show({ ...NOTHING, intoTabId: els[drop.index].dataset.tabId ?? null });
        else if (drop.kind === 'slot') {
          const box = strip.getBoundingClientRect();
          const spans = els.map((x) => x.getBoundingClientRect());
          show({ ...NOTHING, markLeft: markLeft(drop.slot, spans, box.left - strip.scrollLeft, strip.scrollWidth) });
        } else show(NOTHING);
      };

      // Am Rand der Leiste von selbst weiterscrollen, solange die Maus dort steht und es weitergeht.
      const scrollFrame = () => {
        frame = 0;
        const box = strip.getBoundingClientRect();
        if (!overStrip(pointer, box)) return;
        const step = autoScrollStep(pointer.x, box);
        const before = strip.scrollLeft;
        if (step !== 0) strip.scrollLeft += step;
        if (strip.scrollLeft !== before) frame = requestAnimationFrame(scrollFrame);
      };

      const startDragging = () => {
        dragging = true;
        // Ab jetzt gehören alle Bewegungen bis zum Loslassen diesem Eintrag, auch ausserhalb des Fensters.
        try {
          el.setPointerCapture(pointerId);
        } catch {
          // Die Taste ist schon losgelassen; das pointerup kommt gleich.
        }
        const rect = el.getBoundingClientRect();
        grab = { x: start.x - rect.left, y: start.y - rect.top };
        ghost = createGhost(el, rect);
        setState(list ? { ...IDLE, list: { tabId: list.tabId, markTop: null } } : { ...IDLE, draggingId: dragged.id });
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
      // Escape bricht ab und geht nicht ans Terminal; die Liste einer Gruppe bleibt dabei offen.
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
        strip.removeEventListener('scroll', onScroll);
        el.removeEventListener('lostpointercapture', onLostCapture);
        cancelAnimationFrame(frame);
        ghost?.remove();
        if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId);
        cancelRef.current = null;
        // Wohin es beim Loslassen zielt: auf das zuletzt angezeigte Ziel; danach läuft kein Zeitgeber mehr.
        const target: Aim = dragging && drop ? aim(true) : { zone: 'none' };
        window.clearTimeout(dwellTimer);
        if (!dragging) return;
        setState(IDLE);
        swallowNextClick();
        if (list) dropFromList(list, target, drop);
        else if (target.zone === 'bar' && 'entry' in source) dropFromBar(source.entry, target);
      };

      const dropFromBar = (entry: DragEntry, target: Extract<Aim, { zone: 'bar' }>) => {
        const { drop, els } = target;
        if (drop.kind === 'slot') {
          const from = els.indexOf(el);
          const to = dropTarget(drop.slot, from);
          if (from >= 0 && to !== null) callbacks.current.onMove(entry, to);
        } else dropOnEntry(entry.id, target);
      };

      const dropFromList = (item: ListDragItem, target: Aim, released: boolean) => {
        // Loslassen ausserhalb der Liste schliesst sie, abgelegt oder nicht; nach dem Umsortieren in ihr bleibt sie offen.
        if (released && target.zone !== 'list') callbacks.current.onListLeft();
        if (target.zone === 'list') {
          const from = target.items.findIndex((x) => x.dataset.dragId === item.tabId);
          const to = from < 0 ? null : dropTarget(target.slot, from);
          if (to !== null) callbacks.current.onMoveInGroup(item.tabId, item.groupId, to);
          return;
        }
        if (target.zone !== 'bar') return;
        const { drop, els } = target;
        if (drop.kind !== 'slot') {
          dropOnEntry(item.tabId, target);
          return;
        }
        const groupIndex = els.findIndex((x) => x.dataset.groupId === item.groupId);
        callbacks.current.onLeaveGroup(item.tabId, leaveIndex(drop.slot, groupIndex, listItems().length === 1));
      };

      // In eine andere Gruppe oder, nach dem Verweilen, mit einem einzelnen Tab in eine neue.
      const dropOnEntry = (tabId: string, target: Extract<Aim, { zone: 'bar' }>) => {
        const { drop, els } = target;
        if (drop.kind === 'group') {
          const groupId = els[drop.index].dataset.groupId;
          if (groupId !== undefined) callbacks.current.onDropIntoGroup(tabId, groupId);
        } else if (drop.kind === 'tab') {
          const targetTabId = els[drop.index].dataset.tabId;
          if (targetTabId !== undefined) callbacks.current.onGroupWith(targetTabId, tabId);
        }
      };

      window.addEventListener('pointermove', onPointerMove, true);
      window.addEventListener('pointerup', onPointerUp, true);
      window.addEventListener('pointercancel', onPointerCancel, true);
      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('blur', onBlur);
      strip.addEventListener('scroll', onScroll);
      el.addEventListener('lostpointercapture', onLostCapture);
      cancelRef.current = { from: list ? 'list' : 'bar', cancel: () => finish(false) };
    },
    [stripRef],
  );

  const startDrag = useCallback(
    (e: ReactPointerEvent<HTMLElement>, entry: DragEntry) => begin(e, { entry }),
    [begin],
  );
  const startListDrag = useCallback(
    (e: ReactPointerEvent<HTMLElement>, item: ListDragItem) => begin(e, { item }),
    [begin],
  );
  const cancelListDrag = useCallback(() => {
    if (cancelRef.current?.from === 'list') cancelRef.current.cancel();
  }, []);

  return { state, startDrag, startListDrag, cancelListDrag };
}

/** Ein Eintrag der Leiste, wie ihn die Rechnungen sehen: Kennung, Gruppe oder Tab, Aufgaben-Tab. */
function entryInfo(el: HTMLElement): EntryInfo {
  const groupId = el.dataset.groupId;
  return {
    id: groupId ?? el.dataset.tabId ?? '',
    group: groupId !== undefined,
    special: el.dataset.special !== undefined,
  };
}

/**
 * Ein Abbild des Eintrags, das beim Ziehen der Maus folgt, wie das Ziehbild im Prototyp; aus der Liste einer Gruppe ein
 * Abbild ihres Eintrags (Ticket 76), seit Ticket 77 auch eine Zeile der Seitenleiste.
 */
export function createGhost(el: HTMLElement, rect: DOMRect): HTMLElement {
  const ghost = el.cloneNode(true) as HTMLElement;
  for (const attr of [
    'id',
    'data-tab-id',
    'data-group-id',
    'data-entry-id',
    'data-drag-id',
    'role',
    'aria-selected',
    'aria-checked',
  ]) {
    ghost.removeAttribute(attr);
  }
  ghost.classList.remove('focus', 'dragging');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  ghost.classList.add('tab-ghost');
  ghost.style.width = `${rect.width}px`;
  ghost.style.transform = `translate(${rect.left}px, ${rect.top}px)`;
  document.body.appendChild(ghost);
  return ghost;
}

/**
 * Der Klick, den der Browser nach dem Loslassen noch schickt, gehört zum Ziehen: Er aktiviert den Tab nicht und wählt
 * keinen Eintrag der Liste. Er kommt gleich nach dem pointerup, noch vor dem nächsten Zeitgeber.
 */
export function swallowNextClick(): void {
  const swallow = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener('click', swallow, { capture: true, once: true });
  window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
}
