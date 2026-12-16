// Ziehen in der Seitenleiste (Ticket 77): reine Rechnungen ohne DOM, damit sie sich prüfen lassen. Die Reihenfolge
// ändert der Kern mit den Befehlen aus den Tickets 16, 36 und 76: `moveTab`, `moveGroup`, `moveTabToGroup` (mit Stelle),
// `removeTabFromGroup` (mit Position) und `groupTabs`.
//
// Die Seitenleiste zeigt die Einträge der Leiste (`barEntries`) untereinander: einzelne Tabs und Gruppen, eine Gruppe als
// Kopfzeile mit ihren Tabs darunter (aufgeklappt) oder allein (zugeklappt). Die Regeln sind die der Tab-Leiste (Tickets
// 16, 36 und 76, `tabDrag.ts`), übertragen auf die Senkrechte:
// - zwischen zwei Einträgen umsortieren;
// - ein Tab über der Mitte eines einzelnen Tabs bildet nach dem Verweilen (`DWELL_MS`) mit ihm eine neue Gruppe;
// - ein Tab über der Mitte einer Kopfzeile kommt sofort ans Ende dieser Gruppe, zwischen ihren Tabs an diese Stelle;
// - ein Tab aus einer Gruppe zwischen einzelnen Einträgen steht danach einzeln dort.
// Gruppen und der Aufgaben-Tab werden nur umsortiert: Gruppen in Gruppen gibt es nicht, und der Aufgaben-Tab kommt in
// keine Gruppe (Ticket 44).
//
// Die Grundrechnungen am Anfang (Schwelle, Lage, Einfügestelle, Verweilen, Scrollen am Rand) gelten für beide
// Darstellungen: Seit Ticket 80 nimmt auch die Tab-Leiste sie von hier (`tabDrag.ts`), waagrecht statt senkrecht.

import type { WorkspaceCommand } from '../../../shared/types';

// ---------- Grundrechnungen, auch für die Tab-Leiste: Schwelle, Lage, Einfügestelle, Verweilen, Scrollen ----------

/** Ab so vielen Pixeln Bewegung mit gedrückter Taste wird aus einem Klick ein Ziehen. */
export const DRAG_THRESHOLD_PX = 4;
/**
 * Breite der Ränder, an denen eine Liste beim Ziehen von selbst weiterscrollt: oben und unten in der Seitenleiste,
 * links und rechts in der Tab-Leiste (dort so breit wie ihre weichen Kanten).
 */
export const AUTO_SCROLL_EDGE_PX = 28;
/** Grösster Scroll-Schritt pro Bild, ganz am Rand. */
export const AUTO_SCROLL_MAX_STEP_PX = 14;

/** Ein Punkt im Fenster. */
export interface Point {
  x: number;
  y: number;
}

/**
 * Anfang und Ende auf einer Achse, wie aus `getBoundingClientRect`: in der Tab-Leiste waagrecht, in der Seitenleiste
 * senkrecht, dort also `left` die Oberkante und `right` die Unterkante.
 */
export interface Span {
  left: number;
  right: number;
}

/** Ein Rechteck im Fenster, wie aus `getBoundingClientRect`. */
export interface Box extends Span {
  top: number;
  bottom: number;
}

/** Ob aus der Bewegung von `start` nach `now` mit gedrückter Taste ein Ziehen wird. */
export function startsDrag(start: Point, now: Point): boolean {
  return Math.hypot(now.x - start.x, now.y - start.y) >= DRAG_THRESHOLD_PX;
}

/** Ob ein Punkt in einem Rechteck liegt, etwa die Maus über der Liste; nur dort lässt sich etwas ablegen. */
export function inBox(p: Point, box: Box): boolean {
  return p.x >= box.left && p.x <= box.right && p.y >= box.top && p.y <= box.bottom;
}

/**
 * Die Einfügestelle für die Maus bei `at`: 0 vor dem ersten Block, `blocks.length` hinter dem letzten. Die Maus gehört vor
 * den ersten Block, dessen Mitte sie noch nicht erreicht hat.
 */
export function dropSlot(at: number, blocks: readonly Span[]): number {
  const index = blocks.findIndex((b) => at < (b.left + b.right) / 2);
  return index < 0 ? blocks.length : index;
}

/**
 * Über der Mitte einer Zeile bzw. eines Tabs der Leiste: mindestens dieser Anteil ihrer Höhe bzw. Breite von beiden
 * Rändern entfernt. Dort nimmt eine Kopfzeile bzw. ein Gruppen-Tab einen gezogenen Tab sofort auf (Ticket 36), ein
 * einzelner Tab erst nach dem Verweilen (Ticket 76); näher am Rand gilt die Einfügestelle davor bzw. dahinter.
 */
export const INTO_GROUP_EDGE = 0.25;

/**
 * So lange muss die Maus über der Mitte eines einzelnen Tabs verweilen, bis der gezogene Tab mit ihm eine Gruppe bildet
 * (Ticket 76). Vorher gilt die Einfügestelle, damit beim schnellen Umsortieren keine Gruppe aus Versehen entsteht.
 */
export const DWELL_MS = 400;

/** Über der Mitte welches einzelnen Tabs (seine Kennung) die Maus seit wann steht (Ticket 76). */
export interface Dwell {
  id: string;
  since: number;
}

/**
 * Das Verweilen nach einer Bewegung oder einem Zeitgeber: Steht die Maus über der Mitte desselben einzelnen Tabs wie
 * vorher, läuft es weiter; über einem anderen beginnt es neu; sonst gibt es keines.
 * @param id der einzelne Tab, über dessen Mitte die Maus jetzt steht (`dwellTarget`, in der Leiste `aimInBar`), sonst
 *   `null`
 */
export function nextDwell(prev: Dwell | null, id: string | null, now: number): Dwell | null {
  if (id === null) return null;
  return prev?.id === id ? prev : { id, since: now };
}

/** Wie lange das Verweilen noch dauert, bis es gilt: 0, wenn es gilt; `null` ohne Verweilen. */
export function dwellLeft(dwell: Dwell | null, now: number): number | null {
  return dwell === null ? null : Math.max(0, dwell.since + DWELL_MS - now);
}

/**
 * Die Position, an die der Eintrag von Position `from` beim Ablegen an der Einfügestelle `slot` kommt, wie sie der Kern
 * erwartet (`moveTab`, `moveGroup`, `moveTabToGroup` mit Stelle; gezählt werden die Einträge bzw. die Tabs der Gruppe);
 * `null`, wenn er an seinem Platz bliebe (direkt vor oder hinter sich abgelegt).
 */
export function dropTarget(slot: number, from: number): number | null {
  const to = slot > from ? slot - 1 : slot;
  return to === from ? null : to;
}

/**
 * Die Position unter den Einträgen, an der ein Tab aus seiner Gruppe steht, wenn er an der Einfügestelle `slot` abgelegt
 * wird (Ticket 76; `removeTabFromGroup` mit Stelle zählt wie `moveTab` danach). Ist er der letzte Tab der Gruppe,
 * verschwindet ihr Eintrag `groupIndex`; was dahinter liegt, rückt eine Stelle vor.
 */
export function leaveIndex(slot: number, groupIndex: number, lastInGroup: boolean): number {
  return lastInGroup && groupIndex >= 0 && slot > groupIndex ? slot - 1 : slot;
}

/**
 * Wie weit die Liste beim Ziehen in diesem Bild von selbst scrollt: negativ nach oben (in der Tab-Leiste nach links),
 * positiv nach unten (nach rechts), 0 ausserhalb der Ränder. Je näher die Maus am Rand, desto schneller. Ob es in diese
 * Richtung noch etwas zu scrollen gibt, weiss die Liste selbst.
 * @param at Lage der Maus auf der Achse der Liste
 * @param list Anfang und Ende der Liste auf dieser Achse
 */
export function autoScrollStep(at: number, list: Span): number {
  const intoStart = list.left + AUTO_SCROLL_EDGE_PX - at;
  if (intoStart > 0) return -scrollSpeed(intoStart);
  const intoEnd = at - (list.right - AUTO_SCROLL_EDGE_PX);
  if (intoEnd > 0) return scrollSpeed(intoEnd);
  return 0;
}

function scrollSpeed(depth: number): number {
  return Math.ceil(AUTO_SCROLL_MAX_STEP_PX * Math.min(1, depth / AUTO_SCROLL_EDGE_PX));
}

// ---------- Zeilen der Seitenleiste ----------

/**
 * Eine Zeile der Seitenleiste, wie das Ziehen sie sieht, mit ihrer senkrechten Lage im Fenster (`getBoundingClientRect`):
 * - `tab`: ein einzelner Tab, der Eintrag `entry` der Leiste;
 * - `head`: die Kopfzeile der Gruppe im Eintrag `entry`, aufgeklappt (`open`) oder zugeklappt;
 * - `member`: der Tab an Stelle `index` seiner Gruppe; `last`, wenn er ihr letzter ist.
 */
export type SideRow =
  | { kind: 'tab'; tabId: string; entry: number; special: boolean; top: number; bottom: number }
  | { kind: 'head'; groupId: string; entry: number; open: boolean; top: number; bottom: number }
  | {
      kind: 'member';
      tabId: string;
      groupId: string;
      entry: number;
      index: number;
      last: boolean;
      top: number;
      bottom: number;
    };

/**
 * Was gezogen wird: ein einzelner Tab (der Aufgaben-Tab mit `special`), eine Gruppe an ihrer Kopfzeile oder ein Tab
 * einer aufgeklappten Gruppe (`member`, an Stelle `index` von `size` Tabs).
 */
export type SideDragged =
  | { kind: 'tab'; tabId: string; entry: number; special: boolean }
  | { kind: 'group'; groupId: string; entry: number }
  | { kind: 'member'; tabId: string; groupId: string; entry: number; index: number; size: number };

/**
 * Wohin der gezogene Eintrag fällt:
 * - `slot`: an die Einfügestelle `slot` zwischen den Einträgen der Leiste (0 vor dem ersten);
 * - `inGroup`: an die Einfügestelle `slot` zwischen den Tabs der Gruppe (0 vor ihrem ersten);
 * - `group`: ans Ende der Gruppe (über der Mitte ihrer Kopfzeile);
 * - `tab`: mit dem einzelnen Tab in eine neue Gruppe (über seiner Mitte, nach dem Verweilen);
 * - `none`: nirgends.
 */
export type SideDrop =
  | { kind: 'slot'; slot: number }
  | { kind: 'inGroup'; groupId: string; slot: number }
  | { kind: 'group'; groupId: string }
  | { kind: 'tab'; tabId: string }
  | { kind: 'none' };

/** Ob der gezogene Eintrag in eine Gruppe kommen kann: ein Tab, nie eine Gruppe und nie der Aufgaben-Tab. */
function intoGroups(dragged: SideDragged): boolean {
  return dragged.kind === 'member' || (dragged.kind === 'tab' && !dragged.special);
}

/** Der gezogene Tab, oder `null` bei einer Gruppe. */
function draggedTabId(dragged: SideDragged): string | null {
  return dragged.kind === 'group' ? null : dragged.tabId;
}

/**
 * Die Zeile an der Höhe `y`: die erste, deren Unterkante noch darunter liegt. In der Lücke über einer Zeile gilt ihre
 * Oberkante. Unter der letzten Zeile keine.
 */
function rowAt(y: number, rows: readonly SideRow[]): { row: SideRow; part: number } | null {
  const row = rows.find((r) => y < r.bottom);
  if (!row) return null;
  const height = Math.max(1, row.bottom - row.top);
  return { row, part: Math.max(0, (y - row.top) / height) };
}

/** Über der Mitte einer Zeile: mindestens ein Viertel ihrer Höhe von beiden Rändern entfernt (`INTO_GROUP_EDGE`). */
function overMiddle(part: number): boolean {
  return part >= INTO_GROUP_EDGE && part <= 1 - INTO_GROUP_EDGE;
}

/**
 * Die Einträge der Leiste als senkrechte Blöcke, in ihrer Reihenfolge: ein einzelner Tab bzw. eine Gruppe von ihrer
 * Kopfzeile bis zu ihrem letzten Tab.
 */
export function entryBlocks(rows: readonly SideRow[]): Span[] {
  const blocks: Span[] = [];
  for (const row of rows) {
    const block = blocks[row.entry];
    if (block) {
      block.left = Math.min(block.left, row.top);
      block.right = Math.max(block.right, row.bottom);
    } else blocks[row.entry] = { left: row.top, right: row.bottom };
  }
  return blocks.filter((block): block is Span => block !== undefined);
}

/** Wie viele Einträge die Leiste hat. */
function entryCount(rows: readonly SideRow[]): number {
  return rows.reduce((count, row) => Math.max(count, row.entry + 1), 0);
}

/**
 * Der einzelne Tab, über dessen Mitte der gezogene Tab an `y` steht und mit dem er nach dem Verweilen eine Gruppe
 * bilden kann; sonst `null`. Nie er selbst, nie der Aufgaben-Tab, nie ein Tab in einer Gruppe.
 */
export function dwellTarget(y: number, rows: readonly SideRow[], dragged: SideDragged): string | null {
  if (!intoGroups(dragged)) return null;
  const at = rowAt(y, rows);
  if (!at || at.row.kind !== 'tab' || at.row.special || at.row.tabId === draggedTabId(dragged)) return null;
  return overMiddle(at.part) ? at.row.tabId : null;
}

/**
 * Wohin der gezogene Eintrag beim Loslassen an der Höhe `y` fällt.
 * - **Einzelner Tab:** obere Hälfte davor, untere dahinter; über seiner Mitte nach dem Verweilen (`dwelled` ist er) die
 *   neue Gruppe.
 * - **Kopfzeile einer Gruppe:** oberes Viertel vor die Gruppe, die Mitte ans Ende der Gruppe (sofort, ohne
 *   Verweilen), unteres Viertel an die erste Stelle der aufgeklappten Gruppe bzw. hinter die zugeklappte. Für einen Tab
 *   aus dieser Gruppe selbst: obere Hälfte vor die Gruppe, untere an ihre erste Stelle.
 * - **Tab einer Gruppe:** obere Hälfte vor ihn, untere hinter ihn in der Gruppe; im unteren Viertel ihres letzten Tabs
 *   hinter die Gruppe.
 * - Unter der letzten Zeile ans Ende.
 *
 * Eine Gruppe und der Aufgaben-Tab werden nur umsortiert: Es gilt die Einfügestelle vor dem ersten Eintrag, dessen Mitte
 * die Maus noch nicht erreicht hat (`dropSlot`); eine Gruppe zählt dabei als ganzer Block.
 * @param dwelled der einzelne Tab, über dessen Mitte die Maus lange genug verweilt hat; sonst `null`
 */
export function sideDrop(
  y: number,
  rows: readonly SideRow[],
  dragged: SideDragged,
  dwelled: string | null = null,
): SideDrop {
  if (!intoGroups(dragged)) return { kind: 'slot', slot: dropSlot(y, entryBlocks(rows)) };
  const at = rowAt(y, rows);
  if (!at) return { kind: 'slot', slot: entryCount(rows) };
  const { row, part } = at;
  const slot = (value: number): SideDrop => ({ kind: 'slot', slot: value });
  switch (row.kind) {
    case 'tab':
      if (dwelled === row.tabId && dwellTarget(y, rows, dragged) === row.tabId) return { kind: 'tab', tabId: row.tabId };
      return slot(part < 0.5 ? row.entry : row.entry + 1);
    case 'head': {
      const first: SideDrop = row.open ? { kind: 'inGroup', groupId: row.groupId, slot: 0 } : slot(row.entry + 1);
      if (dragged.kind === 'member' && dragged.groupId === row.groupId) return part < 0.5 ? slot(row.entry) : first;
      if (part < INTO_GROUP_EDGE) return slot(row.entry);
      if (part <= 1 - INTO_GROUP_EDGE) return { kind: 'group', groupId: row.groupId };
      return first;
    }
    case 'member':
      if (row.last && part > 1 - INTO_GROUP_EDGE) return slot(row.entry + 1);
      return { kind: 'inGroup', groupId: row.groupId, slot: part < 0.5 ? row.index : row.index + 1 };
  }
}

/**
 * Der Befehl an den Kern für einen abgelegten Eintrag; `null`, wenn sich nichts ändern würde (an seinem Platz abgelegt)
 * oder es keinen gibt. Positionen zählen die Einträge bzw. die Tabs der Gruppe (`dropTarget`, `leaveIndex`).
 */
export function sideCommand(dragged: SideDragged, drop: SideDrop): WorkspaceCommand | null {
  switch (drop.kind) {
    case 'none':
      return null;
    case 'tab':
      return dragged.kind === 'group' ? null : { type: 'groupTabs', targetTabId: drop.tabId, tabId: dragged.tabId };
    case 'group':
      if (dragged.kind === 'group' || (dragged.kind === 'member' && dragged.groupId === drop.groupId)) return null;
      return { type: 'moveTabToGroup', tabId: dragged.tabId, groupId: drop.groupId };
    case 'inGroup': {
      if (dragged.kind === 'group') return null;
      if (dragged.kind === 'member' && dragged.groupId === drop.groupId) {
        const to = dropTarget(drop.slot, dragged.index);
        return to === null ? null : { type: 'moveTabToGroup', tabId: dragged.tabId, groupId: drop.groupId, index: to };
      }
      return { type: 'moveTabToGroup', tabId: dragged.tabId, groupId: drop.groupId, index: drop.slot };
    }
    case 'slot': {
      if (dragged.kind === 'member') {
        return {
          type: 'removeTabFromGroup',
          tabId: dragged.tabId,
          index: leaveIndex(drop.slot, dragged.entry, dragged.size === 1),
        };
      }
      const to = dropTarget(drop.slot, dragged.entry);
      if (to === null) return null;
      return dragged.kind === 'group'
        ? { type: 'moveGroup', groupId: dragged.groupId, index: to }
        : { type: 'moveTab', tabId: dragged.tabId, index: to };
    }
  }
}

/**
 * Der gezogene Eintrag mit seiner Lage in den Zeilen von jetzt (beim Loslassen): Inzwischen kann ein Tab dazugekommen
 * oder verschwunden sein. `null`, wenn es ihn nicht mehr gibt.
 */
export function currentDragged(dragged: SideDragged, rows: readonly SideRow[]): SideDragged | null {
  if (dragged.kind === 'group') {
    const head = rows.find((r) => r.kind === 'head' && r.groupId === dragged.groupId);
    return head ? { ...dragged, entry: head.entry } : null;
  }
  const row = rows.find((r) => (r.kind === 'tab' || r.kind === 'member') && r.tabId === dragged.tabId);
  if (!row || row.kind === 'head') return null;
  if (row.kind === 'tab') return { kind: 'tab', tabId: row.tabId, entry: row.entry, special: row.special };
  const size = rows.filter((r) => r.kind === 'member' && r.groupId === row.groupId).length;
  return { kind: 'member', tabId: row.tabId, groupId: row.groupId, entry: row.entry, index: row.index, size };
}

/**
 * Wo die waagrechte Einfügemarke steht, als Höhe im Fenster (Mitte der Lücke zwischen zwei Zeilen, an den Enden knapp
 * daneben), und ob sie eingerückt zwischen den Tabs einer Gruppe steht; ohne Einfügestelle `null` (dann ist das Ziel
 * hervorgehoben).
 */
export function sideMark(drop: SideDrop, rows: readonly SideRow[]): { y: number; inGroup: boolean } | null {
  if (drop.kind === 'slot') return { y: gapAt(drop.slot, entryBlocks(rows)), inGroup: false };
  if (drop.kind !== 'inGroup') return null;
  const group = rows.filter(
    (r) => (r.kind === 'head' || r.kind === 'member') && r.groupId === drop.groupId,
  );
  // Die Kopfzeile steht vor dem ersten Tab: Die Stelle `slot` liegt hinter ihrer `slot + 1`-ten Zeile.
  return { y: gapAt(drop.slot + 1, group.map((r) => ({ left: r.top, right: r.bottom }))), inGroup: true };
}

/** Die Mitte der Lücke vor dem Block `slot`; vor dem ersten bzw. hinter dem letzten 1 px daneben. */
function gapAt(slot: number, blocks: readonly Span[]): number {
  if (blocks.length === 0) return 0;
  if (slot <= 0) return blocks[0].left - 1;
  if (slot >= blocks.length) return blocks[blocks.length - 1].right + 1;
  return (blocks[slot - 1].right + blocks[slot].left) / 2;
}

/** Wohin ein Eintrag in der Seitenleiste zielt: Ort, Verweilen und wie lange es noch dauert, bis es gilt. */
export interface SideAim {
  drop: SideDrop;
  dwell: Dwell | null;
  /** Nach so vielen ms die Lage neu bestimmen, weil dann das Verweilen gilt; `null`, wenn nichts aussteht. */
  wait: number | null;
}

/**
 * Das Ziel in der Seitenleiste während eines Ziehens (Regel aus Ticket 76, Nacharbeit nach dem Review): Beim Loslassen
 * gilt ein einzelner Tab als Ziel nur, wenn er schon als Ziel angezeigt war und die Maus noch über seiner Mitte steht;
 * nie allein die verstrichene Zeit. Ist der Zeitgeber fürs Verweilen noch nicht gelaufen (Chromium arbeitet Eingaben vor
 * Zeitgebern ab, unter Last also auch nach 400 ms), zeigt die Seitenleiste noch die Einfügemarke, und so wird abgelegt.
 */
export class SideAimTracker {
  private dwell: Dwell | null = null;
  /** Kennung des einzelnen Tabs, den `update` zuletzt als Ziel angezeigt hat. */
  private shownTab: string | null = null;

  /** Nach einer Bewegung, einem Scrollen oder dem Zeitgeber: was die Seitenleiste jetzt anzeigt. */
  update(y: number, rows: readonly SideRow[], dragged: SideDragged, now: number): SideAim {
    const over = dwellTarget(y, rows, dragged);
    this.dwell = nextDwell(this.dwell, over, now);
    const left = dwellLeft(this.dwell, now);
    const drop = sideDrop(y, rows, dragged, left === 0 ? over : null);
    this.shownTab = drop.kind === 'tab' ? drop.tabId : null;
    return { drop, dwell: this.dwell, wait: left === null || left === 0 ? null : left };
  }

  /** Wohin der Eintrag beim Loslassen an `y` fällt: auf das zuletzt angezeigte Ziel. */
  release(y: number, rows: readonly SideRow[], dragged: SideDragged): SideDrop {
    const over = dwellTarget(y, rows, dragged);
    return sideDrop(y, rows, dragged, over !== null && over === this.shownTab ? over : null);
  }

  /** Die Maus ist nicht mehr über der Liste: kein Verweilen, kein Ziel. */
  clear(): void {
    this.dwell = null;
    this.shownTab = null;
  }
}
