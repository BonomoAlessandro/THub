import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createGhost } from '../../src/renderer/tabs/dragDom';
import {
  AUTO_SCROLL_EDGE_PX,
  AUTO_SCROLL_MAX_STEP_PX,
  autoScrollStep,
  currentDragged,
  dropSlot,
  dropTarget,
  DWELL_MS,
  dwellLeft,
  dwellTarget,
  entryBlocks,
  inBox,
  INTO_GROUP_EDGE,
  leaveIndex,
  nextDwell,
  sideCommand,
  sideDrop,
  sideMark,
  SideAimTracker,
  startsDrag,
  type SideDragged,
  type SideRow,
} from '../../src/renderer/tabs/sidebar/sideDrag';

// Ziehen in der Seitenleiste (Ticket 77): wohin ein Eintrag senkrecht fällt, welcher Befehl aus Ticket 76 daraus
// an den Kern geht, Verweilen, Einfügemarke und die Lage beim Loslassen; dazu die Grundrechnungen, die seit Ticket 80
// auch die Tab-Leiste von hier nimmt (Schwelle, Einfügestelle, Zielposition, Verweilen, Scrollen am Rand), und am CSS,
// dass das Abbild fest an der Maus steht (Ticket 79), und ebenso das der Tab-Leiste, deckend auch beim angezeigten Tab (Ticket 80).

/**
 * Die Seitenleiste von oben nach unten: `a` und `b` einzeln, die aufgeklappte Gruppe `g` mit `x` und `y`, der
 * Aufgaben-Tab und die zugeklappte Gruppe `h`. Tabs 40 px hoch, Kopfzeilen 28 bzw. 32 px, 2 px Abstand.
 */
const ROWS: SideRow[] = [
  { kind: 'tab', tabId: 'a', entry: 0, special: false, top: 0, bottom: 40 },
  { kind: 'tab', tabId: 'b', entry: 1, special: false, top: 42, bottom: 82 },
  { kind: 'head', groupId: 'g', entry: 2, open: true, top: 84, bottom: 112 },
  { kind: 'member', tabId: 'x', groupId: 'g', entry: 2, index: 0, last: false, top: 114, bottom: 154 },
  { kind: 'member', tabId: 'y', groupId: 'g', entry: 2, index: 1, last: true, top: 156, bottom: 196 },
  { kind: 'tab', tabId: 'tasks', entry: 3, special: true, top: 198, bottom: 238 },
  { kind: 'head', groupId: 'h', entry: 4, open: false, top: 240, bottom: 272 },
];

const A: SideDragged = { kind: 'tab', tabId: 'a', entry: 0, special: false };
const X: SideDragged = { kind: 'member', tabId: 'x', groupId: 'g', entry: 2, index: 0, size: 2 };
const Y: SideDragged = { kind: 'member', tabId: 'y', groupId: 'g', entry: 2, index: 1, size: 2 };
const G: SideDragged = { kind: 'group', groupId: 'g', entry: 2 };
const TASKS: SideDragged = { kind: 'tab', tabId: 'tasks', entry: 3, special: true };

/** Der Befehl, wenn `dragged` an der Höhe `y` losgelassen wird; `dwelled` hat dort lange genug verweilt. */
function dropAt(dragged: SideDragged, y: number, dwelled: string | null = null) {
  return sideCommand(dragged, sideDrop(y, ROWS, dragged, dwelled));
}

describe('Seitenleiste: umsortieren zwischen den Einträgen', () => {
  it('obere Hälfte eines Tabs davor, untere dahinter; an den eigenen Platz ändert nichts', () => {
    expect(sideDrop(60, ROWS, A)).toEqual({ kind: 'slot', slot: 1 });
    expect(dropAt(A, 60)).toBeNull();
    expect(sideDrop(70, ROWS, A)).toEqual({ kind: 'slot', slot: 2 });
    expect(dropAt(A, 70)).toEqual({ type: 'moveTab', tabId: 'a', index: 1 });
    // Über dem Aufgaben-Tab nur davor oder dahinter, wie in der Leiste.
    expect(dropAt(A, 230)).toEqual({ type: 'moveTab', tabId: 'a', index: 3 });
  });

  it('über der ersten Zeile an den Anfang, unter der letzten ans Ende, in der Lücke über einer Zeile davor', () => {
    const B: SideDragged = { kind: 'tab', tabId: 'b', entry: 1, special: false };
    expect(sideDrop(-5, ROWS, B)).toEqual({ kind: 'slot', slot: 0 });
    expect(dropAt(B, -5)).toEqual({ type: 'moveTab', tabId: 'b', index: 0 });
    expect(sideDrop(300, ROWS, B)).toEqual({ kind: 'slot', slot: 5 });
    expect(dropAt(B, 300)).toEqual({ type: 'moveTab', tabId: 'b', index: 4 });
    expect(sideDrop(41, ROWS, A)).toEqual({ kind: 'slot', slot: 1 });
  });

  it('eine Gruppe wandert als Block, nie in eine Gruppe und bildet keine', () => {
    expect(entryBlocks(ROWS)).toEqual([
      { left: 0, right: 40 },
      { left: 42, right: 82 },
      { left: 84, right: 196 },
      { left: 198, right: 238 },
      { left: 240, right: 272 },
    ]);
    expect(dropAt(G, 10)).toEqual({ type: 'moveGroup', groupId: 'g', index: 0 });
    // Mitten im eigenen Block: an ihrem Platz.
    expect(dropAt(G, 100)).toBeNull();
    expect(dropAt(G, 220)).toEqual({ type: 'moveGroup', groupId: 'g', index: 3 });
    // Über der Mitte eines Tabs, auch nach dem Verweilen, und über einer Kopfzeile: nur umsortieren.
    expect(sideDrop(62, ROWS, G, 'b').kind).toBe('slot');
    expect(sideDrop(256, ROWS, G).kind).toBe('slot');
    expect(dwellTarget(62, ROWS, G)).toBeNull();
  });

  it('der Aufgaben-Tab wird nur umsortiert: keine Gruppe, kein Hineinschieben', () => {
    expect(dwellTarget(62, ROWS, TASKS)).toBeNull();
    expect(sideDrop(62, ROWS, TASKS, 'b')).toEqual({ kind: 'slot', slot: 2 });
    expect(sideDrop(98, ROWS, TASKS)).toEqual({ kind: 'slot', slot: 2 });
    expect(dropAt(TASKS, 10)).toEqual({ type: 'moveTab', tabId: 'tasks', index: 0 });
    // Kein Tab bildet mit ihm eine Gruppe.
    expect(dwellTarget(218, ROWS, A)).toBeNull();
    expect(sideDrop(218, ROWS, A, 'tasks').kind).toBe('slot');
  });
});

describe('Seitenleiste: Gruppe aus zwei Tabs (mit Verweilen)', () => {
  it('über der Mitte eines einzelnen Tabs erst nach dem Verweilen die neue Gruppe, sonst die Einfügestelle', () => {
    expect(dwellTarget(62, ROWS, A)).toBe('b');
    expect(sideDrop(62, ROWS, A)).toEqual({ kind: 'slot', slot: 2 });
    expect(sideDrop(62, ROWS, A, 'b')).toEqual({ kind: 'tab', tabId: 'b' });
    expect(dropAt(A, 62, 'b')).toEqual({ type: 'groupTabs', targetTabId: 'b', tabId: 'a' });
  });

  it('am Rand eines Tabs nie, über sich selbst nie, über einem anderen als dem verweilten nie', () => {
    expect(dwellTarget(46, ROWS, A)).toBeNull();
    expect(sideDrop(46, ROWS, A, 'b')).toEqual({ kind: 'slot', slot: 1 });
    expect(dwellTarget(78, ROWS, A)).toBeNull();
    expect(dwellTarget(20, ROWS, A)).toBeNull();
    const B: SideDragged = { kind: 'tab', tabId: 'b', entry: 1, special: false };
    expect(sideDrop(20, ROWS, B, 'b')).toEqual({ kind: 'slot', slot: 1 });
  });

  it('ein Tab aus einer Gruppe bildet mit einem einzelnen Tab eine neue Gruppe', () => {
    expect(dwellTarget(62, ROWS, X)).toBe('b');
    expect(dropAt(X, 62, 'b')).toEqual({ type: 'groupTabs', targetTabId: 'b', tabId: 'x' });
  });

  it('ein Tab in einer Gruppe ist nie Ziel fürs Verweilen', () => {
    expect(dwellTarget(134, ROWS, A)).toBeNull();
    expect(sideDrop(134, ROWS, A, 'x')).toEqual({ kind: 'inGroup', groupId: 'g', slot: 1 });
  });
});

describe('Seitenleiste: in eine Gruppe', () => {
  it('Kopfzeile: oben vor die Gruppe, Mitte sofort ans Ende, unten an die erste Stelle der aufgeklappten', () => {
    expect(sideDrop(86, ROWS, A)).toEqual({ kind: 'slot', slot: 2 });
    expect(dropAt(A, 86)).toEqual({ type: 'moveTab', tabId: 'a', index: 1 });
    expect(sideDrop(98, ROWS, A)).toEqual({ kind: 'group', groupId: 'g' });
    expect(dropAt(A, 98)).toEqual({ type: 'moveTabToGroup', tabId: 'a', groupId: 'g' });
    expect(sideDrop(110, ROWS, A)).toEqual({ kind: 'inGroup', groupId: 'g', slot: 0 });
    expect(dropAt(A, 110)).toEqual({ type: 'moveTabToGroup', tabId: 'a', groupId: 'g', index: 0 });
  });

  it('zugeklappte Gruppe: Mitte ans Ende, unten dahinter', () => {
    expect(dropAt(A, 256)).toEqual({ type: 'moveTabToGroup', tabId: 'a', groupId: 'h' });
    expect(sideDrop(270, ROWS, A)).toEqual({ kind: 'slot', slot: 5 });
    expect(dropAt(A, 270)).toEqual({ type: 'moveTab', tabId: 'a', index: 4 });
  });

  it('zwischen den Tabs einer Gruppe an diese Stelle; im unteren Viertel ihres letzten Tabs hinter die Gruppe', () => {
    expect(sideDrop(120, ROWS, A)).toEqual({ kind: 'inGroup', groupId: 'g', slot: 0 });
    expect(dropAt(A, 150)).toEqual({ type: 'moveTabToGroup', tabId: 'a', groupId: 'g', index: 1 });
    expect(sideDrop(170, ROWS, A)).toEqual({ kind: 'inGroup', groupId: 'g', slot: 1 });
    expect(dropAt(A, 182)).toEqual({ type: 'moveTabToGroup', tabId: 'a', groupId: 'g', index: 2 });
    expect(sideDrop(190, ROWS, A)).toEqual({ kind: 'slot', slot: 3 });
    expect(dropAt(A, 190)).toEqual({ type: 'moveTab', tabId: 'a', index: 2 });
  });
});

describe('Seitenleiste: in der Gruppe umsortieren und aus ihr heraus', () => {
  it('in der eigenen Gruppe an eine andere Stelle; an den eigenen Platz ändert nichts', () => {
    expect(dropAt(X, 182)).toEqual({ type: 'moveTabToGroup', tabId: 'x', groupId: 'g', index: 1 });
    expect(dropAt(X, 120)).toBeNull();
    expect(dropAt(X, 150)).toBeNull();
    expect(dropAt(Y, 120)).toEqual({ type: 'moveTabToGroup', tabId: 'y', groupId: 'g', index: 0 });
  });

  it('die eigene Kopfzeile: obere Hälfte vor die Gruppe hinaus, untere an die erste Stelle', () => {
    expect(sideDrop(90, ROWS, X)).toEqual({ kind: 'slot', slot: 2 });
    expect(dropAt(X, 90)).toEqual({ type: 'removeTabFromGroup', tabId: 'x', index: 2 });
    // Die Mitte der eigenen Kopfzeile schiebt nicht ans Ende der eigenen Gruppe.
    expect(sideDrop(100, ROWS, Y)).toEqual({ kind: 'inGroup', groupId: 'g', slot: 0 });
    expect(dropAt(Y, 100)).toEqual({ type: 'moveTabToGroup', tabId: 'y', groupId: 'g', index: 0 });
    expect(dropAt(X, 100)).toBeNull();
  });

  it('zwischen einzelne Einträge: einzeln an diese Stelle der Leiste', () => {
    expect(dropAt(X, 60)).toEqual({ type: 'removeTabFromGroup', tabId: 'x', index: 1 });
    expect(dropAt(X, 230)).toEqual({ type: 'removeTabFromGroup', tabId: 'x', index: 4 });
    expect(dropAt(Y, 190)).toEqual({ type: 'removeTabFromGroup', tabId: 'y', index: 3 });
  });

  it('der letzte Tab einer Gruppe: Die Gruppe verschwindet, was dahinter liegt, rückt vor', () => {
    const rows: SideRow[] = [
      { kind: 'tab', tabId: 'a', entry: 0, special: false, top: 0, bottom: 40 },
      { kind: 'head', groupId: 'g', entry: 1, open: true, top: 42, bottom: 70 },
      { kind: 'member', tabId: 'x', groupId: 'g', entry: 1, index: 0, last: true, top: 72, bottom: 112 },
      { kind: 'tab', tabId: 'b', entry: 2, special: false, top: 114, bottom: 154 },
    ];
    const only: SideDragged = { kind: 'member', tabId: 'x', groupId: 'g', entry: 1, index: 0, size: 1 };
    expect(sideCommand(only, sideDrop(150, rows, only))).toEqual({ type: 'removeTabFromGroup', tabId: 'x', index: 2 });
    expect(sideCommand(only, sideDrop(5, rows, only))).toEqual({ type: 'removeTabFromGroup', tabId: 'x', index: 0 });
  });

  it('in eine andere Gruppe: Kopfzeile ans Ende', () => {
    expect(dropAt(X, 256)).toEqual({ type: 'moveTabToGroup', tabId: 'x', groupId: 'h' });
  });
});

describe('Seitenleiste: Verweilen und Loslassen', () => {
  it('vor Ablauf die Einfügestelle, danach die neue Gruppe; abgelegt wird nur, was angezeigt war', () => {
    const tracker = new SideAimTracker();
    const t0 = 1000;
    const first = tracker.update(62, ROWS, A, t0);
    expect(first.drop).toEqual({ kind: 'slot', slot: 2 });
    expect(first.wait).toBe(DWELL_MS);
    expect(tracker.update(63, ROWS, A, t0 + 150).wait).toBe(DWELL_MS - 150);
    // Der Zeitgeber ist noch nicht gelaufen: Loslassen nach Ablauf ergibt trotzdem die angezeigte Einfügestelle.
    expect(tracker.release(63, ROWS, A)).toEqual({ kind: 'slot', slot: 2 });
    const due = tracker.update(63, ROWS, A, t0 + DWELL_MS);
    expect(due).toEqual({ drop: { kind: 'tab', tabId: 'b' }, dwell: { id: 'b', since: t0 }, wait: null });
    expect(tracker.release(60, ROWS, A)).toEqual({ kind: 'tab', tabId: 'b' });
    // Am Rand oder über einem anderen Tab gilt das Ziel nicht mehr.
    expect(tracker.release(46, ROWS, A)).toEqual({ kind: 'slot', slot: 1 });
    expect(tracker.release(20, ROWS, X)).toEqual({ kind: 'slot', slot: 1 });
  });

  it('über einem anderen Tab beginnt das Verweilen neu; ausserhalb der Liste gibt es keines', () => {
    const tracker = new SideAimTracker();
    const X2: SideDragged = { kind: 'member', tabId: 'x', groupId: 'g', entry: 2, index: 0, size: 2 };
    tracker.update(20, ROWS, X2, 0);
    expect(tracker.update(62, ROWS, X2, 300).dwell).toEqual({ id: 'b', since: 300 });
    expect(tracker.update(62, ROWS, X2, 600).drop).toEqual({ kind: 'slot', slot: 2 });
    expect(tracker.update(62, ROWS, X2, 700).drop).toEqual({ kind: 'tab', tabId: 'b' });
    tracker.clear();
    expect(tracker.release(62, ROWS, X2)).toEqual({ kind: 'slot', slot: 2 });
  });

  it('Kopfzeilen nehmen sofort auf, ohne Zeitgeber', () => {
    const aim = new SideAimTracker().update(98, ROWS, A, 0);
    expect(aim).toEqual({ drop: { kind: 'group', groupId: 'g' }, dwell: null, wait: null });
  });
});

describe('Seitenleiste: Einfügemarke und Lage beim Loslassen', () => {
  it('die Marke steht mitten in der Lücke, zwischen den Tabs einer Gruppe eingerückt', () => {
    expect(sideMark({ kind: 'slot', slot: 2 }, ROWS)).toEqual({ y: 83, inGroup: false });
    expect(sideMark({ kind: 'slot', slot: 0 }, ROWS)).toEqual({ y: -1, inGroup: false });
    expect(sideMark({ kind: 'slot', slot: 5 }, ROWS)).toEqual({ y: 273, inGroup: false });
    expect(sideMark({ kind: 'inGroup', groupId: 'g', slot: 0 }, ROWS)).toEqual({ y: 113, inGroup: true });
    expect(sideMark({ kind: 'inGroup', groupId: 'g', slot: 1 }, ROWS)).toEqual({ y: 155, inGroup: true });
    expect(sideMark({ kind: 'inGroup', groupId: 'g', slot: 2 }, ROWS)).toEqual({ y: 197, inGroup: true });
    // Ein hervorgehobenes Ziel statt der Marke.
    expect(sideMark({ kind: 'group', groupId: 'g' }, ROWS)).toBeNull();
    expect(sideMark({ kind: 'tab', tabId: 'b' }, ROWS)).toBeNull();
  });

  it('beim Loslassen zählt die Lage von jetzt; ein verschwundener Eintrag legt nichts ab', () => {
    const moved: SideRow[] = [
      { kind: 'tab', tabId: 'new', entry: 0, special: false, top: 0, bottom: 40 },
      ...ROWS.map((row) => ({ ...row, entry: row.entry + 1, top: row.top + 42, bottom: row.bottom + 42 })),
    ];
    expect(currentDragged(A, moved)).toEqual({ ...A, entry: 1 });
    expect(currentDragged(G, moved)).toEqual({ ...G, entry: 3 });
    expect(currentDragged(Y, moved)).toEqual({ ...Y, entry: 3 });
    expect(currentDragged(A, ROWS.slice(1))).toBeNull();
    expect(currentDragged(G, ROWS.slice(0, 2))).toBeNull();
    // Ist ein Tab der Gruppe geschlossen worden, zählt sie nur noch die übrigen.
    const without = ROWS.filter((row) => !(row.kind === 'member' && row.tabId === 'y'));
    expect(currentDragged(X, without)).toEqual({ ...X, size: 1 });
  });
});

describe('Grundrechnungen fürs Ziehen, für Seitenleiste und Tab-Leiste (Ticket 80)', () => {
  /** Drei Zeilen à 40 px mit 2 px Abstand, die Liste beginnt bei y = 10. */
  const BLOCKS = [
    { left: 10, right: 50 },
    { left: 52, right: 92 },
    { left: 94, right: 134 },
  ];

  it('wird erst ab einigen Pixeln Bewegung zum Ziehen, damit Klick und Doppelklick bleiben', () => {
    expect(startsDrag({ x: 100, y: 20 }, { x: 102, y: 21 })).toBe(false);
    expect(startsDrag({ x: 100, y: 20 }, { x: 104, y: 20 })).toBe(true);
    expect(startsDrag({ x: 100, y: 20 }, { x: 100, y: 25 })).toBe(true);
  });

  it('abgelegt wird nur über der Liste', () => {
    const list = { left: 0, right: 240, top: 80, bottom: 700 };
    expect(inBox({ x: 120, y: 300 }, list)).toBe(true);
    expect(inBox({ x: 0, y: 80 }, list)).toBe(true);
    expect(inBox({ x: 120, y: 60 }, list)).toBe(false);
    expect(inBox({ x: 300, y: 300 }, list)).toBe(false);
  });

  it('Einfügestelle: vor dem ersten Block, dessen Mitte die Maus noch nicht erreicht hat; ab der Mitte des letzten dahinter', () => {
    expect(dropSlot(0, BLOCKS)).toBe(0);
    expect(dropSlot(29, BLOCKS)).toBe(0);
    expect(dropSlot(30, BLOCKS)).toBe(1);
    expect(dropSlot(113, BLOCKS)).toBe(2);
    expect(dropSlot(114, BLOCKS)).toBe(3);
    expect(dropSlot(900, BLOCKS)).toBe(3);
  });

  describe('Zielposition für den Kern', () => {
    it('nach unten: eine Stelle weniger, weil der Eintrag vorher herausgenommen wird', () => {
      expect(dropTarget(3, 0)).toBe(2);
      expect(dropTarget(2, 0)).toBe(1);
    });

    it('nach oben: die Einfügestelle selbst', () => {
      expect(dropTarget(0, 2)).toBe(0);
      expect(dropTarget(1, 2)).toBe(1);
    });

    it('direkt vor oder hinter sich abgelegt bleibt der Eintrag, wo er ist', () => {
      expect(dropTarget(1, 1)).toBeNull();
      expect(dropTarget(2, 1)).toBeNull();
    });
  });

  it('die Position nach dem Herausziehen aus einer Gruppe; mit dem letzten Tab verschwindet die Gruppe', () => {
    // Einträge: a, g (die eigene Gruppe an 1), h. Die Gruppe bleibt: die Einfügestelle selbst.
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

  it('die Mitte einer Zeile ist die Hälfte ihrer Höhe', () => {
    expect(INTO_GROUP_EDGE).toBe(0.25);
  });

  it('Verweilen: rund 400 ms; über demselben Tab läuft es weiter, über einem anderen beginnt es neu', () => {
    expect(DWELL_MS).toBe(400);
    expect(dwellLeft(null, 0)).toBeNull();
    expect(dwellLeft({ id: 'b', since: 100 }, 100)).toBe(400);
    expect(dwellLeft({ id: 'b', since: 100 }, 499)).toBe(1);
    expect(dwellLeft({ id: 'b', since: 100 }, 500)).toBe(0);
    expect(dwellLeft({ id: 'b', since: 100 }, 9000)).toBe(0);
    expect(nextDwell({ id: 'b', since: 0 }, 'b', 99)).toEqual({ id: 'b', since: 0 });
    expect(nextDwell({ id: 'b', since: 0 }, 'c', 99)).toEqual({ id: 'c', since: 99 });
    expect(nextDwell({ id: 'b', since: 0 }, null, 99)).toBeNull();
  });

  describe('Scrollen am Rand einer überlaufenden Liste', () => {
    const list = { left: 80, right: 680 };

    it('nach oben am oberen, nach unten am unteren Rand, schneller je näher am Rand', () => {
      expect(autoScrollStep(80, list)).toBe(-AUTO_SCROLL_MAX_STEP_PX);
      expect(autoScrollStep(80 + AUTO_SCROLL_EDGE_PX / 2, list)).toBe(-AUTO_SCROLL_MAX_STEP_PX / 2);
      expect(autoScrollStep(680, list)).toBe(AUTO_SCROLL_MAX_STEP_PX);
      expect(autoScrollStep(680 - AUTO_SCROLL_EDGE_PX / 2, list)).toBe(AUTO_SCROLL_MAX_STEP_PX / 2);
    });

    it('in der Mitte nicht', () => {
      expect(autoScrollStep(80 + AUTO_SCROLL_EDGE_PX, list)).toBe(0);
      expect(autoScrollStep(300, list)).toBe(0);
      expect(autoScrollStep(680 - AUTO_SCROLL_EDGE_PX, list)).toBe(0);
    });
  });
});

describe('Abbild beim Ziehen (Ticket 79)', () => {
  const css = readFileSync(new URL('../../src/renderer/styles/sidebar.css', import.meta.url), 'utf8');
  /** Die Regeln von sidebar.css in ihrer Reihenfolge, ohne Kommentare: Selektoren und Deklarationen. */
  const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: m[1].split(',').map((s) => s.trim()),
    decls: new Map(
      m[2]
        .split(';')
        .map((d) => d.split(':'))
        .filter((d) => d.length > 1)
        .map(([prop, ...value]) => [prop.trim(), value.join(':').replace(/\s+/g, ' ').trim()]),
    ),
  }));
  const at = (selector: string) => rules.findIndex((r) => r.selectors.includes(selector));
  const GHOST = at('.tab-ghost.side-ghost');

  it('ist fest oben links, über allem, ohne Mausereignisse und ohne Einzug oder Übergänge', () => {
    expect(GHOST).toBeGreaterThanOrEqual(0);
    const ghost = rules[GHOST].decls;
    expect(ghost.get('position')).toBe('fixed');
    expect([ghost.get('left'), ghost.get('top'), ghost.get('margin')]).toEqual(['0', '0', '0']);
    expect(ghost.get('z-index')).toBe('80');
    expect(ghost.get('pointer-events')).toBe('none');
    expect([ghost.get('animation'), ghost.get('transition')]).toEqual(['none', 'none']);
    // Deckend auf der Fensterfarbe, wie ein angezeigter Tab; über einem Ziel halb durchsichtig (Ticket 76).
    expect(ghost.get('background')).toBe('linear-gradient(var(--tab-active-bg), var(--tab-active-bg)), var(--win-solid)');
    expect(ghost.get('opacity')).toBe('0.85');
    expect(at('.tab-ghost.over-target')).toBeGreaterThan(GHOST);
    expect(rules[at('.tab-ghost.over-target')].decls.get('opacity')).toBe('0.5');
  });

  it('die Klassen der Zeile, die die Kopie mitbringt, ändern nichts daran', () => {
    // Bis Ticket 79 gewann `.side-row` mit `position: relative` gegen `.tab-ghost`, und das Abbild lag unter dem Fenster.
    // Eine Regel nur aus Klassen der Zeile, die etwas vom Abbild setzt, braucht weniger Klassen als das Abbild, oder
    // gleich viele und steht davor. `:hover` gilt nie (keine Mausereignisse), Regeln in `.sidebar` nicht (es hängt an
    // `body`), die für `.side-ghost` (Symbolbreite) sind gewollt.
    const ghost = rules[GHOST].decls;
    const rowRules = rules.flatMap((rule, index) =>
      rule.selectors
        .filter((s) => /^(\.[\w-]+)+$/.test(s) && /\.side-(row|tab|head)\b/.test(s) && !/ghost/.test(s))
        .map((selector) => ({ selector, index, classes: selector.split('.').length - 1, props: [...rule.decls.keys()] })),
    );
    expect(rowRules.map((r) => r.selector)).toEqual(expect.arrayContaining(['.side-row', '.side-row.active', '.side-tab.member']));
    for (const { selector, index, classes, props } of rowRules) {
      const shared = props.filter((p) => ghost.has(p));
      if (shared.length === 0) continue;
      expect({ selector, shared, wins: classes > 2 || (classes === 2 && index > GHOST) }).toEqual({ selector, shared, wins: false });
    }
  });
});

describe('Abbild beim Ziehen in beiden Darstellungen (Ticket 80)', () => {
  /** Die Regeln einer CSS-Datei, ohne Kommentare: Selektoren und Deklarationen. */
  function rulesOf(file: string) {
    const css = readFileSync(new URL(`../../src/renderer/styles/${file}`, import.meta.url), 'utf8');
    return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
      selectors: m[1].split(',').map((sel) => sel.trim()),
      decls: new Map(
        m[2]
          .split(';')
          .map((d) => d.split(':'))
          .filter((d) => d.length > 1)
          .map(([prop, ...value]) => [prop.trim(), value.join(':').replace(/\s+/g, ' ').trim()]),
      ),
    }));
  }
  const rule = (file: string, selector: string) => rulesOf(file).find((r) => r.selectors.includes(selector))?.decls;

  /** Die Stylesheets in der Reihenfolge, in der `main.tsx` sie lädt, und alle ihre Regeln in dieser Reihenfolge. */
  const FILES = [
    ...readFileSync(new URL('../../src/renderer/main.tsx', import.meta.url), 'utf8').matchAll(/import '\.\/styles\/([\w-]+\.css)'/g),
  ].map((m) => m[1]);
  const ALL = FILES.flatMap((file) => rulesOf(file).map((r) => ({ file, ...r })));
  const BAR = ALL.findIndex((r) => r.selectors.includes('.tab.tab-ghost'));

  it('die Leiste hat ihre eigene Regel, für Tab, Gruppen-Tab und Eintrag der Liste, und sieht aus wie die Seitenleiste', () => {
    expect(FILES).toEqual(expect.arrayContaining(['app.css', 'groupDrag.css', 'sidebar.css']));
    expect(BAR).toBeGreaterThanOrEqual(0);
    const bar = ALL[BAR];
    expect([bar.file, bar.selectors]).toEqual(['app.css', ['.tab.tab-ghost', '.mi.tab-ghost']]);
    expect(bar.decls.get('position')).toBe('fixed');
    expect([bar.decls.get('left'), bar.decls.get('top'), bar.decls.get('margin')]).toEqual(['0', '0', '0']);
    expect([bar.decls.get('z-index'), bar.decls.get('pointer-events')]).toEqual(['80', 'none']);
    expect([bar.decls.get('animation'), bar.decls.get('transition')]).toEqual(['none', 'none']);
    // Deckend auf der Fensterfarbe, in den Farben des angezeigten Tabs, mit grossem Schatten, wie in der Seitenleiste.
    expect(bar.decls.get('background')).toBe('linear-gradient(var(--tab-active-bg), var(--tab-active-bg)), var(--win-solid)');
    expect(bar.decls.get('box-shadow')).toBe('var(--tab-active-shadow), var(--shadow-lg)');
    expect(bar.decls.get('opacity')).toBe('0.85');
    const side = rule('sidebar.css', '.tab-ghost.side-ghost')!;
    expect([...bar.decls].filter(([prop, value]) => side.get(prop) !== value)).toEqual([]);
    // Bis zum Review von Ticket 80 stand hier `.tab-ghost` allein und verlor gegen `.tab.active`: Das Abbild des
    // angezeigten Tabs war durchsichtig und ohne grossen Schatten.
    expect(ALL.filter((r) => r.selectors.includes('.tab-ghost'))).toEqual([]);
    // Über einem Ziel scheint das Abbild in beiden durch; die Regel steht einmal, nach beiden Abbildern.
    const over = ALL.filter((r) => r.selectors.includes('.tab-ghost.over-target'));
    expect(over.map((r) => [r.file, r.decls.get('opacity')])).toEqual([['sidebar.css', '0.5']]);
    expect(ALL.indexOf(over[0])).toBeGreaterThan(BAR);
  });

  it('die Klassen, die die Kopie eines Tabs, Gruppen-Tabs oder Eintrags mitbringt, ändern nichts daran', () => {
    // Die Klassen, die Tab, Gruppen-Tab und Eintrag der Liste tragen können, ohne die, die `createGhost` der Kopie
    // nimmt. Ein Eintrag `muted` lässt sich nicht ziehen (ein `div` ohne Ziehen in Menu.tsx).
    const LEFT_BEHIND = ['focus', 'dragging', 'drop-into'];
    const carried = new Set(
      ['tabs/Tab.tsx', 'tabs/GroupTab.tsx', 'popup/Menu.tsx'].flatMap((file) => {
        const source = readFileSync(new URL(`../../src/renderer/${file}`, import.meta.url), 'utf8');
        const list = /const className = \[([\s\S]*?)\]/.exec(source)![1];
        return [...list.matchAll(/'([\w-]+)'/g)].map((m) => m[1]).filter((c) => !LEFT_BEHIND.includes(c));
      }),
    );
    expect([...carried]).toEqual(expect.arrayContaining(['tab', 'group', 'active', 'renaming', 'has-project', 'mi']));
    // Eine Regel nur aus diesen Klassen, die etwas vom Abbild setzt, braucht weniger Klassen als das Abbild, oder gleich
    // viele und steht davor. `:hover` gilt nie (keine Mausereignisse), Regeln in der Leiste oder im Menü nicht (die
    // Kopie hängt an `body`). Bis zum Review von Ticket 80 gewannen `.tab.active` (Fläche, Schatten) und `.mi` (Lage).
    const bar = ALL[BAR].decls;
    const touches = (a: string, b: string) => a === b || a.startsWith(`${b}-`) || b.startsWith(`${a}-`);
    const copyRules = ALL.flatMap((r, index) =>
      r.selectors
        .filter((s) => /^(\.[\w-]+)+$/.test(s) && !/ghost/.test(s))
        .filter((s) => s.slice(1).split('.').every((c) => carried.has(c)))
        .map((selector) => ({ selector, index, classes: selector.split('.').length - 1, props: [...r.decls.keys()] })),
    );
    expect(copyRules.map((r) => r.selector)).toEqual(
      expect.arrayContaining(['.tab', '.tab.active', '.tab.renaming', '.tab.group', '.mi']),
    );
    expect(rule('app.css', '.mi')?.get('position')).toBe('relative');
    for (const { selector, index, classes, props } of copyRules) {
      const shared = props.filter((p) => [...bar.keys()].some((q) => touches(p, q)));
      if (shared.length === 0) continue;
      expect({ selector, shared, wins: classes > 2 || (classes === 2 && index > BAR) }).toEqual({ selector, shared, wins: false });
    }
  });

  it('`createGhost` nimmt der Kopie, was nur am Original gilt, und gibt ihr `.tab-ghost`, der Seitenleiste dazu `.side-ghost`', () => {
    /** Eine nachgemachte Kopie eines Elements: Klassen, Merkmale und Stil. */
    function fakeElement(classes: string[], attrs: Record<string, string>) {
      const copy = {
        classes: new Set(classes),
        attrs: { ...attrs },
        style: {} as Record<string, string>,
        inert: false,
        classList: {
          add: (...names: string[]) => names.forEach((n) => copy.classes.add(n)),
          remove: (...names: string[]) => names.forEach((n) => copy.classes.delete(n)),
        },
        removeAttribute: (name: string) => delete copy.attrs[name],
        setAttribute: (name: string, value: string) => (copy.attrs[name] = value),
      };
      return { cloneNode: () => copy, copy };
    }
    const appended: unknown[] = [];
    vi.stubGlobal('document', { body: { appendChild: (el: unknown) => appended.push(el) } });
    const rect = { left: 40, top: 8, width: 180 } as DOMRect;
    try {
      const tab = fakeElement(['tab', 'active', 'dragging', 'drop-into', 'focus'], {
        'data-tab-id': 'a',
        'data-entry-id': 'a',
        role: 'tab',
      });
      createGhost(tab as unknown as HTMLElement, rect);
      expect([...tab.copy.classes]).toEqual(['tab', 'active', 'tab-ghost']);
      expect(tab.copy.attrs).toEqual({ 'aria-hidden': 'true' });
      expect([tab.copy.inert, tab.copy.style.width, tab.copy.style.transform]).toEqual([true, '180px', 'translate(40px, 8px)']);

      const row = fakeElement(['side-row', 'side-tab', 'dragging'], { 'data-tab-id': 'a', 'data-row': 'tab', role: 'tab' });
      createGhost(row as unknown as HTMLElement, rect, 'side-ghost');
      expect([...row.copy.classes]).toEqual(['side-row', 'side-tab', 'tab-ghost', 'side-ghost']);
      expect(row.copy.attrs).toEqual({ 'data-row': 'tab', 'aria-hidden': 'true' });
      expect(appended).toEqual([tab.copy, row.copy]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
