import { describe, expect, it } from 'vitest';
import {
  aimInBar,
  AUTO_SCROLL_EDGE_PX,
  AUTO_SCROLL_MAX_STEP_PX,
  autoScrollStep,
  BarAimTracker,
  dropPoint,
  dropSlot,
  dropTarget,
  DWELL_MS,
  dwellLeft,
  entryTargets,
  inBox,
  INTO_GROUP_EDGE,
  leaveIndex,
  listSlot,
  markLeft,
  markTop,
  nextDwell,
  overStrip,
  startsDrag,
  type EntryInfo,
  type EntryTarget,
} from '../../src/renderer/tabs/tabDrag';

// Umsortieren per Ziehen: Einfügestelle, Zielposition für den Kern, Lage der Einfügemarke und Scrollen am Rand.

/** Drei Tabs à 200 px mit 5 px Abstand, die Leiste beginnt bei x = 10 (1 px Innenabstand). */
const TABS = [
  { left: 11, right: 211 },
  { left: 216, right: 416 },
  { left: 421, right: 621 },
];

describe('Umsortieren per Ziehen', () => {
  it('wird erst ab einigen Pixeln Bewegung zum Ziehen, damit Klick und Doppelklick bleiben', () => {
    expect(startsDrag({ x: 100, y: 20 }, { x: 102, y: 21 })).toBe(false);
    expect(startsDrag({ x: 100, y: 20 }, { x: 104, y: 20 })).toBe(true);
    expect(startsDrag({ x: 100, y: 20 }, { x: 100, y: 25 })).toBe(true);
  });

  it('ablegen lässt sich nur über der Leiste, nicht über Fensterknöpfen, freier Fläche oder ausserhalb des Fensters', () => {
    const strip = { left: 10, right: 622, top: 0, bottom: 44 };

    expect(overStrip({ x: 300, y: 22 }, strip)).toBe(true);
    expect(overStrip({ x: 10, y: 0 }, strip)).toBe(true);
    expect(overStrip({ x: 700, y: 22 }, strip)).toBe(false);
    expect(overStrip({ x: 300, y: 60 }, strip)).toBe(false);
    expect(overStrip({ x: 300, y: -5 }, strip)).toBe(false);
    expect(overStrip({ x: -40, y: 22 }, strip)).toBe(false);
  });

  describe('Einfügestelle', () => {
    it('vor dem ersten Tab, dessen Mitte die Maus noch nicht erreicht hat', () => {
      expect(dropSlot(0, TABS)).toBe(0);
      expect(dropSlot(110, TABS)).toBe(0);
      expect(dropSlot(111, TABS)).toBe(1);
      expect(dropSlot(300, TABS)).toBe(1);
      expect(dropSlot(520, TABS)).toBe(2);
    });

    it('hinter dem letzten Tab ab dessen Mitte', () => {
      expect(dropSlot(521, TABS)).toBe(3);
      expect(dropSlot(900, TABS)).toBe(3);
    });
  });

  describe('Zielposition für den Kern', () => {
    it('nach rechts: eine Stelle weniger, weil der Tab vorher herausgenommen wird', () => {
      expect(dropTarget(3, 0)).toBe(2);
      expect(dropTarget(2, 0)).toBe(1);
    });

    it('nach links: die Einfügestelle selbst', () => {
      expect(dropTarget(0, 2)).toBe(0);
      expect(dropTarget(1, 2)).toBe(1);
    });

    it('direkt vor oder hinter sich abgelegt bleibt der Tab, wo er ist', () => {
      expect(dropTarget(1, 1)).toBeNull();
      expect(dropTarget(2, 1)).toBeNull();
    });
  });

  describe('Ziehen auf einen Gruppen-Tab (Ticket 36)', () => {
    /**
     * Der mittlere Eintrag ist eine Gruppe; seine Mitte (25 % vom Rand) reicht von 266 bis 366. Die beiden anderen sind
     * einzelne Tabs; ohne Verweilen (Ticket 76) bilden sie keine Gruppe.
     */
    const GROUP_IN_MIDDLE: EntryTarget[] = ['tab', 'group', 'tab'];

    it('ein Tab über der Mitte des Gruppen-Tabs kommt in die Gruppe', () => {
      expect(dropPoint(266, TABS, GROUP_IN_MIDDLE)).toEqual({ kind: 'group', index: 1 });
      expect(dropPoint(316, TABS, GROUP_IN_MIDDLE)).toEqual({ kind: 'group', index: 1 });
      expect(dropPoint(366, TABS, GROUP_IN_MIDDLE)).toEqual({ kind: 'group', index: 1 });
    });

    it('nahe am Rand des Gruppen-Tabs und zwischen zwei Einträgen wird wie bisher umsortiert', () => {
      expect(dropPoint(240, TABS, GROUP_IN_MIDDLE)).toEqual({ kind: 'slot', slot: 1 });
      expect(dropPoint(390, TABS, GROUP_IN_MIDDLE)).toEqual({ kind: 'slot', slot: 2 });
      expect(dropPoint(213, TABS, GROUP_IN_MIDDLE)).toEqual({ kind: 'slot', slot: 1 });
    });

    it('über einem einzelnen Tab entsteht ohne Verweilen keine Gruppe', () => {
      expect(dropPoint(111, TABS, GROUP_IN_MIDDLE)).toEqual({ kind: 'slot', slot: 1 });
      expect(dropPoint(521, TABS, GROUP_IN_MIDDLE)).toEqual({ kind: 'slot', slot: 3 });
    });

    it('eine gezogene Gruppe kommt in keine andere Gruppe, sie wird nur umsortiert', () => {
      expect(dropPoint(316, TABS, null)).toEqual({ kind: 'slot', slot: 2 });
      expect(dropPoint(300, TABS, null)).toEqual({ kind: 'slot', slot: 1 });
    });

    it('die Mitte ist die Hälfte der Breite', () => {
      expect(INTO_GROUP_EDGE).toBe(0.25);
    });
  });

  describe('Gruppe aus zwei Tabs: Verweilen über der Mitte eines einzelnen Tabs (Ticket 76)', () => {
    const IDS = ['a', 'b', 'c'];
    const SINGLES: EntryTarget[] = ['tab', 'tab', 'tab'];

    it('vor Ablauf gilt die Einfügestelle, danach die neue Gruppe mit diesem Tab', () => {
      const first = aimInBar(300, TABS, IDS, SINGLES, null, 1000);
      expect(first).toEqual({ drop: { kind: 'slot', slot: 1 }, dwell: { id: 'b', since: 1000 }, wait: DWELL_MS });

      const almost = aimInBar(310, TABS, IDS, SINGLES, first.dwell, 1000 + DWELL_MS - 1);
      expect(almost).toEqual({ drop: { kind: 'slot', slot: 1 }, dwell: { id: 'b', since: 1000 }, wait: 1 });

      const done = aimInBar(320, TABS, IDS, SINGLES, almost.dwell, 1000 + DWELL_MS);
      expect(done).toEqual({ drop: { kind: 'tab', index: 1 }, dwell: { id: 'b', since: 1000 }, wait: null });
      // Später, solange die Maus über derselben Mitte bleibt, gilt es weiter.
      expect(aimInBar(270, TABS, IDS, SINGLES, done.dwell, 5000).drop).toEqual({ kind: 'tab', index: 1 });
    });

    it('rund 400 ms', () => {
      expect(DWELL_MS).toBe(400);
      expect(dwellLeft(null, 0)).toBeNull();
      expect(dwellLeft({ id: 'b', since: 100 }, 100)).toBe(400);
      expect(dwellLeft({ id: 'b', since: 100 }, 499)).toBe(1);
      expect(dwellLeft({ id: 'b', since: 100 }, 500)).toBe(0);
      expect(dwellLeft({ id: 'b', since: 100 }, 9000)).toBe(0);
    });

    it('an den Rändern gilt immer die Einfügestelle, und das Verweilen beginnt beim Zurückkehren von vorn', () => {
      const dwelled = aimInBar(300, TABS, IDS, SINGLES, { id: 'b', since: 0 }, 1000);
      expect(dwelled.drop).toEqual({ kind: 'tab', index: 1 });

      // Die Mitte reicht von 266 bis 366; davor und dahinter der Rand.
      const edge = aimInBar(265, TABS, IDS, SINGLES, dwelled.dwell, 1001);
      expect(edge).toEqual({ drop: { kind: 'slot', slot: 1 }, dwell: null, wait: null });
      expect(aimInBar(367, TABS, IDS, SINGLES, dwelled.dwell, 1001).drop).toEqual({ kind: 'slot', slot: 2 });
      expect(aimInBar(213, TABS, IDS, SINGLES, dwelled.dwell, 1001).drop).toEqual({ kind: 'slot', slot: 1 });

      const back = aimInBar(266, TABS, IDS, SINGLES, edge.dwell, 1002);
      expect(back).toEqual({ drop: { kind: 'slot', slot: 1 }, dwell: { id: 'b', since: 1002 }, wait: DWELL_MS });
    });

    it('über einem anderen Tab beginnt es neu', () => {
      const overB = aimInBar(300, TABS, IDS, SINGLES, null, 0);
      const overC = aimInBar(520, TABS, IDS, SINGLES, overB.dwell, 350);
      expect(overC).toEqual({ drop: { kind: 'slot', slot: 2 }, dwell: { id: 'c', since: 350 }, wait: DWELL_MS });
      expect(aimInBar(520, TABS, IDS, SINGLES, overC.dwell, 749).drop).toEqual({ kind: 'slot', slot: 2 });
      expect(aimInBar(520, TABS, IDS, SINGLES, overC.dwell, 750).drop).toEqual({ kind: 'tab', index: 2 });
      expect(nextDwell({ id: 'b', since: 0 }, 'b', 99)).toEqual({ id: 'b', since: 0 });
      expect(nextDwell({ id: 'b', since: 0 }, null, 99)).toBeNull();
    });

    it('Loslassen gilt für das angezeigte Ziel, nie allein für die verstrichene Zeit (Nacharbeit nach dem Review)', () => {
      const tracker = new BarAimTracker();
      // Die Maus kam vor etwas mehr als 400 ms über die Mitte von b; der Zeitgeber fürs Verweilen ist noch nicht gelaufen
      // (unter Last arbeitet Chromium das Loslassen vor ihm ab). Die Leiste zeigt noch die Einfügemarke.
      const arrived = performance.now() - (DWELL_MS + 10);
      expect(tracker.update(300, TABS, IDS, SINGLES, arrived).drop).toEqual({ kind: 'slot', slot: 1 });
      expect(tracker.release(300, TABS, IDS, SINGLES)).toEqual({ kind: 'slot', slot: 1 });

      // Hat der Zeitgeber b als Ziel angezeigt, gilt es auch beim Loslassen, solange die Maus über seiner Mitte steht.
      expect(tracker.update(300, TABS, IDS, SINGLES, arrived + DWELL_MS).drop).toEqual({ kind: 'tab', index: 1 });
      expect(tracker.release(310, TABS, IDS, SINGLES)).toEqual({ kind: 'tab', index: 1 });
      expect(tracker.release(250, TABS, IDS, SINGLES)).toEqual({ kind: 'slot', slot: 1 });
      expect(tracker.release(520, TABS, IDS, SINGLES)).toEqual({ kind: 'slot', slot: 2 });

      // Verlässt die Maus die Leiste, gilt nichts mehr davon.
      tracker.clear();
      expect(tracker.release(300, TABS, IDS, SINGLES)).toEqual({ kind: 'slot', slot: 1 });
    });

    it('ein Gruppen-Tab nimmt sofort auf, ohne Verweilen', () => {
      const aim = aimInBar(300, TABS, IDS, ['tab', 'group', 'tab'], null, 0);
      expect(aim).toEqual({ drop: { kind: 'group', index: 1 }, dwell: null, wait: null });
    });

    it('eine gezogene Gruppe bildet nie eine Gruppe, auch nach langem Verweilen', () => {
      const entries: EntryInfo[] = [
        { id: 'a', group: false, special: false },
        { id: 'g', group: true, special: false },
        { id: 'c', group: false, special: false },
      ];
      const targets = entryTargets(entries, { from: 'bar', kind: 'group', id: 'g', special: false });
      expect(targets).toBeNull();
      expect(aimInBar(110, TABS, IDS, targets, { id: 'a', since: 0 }, 60_000)).toEqual({
        drop: { kind: 'slot', slot: 0 },
        dwell: null,
        wait: null,
      });
      expect(aimInBar(520, TABS, IDS, targets, null, 0).drop).toEqual({ kind: 'slot', slot: 2 });
    });

    it('der Aufgaben-Tab kommt in keine Gruppe, weder gezogen noch als Ziel', () => {
      const entries: EntryInfo[] = [
        { id: 'a', group: false, special: false },
        { id: 'tasks', group: false, special: true },
        { id: 'c', group: false, special: false },
      ];
      // Als Ziel: nur Einfügestellen davor und dahinter.
      const targets = entryTargets(entries, { from: 'bar', kind: 'tab', id: 'c', special: false });
      expect(targets).toEqual(['tab', 'slot', 'slot']);
      expect(aimInBar(300, TABS, ['a', 'tasks', 'c'], targets, { id: 'tasks', since: 0 }, 9000).drop).toEqual({
        kind: 'slot',
        slot: 1,
      });
      // Gezogen: nur umsortieren.
      expect(entryTargets(entries, { from: 'bar', kind: 'tab', id: 'tasks', special: true })).toBeNull();
    });

    it('der gezogene Tab selbst ist kein Ziel; Gruppen nehmen auf, einzelne Tabs nach dem Verweilen', () => {
      const entries: EntryInfo[] = [
        { id: 'a', group: false, special: false },
        { id: 'g', group: true, special: false },
        { id: 'c', group: false, special: false },
      ];
      expect(entryTargets(entries, { from: 'bar', kind: 'tab', id: 'c', special: false })).toEqual([
        'tab',
        'group',
        'slot',
      ]);
    });
  });

  describe('Ziehen aus der Liste einer Gruppe (Ticket 76)', () => {
    /** Vier Einträge à 30 px untereinander, die Liste beginnt bei y = 50 (Rahmen 1 px, Innenabstand 5 px). */
    const ITEMS = [
      { top: 56, bottom: 86 },
      { top: 86, bottom: 116 },
      { top: 116, bottom: 146 },
      { top: 146, bottom: 176 },
    ];
    const ENTRIES: EntryInfo[] = [
      { id: 'a', group: false, special: false },
      { id: 'g', group: true, special: false },
      { id: 'h', group: true, special: false },
    ];

    it('Einfügestelle in der Liste: vor dem ersten Eintrag, dessen Mitte die Maus noch nicht erreicht hat', () => {
      expect(listSlot(40, ITEMS)).toBe(0);
      expect(listSlot(70, ITEMS)).toBe(0);
      expect(listSlot(71, ITEMS)).toBe(1);
      expect(listSlot(130, ITEMS)).toBe(2);
      expect(listSlot(161, ITEMS)).toBe(4);
      expect(listSlot(400, ITEMS)).toBe(4);
    });

    it('die waagrechte Marke steht auf der Grenze zwischen zwei Einträgen, an den Enden knapp daneben', () => {
      // Der Inhalt beginnt bei y = 51 (innerhalb des Rahmens), 192 px hoch; die Marke ist 2 px hoch.
      expect(markTop(1, ITEMS, 51, 192)).toBe(34);
      expect(markTop(0, ITEMS, 51, 192)).toBe(1.5);
      expect(markTop(4, ITEMS, 51, 192)).toBe(126.5);
      // Gescrollt um 20 px: Die Einträge stehen höher, der Inhalt beginnt bei 51 - 20.
      const scrolled = ITEMS.map((i) => ({ top: i.top - 20, bottom: i.bottom - 20 }));
      expect(markTop(1, scrolled, 31, 192)).toBe(34);
    });

    it('die Stelle in der Gruppe für den Kern wie beim Umsortieren der Leiste', () => {
      // Der zweite Eintrag (1) ganz nach vorne, ans Ende, an seinen Platz.
      expect(dropTarget(0, 1)).toBe(0);
      expect(dropTarget(4, 1)).toBe(3);
      expect(dropTarget(1, 1)).toBeNull();
      expect(dropTarget(2, 1)).toBeNull();
    });

    it('über der Liste oder nicht', () => {
      const list = { left: 200, right: 450, top: 50, bottom: 230 };
      expect(inBox({ x: 300, y: 100 }, list)).toBe(true);
      expect(inBox({ x: 300, y: 30 }, list)).toBe(false);
      expect(inBox({ x: 460, y: 100 }, list)).toBe(false);
    });

    it('über dem eigenen Gruppen-Tab gilt nichts, auch nicht an seinen Rändern; andere Gruppen nehmen auf', () => {
      const targets = entryTargets(ENTRIES, { from: 'list', id: 'w', groupId: 'g' });
      expect(targets).toEqual(['tab', 'own', 'group']);
      for (const x of [216, 230, 316, 400, 416]) {
        expect(dropPoint(x, TABS, targets, true), String(x)).toEqual({ kind: 'none' });
      }
      expect(dropPoint(520, TABS, targets)).toEqual({ kind: 'group', index: 2 });
      expect(dropPoint(213, TABS, targets)).toEqual({ kind: 'slot', slot: 1 });
      expect(dropPoint(418, TABS, targets)).toEqual({ kind: 'slot', slot: 2 });
      expect(dropPoint(110, TABS, targets, true)).toEqual({ kind: 'tab', index: 0 });
    });

    it('die Position in der Leiste nach dem Herausziehen; mit dem letzten Tab verschwindet die Gruppe', () => {
      // Leiste: a, g (die eigene Gruppe an 1), h. Die Gruppe bleibt: die Einfügestelle selbst.
      expect(leaveIndex(0, 1, false)).toBe(0);
      expect(leaveIndex(1, 1, false)).toBe(1);
      expect(leaveIndex(2, 1, false)).toBe(2);
      expect(leaveIndex(3, 1, false)).toBe(3);
      // Der letzte Tab: Hinter der Gruppe rückt alles eine Stelle vor; direkt davor oder dahinter steht er an ihrer Stelle.
      expect(leaveIndex(0, 1, true)).toBe(0);
      expect(leaveIndex(1, 1, true)).toBe(1);
      expect(leaveIndex(2, 1, true)).toBe(1);
      expect(leaveIndex(3, 1, true)).toBe(2);
    });
  });

  describe('Einfügemarke', () => {
    it('steht mitten in der Lücke zwischen zwei Tabs, auch bei gescrollter Leiste', () => {
      // Lücke 211 … 216, Mitte 213,5; die Marke ist 2 px breit. Der Inhalt beginnt bei x = 10.
      expect(markLeft(1, TABS, 10, 613)).toBe(202.5);
      // 150 px gescrollt: Die Tabs stehen weiter links, der Anfang des Inhalts liegt bei 10 - 150.
      const scrolled = TABS.map((t) => ({ left: t.left - 150, right: t.right - 150 }));
      expect(markLeft(1, scrolled, -140, 613)).toBe(202.5);
    });

    it('an den Enden knapp neben dem ersten bzw. letzten Tab, aber nie abgeschnitten', () => {
      expect(markLeft(0, TABS, 10, 613)).toBe(0);
      expect(markLeft(3, TABS, 10, 613)).toBe(611);
      expect(markLeft(3, TABS, 10, 700)).toBe(612.5);
    });
  });

  describe('Scrollen am Rand einer überlaufenden Leiste', () => {
    const strip = { left: 10, right: 610 };

    it('nach links am linken, nach rechts am rechten Rand, schneller je näher am Rand', () => {
      expect(autoScrollStep(10, strip)).toBe(-AUTO_SCROLL_MAX_STEP_PX);
      expect(autoScrollStep(10 + AUTO_SCROLL_EDGE_PX / 2, strip)).toBe(-AUTO_SCROLL_MAX_STEP_PX / 2);
      expect(autoScrollStep(610, strip)).toBe(AUTO_SCROLL_MAX_STEP_PX);
      expect(autoScrollStep(610 - AUTO_SCROLL_EDGE_PX / 2, strip)).toBe(AUTO_SCROLL_MAX_STEP_PX / 2);
    });

    it('in der Mitte nicht', () => {
      expect(autoScrollStep(10 + AUTO_SCROLL_EDGE_PX, strip)).toBe(0);
      expect(autoScrollStep(300, strip)).toBe(0);
      expect(autoScrollStep(610 - AUTO_SCROLL_EDGE_PX, strip)).toBe(0);
    });
  });
});
