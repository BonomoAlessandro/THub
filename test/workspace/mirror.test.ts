import * as v8 from 'node:v8';
import * as vm from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadHeadless } from '../../src/main/mirror/headless';
import { MIRROR_IN_FLIGHT, MIRROR_QUEUE_LIMIT, type TabMirror } from '../../src/main/mirror/mirror';
import { MirrorHub } from '../../src/main/mirror/mirrors';
import { MIRROR_STATE_WAIT_MS } from '../../src/main/workspace/workspace';
import { TERMINAL_COLORS } from '../../src/shared/terminalColors';
import { isResize, type ScreenItem } from '../../src/shared/terminalImage';
import { startWorkspace, type TestWorkspace } from '../support/harness';
import { quiet, XtermRenderer } from '../support/liveTerminals';
import { makeTerminal, stateDiff, terminalState, writeAsync } from '../support/terminalState';

// Der Spiegel im Workspace-Kern (Ticket 66), mit echtem `@xterm/headless` und einer Oberfläche aus echtem xterm.js
// (test/support/liveTerminals.ts): Nummern, Entstehen vor dem Start, Antworten an Programme, Stand beim Einschalten der
// Freigabe, Verlauf aus dem Spiegel, Flusskontrolle. Ohne Netz; zwei Rechner prüft test/remote/liveTerminals.test.ts.

// xterm.js verarbeitet mit echter Zeit; neben den anderen Testdateien braucht ein Fall mehr als die üblichen 5 Sekunden.
vi.setConfig({ testTimeout: 30_000 });

const open: { renderers: XtermRenderer[]; workspaces: TestWorkspace[] } = { renderers: [], workspaces: [] };

afterEach(async () => {
  for (const r of open.renderers.splice(0)) r.dispose();
  for (const h of open.workspaces.splice(0)) h.mirrors.disposeAll();
});

/** Ein Kern mit einer Oberfläche aus echtem xterm.js; deren Verlauf gilt, die des Gerüsts antwortet nicht. */
function workspaceWithRenderer(): { h: TestWorkspace; ui: XtermRenderer; tab: string } {
  const h = startWorkspace();
  h.renderer.answersHistory = false;
  const ui = new XtermRenderer(h.workspace);
  open.renderers.push(ui);
  open.workspaces.push(h);
  return { h, ui, tab: h.activeTab()!.id };
}

/** Was die Shell eines Tabs bekommen hat: Tasten der Oberfläche und Antworten des Spiegels, zusammen. */
function written(h: TestWorkspace, tabId: string): string {
  return h.terminal.writes
    .filter((w) => w.tabId === tabId)
    .map((w) => w.data)
    .join('');
}

/** Wie oft `needle` in `haystack` vorkommt. */
function count(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

describe('ohne Freigabe', () => {
  it('entsteht kein Spiegel, und @xterm/headless wird nicht geladen', async () => {
    const { h, ui, tab } = workspaceWithRenderer();
    ui.show(tab, 80, 24);
    h.terminal.output(tab, 'PS C:\\> dir\r\n');
    ui.view(tab).resize(100, 30);
    h.terminal.exit(tab, 0);
    h.workspace.restartTab(tab);
    const second = h.workspace.createTab();
    ui.show(second, 80, 24);
    h.workspace.closeTabs([second]);
    await quiet({ renderers: [ui] });
    expect(h.mirrors.size).toBe(0);
    expect(h.mirrors.loads).toBe(0);
    expect(h.events.some((e) => e.type === 'mirror')).toBe(false);
  });

  it('lädt @xterm/headless erst mit dem ersten Spiegel, und nur einmal', () => {
    let loads = 0;
    const hub = new MirrorHub({
      colors: () => TERMINAL_COLORS.dark,
      load: () => {
        loads++;
        return loadHeadless();
      },
    });
    expect(loads).toBe(0);
    hub.create('a', { cols: 80, rows: 24, seq: 0, answer: () => undefined, awaitState: false });
    hub.create('b', { cols: 80, rows: 24, seq: 0, answer: () => undefined, awaitState: false });
    expect(loads).toBe(1);
    hub.disposeAll();
  });
});

describe('mit Freigabe', () => {
  it('entsteht der Spiegel vor dem Startauftrag und beantwortet DA1 der ConPTY sofort und allein', async () => {
    const { h, ui, tab } = workspaceWithRenderer();
    h.workspace.mirrorTerminals(true);
    expect(h.mirrors.size).toBe(0);
    ui.show(tab, 80, 24);
    expect(h.mirrors.get(tab)).toBeDefined();
    // Die Ansicht hört vor allem anderen, dass sie nicht mehr antwortet.
    const firstForTab = h.events.find((e) => 'tabId' in e && e.tabId === tab);
    expect(firstForTab).toEqual({ type: 'mirror', tabId: tab, on: true, seq: expect.any(Number) });
    expect(h.terminal.startsFor(tab)).toHaveLength(1);

    const asked = performance.now();
    h.terminal.output(tab, '\x1b[c');
    await h.mirrors.whenIdle();
    const answeredAfter = performance.now() - asked;
    await quiet({ mirrors: [h.mirrors], renderers: [ui] });
    expect(count(written(h, tab), '\x1b[?1;2c')).toBe(1);
    expect(ui.view(tab).answers).toEqual([]);
    // Ohne Antwort startete die ConPTY die Shell erst nach 3 Sekunden.
    expect(answeredAfter).toBeLessThan(250);
  });

  it('ein Tab startet nicht langsamer als ohne Freigabe: DA1 ist so schnell beantwortet wie von der Ansicht', async () => {
    const measure = async (sharing: boolean): Promise<number> => {
      const { h, ui, tab } = workspaceWithRenderer();
      h.workspace.mirrorTerminals(sharing);
      ui.show(tab, 80, 24);
      const asked = performance.now();
      h.terminal.output(tab, '\x1b[c');
      while (!written(h, tab).includes('\x1b[?1;2c')) await new Promise((resolve) => setTimeout(resolve, 1));
      return performance.now() - asked;
    };
    const without = Math.min(await measure(false), await measure(false), await measure(false));
    const withSharing = Math.min(await measure(true), await measure(true), await measure(true));
    expect(withSharing).toBeLessThan(without + 50);
  });

  it('nummeriert Verlauf, Hinweis, Ausgabe, Grösse, Ende und Neustart fortlaufend, und der Spiegel hat dasselbe wie die Ansicht', async () => {
    const { h, ui, tab } = workspaceWithRenderer();
    ui.show(tab, 60, 12);
    h.terminal.output(tab, 'vorher\r\n');
    await quiet({ renderers: [ui] });
    await h.restart();
    h.renderer.answersHistory = false;
    const ui2 = new XtermRenderer(h.workspace);
    open.renderers.push(ui2);
    h.workspace.mirrorTerminals(true);
    const seen: ScreenItem[] = [];
    h.mirrors.watch(tab, (mirror) => mirror?.onScreen({ item: (item) => seen.push(item) }));
    ui2.show(tab, 60, 12);
    h.terminal.output(tab, 'PS C:\\> ');
    // Die eigene Ansicht ändert ihre Grösse sofort (FitAddon); verglichen wird, nachdem sie die Ausgabe davor hat.
    await quiet({ mirrors: [h.mirrors], renderers: [ui2] });
    ui2.view(tab).resize(50, 10);
    h.terminal.output(tab, 'dir\r\nDatei\r\n');
    h.terminal.exit(tab, 3);
    h.workspace.restartTab(tab);
    h.terminal.output(tab, 'PS C:\\> ');
    await quiet({ mirrors: [h.mirrors], renderers: [ui2] });
    // Fortlaufend; die erste Nummer bekam die Grösse aus „Ansicht bereit“, bevor der Spiegel entstand.
    expect(seen.map((i) => i.seq)).toEqual(seen.map((_, i) => seen[0].seq + i));
    const label = (i: ScreenItem): string => {
      if (isResize(i)) return `Grösse ${i.cols}x${i.rows}`;
      if (i.data.includes('Wiederhergestellt')) return 'Verlauf';
      if (i.data.includes('Prozess beendet mit Code 3')) return 'Ende';
      if (/^(\r\n)+\x1b\[H$/.test(i.data)) return 'leerer Bereich';
      return i.data;
    };
    expect(seen.map(label)).toEqual(['Verlauf', 'PS C:\\> ', 'Grösse 50x10', 'dir\r\nDatei\r\n', 'Ende', 'leerer Bereich', 'PS C:\\> ']);
    const mirror = h.mirrors.get(tab)!;
    expect(stateDiff(terminalState(ui2.view(tab).term), terminalState(mirror.terminal))).toEqual([]);
  });

  it('endet die Shell, bleibt der Spiegel; mit dem Tab ist er weg; der Aufgaben-Tab hat nie einen', async () => {
    const { h, ui, tab } = workspaceWithRenderer();
    h.workspace.mirrorTerminals(true);
    ui.show(tab, 80, 24);
    h.terminal.exit(tab, 0);
    await quiet({ mirrors: [h.mirrors], renderers: [ui] });
    expect(h.mirrors.get(tab)).toBeDefined();
    expect(h.mirrors.get(tab)!.terminal.buffer.active.getLine(1)?.translateToString(true)).toContain('Prozess beendet mit Code 0');
    h.workspace.openTasks();
    const tasks = h.tabs().find((t) => t.special)!;
    ui.show(tasks.id, 80, 24);
    expect(h.terminal.startsFor(tasks.id)).toHaveLength(1);
    expect(h.mirrors.get(tasks.id)).toBeUndefined();
    h.workspace.closeTabs([tab]);
    await quiet({ mirrors: [h.mirrors], renderers: [ui] });
    expect(h.mirrors.get(tab)).toBeUndefined();
  });

  it('Freigabe aus: Der Spiegel beantwortet noch, was er hat; danach antwortet wieder die Ansicht', async () => {
    const { h, ui, tab } = workspaceWithRenderer();
    h.workspace.mirrorTerminals(true);
    ui.show(tab, 80, 24);
    h.terminal.output(tab, '\x1b[5n');
    h.workspace.mirrorTerminals(false);
    h.terminal.output(tab, '\x1b[6n');
    await quiet({ mirrors: [h.mirrors], renderers: [ui] });
    expect(h.mirrors.size).toBe(0);
    expect(count(written(h, tab), '\x1b[0n')).toBe(1);
    expect(count(written(h, tab), 'R')).toBe(1);
    expect(ui.view(tab).answers.join('')).toMatch(/^\x1b\[\d+;\d+R$/);
  });
});

describe('Freigabe bei laufenden Shells', () => {
  async function runningTabs(): Promise<{ h: TestWorkspace; ui: XtermRenderer; tab: string; other: string }> {
    const { h, ui, tab } = workspaceWithRenderer();
    const other = h.workspace.createTab();
    ui.show(tab, 70, 14);
    ui.show(other, 70, 14);
    const lines = Array.from({ length: 30 }, (_, i) => `\x1b[3${i % 7}mZeile ${i}\x1b[0m`).join('\r\n');
    h.terminal.output(tab, `${lines}\r\n\x1b[?2004h\x1b[?25l\x1b]8;;https://example.com\x07Link\x1b]8;;\x07 PS C:\\> \x1b[`);
    h.terminal.output(other, '\x1b[?1049h\x1b[HVollbild\x1b[?1000h\x1b[?1006h');
    await quiet({ renderers: [ui] });
    return { h, ui, tab, other };
  }

  it('die Oberfläche liefert ihren Stand: Der Spiegel beginnt damit, auch mitten in einer Sequenz, die Bremse ist kurz gelöst', async () => {
    const { h, ui, tab, other } = await runningTabs();
    h.workspace.mirrorTerminals(true);
    expect(h.window.throttleReleased).toBe(true);
    // Solange gelöst, meldet sich die Seite immer als sichtbar; der Kern übergeht das.
    h.workspace.windowVisible(true);
    h.terminal.output(tab, '32mgrün\x1b[0m weiter');
    await quiet({ mirrors: [h.mirrors], renderers: [ui] });
    expect(h.window.throttleReleased).toBe(false);
    expect(h.window.throttleRestores).toBe(1);
    for (const id of [tab, other]) {
      expect(stateDiff(terminalState(ui.view(id).term), terminalState(h.mirrors.get(id)!.terminal)), id).toEqual([]);
    }
  });

  it('antwortet die Oberfläche nicht, beginnt der Spiegel nach 5 Sekunden leer und füllt sich mit der weiteren Ausgabe', async () => {
    const { h, ui, tab } = await runningTabs();
    ui.answersState = false;
    h.workspace.mirrorTerminals(true);
    h.terminal.output(tab, '1mfett\r\n');
    await quiet({ mirrors: [h.mirrors], renderers: [ui] });
    const mirror = h.mirrors.get(tab)!;
    expect(mirror.awaitingState).toBe(true);
    h.clock.advance(MIRROR_STATE_WAIT_MS);
    await quiet({ mirrors: [h.mirrors], renderers: [ui] });
    expect(mirror.awaitingState).toBe(false);
    expect(h.window.throttleReleased).toBe(false);
    expect(mirror.terminal.buffer.active.getLine(0)?.translateToString(true)).toBe('1mfett');
    // Antworten gehen trotzdem genau einmal hinaus: Die Ansicht schweigt ab dem Einschalten, der Spiegel antwortet.
    h.terminal.output(tab, '\x1b[c');
    await quiet({ mirrors: [h.mirrors], renderers: [ui] });
    expect(count(written(h, tab), '\x1b[?1;2c')).toBe(1);
  });
});

describe('Nacharbeit nach dem Review', () => {
  it('ein neuer Spiegel beginnt mit der Nummer des Kerns: das erste Bild nennt sie, das erste Stück hat die nächste', async () => {
    const hub = new MirrorHub({ colors: () => TERMINAL_COLORS.dark });
    const mirror = hub.create('t', { cols: 40, rows: 5, seq: 7, answer: () => undefined, awaitState: false });
    expect((await mirror.image()).seq).toBe(7);
    const seen: ScreenItem[] = [];
    mirror.onScreen({ item: (item) => seen.push(item) });
    mirror.push(8, { kind: 'output', data: 'x' });
    await mirror.whenIdle();
    expect(seen.map((i) => i.seq)).toEqual([8]);
    // Leer begonnen (keine Antwort der Oberfläche) ebenso.
    const waiting = hub.create('w', { cols: 40, rows: 5, seq: 4, answer: () => undefined, awaitState: true });
    waiting.begin(null);
    expect((await waiting.image()).seq).toBe(4);
    hub.disposeAll();
  });

  it('beginnt der Spiegel leer, kommt der Verlauf von der Ansicht, regelmässig, beim Schliessen und beim Beenden', async () => {
    const { h, ui, tab } = workspaceWithRenderer();
    const other = h.workspace.createTab();
    ui.show(tab, 80, 24);
    ui.show(other, 80, 24);
    h.terminal.output(tab, 'eins\r\nzwei\r\n');
    h.terminal.output(other, 'anderer Tab\r\n');
    await quiet({ renderers: [ui] });
    ui.answersState = false;
    h.workspace.mirrorTerminals(true);
    h.clock.advance(MIRROR_STATE_WAIT_MS);
    h.terminal.output(tab, 'drei\r\n');
    h.terminal.output(other, 'mehr\r\n');
    await quiet({ mirrors: [h.mirrors], renderers: [ui] });
    expect(h.mirrors.get(tab)!.complete).toBe(false);
    h.clock.advance(30_000);
    await quiet({ mirrors: [h.mirrors], renderers: [ui] });
    expect(h.storedHistory(tab)?.content).toBe('eins\r\nzwei\r\ndrei');
    h.workspace.closeTabs([other]);
    await quiet({ mirrors: [h.mirrors], renderers: [ui] });
    expect(h.storedHistory(other)?.content).toBe('anderer Tab\r\nmehr');
    h.terminal.output(tab, 'vier\r\n');
    await quiet({ mirrors: [h.mirrors], renderers: [ui] });
    await h.restart();
    expect(h.storedHistory(tab)?.content).toBe('eins\r\nzwei\r\ndrei\r\nvier');
  });

  it('Freigabe aus, bevor der Stand der Oberfläche da ist: Der Spiegel antwortet danach aus dem richtigen Stand', async () => {
    const { h, ui, tab } = workspaceWithRenderer();
    ui.show(tab, 80, 24);
    h.terminal.output(tab, 'PS C:\\> ');
    await quiet({ renderers: [ui] });
    const from = h.terminal.writes.length;
    h.workspace.mirrorTerminals(true);
    // Der Cursor steht nach der Ausgabe davor in Zeile 1, Spalte 9; ein leerer Spiegel antwortete mit 1;1.
    h.terminal.output(tab, '\x1b[6n');
    h.workspace.mirrorTerminals(false);
    h.terminal.output(tab, '\x1b[6n');
    await quiet({ mirrors: [h.mirrors], renderers: [ui] });
    const answers = h.terminal.writes.slice(from).filter((w) => w.tabId === tab).map((w) => w.data);
    // Die erste Anfrage beantwortet der Spiegel aus dem Stand der Oberfläche, die zweite wieder die Ansicht.
    expect(answers).toEqual(['\x1b[1;9R', '\x1b[1;9R']);
    expect(ui.view(tab).answers).toEqual(['\x1b[1;9R']);
    expect(h.window.throttleReleased).toBe(false);
  });

  it('… und kommt kein Stand, antwortet der leere Spiegel nie aus einem falschen Stand', async () => {
    const { h, ui, tab } = workspaceWithRenderer();
    ui.show(tab, 80, 24);
    h.terminal.output(tab, 'PS C:\\> ');
    await quiet({ renderers: [ui] });
    ui.answersState = false;
    const from = h.terminal.writes.length;
    h.workspace.mirrorTerminals(true);
    h.terminal.output(tab, '\x1b[6n');
    h.workspace.mirrorTerminals(false);
    await quiet({ mirrors: [h.mirrors], renderers: [ui] });
    expect(h.window.throttleReleased).toBe(true);
    h.clock.advance(MIRROR_STATE_WAIT_MS);
    await quiet({ mirrors: [h.mirrors], renderers: [ui] });
    expect(h.terminal.writes.slice(from).filter((w) => w.tabId === tab)).toEqual([]);
    expect(h.window.throttleReleased).toBe(false);
  });

  it('wird ein Tab geschlossen, der noch auf den Stand wartet, gilt die Bremse sofort wieder', async () => {
    const { h, ui, tab } = workspaceWithRenderer();
    const other = h.workspace.createTab();
    ui.show(tab, 80, 24);
    ui.show(other, 80, 24);
    await quiet({ renderers: [ui] });
    ui.answersState = false;
    h.workspace.mirrorTerminals(true);
    expect(h.window.throttleReleased).toBe(true);
    h.workspace.closeTabs([other]);
    expect(h.window.throttleReleased).toBe(true);
    h.workspace.closeTabs([tab]);
    expect(h.window.throttleReleased).toBe(false);
    expect(h.window.throttleRestores).toBe(1);
  });
});

describe('Verlauf zum Sichern', () => {
  it('kommt mit Freigabe aus dem Spiegel, auch wenn die Oberfläche nicht antwortet: regelmässig, beim Schliessen und beim Beenden', async () => {
    const { h, ui, tab } = workspaceWithRenderer();
    ui.answersHistory = false;
    h.workspace.mirrorTerminals(true);
    const second = h.workspace.createTab();
    ui.show(tab, 80, 24);
    ui.show(second, 80, 24);
    h.terminal.output(tab, 'PS C:\\> echo eins\r\neins\r\n');
    h.terminal.output(second, 'zweiter Tab\r\n');
    await quiet({ mirrors: [h.mirrors], renderers: [ui] });
    h.clock.advance(30_000);
    await quiet({ mirrors: [h.mirrors], renderers: [ui] });
    expect(h.storedHistory(tab)?.content).toBe('PS C:\\> echo eins\r\neins');
    expect(h.storedHistory(tab)?.content).toBe(await ui.view(tab).historyContent());

    h.terminal.output(second, 'mehr\r\n');
    h.workspace.closeTabs([second]);
    await quiet({ mirrors: [h.mirrors], renderers: [ui] });
    expect(h.storedHistory(second)?.content).toBe('zweiter Tab\r\nmehr');

    h.terminal.output(tab, 'zum Schluss\r\n');
    await h.mirrors.whenIdle();
    await h.restart();
    expect(h.storedHistory(tab)?.content).toBe('PS C:\\> echo eins\r\neins\r\nzum Schluss');
  });
});

describe('Flusskontrolle', () => {
  /** Speicherbereinigung auf Wunsch, nur für diese Messung. */
  function gc(): void {
    v8.setFlagsFromString('--expose-gc');
    (vm.runInNewContext('gc') as () => void)();
  }

  it('100 MB auf einmal: xterm.js wirft nie, der Speicher bleibt unter 15 MB, danach stimmt das Bild wieder', async () => {
    const hub = new MirrorHub({ colors: () => TERMINAL_COLORS.dark });
    const answers: string[] = [];
    const mirror: TabMirror = hub.create('flut', { cols: 120, rows: 30, seq: 0, answer: (d) => answers.push(d), awaitState: false });
    let resets = 0;
    hub.watch('flut', () => resets++);
    await mirror.whenIdle();
    gc();
    const before = process.memoryUsage().heapUsed;
    let peak = 0;
    let seq = 0;
    const chunk = (i: number): string => `${'Datei'.padEnd(60, String(i % 10))}${String(i).padStart(10, '0')}\r\n`.repeat(14_000);
    // 100 MB in Stücken von rund 1 MB, ohne Pause dazwischen; jedes Stück ein eigener Text wie von der ConPTY.
    for (let i = 0, total = 0; total < 100 * 1024 * 1024; i++) {
      const data = chunk(i);
      total += data.length;
      mirror.push(++seq, { kind: 'output', data });
      if (i % 10 === 9) {
        gc();
        peak = Math.max(peak, process.memoryUsage().heapUsed - before);
      }
    }
    mirror.push(++seq, { kind: 'output', data: '\x1b[2J\x1b[H\x1b[1;32mPS C:\\> \x1b[0m\x1b[c' });
    gc();
    peak = Math.max(peak, process.memoryUsage().heapUsed - before);
    await mirror.whenIdle();
    expect(mirror.stats.writeErrors).toBe(0);
    expect(mirror.stats.maxInFlight).toBeLessThanOrEqual(MIRROR_IN_FLIGHT + 64 * 1024);
    expect(mirror.stats.maxQueued).toBeLessThanOrEqual(MIRROR_QUEUE_LIMIT + 1024 * 1024);
    expect(mirror.stats.resets).toBeGreaterThan(5);
    expect(peak).toBeLessThan(15 * 1024 * 1024);
    // Wer zuschaut, bekam beim Neubeginn Bescheid (einmal, solange das alte Terminal noch zu Ende verarbeitete) und holt
    // ein neues Bild; das stimmt mit dem Spiegel überein.
    expect(resets).toBeGreaterThanOrEqual(2);
    const image = await mirror.image();
    expect(image.seq).toBe(seq);
    const guest = makeTerminal('browser', image.cols, image.rows);
    await writeAsync(guest, image.data);
    expect(stateDiff(terminalState(mirror.terminal), terminalState(guest))).toEqual([]);
    expect(guest.buffer.active.getLine(guest.buffer.active.baseY)?.translateToString(true)).toBe('PS C:\\> ');
    // Die Anfrage am Ende bekam ihre Antwort: Der Spiegel arbeitet weiter.
    expect(answers).toEqual(['\x1b[?1;2c']);
    guest.dispose();
    hub.disposeAll();
  }, 60_000);
});
