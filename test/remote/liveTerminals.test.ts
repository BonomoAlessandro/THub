import { afterEach, describe, expect, it, vi } from 'vitest';
import { STATE_INTERVAL_MS } from '../../src/main/remote/hostSide';
import { MIRROR_STATE_WAIT_MS } from '../../src/main/workspace/workspace';
import { CASE_COLS, CASE_ROWS, ESC, PROPERTIES, recording, SAMPLES, ST } from '../support/terminalCases';
import { TEST_SHELLS } from '../support/harness';
import { GuestView, quiet, XtermRenderer, type QuietParts } from '../support/liveTerminals';
import { TestNetwork, type TestMachine } from '../support/remoteNetwork';
import { makeTerminal, resizeInOrder, stateDiff, terminalState, writeAsync, type AnyTerminal } from '../support/terminalState';

// Terminals eines entfernten Rechners live mitsehen (Ticket 66), mit zwei und drei Rechnern: Workspace-Kerne mit echten
// Spiegeln (`@xterm/headless`), Gastgeber- und Gast-Seite, die echten Regeln des Vermittlers im Arbeitsspeicher. Beim
// Gastgeber spielt `XtermRenderer` die Oberfläche mit echtem xterm.js, beim Gast baut `GuestView` die Ansicht aus jedem
// Bild neu auf. Verglichen wird der Inhalt zweier xterm.js (Zellen samt Farben und Attributen, Cursor, Modi, aktiver
// Puffer, Scrollback, interne Ergänzungen), nicht die Zeichenkette.

// xterm.js verarbeitet mit echter Zeit; neben den anderen Testdateien braucht ein Fall mehr als die üblichen 5 Sekunden.
vi.setConfig({ testTimeout: 60_000 });

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

interface Live {
  net: TestNetwork;
  home: TestMachine;
  notebook: TestMachine;
  ui: XtermRenderer;
  guest: GuestView;
  parts: QuietParts;
  /** Der erste Tab von Zuhause, mit Ansicht 80×24. */
  tab: string;
  /** Was das Notebook über die Sitzung bekam, ausser dem Stand. */
  screenMessages: { type: string; tabId: unknown }[];
}

/** Zuhause (freigegeben, Oberfläche mit echtem xterm.js) und Notebook gekoppelt; das Notebook zeigt Zuhause. */
async function live(options: { shows?: boolean } = {}): Promise<Live> {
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
  ui.show(tab, 80, 24);
  const guest = new GuestView(notebook.sides.guest, home.id);
  const screenMessages: { type: string; tabId: unknown }[] = [];
  notebook.control.machines().subscribeSessions({
    message: (_peer, role, bytes) => {
      if (role !== 'guest') return;
      const msg = JSON.parse(new TextDecoder().decode(bytes)) as { type: string; tabId?: unknown };
      if (msg.type !== 'state') screenMessages.push({ type: msg.type, tabId: msg.tabId });
    },
  });
  const parts: QuietParts = { net, mirrors: [home.workspace.mirrors], renderers: [ui], guests: [guest] };
  cleanups.push(() => {
    guest.dispose();
    ui.dispose();
    home.workspace.mirrors.disposeAll();
    notebook.workspace.mirrors.disposeAll();
  });
  if (options.shows !== false) notebook.sides.guest.setShown(home.id, true);
  await quiet(parts);
  return { net, home, notebook, ui, guest, parts, tab, screenMessages };
}

/** Der Gast zeigt dasselbe wie die Oberfläche des Gastgebers. */
function expectSame(host: AnyTerminal, guest: GuestView, label = ''): void {
  expect(guest.term, label).not.toBeNull();
  expect(stateDiff(terminalState(host), terminalState(guest.term)), label).toEqual([]);
}

/** Ein neuer Tab bei Zuhause, aktiv und mit Ansicht in dieser Grösse. */
function newTab(l: Live, cols = CASE_COLS, rows = CASE_ROWS): string {
  const id = l.home.workspace.workspace.createTab();
  l.home.workspace.workspace.activateTab(id);
  l.ui.show(id, cols, rows);
  return id;
}

describe('Bild und Ausgabe beim Gast', () => {
  it('Bild mitten in der Ausgabe, auch mitten in CSI, OSC, DCS (mit Steuerzeichen darin) und zwischen zwei UTF-16-Teilen; danach weitere Ausgabe', async () => {
    const l = await live();
    const cuts: [string, string, string][] = [
      ['Text', `${ESC}[1;31mrot ${'x'.repeat(30)}\r\nzweite`, ' Zeile\r\n'],
      ['mitten in CSI', `abc${ESC}[3`, '1mrot\r\n'],
      ['CSI mit Steuerzeichen darin', `a${ESC}[1\n`, '2mX\r\n'],
      ['mitten in OSC 8', `${ESC}]8;;https://exa`, `mple.com${ST}Link${ESC}]8;;${ST}\r\n`],
      ['mitten im ST eines OSC', `${ESC}]2;Titel${ESC}`, '\\x\r\n'],
      ['mitten in DCS', `x${ESC}P$q`, `m${ST}y\r\n`],
      ['zwischen zwei UTF-16-Teilen', 'a\ud83c', '\udf89b\r\n'],
    ];
    for (const [name, before, after] of cuts) {
      const id = newTab(l);
      l.home.workspace.terminal.output(id, before);
      await quiet(l.parts);
      expect(l.guest.tabId, name).toBe(id);
      l.home.workspace.terminal.output(id, after);
      l.home.workspace.terminal.output(id, 'und noch mehr\r\n');
      await quiet(l.parts);
      expectSame(l.ui.view(id).term, l.guest, name);
    }
  });

  it('jede Eigenschaft der Tabelle der Vorprüfung, über Spiegel, Vermittler und Gast', async () => {
    const l = await live();
    for (const [name, before, after] of PROPERTIES) {
      const id = newTab(l);
      l.home.workspace.terminal.output(id, before);
      await quiet(l.parts);
      expect(l.guest.tabId, name).toBe(id);
      l.home.workspace.terminal.output(id, after);
      await quiet(l.parts);
      expectSame(l.ui.view(id).term, l.guest, name);
    }
  }, 120_000);

  it('die Aufnahmen aus spikes/fernsteuerung/samples, mit einem Bild mittendrin', async () => {
    const l = await live();
    for (const name of SAMPLES) {
      const { cols, rows, chunks } = recording(name);
      const id = newTab(l, cols, rows);
      const cut = Math.floor(chunks.length * 0.45);
      for (const chunk of chunks.slice(0, cut)) l.home.workspace.terminal.output(id, chunk);
      await quiet(l.parts);
      expect(l.guest.tabId, name).toBe(id);
      for (const chunk of chunks.slice(cut)) l.home.workspace.terminal.output(id, chunk);
      await quiet(l.parts);
      expectSame(l.ui.view(id).term, l.guest, name);
    }
  }, 120_000);

  it('nach einem Bild von Claude im Vollbild schickt die Ansicht Klicks als SGR-Mausmeldungen über onData, und beim Aufbau nichts', async () => {
    const l = await live();
    const { cols, rows, chunks } = recording('claude-bedienen-vollbild');
    const id = newTab(l, cols, rows);
    for (const chunk of chunks.slice(0, Math.floor(chunks.length * 0.6))) l.home.workspace.terminal.output(id, chunk);
    await quiet(l.parts);
    const term = l.guest.term;
    expect(term.buffer.active.type).toBe('alternate');
    expect(term.modes.mouseTrackingMode).not.toBe('none');
    // Das Bild schaltet `?1004` ein; die Fokusmeldung, die xterm.js darauf von selbst schickt, zählt nicht.
    expect(term.modes.sendFocusMode).toBe(true);
    expect(l.guest.inputs).toEqual([]);
    const mouse = term._core.coreMouseService;
    mouse.triggerMouseEvent({ col: 10, row: 5, x: 0, y: 0, button: 0, action: 1, ctrl: false, alt: false, shift: false });
    mouse.triggerMouseEvent({ col: 10, row: 5, x: 0, y: 0, button: 0, action: 0, ctrl: false, alt: false, shift: false });
    expect(l.guest.inputs).toEqual(['\x1b[<0;11;6M', '\x1b[<0;11;6m']);
  });

  it('Grössenwechsel während der Ausgabe: an derselben Stelle wie beim Gastgeber, auch im Vollbild-Puffer nach dem Verkleinern', async () => {
    const l = await live();
    const id = newTab(l, 100, 20);
    const lines = (from: number): string =>
      Array.from({ length: 15 }, (_, i) => `${ESC}[${(from + i) % 20 + 1};${(i * 7) % 60 + 1}H${String(from + i).padStart(3, '0')} ${'abcdefghij'.repeat(6)}`).join('');
    l.home.workspace.terminal.output(id, `${ESC}[?1049h${ESC}[H${lines(0)}`);
    await quiet(l.parts);
    expect(l.guest.tabId).toBe(id);
    // Ausgabe, neue Grösse und weitere Ausgabe kommen beim Gast in genau dieser Reihenfolge an.
    l.home.workspace.terminal.output(id, lines(20));
    l.ui.view(id).resize(60, 20);
    l.home.workspace.terminal.output(id, lines(40));
    l.ui.view(id).resize(80, 12);
    l.home.workspace.terminal.output(id, `${lines(60)}${ESC}[?1049l nach dem Vollbild`);
    await quiet(l.parts);
    const mirror = l.home.workspace.mirrors.get(id)!.terminal;
    expect(stateDiff(terminalState(mirror), terminalState(l.guest.term))).toEqual([]);
    // Zum Vergleich ein Terminal, das alles am Stück bekam, die Grössen an derselben Stelle.
    const reference = makeTerminal('browser', 100, 20);
    await writeAsync(reference, `${ESC}[?1049h${ESC}[H${lines(0)}${lines(20)}`);
    await resizeInOrder(reference, 60, 20);
    await writeAsync(reference, lines(40));
    await resizeInOrder(reference, 80, 12);
    await writeAsync(reference, `${lines(60)}${ESC}[?1049l nach dem Vollbild`);
    expect(stateDiff(terminalState(reference), terminalState(l.guest.term))).toEqual([]);
    reference.dispose();
  });

  it('wiederhergestellter Verlauf, Hinweis im Terminal, Ende und Neustart der Shell', async () => {
    const l = await live();
    // Ein zweiter Tab mit cmd, das es nach dem Neustart nicht mehr gibt: Er startet dann mit einem Hinweis davor.
    const missing = l.home.workspace.workspace.createTab({ shellId: 'cmd' });
    l.ui.show(missing, 80, 24);
    l.home.workspace.workspace.activateTab(l.tab);
    l.home.workspace.terminal.output(l.tab, 'PS C:\\> dir\r\nDatei.txt\r\n');
    await quiet(l.parts);
    l.home.workspace.clock.advance(30_000);
    await quiet(l.parts);
    expect(l.home.workspace.storedHistory(l.tab)?.content).toContain('Datei.txt');
    // Neustart von Zuhause (wie `restart`, aber ohne cmd): Der Verlauf kommt zurück, mit Trennlinie, vor der ersten
    // Ausgabe der Shell.
    l.home.stop();
    await l.net.settle();
    await l.home.workspace.restart({ shells: TEST_SHELLS.filter((s) => s.id !== 'cmd') });
    await l.home.start();
    l.home.workspace.renderer.answersHistory = false;
    const ui = new XtermRenderer(l.home.workspace.workspace);
    cleanups.push(() => ui.dispose());
    l.parts.renderers = [ui];
    l.parts.mirrors = [l.home.workspace.mirrors];
    await quiet(l.parts);
    ui.show(l.tab, 80, 24);
    l.home.workspace.terminal.output(l.tab, 'PS C:\\> ');
    ui.show(missing, 80, 24);
    await quiet(l.parts);
    expect(l.guest.tabId).toBe(l.tab);
    expectSame(ui.view(l.tab).term, l.guest, 'Verlauf');
    expect(l.guest.term.buffer.normal.getLine(0)?.translateToString(true)).toContain('PS C:\\> dir');
    // Ende und Neustart der Shell.
    l.home.workspace.terminal.exit(l.tab, 1);
    l.home.workspace.workspace.restartTab(l.tab);
    l.home.workspace.terminal.output(l.tab, 'PS C:\\> neu');
    await quiet(l.parts);
    expectSame(ui.view(l.tab).term, l.guest, 'Ende und Neustart');
    // Der Hinweis im Tab mit der fehlenden Shell.
    l.home.workspace.workspace.activateTab(missing);
    await quiet(l.parts);
    expect(l.guest.tabId).toBe(missing);
    expectSame(ui.view(missing).term, l.guest, 'Hinweis');
    const text = Array.from({ length: l.guest.term.buffer.normal.length }, (_, y) =>
      l.guest.term.buffer.normal.getLine(y)?.translateToString(true),
    ).join('\n');
    expect(text).toContain('wurde auf diesem Rechner nicht gefunden');
  });
});

describe('Freigabe bei laufenden Shells', () => {
  async function sharedLater(answers: boolean): Promise<Live & { lines: string }> {
    const l = await live();
    l.ui.answersState = answers;
    // Freigabe aus: Kein Spiegel mehr, die Shell läuft weiter und schreibt.
    l.home.command({ type: 'setSharing', on: false });
    await quiet(l.parts);
    expect(l.home.workspace.mirrors.size).toBe(0);
    const lines = Array.from({ length: 1200 }, (_, i) => `${ESC}[3${i % 8}mZeile ${i}${ESC}[0m`).join('\r\n');
    l.home.workspace.terminal.output(l.tab, `${lines}\r\n${ESC}[?2004h${ESC}[?25lPS C:\\> ${ESC}[`);
    await quiet(l.parts);
    l.home.command({ type: 'setSharing', on: true });
    await quiet(l.parts);
    return { ...l, lines };
  }

  it('die Oberfläche liefert ihren Stand: Der Gast sieht dasselbe wie sie, auch mehr als 1000 Zeilen und mitten in einer Sequenz', async () => {
    const l = await sharedLater(true);
    await l.net.advance(30_000);
    await quiet(l.parts);
    expect(l.guest.tabId).toBe(l.tab);
    l.home.workspace.terminal.output(l.tab, '32mgrün');
    await quiet(l.parts);
    expectSame(l.ui.view(l.tab).term, l.guest);
  });

  it('die Oberfläche antwortet nicht: Nach 5 Sekunden beginnt der Spiegel leer; der Gast sieht genau den Spiegel', async () => {
    const l = await sharedLater(false);
    await l.net.advance(MIRROR_STATE_WAIT_MS);
    await l.net.advance(30_000);
    l.home.workspace.terminal.output(l.tab, `${ESC}[2J${ESC}[HPS C:\\> neu gezeichnet`);
    await quiet(l.parts);
    expect(l.guest.tabId).toBe(l.tab);
    const mirror = l.home.workspace.mirrors.get(l.tab)!.terminal;
    expect(stateDiff(terminalState(mirror), terminalState(l.guest.term))).toEqual([]);
    expect(l.guest.term.buffer.active.getLine(l.guest.term.buffer.active.baseY)?.translateToString(true)).toBe('PS C:\\> neu gezeichnet');
  });
});

describe('die Oberfläche des Gastgebers antwortet nie', () => {
  it('nachgemachter Renderer, nicht minimiert: Das Bild stimmt trotzdem, und der Verlauf kommt aus dem Spiegel', async () => {
    const net = new TestNetwork();
    const home = await net.machine('Zuhause', { relay: true });
    const notebook = await net.machine('Notebook');
    // Nur die Oberfläche des Gerüsts: Sie meldet „bereit“, antwortet aber nie (weder Verlauf noch Stand).
    home.workspace.renderer.answersHistory = false;
    home.command({ type: 'setSharing', on: true });
    await net.settle();
    await net.pair(home, notebook);
    const tab = home.workspace.activeTab()!.id;
    home.workspace.showAllViews(70, 15);
    const guest = new GuestView(notebook.sides.guest, home.id);
    cleanups.push(() => {
      guest.dispose();
      home.workspace.mirrors.disposeAll();
    });
    const parts: QuietParts = { net, mirrors: [home.workspace.mirrors], guests: [guest] };
    const output = [
      `${ESC}[1;34mPS${ESC}[0m C:\\> claude\r\n`,
      `${ESC}[?1049h${ESC}[H${ESC}[?1000h${ESC}[?1006h${ESC}[?25l`,
      `${ESC}[5;5H${ESC}[4:3;58:2::255:0:0mgewellt${ESC}[0m ${ESC}]8;;https://example.com${ST}Link${ESC}]8;;${ST}`,
    ];
    for (const chunk of output.slice(0, 2)) home.workspace.terminal.output(tab, chunk);
    notebook.sides.guest.setShown(home.id, true);
    await quiet(parts);
    home.workspace.terminal.output(tab, output[2]);
    await quiet(parts);
    const reference = makeTerminal('browser', 70, 15);
    await writeAsync(reference, output.join(''));
    expect(stateDiff(terminalState(reference), terminalState(guest.term))).toEqual([]);
    await net.advance(30_000);
    await quiet(parts);
    expect(home.workspace.storedHistory(tab)?.content).toContain('C:\\> claude');
    reference.dispose();
  });
});

describe('Was der Gast bekommt', () => {
  it('Tabwechsel beim Gastgeber wechselt beim Gast; Zurückwechseln holt ein neues Bild', async () => {
    const l = await live();
    const other = newTab(l, 80, 24);
    l.home.workspace.terminal.output(other, 'im zweiten Tab\r\n');
    l.home.workspace.terminal.output(l.tab, 'im ersten Tab\r\n');
    await quiet(l.parts);
    expect(l.guest.tabId).toBe(other);
    const images = l.guest.images;
    l.home.workspace.workspace.activateTab(l.tab);
    await quiet(l.parts);
    expect(l.guest.tabId).toBe(l.tab);
    expectSame(l.ui.view(l.tab).term, l.guest);
    l.home.workspace.workspace.activateTab(other);
    await quiet(l.parts);
    expect(l.guest.tabId).toBe(other);
    expect(l.guest.images).toBe(images + 2);
    expectSame(l.ui.view(other).term, l.guest);
  });

  it('zwei Gäste gleichzeitig', async () => {
    const l = await live();
    const office = await l.net.machine('Büro');
    await l.net.pair(l.home, office);
    const second = new GuestView(office.sides.guest, l.home.id);
    cleanups.push(() => second.dispose());
    l.parts.guests = [l.guest, second];
    office.sides.guest.setShown(l.home.id, true);
    l.home.workspace.terminal.output(l.tab, `${ESC}[33mfür beide${ESC}[0m\r\n`);
    await quiet(l.parts);
    expectSame(l.ui.view(l.tab).term, l.guest, 'Notebook');
    expectSame(l.ui.view(l.tab).term, second, 'Büro');
  });

  it('keine Ausgabe für unsichtbare Tabs, bei verdecktem Fenster und beim Anzeigen eines anderen Rechners', async () => {
    const l = await live();
    const hidden = l.home.workspace.workspace.createTab();
    l.ui.show(hidden, 80, 24);
    l.home.workspace.workspace.activateTab(l.tab);
    await quiet(l.parts);
    const streamsFor = (id: string): number => l.screenMessages.filter((m) => m.type === 'stream' && m.tabId === id).length;
    l.home.workspace.terminal.output(hidden, 'im Hintergrund\r\n');
    await quiet(l.parts);
    expect(streamsFor(hidden)).toBe(0);
    expect(l.screenMessages.some((m) => m.tabId === hidden)).toBe(false);
    // Verdeckt oder minimiert: nichts mehr, auch nicht für den aktiven Tab.
    l.notebook.sides.guest.setShown(l.home.id, false);
    await quiet(l.parts);
    const before = l.screenMessages.length;
    l.home.workspace.terminal.output(l.tab, 'niemand schaut\r\n');
    await quiet(l.parts);
    expect(l.screenMessages.length).toBe(before);
    // Das Fenster zeigt einen anderen Rechner (hier den eigenen).
    l.notebook.sides.guest.setShown(null, true);
    l.home.workspace.terminal.output(l.tab, 'immer noch niemand\r\n');
    await quiet(l.parts);
    expect(l.screenMessages.length).toBe(before);
    // Wieder sichtbar: ein neues Bild mit allem.
    l.notebook.sides.guest.setShown(l.home.id, true);
    await quiet(l.parts);
    expect(l.screenMessages.at(-1)?.type).toBe('image');
    expectSame(l.ui.view(l.tab).term, l.guest);
  });

  it('mit der Kennung des Aufgaben-Tabs oder eines unbekannten Tabs weder Bild noch Ausgabe', async () => {
    const l = await live({ shows: false });
    l.home.workspace.workspace.openTasks();
    const tasks = l.home.workspace.tabs().find((t) => t.special)!;
    l.ui.show(tasks.id, 80, 24);
    l.home.workspace.terminal.output(tasks.id, 'Aufgaben-Claude\r\n');
    await quiet(l.parts);
    for (const tabId of [tasks.id, 'unbekannt', l.tab.toUpperCase()]) {
      l.notebook.control.machines().sendSession(l.home.id, 'guest', { type: 'watch', tabId });
      l.home.workspace.terminal.output(tasks.id, 'mehr\r\n');
      await quiet(l.parts);
    }
    expect(l.screenMessages).toEqual([]);
    expect(l.guest.images).toBe(0);
  });

  it('pausierter Claude-Tab und ein Tab, dessen Shell noch nicht lief: kein Bild; sobald die Shell läuft, eines', async () => {
    const l = await live();
    const pending = l.home.workspace.workspace.createTab();
    l.home.workspace.workspace.activateTab(pending);
    await quiet(l.parts);
    expect(l.guest.tabId).toBe(pending);
    expect(l.guest.emptyImages).toBe(1);
    l.ui.show(pending, 80, 24);
    l.home.workspace.terminal.output(pending, 'läuft jetzt\r\n');
    await quiet(l.parts);
    expect(l.guest.term).not.toBeNull();
    expectSame(l.ui.view(pending).term, l.guest);
  });

  it('ein Bild, das nicht in ein Paket passt, kommt mit weniger Scrollback; der sichtbare Bereich stimmt', async () => {
    const l = await live();
    const id = newTab(l, 500, 20);
    // Jede Zelle eigene RGB-Farben: 1000 Zeilen davon passen nicht in ein Paket (4 MiB). Seit Ticket 71 gehen Bilder
    // komprimiert; damit das so bleibt, sind Vorder- und Hintergrund zufällig (nach festem Zufall), auf 500 Spalten. Die
    // Ausgabe geht in Stücken, damit der Spiegel nicht überläuft.
    let seed = 71;
    const next = (): number => (seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0) >>> 24;
    const rainbow = (): string =>
      Array.from({ length: 500 }, () => `${ESC}[38;2;${next()};${next()};${next()};48;2;${next()};${next()};${next()}m#`).join('');
    for (let i = 0; i < 1100; i += 50) {
      l.home.workspace.terminal.output(id, Array.from({ length: 50 }, () => rainbow()).join('\r\n') + '\r\n');
      await l.home.workspace.mirrors.whenIdle();
    }
    await quiet(l.parts);
    expect(l.guest.tabId).toBe(id);
    expect(l.guest.term).not.toBeNull();
    const mirror = l.home.workspace.mirrors.get(id)!.terminal;
    expect(l.guest.term.buffer.normal.length).toBeLessThan(mirror.buffer.normal.length);
    expect(terminalState(l.guest.term, 20).normal.lines).toEqual(terminalState(mirror, 20).normal.lines);
    // Danach geht es mit der Ausgabe weiter wie sonst.
    l.home.workspace.terminal.output(id, `${ESC}[0mweiter\r\n`);
    await quiet(l.parts);
    expect(terminalState(l.guest.term, 20).normal.lines).toEqual(terminalState(mirror, 20).normal.lines);
  });

  it('Abbruch während der Ausgabe: Das letzte Bild bleibt stehen; nach dem Verbinden kommt ein neues', async () => {
    const l = await live();
    l.home.workspace.terminal.output(l.tab, 'vor dem Abbruch\r\n');
    await quiet(l.parts);
    const images = l.guest.images;
    l.notebook.strand.cut();
    for (let i = 0; i < 50; i++) l.home.workspace.terminal.output(l.tab, `während des Abbruchs ${i}\r\n`);
    await l.net.settle();
    // Die Ansicht beim Gast bleibt, wie sie war.
    expect(l.guest.term.buffer.active.getLine(0)?.translateToString(true)).toBe('vor dem Abbruch');
    for (let i = 0; i < 20 && l.guest.images === images; i++) {
      await l.net.advance(1000);
      await quiet(l.parts, 1);
    }
    await quiet(l.parts);
    expect(l.guest.images).toBe(images + 1);
    expectSame(l.ui.view(l.tab).term, l.guest);
  });
});

describe('Nacharbeit nach dem Review', () => {
  it('ein neuer Tab: ein Bild, danach Stücke ohne Lücke, keine zweite Runde', async () => {
    const l = await live();
    const id = newTab(l, 80, 24);
    l.home.workspace.terminal.output(id, 'erste Ausgabe\r\n');
    await quiet(l.parts);
    expect(l.guest.tabId).toBe(id);
    const images = l.screenMessages.filter((m) => m.type === 'image' && m.tabId === id).length;
    for (let i = 0; i < 5; i++) l.home.workspace.terminal.output(id, `Zeile ${i}\r\n`);
    await quiet(l.parts);
    // Ohne passende Startnummer bekäme der Gast eine Lücke und holte ein zweites Bild.
    expect(l.screenMessages.filter((m) => m.type === 'image' && m.tabId === id)).toHaveLength(images);
    expect(images).toBe(1);
    expect(l.guest.items.length).toBeGreaterThan(0);
    expectSame(l.ui.view(id).term, l.guest);
  });

  it('solange die Bremse gelöst ist, holt die Gast-Seite für ein Fenster, das sich sichtbar meldet, nichts', async () => {
    const l = await live({ shows: false });
    l.notebook.sides.guest.pauseVisibility(true);
    l.notebook.sides.guest.setShown(l.home.id, true);
    await quiet(l.parts);
    expect(l.screenMessages).toEqual([]);
    // Wieder gebremst meldet die Oberfläche neu, und es gilt.
    l.notebook.sides.guest.pauseVisibility(false);
    l.notebook.sides.guest.setShown(l.home.id, true);
    await quiet(l.parts);
    expect(l.screenMessages.map((m) => m.type)).toContain('image');
  });
});

describe('Antworten an Programme', () => {
  /** Jede Anfrage aus der Liste von Ticket 59, die ein Terminal beantwortet, und wie ihre Antwort aussieht. */
  const QUERIES: [string, string, RegExp][] = [
    ['DA1', `${ESC}[c`, /^\x1b\[\?1;2c$/],
    ['DA2', `${ESC}[>c`, /^\x1b\[>0;276;0c$/],
    ['DSR 5', `${ESC}[5n`, /^\x1b\[0n$/],
    ['CPR', `${ESC}[6n`, /^\x1b\[\d+;\d+R$/],
    ['DECXCPR', `${ESC}[?6n`, /^\x1b\[\?\d+;\d+R$/],
    ['DECRQM ANSI', `${ESC}[4$p`, /^\x1b\[4;2\$y$/],
    ['DECRQM DEC', `${ESC}[?2004$p`, /^\x1b\[\?2004;[12]\$y$/],
    ['DECRQSS', `${ESC}P$qm${ST}`, /^\x1bP1\$r0m\x1b\\$/],
    ['OSC 10', `${ESC}]10;?\x07`, /^\x1b\]10;rgb:d4d4\/d4d4\/dcdc\x1b\\$/],
    ['OSC 11', `${ESC}]11;?${ST}`, /^\x1b\]11;rgb:1414\/1414\/1717\x1b\\$/],
    ['OSC 4', `${ESC}]4;1;?\x07`, /^\x1b\]4;1;rgb:f8f8\/7171\/7171\x1b\\$/],
  ];

  /** Was die Shell des Tabs seit `from` bekommen hat. */
  function writesSince(l: Live, tabId: string, from: number): string[] {
    return l.home.workspace.terminal.writes.slice(from).filter((w) => w.tabId === tabId).map((w) => w.data);
  }

  async function expectOneAnswer(l: Live, tabId: string, label: string, ask: () => void): Promise<void> {
    for (const [name, query, answer] of QUERIES) {
      const from = l.home.workspace.terminal.writes.length;
      l.home.workspace.terminal.output(tabId, query);
      ask();
      await quiet(l.parts, 2);
      const got = writesSince(l, tabId, from);
      expect(got, `${label}: ${name}`).toHaveLength(1);
      expect(got[0], `${label}: ${name}`).toMatch(answer);
    }
  }

  it('genau eine Antwort: ohne Freigabe, mit Freigabe ohne Gast, mit zuschauendem Gast, für einen Tab, den niemand zeigt', async () => {
    const l = await live({ shows: false });
    const background = l.home.workspace.workspace.createTab();
    l.ui.show(background, 80, 24);
    l.home.workspace.workspace.activateTab(l.tab);
    await quiet(l.parts);
    await expectOneAnswer(l, l.tab, 'mit Freigabe ohne Gast', () => undefined);
    l.notebook.sides.guest.setShown(l.home.id, true);
    await quiet(l.parts);
    expect(l.guest.tabId).toBe(l.tab);
    await expectOneAnswer(l, l.tab, 'mit zuschauendem Gast', () => undefined);
    await expectOneAnswer(l, background, 'Tab, den niemand zeigt', () => undefined);
    l.home.command({ type: 'setSharing', on: false });
    await quiet(l.parts);
    expect(l.home.workspace.mirrors.size).toBe(0);
    await expectOneAnswer(l, l.tab, 'ohne Freigabe', () => undefined);
  });

  it('genau eine Antwort, wenn die Freigabe genau zwischen Anfrage und nächster Anfrage ein- oder ausgeht', async () => {
    const l = await live();
    const ws = l.home.workspace.workspace;
    let on = true;
    // Zwischen jeder Anfrage und der nächsten wechselt die Freigabe; jede bekommt trotzdem genau eine Antwort.
    await expectOneAnswer(l, l.tab, 'Wechsel dazwischen', () => {
      on = !on;
      ws.mirrorTerminals(on);
    });
    // Und mitten in einem Stück Ausgabe mit zwei Anfragen hintereinander.
    for (const next of [false, true]) {
      const from = l.home.workspace.terminal.writes.length;
      l.home.workspace.terminal.output(l.tab, `${ESC}[c`);
      ws.mirrorTerminals(next);
      l.home.workspace.terminal.output(l.tab, `${ESC}[c`);
      await quiet(l.parts, 2);
      expect(writesSince(l, l.tab, from), `Freigabe ${next ? 'ein' : 'aus'}`).toEqual(['\x1b[?1;2c', '\x1b[?1;2c']);
    }
  });
});

describe('Bündeln', () => {
  it('Ausgabe geht gebündelt höchstens alle 250 ms', async () => {
    const l = await live();
    const before = l.screenMessages.length;
    for (let i = 0; i < 40; i++) {
      l.home.workspace.terminal.output(l.tab, `Zeile ${i}\r\n`);
      await l.home.workspace.mirrors.whenIdle();
      await l.net.advance(25);
    }
    await quiet(l.parts);
    const streams = l.screenMessages.slice(before).filter((m) => m.type === 'stream').length;
    // 40 Stücke über rund eine Sekunde: höchstens fünf Nachrichten, alle 250 ms eine.
    expect(streams).toBeGreaterThan(0);
    expect(streams).toBeLessThanOrEqual(Math.ceil((40 * 25) / STATE_INTERVAL_MS) + 2);
    expectSame(l.ui.view(l.tab).term, l.guest);
  });
});
