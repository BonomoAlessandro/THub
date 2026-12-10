import { describe, expect, it, vi } from 'vitest';
import { STATE_INTERVAL_MS } from '../../src/main/remote/hostSide';
import { LOCAL_SIDE } from '../../src/main/workspace/workspace';
import { MAX_INPUT_CHARS, MAX_INPUT_PARTS } from '../../src/shared/remoteInput';
import type { ComputerEvent, ComputerSnapshot, WorkspaceEvent } from '../../src/shared/types';
import { ClaudeTab } from '../support/claudeTab';
import { GuestView, quiet, XtermRenderer, type QuietParts } from '../support/liveTerminals';
import { TestNetwork, type TestMachine, type TestMachineOptions } from '../support/remoteNetwork';
import { stateDiff, terminalState } from '../support/terminalState';

// Steuern und Übernehmen (Ticket 67) mit zwei und drei Rechnern: Workspace-Kerne mit der echten Fernsteuerung,
// Gastgeber- und Gast-Seite, die echten Regeln des Vermittlers im Arbeitsspeicher, eine Uhr für alle. Die Oberfläche des
// Gastgebers spielen Aufrufe am Kern (seine Ansichten folgen der Grösse eines steuernden Gasts), die des Gasts Aufrufe
// an seiner Gast-Seite, wie `App.tsx` und `RemoteTerminal.tsx` sie machen. Störungen der Verbindung laufen mit
// nachgemachter Zeit, nie mit echtem Warten.

vi.setConfig({ testTimeout: 60_000 });

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const WEB = 'C:\\kunde\\web';
const API = 'C:\\kunde\\api';
const LOCAL = { cols: 120, rows: 30 };
const NOTEBOOK = { cols: 100, rows: 40 };

/**
 * Ticket 71: Text, der sich kaum komprimieren lässt (druckbare Zeichen nach einem festen Zufall). Seit Ticket 71 gehen
 * Pakete komprimiert; eine Einfügung aus lauter gleichen Zeilen wäre auf einer langsamen Leitung nach wenigen Sekunden
 * da und prüfte nicht mehr, was sie prüfen soll.
 */
function randomText(length: number, seed = 71): string {
  let state = seed >>> 0;
  let out = '';
  for (let i = 0; i < length; i++) {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    out += String.fromCharCode(0x21 + (state >>> 8) % 94);
  }
  return out;
}
const OFFICE = { cols: 90, rows: 25 };

/** Das Fenster eines Gasts: zeigt einen Gastgeber, meldet die Grösse seiner Fläche, tippt, schickt Befehle. */
class GuestWindow {
  readonly events: ComputerEvent[] = [];

  constructor(
    readonly me: TestMachine,
    readonly host: TestMachine,
    readonly size: { cols: number; rows: number },
  ) {
    me.sides.guest.subscribe({
      event: (computerId, event) => {
        if (computerId === host.id) this.events.push(event);
      },
    });
  }

  /** Das Fenster zeigt den Gastgeber, sichtbar und (ohne Angabe) im Vordergrund. */
  show(foreground = true): void {
    this.me.sides.guest.setShown(this.host.id, true, foreground);
  }

  /** Das Fenster zeigt wieder den eigenen Rechner. */
  leave(): void {
    this.me.sides.guest.setShown(null, true, true);
  }

  send(command: Parameters<TestMachine['sides']['guest']['command']>[1]): void {
    this.me.sides.guest.command(this.host.id, command);
  }

  take(): void {
    this.send({ type: 'takeControl' });
  }

  view(): ComputerSnapshot {
    return this.me.sides.guest.snapshot(this.host.id);
  }

  activeTab(): string {
    const id = this.view().activeTabId;
    if (!id) throw new Error('Kein aktiver Tab beim Gast');
    return id;
  }

  /** Die Ansicht des aktiven Tabs meldet die Grösse, die in die Fläche passt, wie `RemoteTerminal`. */
  ready(tabId = this.activeTab()): void {
    this.send({ type: 'viewReady', tabId, cols: this.size.cols, rows: this.size.rows });
  }

  type(text: string, tabId = this.activeTab()): void {
    for (const data of text) this.send({ type: 'writeToTab', tabId, data });
  }

  /** Der Stand des Gastgebers ist aktuell (sonst „Verbindung unterbrochen“). */
  live(): boolean {
    return this.me.sides.guest.computers().computers.find((c) => c.id === this.host.id)?.live === true;
  }

  controlling(): boolean {
    return this.me.sides.guest.computers().computers.find((c) => c.id === this.host.id)?.controlling === true;
  }
}

interface Scene {
  net: TestNetwork;
  home: TestMachine;
  notebook: GuestWindow;
  office: GuestWindow | null;
  /** Die Tabs von Zuhause: A (aktiv) und B. */
  a: string;
  b: string;
  /** Die Oberfläche von Zuhause: Jede Ansicht wird bereit und folgt der Grösse eines steuernden Gasts. */
  localReady(): void;
  /** Was die Oberfläche von Zuhause zu einem Tab bekam. */
  localEvents(tabId: string): WorkspaceEvent[];
}

async function scene(options: { office?: boolean; home?: TestMachineOptions; notebook?: TestMachineOptions } = {}) {
  const net = new TestNetwork();
  const home = await net.machine('Zuhause', { relay: true, ...options.home });
  const notebookMachine = await net.machine('Notebook', options.notebook);
  for (const dir of [WEB, API]) home.workspace.system.addDirectory(dir);
  home.command({ type: 'setSharing', on: true });
  await net.settle();
  await net.pair(home, notebookMachine);
  let office: GuestWindow | null = null;
  if (options.office) {
    const officeMachine = await net.machine('Büro');
    await net.pair(home, officeMachine);
    office = new GuestWindow(officeMachine, home, OFFICE);
  }
  await net.settle();
  const ws = () => home.workspace.workspace;
  const a = home.workspace.activeTab()!.id;
  const b = ws().createTab({ cwd: WEB });
  ws().activateTab(a);
  const readied = new Set<string>();
  const localReady = () => {
    for (const tab of home.workspace.tabs()) {
      if (tab.paused || readied.has(tab.id)) continue;
      readied.add(tab.id);
      ws().viewReady(tab.id, LOCAL.cols, LOCAL.rows, LOCAL_SIDE, { follows: true });
    }
  };
  localReady();
  ws().windowForeground(true);
  await net.settle();
  const notebook = new GuestWindow(notebookMachine, home, NOTEBOOK);
  const localEvents = (tabId: string) => home.workspace.events.filter((e) => 'tabId' in e && e.tabId === tabId);
  return { net, home, notebook, office, a, b, localReady, localEvents } satisfies Scene;
}

/** Das Notebook zeigt Zuhause, meldet die Grösse des aktiven Tabs und übernimmt, wie beim Umschalten. */
async function notebookTakes(s: Scene, guest: GuestWindow = s.notebook): Promise<void> {
  guest.show();
  guest.ready();
  guest.take();
  // Bis der neue Stand beim Gast ist.
  await s.net.advance(STATE_INTERVAL_MS);
}

function controllerName(s: Scene): string {
  const controller = s.home.workspace.workspace.controller();
  return controller.side === 'local' ? 'Zuhause' : controller.name;
}

/** Was die Shell eines Tabs von Zuhause bekommen hat, als Text. */
function written(s: Scene, tabId: string): string {
  return s.home.workspace.terminal.writes
    .filter((w) => w.tabId === tabId)
    .map((w) => w.data)
    .join('');
}

function lastSize(s: Scene, tabId: string): { cols: number; rows: number } | undefined {
  const resize = s.home.workspace.terminal.resizes.filter((r) => r.tabId === tabId).at(-1);
  return resize && { cols: resize.cols, rows: resize.rows };
}

describe('Übernehmen und Zurückholen', () => {
  it('Umschalten übernimmt, Eingabe kommt in der richtigen Shell an, Zurückschalten behält die Steuerung, Zurückholen', async () => {
    const s = await scene();
    expect(controllerName(s)).toBe('Zuhause');
    await notebookTakes(s);

    expect(controllerName(s)).toBe('Notebook');
    expect(s.notebook.controlling()).toBe(true);
    expect(lastSize(s, s.a)).toEqual(NOTEBOOK);
    // Die Ansicht von Zuhause ändert ihre Grösse an dieser Stelle der Ausgabe.
    expect(s.localEvents(s.a).filter((e) => e.type === 'resize').at(-1)).toMatchObject(NOTEBOOK);

    s.notebook.type('dir\r');
    await s.net.settle();
    expect(written(s, s.a)).toBe('dir\r');
    expect(written(s, s.b)).toBe('');
    // Stück für Stück, wie getippt.
    expect(s.home.workspace.terminal.writes.map((w) => w.data)).toEqual(['d', 'i', 'r', '\r']);

    s.notebook.send({ type: 'activateTab', tabId: s.b });
    await s.net.advance(STATE_INTERVAL_MS);
    expect(s.notebook.activeTab()).toBe(s.b);
    s.notebook.ready();
    s.notebook.type('x');
    await s.net.settle();
    expect(written(s, s.b)).toBe('x');
    expect(lastSize(s, s.b)).toEqual(NOTEBOOK);

    // Zurück zum eigenen Rechner: Die Steuerung bleibt beim Notebook, und die Shells behalten seine Grösse.
    s.notebook.leave();
    await s.net.advance(5 * SECOND);
    expect(controllerName(s)).toBe('Notebook');
    expect(lastSize(s, s.a)).toEqual(NOTEBOOK);
    // Tippen am zuschauenden eigenen Rechner wirkt nicht.
    s.home.workspace.workspace.writeToTab(s.b, 'y');
    expect(written(s, s.b)).toBe('x');

    // Zurückholen: Jeder Tab bekommt wieder die Grösse, die bei Zuhause passt.
    s.home.workspace.workspace.reclaimControl();
    await s.net.advance(SECOND);
    expect(controllerName(s)).toBe('Zuhause');
    expect(lastSize(s, s.a)).toEqual(LOCAL);
    expect(lastSize(s, s.b)).toEqual(LOCAL);
    expect(s.notebook.view().controller).toEqual({ side: 'local' });
    expect(s.notebook.controlling()).toBe(false);
    // Das Notebook tippt jetzt ohne Wirkung.
    s.notebook.type('z', s.b);
    await s.net.settle();
    expect(written(s, s.b)).toBe('x');
  });

  it('ein dritter Rechner übernimmt; die anderen schauen zu; Wiederverbinden übernimmt nicht', async () => {
    const s = await scene({ office: true });
    const office = s.office!;
    await notebookTakes(s);
    expect(controllerName(s)).toBe('Notebook');

    await notebookTakes(s, office);
    expect(controllerName(s)).toBe('Büro');
    expect(lastSize(s, s.a)).toEqual(OFFICE);
    await s.net.advance(SECOND);
    expect(s.notebook.view().controller).toMatchObject({ side: 'guest', name: 'Büro' });
    expect(s.notebook.controlling()).toBe(false);
    expect(office.controlling()).toBe(true);
    s.notebook.type('n');
    office.type('b');
    await s.net.settle();
    expect(written(s, s.a)).toBe('b');

    // Das Notebook verliert die Verbindung und verbindet sich neu: Es übernimmt nicht.
    s.notebook.me.strand.cut();
    await s.net.advance(30 * SECOND);
    expect(s.notebook.live()).toBe(true);
    expect(controllerName(s)).toBe('Büro');
    // Auch Büro nach einem Abbruch: Es steuert danach weiter.
    office.me.strand.cut();
    await s.net.advance(30 * SECOND);
    expect(office.live()).toBe(true);
    expect(controllerName(s)).toBe('Büro');
    office.type('c');
    await s.net.settle();
    expect(written(s, s.a)).toBe('bc');

    await notebookTakes(s);
    expect(controllerName(s)).toBe('Notebook');
    expect(lastSize(s, s.a)).toEqual(NOTEBOOK);
  });

  it('Fenster von Zuhause beim Zuschauen ändern, dann zurückholen: die Grösse, die jetzt passt', async () => {
    const s = await scene();
    await notebookTakes(s);
    const resizes = s.home.workspace.terminal.resizes.length;
    // Die Ansicht von Zuhause meldet, was in ihre Fläche passt, und behält selbst die Grösse des Notebooks.
    s.home.workspace.workspace.resizeTab(s.a, 140, 45);
    expect(s.home.workspace.terminal.resizes).toHaveLength(resizes);
    expect(s.localEvents(s.a).filter((e) => e.type === 'resize').at(-1)).toMatchObject(NOTEBOOK);

    s.home.workspace.workspace.reclaimControl();
    expect(lastSize(s, s.a)).toEqual({ cols: 140, rows: 45 });
    // Übernimmt das Notebook wieder, gilt seine gemerkte Grösse sofort.
    s.notebook.take();
    await s.net.settle();
    expect(lastSize(s, s.a)).toEqual(NOTEBOOK);
  });

  it('eine Ansicht von Zuhause, die neu bereit wird, während das Notebook steuert, bekommt seine Grösse', async () => {
    const s = await scene();
    await notebookTakes(s);
    // Wie nach einem Neuladen der Oberfläche: Die Ansicht meldet ihre Fläche und bekommt die geltende Grösse.
    const before = s.localEvents(s.a).length;
    s.home.workspace.workspace.viewReady(s.a, 70, 20, LOCAL_SIDE, { follows: true });
    expect(s.localEvents(s.a).slice(before).filter((e) => e.type === 'resize')).toEqual([
      { type: 'resize', tabId: s.a, ...NOTEBOOK },
    ]);
    expect(lastSize(s, s.a)).toEqual(NOTEBOOK);
  });
});

describe('Tabs vom steuernden Gast', () => {
  it('neuer Tab, neuer Tab in einer Gruppe, Duplizieren, Wiederöffnen: Start in der Grösse des Gasts', async () => {
    const s = await scene();
    await notebookTakes(s);
    const ws = s.home.workspace;

    s.notebook.send({ type: 'createTab', cwd: API });
    await s.net.advance(SECOND);
    const created = s.notebook.activeTab();
    expect(ws.tabs().map((t) => t.id)).toEqual([s.a, s.b, created]);
    expect(ws.terminal.startsFor(created)).toEqual([]);
    s.notebook.ready();
    await s.net.settle();
    expect(ws.terminal.startsFor(created)[0].order).toMatchObject(NOTEBOOK);
    // Die Ansicht von Zuhause entsteht danach und bekommt zuerst die Grösse, dann die Ausgabe.
    ws.terminal.output(created, 'bereit\r\n');
    s.localReady();
    const types = s.localEvents(created).map((e) => e.type);
    expect(types.indexOf('resize')).toBeGreaterThanOrEqual(0);
    expect(types.indexOf('resize')).toBeLessThan(types.indexOf('output'));

    s.notebook.send({ type: 'createGroup', tabId: created });
    await s.net.advance(SECOND);
    const group = ws.snapshot().groups[0].id;
    // Das sofortige Umbenennen der neuen Gruppe gibt es nur beim Notebook.
    expect(s.notebook.events.filter((e) => e.type === 'groupCreated')).toEqual([{ type: 'groupCreated', groupId: group }]);
    expect(ws.eventsOfType('groupCreated')).toEqual([]);

    s.notebook.send({ type: 'newTabInGroup', groupId: group });
    await s.net.advance(SECOND);
    const inGroup = s.notebook.activeTab();
    expect(ws.snapshot().groups[0].tabIds).toEqual([created, inGroup]);
    s.notebook.ready();
    s.notebook.send({ type: 'duplicateTab', tabId: s.b });
    await s.net.advance(SECOND);
    const duplicate = s.notebook.activeTab();
    s.notebook.ready();
    await s.net.settle();
    for (const id of [inGroup, duplicate]) expect(ws.terminal.startsFor(id)[0].order).toMatchObject(NOTEBOOK);

    s.notebook.send({ type: 'requestClose', tabIds: [duplicate] });
    await s.net.advance(SECOND);
    expect(ws.tabs().map((t) => t.id)).not.toContain(duplicate);
    const closedTabs = s.notebook.me.sides.guest.closedTabs(s.home.id);
    await s.net.settle();
    expect((await closedTabs).map((t) => t.id)).toContain(duplicate);
    s.notebook.send({ type: 'reopenClosedTab', tabId: duplicate });
    await s.net.advance(SECOND);
    expect(s.notebook.activeTab()).toBe(duplicate);
    s.notebook.ready();
    await s.net.settle();
    expect(ws.terminal.startsFor(duplicate).at(-1)?.order).toMatchObject(NOTEBOOK);
    // Die zuletzt benutzten Ordner kommen vom Gastgeber.
    const dirs = s.notebook.me.sides.guest.recentDirs(s.home.id);
    await s.net.settle();
    expect((await dirs).map((d) => d.path)).toContain(API);
  });

  it('Neustart einer beendeten Shell', async () => {
    const s = await scene();
    await notebookTakes(s);
    s.home.workspace.terminal.exit(s.a, 1);
    await s.net.advance(SECOND);
    expect(s.notebook.view().tabs.find((t) => t.id === s.a)?.process).toBe('exited');
    s.notebook.send({ type: 'restartTab', tabId: s.a });
    await s.net.settle();
    expect(s.home.workspace.terminal.startsFor(s.a)).toHaveLength(2);
    expect(s.home.workspace.terminal.startsFor(s.a)[1].order).toMatchObject(NOTEBOOK);
    expect(s.localEvents(s.a).some((e) => e.type === 'restart')).toBe(true);
  });

  it('ein pausierter Claude-Tab setzt fort, sobald der steuernde Gast ihn zeigt', async () => {
    const s = await scene({ home: { api: true } });
    const ws = s.home.workspace;
    const claude = await ClaudeTab.launch(ws, s.a);
    await claude.send('UserPromptSubmit');
    // Zuhause zeigt B: Nach dem Neustart wartet der Claude-Tab pausiert, bis ihn jemand zeigt.
    ws.workspace.activateTab(s.b);
    await s.home.restart();
    await s.net.advance(SECOND);
    s.localReady();
    expect(ws.tabs().find((t) => t.id === s.a)?.paused).toBe(true);
    // Nach dem Neustart steuert Zuhause selbst.
    expect(controllerName(s)).toBe('Zuhause');

    await notebookTakes(s);
    expect(ws.tabs().find((t) => t.id === s.a)?.paused).toBe(true);
    s.notebook.send({ type: 'activateTab', tabId: s.a });
    await s.net.advance(SECOND);
    s.notebook.ready(s.a);
    await s.net.advance(SECOND);
    expect(ws.tabs().find((t) => t.id === s.a)?.paused).toBe(false);
    expect(ws.terminal.startsFor(s.a)[0].order.startCommand).toContain(claude.sessionId);
    expect(ws.terminal.startsFor(s.a)[0].order).toMatchObject(NOTEBOOK);
  });

  it('Abbruch zwischen Öffnen und Start: Die Shell startet nach dem Verbinden bzw. mit dem Zurückholen', async () => {
    for (const after of ['verbinden', 'zurückholen'] as const) {
      const s = await scene();
      await notebookTakes(s);
      s.notebook.send({ type: 'createTab' });
      await s.net.settle();
      const created = s.home.workspace.tabs().at(-1)!.id;
      // Die Verbindung bricht ab, bevor die Ansicht des Notebooks bereit ist.
      s.notebook.me.strand.cut();
      await s.net.settle();
      expect(s.home.workspace.terminal.startsFor(created)).toEqual([]);
      s.localReady();
      expect(s.home.workspace.terminal.startsFor(created), after).toEqual([]);
      if (after === 'verbinden') {
        await s.net.advance(30 * SECOND);
        expect(s.notebook.live()).toBe(true);
        expect(s.notebook.activeTab()).toBe(created);
        s.notebook.ready();
        await s.net.settle();
        expect(s.home.workspace.terminal.startsFor(created)[0].order).toMatchObject(NOTEBOOK);
      } else {
        s.home.workspace.workspace.reclaimControl();
        expect(s.home.workspace.terminal.startsFor(created)[0].order).toMatchObject(LOCAL);
      }
    }
  });
});

describe('Schliessen', () => {
  it('die Rückfrage gibt es nur beim steuernden Gast; nach dem letzten Tab läuft THub weiter', async () => {
    const s = await scene({ home: { api: true } });
    const ws = s.home.workspace;
    const claude = await ClaudeTab.launch(ws, s.a);
    await claude.send('UserPromptSubmit');
    await notebookTakes(s);
    await s.net.advance(SECOND);

    s.notebook.send({ type: 'requestClose', tabIds: [s.a] });
    await s.net.advance(SECOND);
    const asked = s.notebook.events.filter((e) => e.type === 'askClose');
    expect(asked).toEqual([
      { type: 'askClose', tabIds: [s.a], busy: [expect.objectContaining({ id: s.a, reason: 'working' })] },
    ]);
    expect(ws.eventsOfType('askClose')).toEqual([]);
    expect(ws.tabs().map((t) => t.id)).toContain(s.a);

    // Bestätigt: geschlossen. Dann auch der letzte Tab.
    s.notebook.send({ type: 'closeTabs', tabIds: [s.a] });
    await s.net.advance(SECOND);
    s.notebook.send({ type: 'requestClose', tabIds: [s.b] });
    await s.net.advance(SECOND);
    expect(ws.tabs()).toEqual([]);
    expect(s.notebook.view().tabs).toEqual([]);
    // THub läuft weiter: Ein neuer Tab entsteht.
    s.notebook.send({ type: 'createTab' });
    await s.net.advance(SECOND);
    expect(ws.tabs()).toHaveLength(1);
    expect(s.notebook.live()).toBe(true);
  });
});

describe('Entziehen und Neustart', () => {
  it('Freigabe aus während des Steuerns: Zuhause steuert', async () => {
    const s = await scene();
    await notebookTakes(s);
    s.home.command({ type: 'setSharing', on: false });
    await s.net.settle();
    expect(controllerName(s)).toBe('Zuhause');
    expect(lastSize(s, s.a)).toEqual(LOCAL);
  });

  it('Kopplung entfernt während des Steuerns: Zuhause steuert, auch wenn das Notebook gerade nicht verbunden war', async () => {
    for (const connected of [true, false]) {
      const s = await scene();
      await notebookTakes(s);
      if (!connected) {
        s.notebook.me.strand.mute();
        s.notebook.me.strand.cut();
        await s.net.settle();
      }
      s.home.command({ type: 'removeMachine', list: 'guests', id: s.notebook.me.id });
      await s.net.settle();
      expect(controllerName(s), connected ? 'verbunden' : 'getrennt').toBe('Zuhause');
    }
  });

  it('Neustart des Gastgebers: Zuhause steuert; das Notebook sieht es und kann wieder übernehmen', async () => {
    const s = await scene();
    await notebookTakes(s);
    await s.home.restart();
    await s.net.advance(10 * SECOND);
    s.localReady();
    expect(controllerName(s)).toBe('Zuhause');
    expect(s.notebook.live()).toBe(true);
    expect(s.notebook.view().controller).toEqual({ side: 'local' });
    s.notebook.ready();
    s.notebook.take();
    await s.net.settle();
    expect(controllerName(s)).toBe('Notebook');
  });
});

describe('Quittungen und alte Eingaben', () => {
  it('eine Verbindung, die verstummt, ohne sich zu schliessen: nach 5 Sekunden unterbrochen', async () => {
    const s = await scene();
    await notebookTakes(s);
    await s.net.advance(2 * SECOND);
    expect(s.notebook.live()).toBe(true);
    s.notebook.me.strand.mute();
    s.notebook.type('a');
    await s.net.advance(4.9 * SECOND);
    expect(s.notebook.live()).toBe(true);
    await s.net.advance(0.2 * SECOND);
    expect(s.notebook.live()).toBe(false);
    // Was danach getippt wird, geht nirgends hin und kommt auch später nicht.
    s.notebook.type('b');
    s.notebook.me.strand.unmute();
    await s.net.advance(30 * SECOND);
    expect(s.notebook.live()).toBe(true);
    expect(written(s, s.a)).toBe('');
    // Danach steuert das Notebook weiter.
    expect(controllerName(s)).toBe('Notebook');
    s.notebook.type('c');
    await s.net.settle();
    expect(written(s, s.a)).toBe('c');
  });

  it('ohne Unbestätigtes zählt Stille nicht: Wer nur zuschaut, bleibt verbunden', async () => {
    const s = await scene();
    s.notebook.show();
    await s.net.advance(2 * SECOND);
    s.notebook.me.strand.mute('down');
    await s.net.advance(20 * SECOND);
    expect(s.notebook.live()).toBe(true);
  });

  /** Tippt alle 100 ms ein neues Zeichen, so lange; liefert, was getippt wurde. */
  async function typeFor(s: Scene, ms: number, from: number): Promise<string> {
    let typed = '';
    for (let i = 0; i < ms / 100; i++) {
      const char = String.fromCharCode(0x100 + from + i);
      typed += char;
      s.notebook.type(char, s.a);
      await s.net.advance(100);
    }
    return typed;
  }

  for (const seconds of [3, 6, 7, 10, 20]) {
    it(`eine Störung von ${seconds} s, nach der die Pakete doch kommen, während durchgehend getippt wird`, async () => {
      const s = await scene();
      await notebookTakes(s);
      const before = await typeFor(s, 2 * SECOND, 0);
      await s.net.advance(SECOND);
      expect(written(s, s.a)).toBe(before);

      s.notebook.me.strand.jam();
      const during = await typeFor(s, seconds * SECOND, 1000);
      s.notebook.me.strand.release();
      await s.net.advance(30 * SECOND);

      const arrived = written(s, s.a);
      // Immer ein lückenloser Anfang des Getippten, nie ein Teil aus der Mitte oder vom Ende.
      expect((before + during).startsWith(arrived)).toBe(true);
      if (seconds <= 3) {
        expect(arrived).toBe(before + during);
      } else {
        expect(arrived.length).toBeLessThan((before + during).length);
        expect(s.home.logs.some((line) => line.includes('stale'))).toBe(true);
      }
      // Danach ist die Verbindung wieder da, und das Notebook steuert weiter.
      expect(s.notebook.live()).toBe(true);
      expect(controllerName(s)).toBe('Notebook');
      s.notebook.type('!', s.a);
      await s.net.settle();
      expect(written(s, s.a)).toBe(`${arrived}!`);
    });
  }

  it('Uhren, die um 100 ppm auseinanderlaufen, über drei Tage: keine frische Eingabe gilt als alt', async () => {
    for (const driftPpm of [100, -100]) {
      const s = await scene({ notebook: { driftPpm } });
      await notebookTakes(s);
      let typed = '';
      // Alle zwei Minuten eine Taste, drei Tage lang.
      for (let i = 0; i < (3 * 24 * HOUR) / (2 * MINUTE); i++) {
        const char = String.fromCharCode(0x100 + (i % 5000));
        typed += char;
        s.notebook.type(char, s.a);
        await s.net.advance(2 * MINUTE);
      }
      expect(written(s, s.a), `${driftPpm} ppm`).toBe(typed);
      expect(s.home.logs.some((line) => line.includes('stale'))).toBe(false);
    }
  }, 600_000);

  it('eine Verbindung mit 300 kbit/s: 1 MB einfügen bei laufender Ausgabe gelingt, ohne dass die Sitzung endet', async () => {
    const s = await scene();
    await notebookTakes(s);
    s.notebook.me.strand.bandwidth(300_000);
    s.notebook.me.strand.delay(40);
    await s.net.advance(SECOND);
    // Seit Ticket 71 komprimiert: Text, der sich kaum komprimieren lässt, damit er wirklich so lange braucht.
    const paste = `\x1b[200~${randomText(1_030_000)}\x1b[201~`;
    expect(paste.length).toBeGreaterThan(1_000_000);
    const sentAt = s.net.clock.now();
    const packets = s.net.relay.packets.length;
    s.notebook.send({ type: 'writeToTab', tabId: s.a, data: paste });
    // Laufende Ausgabe: alle 100 ms eine Zeile, eine Minute lang.
    let arrivedAfter: number | null = null;
    for (let i = 0; i < 600; i++) {
      s.home.workspace.terminal.output(s.a, `Ausgabe ${i}\r\n`);
      await s.net.advance(100);
      if (arrivedAfter === null && written(s, s.a) !== '') arrivedAfter = s.net.clock.now() - sentAt;
    }
    // 1 MB braucht bei 300 kbit/s knapp 30 Sekunden, in Teilen zu höchstens 64 KB; seit Ticket 71 komprimiert auf gut
    // 80 %, also knapp 25 Sekunden.
    expect(arrivedAfter).toBeGreaterThan(20 * SECOND);
    const fromNotebook = s.net.relay.packets.slice(packets).filter((p) => p.from === s.notebook.me.id);
    // Ticket 71: Ein Teil von 64 KB geht komprimiert, bei diesem Text auf gut 80 %.
    expect(fromNotebook.filter((p) => p.payload.length > 45_000).length).toBeGreaterThanOrEqual(16);
    expect(Math.max(...fromNotebook.map((p) => p.payload.length))).toBeLessThan(70_000);
    expect(s.home.workspace.terminal.writes.filter((w) => w.tabId === s.a).map((w) => w.data)).toEqual([paste]);
    expect(s.home.logs.some((line) => line.includes('stale'))).toBe(false);
    expect(s.notebook.live()).toBe(true);
    s.notebook.type('x', s.a);
    await s.net.advance(5 * SECOND);
    expect(written(s, s.a)).toBe(`${paste}x`);
  }, 300_000);
});

describe('Claude-Status aus Eingaben des Gasts', () => {
  it('Antwort auf eine Rückfrage, Escape, neuer Prompt, auch gebündelt mit anderen Stücken', async () => {
    const s = await scene({ home: { api: true } });
    const ws = s.home.workspace;
    const claude = await ClaudeTab.launch(ws, s.a);
    await notebookTakes(s);

    await claude.askPermission();
    expect(claude.status()).toBe('waiting');
    s.notebook.type('1');
    await s.net.settle();
    expect(claude.status()).toBe('working');

    // Escape mitten in einem Bündel: Der Kern sieht jedes Stück einzeln.
    s.notebook.me.sides.guest.input(s.home.id, s.a, ['x', '\x1b']);
    await s.net.advance(2 * SECOND);
    expect(claude.status()).toBe('idle');

    // Eine Antwort im Bündel.
    await claude.askPermission();
    expect(claude.status()).toBe('waiting');
    s.notebook.me.sides.guest.input(s.home.id, s.a, ['\x1b[I', '2']);
    await s.net.settle();
    expect(claude.status()).toBe('working');
    await claude.stop();

    // Ein neuer Prompt: Die Tasten kommen an, den Status bringt Claude selbst.
    s.notebook.type('weiter\r');
    await s.net.settle();
    expect(written(s, s.a).endsWith('weiter\r')).toBe(true);
    await claude.send('UserPromptSubmit');
    expect(claude.status()).toBe('working');
  });

  it('„fertig“ verschwindet, wenn der steuernde Gast den Tab im Vordergrund zeigt; zeigt ihn nur Zuhause, bleibt es', async () => {
    const s = await scene({ home: { api: true } });
    const ws = s.home.workspace;
    const claude = await ClaudeTab.launch(ws, s.a);
    await notebookTakes(s);
    await s.net.advance(SECOND);
    await claude.answer();
    expect(claude.status()).toBe('idle');

    // Das Notebook zeigt seinen eigenen Rechner; Zuhause zeigt den Tab im Vordergrund, steuert aber nicht.
    s.notebook.leave();
    await s.net.advance(SECOND);
    ws.workspace.windowForeground(true);
    await claude.answer();
    expect(claude.status()).toBe('finished');
    // Zeigt das Notebook Zuhause wieder im Vordergrund, ist er angeschaut.
    s.notebook.show();
    await s.net.advance(SECOND);
    expect(claude.status()).toBe('idle');
  });
});

describe('Grössen mit echtem xterm.js', () => {
  it('Grössenwechsel des steuernden Gasts während laufender Ausgabe: gleicher Inhalt bei Zuhause, im Spiegel und beim Gast', async () => {
    const net = new TestNetwork();
    const home = await net.machine('Zuhause', { relay: true });
    const notebook = await net.machine('Notebook');
    home.workspace.renderer.answersHistory = false;
    const ui = new XtermRenderer(home.workspace.workspace);
    home.command({ type: 'setSharing', on: true });
    await net.settle();
    await net.pair(home, notebook);
    await net.settle();
    const tab = home.workspace.activeTab()!.id;
    // Die Ansicht von Zuhause folgt der Grösse eines steuernden Gasts.
    const local = ui.show(tab, 80, 24, { follows: true });
    const guest = new GuestView(notebook.sides.guest, home.id);
    const parts: QuietParts = { net, mirrors: [home.workspace.mirrors], renderers: [ui], guests: [guest] };
    try {
      const window = new GuestWindow(notebook, home, { cols: 100, rows: 30 });
      window.show();
      await quiet(parts);
      window.ready(tab);
      window.take();
      await quiet(parts);
      expect(local.term.cols).toBe(100);
      const lines = (from: number): string =>
        Array.from({ length: 12 }, (_, i) => `Zeile ${from + i} ${'abcdefghij'.repeat(9)}\r\n`).join('');
      // Ausgabe und Grössen des Notebooks wechseln sich ab; die Ansicht von Zuhause misst dabei ihre eigene Fläche.
      for (const [index, size] of [
        { cols: 90, rows: 28 },
        { cols: 120, rows: 35 },
        { cols: 70, rows: 20 },
        { cols: 100, rows: 30 },
      ].entries()) {
        home.workspace.terminal.output(tab, lines(index * 20));
        notebook.sides.guest.command(home.id, { type: 'viewReady', tabId: tab, ...size });
        local.report(130, 40);
        await net.settle();
        home.workspace.terminal.output(tab, lines(index * 20 + 12));
      }
      await quiet(parts);
      const mirror = home.workspace.mirrors.get(tab)!.terminal;
      expect(local.term.cols).toBe(100);
      expect(stateDiff(terminalState(mirror), terminalState(local.term))).toEqual([]);
      expect(guest.term).not.toBeNull();
      expect(stateDiff(terminalState(mirror), terminalState(guest.term!))).toEqual([]);
      // Zurückholen: die Grösse, die bei Zuhause passt.
      home.workspace.workspace.reclaimControl();
      expect(home.workspace.terminal.resizes.at(-1)).toEqual({ tabId: tab, cols: 130, rows: 40 });
    } finally {
      guest.dispose();
      ui.dispose();
      home.workspace.mirrors.disposeAll();
      notebook.workspace.mirrors.disposeAll();
    }
  });
});

describe('Nacharbeit nach dem Review', () => {
  it('ein neuer Name des Gasts lässt seinen Vordergrund stehen: ein Tab, den er zeigt, bleibt angeschaut', async () => {
    const s = await scene({ home: { api: true } });
    const claude = await ClaudeTab.launch(s.home.workspace, s.a);
    await notebookTakes(s);
    await s.net.advance(SECOND);
    s.notebook.me.command({ type: 'setMachineName', name: 'Laptop' });
    await s.net.advance(SECOND);
    expect(controllerName(s)).toBe('Laptop');
    await claude.answer();
    expect(claude.status()).toBe('idle');
  });

  it('umgeschaltet, bevor die Sitzung steht: übernimmt, sobald sie steht; wer vorher wegschaltet, nicht', async () => {
    for (const leaves of [false, true]) {
      const s = await scene();
      s.notebook.me.strand.cut();
      await s.net.settle();
      expect(s.notebook.live()).toBe(false);
      // Wie `switchTo` in App.tsx: zuerst übernehmen, dann zeigt das Fenster Zuhause.
      s.notebook.take();
      s.notebook.show();
      if (leaves) s.notebook.leave();
      await s.net.advance(30 * SECOND);
      expect(s.notebook.live()).toBe(true);
      expect(controllerName(s), leaves ? 'weggeschaltet' : 'geblieben').toBe(leaves ? 'Zuhause' : 'Notebook');
      // Ein späteres Wiederverbinden übernimmt nicht noch einmal.
      s.home.workspace.workspace.reclaimControl();
      s.notebook.me.strand.cut();
      await s.net.advance(30 * SECOND);
      expect(s.notebook.live()).toBe(true);
      expect(controllerName(s)).toBe('Zuhause');
    }
  });

  it('eine Ansicht von Zuhause, die bereit wird, bekommt die geltende Grösse vor allem Zurückgehaltenen', async () => {
    const s = await scene();
    await notebookTakes(s);
    s.notebook.send({ type: 'createTab' });
    await s.net.advance(SECOND);
    const tab = s.notebook.activeTab();
    s.notebook.send({ type: 'viewReady', tabId: tab, cols: 90, rows: 30 });
    await s.net.settle();
    s.home.workspace.terminal.output(tab, 'erste Ausgabe\r\n');
    s.notebook.send({ type: 'viewReady', tabId: tab, ...NOTEBOOK });
    await s.net.settle();
    s.home.workspace.terminal.output(tab, 'zweite Ausgabe\r\n');
    s.localReady();
    const events = s.localEvents(tab);
    expect(events[0]).toEqual({ type: 'resize', tabId: tab, ...NOTEBOOK });
    // Danach in der Reihenfolge, in der alles geschah.
    const order = events.slice(1).map((e) => (e.type === 'resize' ? `${e.cols}x${e.rows}` : e.type));
    expect(order.filter((e) => e !== 'mirror' && e !== 'notice')).toEqual(['90x30', 'output', '100x40', 'output']);
  });

  it('eine zu grosse Einfügung geht gar nicht erst; was danach getippt wird, kommt sofort', async () => {
    const s = await scene();
    await notebookTakes(s);
    const packets = s.net.relay.packets.length;
    s.notebook.send({ type: 'writeToTab', tabId: s.a, data: 'x'.repeat(MAX_INPUT_CHARS + 1) });
    // Steuerzeichen sind als JSON sechs Bytes lang: mehr als 1024 Teile, obwohl unter der Grenze der Zeichen.
    s.notebook.send({ type: 'writeToTab', tabId: s.a, data: '\u0001'.repeat(11_000 * (MAX_INPUT_PARTS + 1)) });
    s.notebook.type('k');
    await s.net.advance(SECOND);
    expect(written(s, s.a)).toBe('k');
    expect(s.net.relay.packets.slice(packets).every((p) => p.payload.length < 10_000)).toBe(true);
  });

  it('weist Zuhause einen Teil ab, verwirft der Gast den Rest der Einfügung sofort', async () => {
    const s = await scene();
    await notebookTakes(s);
    s.notebook.me.strand.bandwidth(300_000);
    await s.net.advance(SECOND);
    // Seit Ticket 71 komprimiert: Text, der sich kaum komprimieren lässt, damit die Teile ihre Zeit brauchen.
    s.notebook.send({ type: 'writeToTab', tabId: s.b, data: randomText(600_000) });
    await s.net.advance(3 * SECOND);
    // Der Tab, in den eingefügt wird, ist inzwischen weg; der nächste Teil wird abgewiesen.
    s.home.workspace.workspace.closeTabs([s.b], s.notebook.me.id);
    const packets = s.net.relay.packets.length;
    await s.net.advance(4 * SECOND);
    s.notebook.type('z', s.a);
    await s.net.advance(SECOND);
    expect(written(s, s.a)).toBe('z');
    expect(written(s, s.b)).toBe('');
    // Nach der Abweisung höchstens noch der Teil, der schon unterwegs war (Ticket 71: komprimiert gut 80 % von 64 KB).
    const parts = s.net.relay.packets.slice(packets).filter((p) => p.from === s.notebook.me.id && p.payload.length > 45_000);
    expect(parts.length).toBeLessThanOrEqual(1);
    expect(s.notebook.live()).toBe(true);
  });

  it('eine Korrektur der Wanduhr um ±10 s beendet keine Sitzung und macht keine Eingabe alt', async () => {
    const s = await scene();
    await notebookTakes(s);
    let typed = '';
    for (let i = 0; i < 60; i++) {
      if (i === 20) s.home.wallOffset += 10 * SECOND;
      if (i === 30) s.notebook.me.wallOffset -= 10 * SECOND;
      if (i === 40) s.home.wallOffset -= 20 * SECOND;
      const char = String.fromCharCode(0x100 + i);
      typed += char;
      s.notebook.type(char, s.a);
      await s.net.advance(200);
    }
    await s.net.advance(10 * SECOND);
    expect(written(s, s.a)).toBe(typed);
    expect(s.home.logs.some((line) => line.includes('stale'))).toBe(false);
    expect(s.notebook.me.logs.some((line) => line.includes('unterbrochen'))).toBe(false);
  });

  it('„bereit“ mit derselben Grösse bemisst die Shell nicht neu', async () => {
    const s = await scene();
    await notebookTakes(s);
    const resizes = s.home.workspace.terminal.resizes.length;
    for (let i = 0; i < 5; i++) s.notebook.ready();
    await s.net.settle();
    expect(s.home.workspace.terminal.resizes).toHaveLength(resizes);
    s.notebook.send({ type: 'viewReady', tabId: s.a, cols: 101, rows: 40 });
    await s.net.settle();
    expect(s.home.workspace.terminal.resizes).toHaveLength(resizes + 1);
  });
});
