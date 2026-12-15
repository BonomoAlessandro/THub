// Umsortieren per Ziehen in der Tab-Leiste: reine Rechnungen ohne DOM, damit sie sich prüfen lassen. Die Reihenfolge
// selbst ändert der Kern (`moveTab`, `moveGroup`, `moveTabToGroup`, `groupTabs`, `removeTabFromGroup`). Gezogen werden
// die Einträge der Leiste: einzelne Tabs und Gruppen-Tabs (Ticket 36), dazu seit Ticket 76 die Tabs aus der Liste einer
// Gruppe. Ein Tab, der über der Mitte eines einzelnen Tabs verweilt, bildet mit ihm eine Gruppe (Ticket 76).

/** Ab so vielen Pixeln Bewegung mit gedrückter Taste wird aus einem Klick ein Ziehen. */
export const DRAG_THRESHOLD_PX = 4;
/** Breite der Ränder der Leiste, an denen sie beim Ziehen von selbst weiterscrollt (wie ihre weichen Kanten). */
export const AUTO_SCROLL_EDGE_PX = 28;
/** Grösster Scroll-Schritt pro Bild, ganz am Rand. */
export const AUTO_SCROLL_MAX_STEP_PX = 14;
/** Breite der Einfügemarke. */
const MARK_WIDTH_PX = 2;
/** Halber Abstand zwischen zwei Tabs (`gap` der Leiste). */
const HALF_GAP_PX = 2.5;

/** Ein Punkt im Fenster. */
export interface Point {
  x: number;
  y: number;
}

/** Waagrechte Lage eines Tabs im Fenster, wie aus `getBoundingClientRect`. */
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

/**
 * Ob die Maus über der Tab-Leiste steht; nur dort lässt sich ein Tab ablegen. Über den Fensterknöpfen, der freien
 * Fläche, der Terminal-Fläche oder ausserhalb des Fensters bricht das Loslassen das Ziehen ab.
 */
export function overStrip(p: Point, strip: Box): boolean {
  return inBox(p, strip);
}

/** Ob ein Punkt in einem Rechteck liegt, etwa die Maus über der Liste einer Gruppe (Ticket 76). */
export function inBox(p: Point, box: Box): boolean {
  return p.x >= box.left && p.x <= box.right && p.y >= box.top && p.y <= box.bottom;
}

/**
 * Die Einfügestelle für die Maus an `x`: 0 vor dem ersten Tab, `tabs.length` hinter dem letzten. Die Maus gehört vor
 * den ersten Tab, dessen Mitte sie noch nicht erreicht hat.
 */
export function dropSlot(x: number, tabs: Span[]): number {
  const index = tabs.findIndex((t) => x < (t.left + t.right) / 2);
  return index < 0 ? tabs.length : index;
}

/**
 * Ein Gruppen-Tab nimmt einen gezogenen Tab auf, wenn die Maus über seiner Mitte steht (Ticket 36): mindestens diesen
 * Anteil seiner Breite von beiden Rändern entfernt. Näher am Rand gilt die Einfügestelle davor bzw. dahinter. Dieselbe
 * Mitte gilt seit Ticket 76 für einen einzelnen Tab, dort erst nach dem Verweilen.
 */
export const INTO_GROUP_EDGE = 0.25;

/**
 * So lange muss die Maus über der Mitte eines einzelnen Tabs verweilen, bis der gezogene Tab mit ihm eine Gruppe bildet
 * (Ticket 76). Vorher gilt die Einfügestelle, damit beim schnellen Umsortieren keine Gruppe aus Versehen entsteht.
 */
export const DWELL_MS = 400;

/**
 * Was ein Eintrag der Leiste mit einem gezogenen Tab macht, der über seiner Mitte steht (Ticket 76):
 * - `group`: eine Gruppe nimmt ihn sofort auf (ans Ende);
 * - `tab`: ein einzelner Tab bildet nach dem Verweilen mit ihm eine neue Gruppe;
 * - `slot`: nur Einfügestellen davor und dahinter (der gezogene Eintrag selbst, der Aufgaben-Tab, jeder Eintrag beim
 *   Ziehen einer Gruppe oder des Aufgaben-Tabs);
 * - `own`: der eigene Gruppen-Tab beim Ziehen aus seiner Liste; über ihm, auch an seinen Rändern, gilt nichts.
 */
export type EntryTarget = 'group' | 'tab' | 'slot' | 'own';

/**
 * Wohin ein gezogener Eintrag fällt: an eine Einfügestelle zwischen zwei Einträgen, in den Eintrag `index` (eine
 * Gruppe), mit dem einzelnen Tab `index` in eine neue Gruppe (Ticket 76) oder nirgends (über dem eigenen Gruppen-Tab).
 */
export type DropPoint =
  | { kind: 'slot'; slot: number }
  | { kind: 'group'; index: number }
  | { kind: 'tab'; index: number }
  | { kind: 'none' };

/**
 * Wohin der gezogene Eintrag beim Loslassen an `x` fällt. Ein Tab über der Mitte eines Gruppen-Tabs kommt ans Ende
 * dieser Gruppe; über der Mitte eines einzelnen Tabs bildet er mit ihm eine neue Gruppe, aber erst nach dem Verweilen
 * (`dwelled`). Sonst wird umsortiert; eine gezogene Gruppe wird immer nur umsortiert (Gruppen in Gruppen gibt es nicht).
 * Über dem eigenen Gruppen-Tab (Ziehen aus seiner Liste) fällt er nirgends hin.
 * @param targets pro Eintrag, was er mit dem gezogenen Tab macht (`entryTargets`); `null`, wenn der gezogene Eintrag in
 *   keine Gruppe kommen kann
 * @param dwelled die Maus verweilt lange genug über dem Eintrag, über dessen Mitte sie steht
 */
export function dropPoint(
  x: number,
  entries: Span[],
  targets: readonly EntryTarget[] | null,
  dwelled = false,
): DropPoint {
  if (targets) {
    const own = entries.findIndex((entry, i) => targets[i] === 'own' && x >= entry.left && x <= entry.right);
    if (own >= 0) return { kind: 'none' };
    const index = middleIndex(x, entries);
    if (index >= 0 && targets[index] === 'group') return { kind: 'group', index };
    if (index >= 0 && targets[index] === 'tab' && dwelled) return { kind: 'tab', index };
  }
  return { kind: 'slot', slot: dropSlot(x, entries) };
}

/** Der Eintrag, über dessen Mitte die Maus an `x` steht, oder -1. */
export function middleIndex(x: number, entries: Span[]): number {
  return entries.findIndex((entry) => overMiddle(x, entry));
}

function overMiddle(x: number, span: Span): boolean {
  const edge = (span.right - span.left) * INTO_GROUP_EDGE;
  return x >= span.left + edge && x <= span.right - edge;
}

/** Ein Eintrag der Leiste, wie ihn das Ziehen sieht (Ticket 76). */
export interface EntryInfo {
  /** Kennung des Tabs bzw. der Gruppe. */
  id: string;
  group: boolean;
  /** Der Aufgaben-Tab (Ticket 44): Er kommt in keine Gruppe. */
  special: boolean;
}

/** Was gezogen wird: ein Eintrag der Leiste oder ein Tab aus der Liste seiner Gruppe (Ticket 76). */
export type Dragged =
  | { from: 'bar'; kind: 'tab' | 'group'; id: string; special: boolean }
  | { from: 'list'; id: string; groupId: string };

/** Pro Eintrag der Leiste, was er mit dem gezogenen Eintrag macht; `null`, wenn dieser in keine Gruppe kommen kann. */
export function entryTargets(entries: readonly EntryInfo[], dragged: Dragged): EntryTarget[] | null {
  if (dragged.from === 'bar' && (dragged.kind === 'group' || dragged.special)) return null;
  return entries.map((entry) => {
    if (entry.group) {
      if (dragged.from === 'list' && entry.id === dragged.groupId) return 'own';
      return 'group';
    }
    return entry.special || entry.id === dragged.id ? 'slot' : 'tab';
  });
}

/** Über der Mitte welches einzelnen Tabs (seine Kennung) die Maus seit wann steht (Ticket 76). */
export interface Dwell {
  id: string;
  since: number;
}

/**
 * Das Verweilen nach einer Bewegung oder einem Zeitgeber: Steht die Maus über der Mitte desselben einzelnen Tabs wie
 * vorher, läuft es weiter; über einem anderen beginnt es neu; sonst gibt es keines.
 * @param id der einzelne Tab, über dessen Mitte die Maus jetzt steht (nur `tab` aus `entryTargets`), sonst `null`
 */
export function nextDwell(prev: Dwell | null, id: string | null, now: number): Dwell | null {
  if (id === null) return null;
  return prev?.id === id ? prev : { id, since: now };
}

/** Wie lange das Verweilen noch dauert, bis es gilt: 0, wenn es gilt; `null` ohne Verweilen. */
export function dwellLeft(dwell: Dwell | null, now: number): number | null {
  return dwell === null ? null : Math.max(0, dwell.since + DWELL_MS - now);
}

/** Wohin ein Tab in der Leiste zielt (Ticket 76): Ort, Verweilen und wie lange es noch dauert, bis es gilt. */
export interface BarAim {
  drop: DropPoint;
  dwell: Dwell | null;
  /** Nach so vielen ms die Lage neu bestimmen, weil dann das Verweilen gilt; `null`, wenn nichts aussteht. */
  wait: number | null;
}

/**
 * Wohin der gezogene Eintrag in der Leiste fällt, mit dem Verweilen über einem einzelnen Tab (Ticket 76): Vor Ablauf von
 * `DWELL_MS` und an den Rändern gilt die Einfügestelle, danach die neue Gruppe. Gruppen-Tabs nehmen sofort auf.
 * @param ids die Kennungen der Einträge, in derselben Reihenfolge wie `entries`
 */
export function aimInBar(
  x: number,
  entries: Span[],
  ids: readonly string[],
  targets: readonly EntryTarget[] | null,
  prev: Dwell | null,
  now: number,
): BarAim {
  const index = middleIndex(x, entries);
  const over = index >= 0 && targets?.[index] === 'tab' ? ids[index] : null;
  const dwell = nextDwell(prev, over, now);
  const left = dwellLeft(dwell, now);
  return { drop: dropPoint(x, entries, targets, left === 0), dwell, wait: left === 0 ? null : left };
}

/**
 * Das Ziel in der Leiste während eines Ziehens (Ticket 76, Nacharbeit nach dem Review): Verweilen und der einzelne Tab,
 * der gerade als Ziel angezeigt ist. Beim Loslassen gilt nur, was angezeigt war, nie allein die verstrichene Zeit: Ist der
 * Zeitgeber fürs Verweilen noch nicht gelaufen (Chromium arbeitet Eingaben vor Zeitgebern ab, unter Last also auch nach
 * 400 ms), zeigt die Leiste noch die Einfügemarke, und so wird auch abgelegt.
 */
export class BarAimTracker {
  private dwell: Dwell | null = null;
  /** Kennung des einzelnen Tabs, den `update` zuletzt als Ziel angezeigt hat. */
  private shownTab: string | null = null;

  /** Nach einer Bewegung, einem Scrollen oder dem Zeitgeber: was die Leiste jetzt anzeigt (wie `aimInBar`). */
  update(x: number, entries: Span[], ids: readonly string[], targets: readonly EntryTarget[] | null, now: number): BarAim {
    const aim = aimInBar(x, entries, ids, targets, this.dwell, now);
    this.dwell = aim.dwell;
    this.shownTab = aim.drop.kind === 'tab' ? ids[aim.drop.index] : null;
    return aim;
  }

  /**
   * Wohin der Tab beim Loslassen an `x` fällt: ein einzelner Tab nur, wenn er schon als Ziel angezeigt war und die Maus
   * noch über seiner Mitte steht; sonst wie ohne Verweilen.
   */
  release(x: number, entries: Span[], ids: readonly string[], targets: readonly EntryTarget[] | null): DropPoint {
    const index = middleIndex(x, entries);
    return dropPoint(x, entries, targets, index >= 0 && ids[index] === this.shownTab);
  }

  /** Die Maus ist nicht mehr über der Leiste: kein Verweilen, kein Ziel. */
  clear(): void {
    this.dwell = null;
    this.shownTab = null;
  }
}

/**
 * Die Position in der Leiste, an der ein Tab aus der Liste seiner Gruppe steht, wenn er an der Einfügestelle `slot`
 * abgelegt wird (Ticket 76; `removeTabFromGroup` mit Stelle zählt wie `moveTab` danach). Ist er der letzte Tab der
 * Gruppe, verschwindet ihr Eintrag `groupIndex`; was dahinter liegt, rückt eine Stelle vor.
 */
export function leaveIndex(slot: number, groupIndex: number, lastInGroup: boolean): number {
  return lastInGroup && groupIndex >= 0 && slot > groupIndex ? slot - 1 : slot;
}

/** Senkrechte Lage eines Eintrags der Liste im Fenster (Ticket 76). */
export interface VSpan {
  top: number;
  bottom: number;
}

/**
 * Die Einfügestelle in der Liste einer Gruppe für die Maus bei `y` (Ticket 76): vor dem ersten Eintrag, dessen Mitte sie
 * noch nicht erreicht hat; wie `dropSlot`, nur senkrecht.
 */
export function listSlot(y: number, items: readonly VSpan[]): number {
  return dropSlot(y, items.map(asSpan));
}

/**
 * Wo die waagrechte Einfügemarke in der Liste beginnt, in px ab dem Anfang ihres Inhalts (Ticket 76): an der Grenze
 * zwischen zwei Einträgen, an den Enden knapp daneben, aber immer im Inhalt; wie `markLeft`, nur senkrecht.
 * @param origin wo der Anfang des Inhalts im Fenster liegt (oberer Rand der Liste innerhalb ihres Rahmens minus Scroll-Position)
 * @param contentHeight Höhe des ganzen Inhalts (`scrollHeight`)
 */
export function markTop(slot: number, items: readonly VSpan[], origin: number, contentHeight: number): number {
  return markLeft(slot, items.map(asSpan), origin, contentHeight);
}

function asSpan(item: VSpan): Span {
  return { left: item.top, right: item.bottom };
}

/**
 * Die Position, an die der Eintrag von Position `from` beim Ablegen an der Einfügestelle `slot` kommt, wie sie der Kern
 * erwartet (`moveTab`, `moveGroup`; gezählt werden die Einträge der Leiste); `null`, wenn er an seinem Platz bliebe
 * (direkt vor oder hinter sich abgelegt).
 */
export function dropTarget(slot: number, from: number): number | null {
  const to = slot > from ? slot - 1 : slot;
  return to === from ? null : to;
}

/**
 * Wo die Einfügemarke für die Einfügestelle `slot` beginnt, in px ab dem Anfang des Inhalts der Leiste: mitten in der
 * Lücke zwischen zwei Tabs, an den Enden knapp neben dem ersten bzw. letzten Tab, aber immer im Inhalt, damit sie nicht
 * abgeschnitten wird.
 * @param origin wo der Anfang des Inhalts im Fenster liegt (linker Rand der Leiste minus Scroll-Position)
 * @param contentWidth Breite des ganzen Inhalts (`scrollWidth`)
 */
export function markLeft(slot: number, tabs: Span[], origin: number, contentWidth: number): number {
  let center: number;
  if (tabs.length === 0) center = origin;
  else if (slot <= 0) center = tabs[0].left - HALF_GAP_PX;
  else if (slot >= tabs.length) center = tabs[tabs.length - 1].right + HALF_GAP_PX;
  else center = (tabs[slot - 1].right + tabs[slot].left) / 2;
  const left = center - origin - MARK_WIDTH_PX / 2;
  return Math.max(0, Math.min(left, contentWidth - MARK_WIDTH_PX));
}

/**
 * Wie weit die Leiste beim Ziehen in diesem Bild von selbst scrollt: negativ nach links, positiv nach rechts, 0 ausserhalb
 * der Ränder. Je näher die Maus am Rand, desto schneller. Ob es in diese Richtung noch etwas zu scrollen gibt, weiss die
 * Leiste selbst.
 */
export function autoScrollStep(x: number, strip: Span): number {
  const intoLeft = strip.left + AUTO_SCROLL_EDGE_PX - x;
  if (intoLeft > 0) return -scrollSpeed(intoLeft);
  const intoRight = x - (strip.right - AUTO_SCROLL_EDGE_PX);
  if (intoRight > 0) return scrollSpeed(intoRight);
  return 0;
}

function scrollSpeed(depth: number): number {
  return Math.ceil(AUTO_SCROLL_MAX_STEP_PX * Math.min(1, depth / AUTO_SCROLL_EDGE_PX));
}
