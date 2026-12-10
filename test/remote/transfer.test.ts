import { readFileSync } from 'node:fs';
import { deflateRawSync, gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '../../src/main/remote/session';
import { roundedUsage } from '../../src/shared/remoteUsage';
import { ClaudeTab } from '../support/claudeTab';
import { GuestView } from '../support/liveTerminals';
import { TestNetwork, type TestMachine } from '../support/remoteNetwork';
import { stateDiff, terminalState } from '../support/terminalState';

// Sparsam übertragen (Ticket 71) mit zwei Rechnern im Gerüst: Workspace-Kerne, echte Fernsteuerung, Gastgeber- und
// Gast-Seite, die echten Regeln des Vermittlers im Arbeitsspeicher und eine Uhr für alle. Die Zahl der Nachrichten zählt
// der Vermittler wie Cloudflare: alles, was ein Rechner ihm schickt, samt Lebenszeichen und Aufbau. Die Spiegel
// verarbeiten jedes Stück sofort (syncMirror.ts), damit eine Stunde Prüfstück mit nachgemachter Zeit in Sekunden läuft;
// die Ansicht beim Gast läuft mit dem echten Browser-Paket von xterm.js, und am Ende muss sie gleich sein wie der
// Spiegel.

vi.setConfig({ testTimeout: 600_000 });

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

// ---------- Aufnahmen aus Ticket 59 ----------

interface Recording {
  cols: number;
  rows: number;
  chunks: { t: number; d: string }[];
  events: { t: number; e: string; d?: string; name?: string }[];
  marks: Record<string, number>;
}

/** Eine Aufnahme aus `spikes/fernsteuerung/samples/` mit den Zeiten ihrer Stücke. */
function recording(name: string): Recording {
  const raw = gunzipSync(readFileSync(new URL(`../../spikes/fernsteuerung/samples/${name}.jsonl.gz`, import.meta.url))).toString('utf8');
  const lines = raw.split('\n').filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
  const head = lines.find((l) => l.kopf) ?? {};
  const chunks: Recording['chunks'] = [];
  const events: Recording['events'] = [];
  const marks: Record<string, number> = {};
  for (const l of lines) {
    if (l.kopf) continue;
    if (typeof l.n === 'number' && typeof l.d === 'string') chunks.push({ t: l.t as number, d: l.d });
    else if (typeof l.e === 'string') {
      events.push(l as Recording['events'][number]);
      if (l.e === 'marke') marks[l.name as string] = l.t as number;
    }
  }
  return { cols: (head.cols as number) ?? 200, rows: (head.rows as number) ?? 50, chunks, events, marks };
}

let drawingCache: Recording | null = null;
function drawing(): Recording {
  drawingCache ??= recording('claude-zeichnet-vollbild');
  return drawingCache;
}

/**
 * Das Prüfstück (Ticket 59) als Folge von Stücken: der Kopf (Start von Claude, Prompt) einmal und das Fenster „zeichnen“
 * (600 s ohne Eingabe) so oft wie verlangt, Zeiten ab 0.
 */
function drawingChunks(windows: number, withHead = true): { chunks: { t: number; d: string }[]; span: number } {
  const rec = drawing();
  const from = rec.marks['zeichnen-start'];
  const to = rec.marks['zeichnen-ende'];
  const head = withHead ? rec.chunks.filter((c) => c.t < from) : [];
  const window = rec.chunks.filter((c) => c.t >= from && c.t < to);
  const offset = withHead ? from : 0;
  const chunks = [...head];
  for (let k = 0; k < windows; k++) {
    for (const c of window) chunks.push({ t: c.t - from + offset + k * (to - from), d: c.d });
  }
  return { chunks, span: offset + windows * (to - from) };
}

// ---------- Szene ----------

interface Scene {
  net: TestNetwork;
  home: TestMachine;
  notebook: TestMachine;
  tab: string;
  guest: GuestView;
}

/**
 * Zuhause (freigegeben, Spiegel sofort) und Notebook gekoppelt; der erste Tab von Zuhause hat eine Ansicht in der Grösse
 * der Aufnahme, und das Notebook zeigt ihn sichtbar.
 */
async function scene(
  options: { now?: number; homeUsage?: number; notebookUsage?: number; cols?: number; rows?: number; secondTab?: boolean } = {},
) {
  const net = new TestNetwork(options.now !== undefined ? { now: options.now } : {});
  net.relay.keepPackets = false;
  const home = await net.machine('Zuhause', { relay: true, syncMirrors: true, keepEvents: false, usage: options.homeUsage });
  const notebook = await net.machine('Notebook', { keepEvents: false, usage: options.notebookUsage });
  home.workspace.renderer.keepsOutput = false;
  home.command({ type: 'setSharing', on: true });
  await net.settle();
  await net.pair(home, notebook);
  await net.settle();
  const tab = home.workspace.activeTab()!.id;
  home.workspace.workspace.viewReady(tab, options.cols ?? 200, options.rows ?? 50);
  // Ein zweiter Tab, solange Zuhause noch selbst steuert.
  const second = options.secondTab ? home.workspace.workspace.createTab() : null;
  if (second) {
    home.workspace.workspace.viewReady(second, options.cols ?? 200, options.rows ?? 50);
    home.workspace.workspace.activateTab(tab);
  }
  await net.settle();
  const guest = new GuestView(notebook.sides.guest, home.id);
  notebook.sides.guest.setShown(home.id, true, true);
  await net.advance(SECOND);
  // Das Notebook übernimmt mit derselben Grösse, wie beim Umschalten: Erst dann kommen seine Eingaben an.
  notebook.sides.guest.command(home.id, { type: 'viewReady', tabId: tab, cols: options.cols ?? 200, rows: options.rows ?? 50 });
  notebook.sides.guest.command(home.id, { type: 'takeControl' });
  await net.advance(SECOND);
  cleanups.push(() => {
    guest.dispose();
    home.workspace.mirrors.disposeAll();
    notebook.workspace.mirrors.disposeAll();
  });
  return { net, home, notebook, tab, guest, second } satisfies Scene & { second: string | null };
}

/** Was der Vermittler bisher von beiden Rechnern gezählt hat. */
function tally(s: Scene) {
  const relay = s.net.relay;
  return {
    host: relay.countOf(s.home.id),
    guest: relay.countOf(s.notebook.id),
    hostPings: relay.pings.get(s.home.id) ?? 0,
    guestPings: relay.pings.get(s.notebook.id) ?? 0,
    connects: relay.connects,
  };
}

/** Wie viele Nachrichten seit `before`: vom Gastgeber ohne Lebenszeichen (Ausgabe), insgesamt, davon Lebenszeichen. */
function since(s: Scene, before: ReturnType<typeof tally>) {
  const now = tally(s);
  const hostPackets = now.host - now.hostPings - (before.host - before.hostPings);
  const guestPackets = now.guest - now.guestPings - (before.guest - before.guestPings);
  const pings = now.hostPings + now.guestPings - before.hostPings - before.guestPings;
  const connects = now.connects - before.connects;
  return { output: hostPackets, guest: guestPackets, pings, connects, total: hostPackets + guestPackets + pings + connects };
}

/** Spielt Stücke zu ihrer Zeit (ab jetzt) in den Tab, die Uhr läuft dazwischen. */
async function play(s: Scene, chunks: { t: number; d: string }[], span: number): Promise<void> {
  const start = s.net.clock.now();
  for (const chunk of chunks) {
    const wait = start + chunk.t - s.net.clock.now();
    if (wait > 0) await s.net.advance(wait);
    s.home.workspace.terminal.output(s.tab, chunk.d);
  }
  const rest = start + span - s.net.clock.now();
  if (rest > 0) await s.net.advance(rest);
}

/** Der Gast zeigt dasselbe wie der Spiegel beim Gastgeber. */
async function expectSameAsMirror(s: Scene): Promise<void> {
  await s.home.workspace.mirrors.whenIdle();
  await s.net.advance(2 * SECOND);
  await s.guest.idle();
  expect(s.guest.term).not.toBeNull();
  const mirror = s.home.workspace.mirrors.get(s.tab)!.terminal;
  expect(stateDiff(terminalState(mirror), terminalState(s.guest.term!))).toEqual([]);
}

// ---------- Tippen und Maus ----------

/** Ein deterministischer Zufall (wie in simulieren.mjs), damit jeder Lauf dasselbe tippt. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Tasten wie in der Messung aus Ticket 59 (simulieren.mjs, `synthTyping`): Prompts mit 40 bis 300 Zeichen, je Zeichen
 * 90 bis 220 ms, nach einem Wort 100 bis 400 ms mehr, nach 4 bis 7 Wörtern 1,5 bis 3 s Pause; zwischen den Prompts gleich
 * lange Pausen, bis `spanMs` voll ist. Liefert die Zeiten der Tasten ab 0 und das Zeichen.
 */
function typing(total: number, spanMs: number, seed: number): { t: number; ch: string }[] {
  const r = rng(seed);
  const between = (lo: number, hi: number) => lo + r() * (hi - lo);
  const prompts: number[] = [];
  for (let left = total; left > 0; ) {
    const len = Math.min(left, Math.round(between(40, 300)));
    prompts.push(len);
    left -= len;
  }
  const typed = prompts.map((len) => {
    const offs: { t: number; ch: string }[] = [];
    let t = 0;
    let words = 0;
    let group = 4 + Math.floor(r() * 4);
    for (let i = 0; i < len; i++) {
      const space = i % 7 === 6;
      offs.push({ t, ch: space ? ' ' : String.fromCharCode(0x61 + (i % 26)) });
      let w = between(90, 220);
      if (space) {
        words++;
        w += between(100, 400);
        if (words >= group) {
          words = 0;
          group = 4 + Math.floor(r() * 4);
          w += between(1500, 3000);
        }
      }
      t += w;
    }
    return { offs, length: t };
  });
  const typingMs = typed.reduce((sum, p) => sum + p.length, 0);
  const pause = Math.max(0, (spanMs - typingMs) / prompts.length);
  const keys: { t: number; ch: string }[] = [];
  let t = 0;
  for (const p of typed) {
    for (const o of p.offs) keys.push({ t: t + o.t, ch: o.ch });
    t += p.length + pause;
  }
  return keys.filter((k) => k.t < spanMs);
}

/** Das Echo einer Taste in Claude, wie gemessen: das Zeichen und Claudes Cursor, rund 45 Bytes, 3 ms nach der Taste. */
function echoOf(ch: string, column: number): string {
  return `\x1b[H\r\x1b[${3 + (column % 150)}C\x1b[47B${ch}\x1b[7m \x1b[27m\x1b[50;1H\x1b[48;5H`;
}

/** Die Shell des Tabs bei Zuhause antwortet auf jede Taste nach 3 ms mit einem Echo (wie Claude im Eingabefeld). */
function echoing(s: Scene, delayMs = 3): void {
  const terminal = s.home.workspace.terminal;
  const write = terminal.write.bind(terminal);
  let column = 0;
  terminal.write = (tabId, data) => {
    write(tabId, data);
    if (tabId !== s.tab || data.startsWith('\x1b[<')) return;
    const echo = echoOf(data.slice(-1), column++);
    if (delayMs === 0) terminal.output(tabId, echo);
    else s.net.clock.schedule(delayMs, () => terminal.output(tabId, echo));
  };
}

/** Der Gast tippt eine Taste in den gezeigten Tab, wie `RemoteTerminal` es tut. */
function key(s: Scene, data: string): void {
  s.notebook.sides.guest.command(s.home.id, { type: 'writeToTab', tabId: s.tab, data });
}

/** Mausbewegung ohne Taste im SGR-Format, wie xterm.js sie bei `?1003h ?1006h` meldet. */
function move(x: number, y: number): string {
  return `\x1b[<35;${x};${y}M`;
}

/**
 * Ein Ablauf aus Ereignissen mit Zeit (ab jetzt): Ausgabe des Tabs, Tasten oder Mausbewegungen des Gasts. Die Uhr läuft
 * dazwischen.
 */
async function run(s: Scene, events: { t: number; run: () => void }[], span: number): Promise<void> {
  events.sort((a, b) => a.t - b.t);
  const start = s.net.clock.now();
  for (const event of events) {
    const wait = start + event.t - s.net.clock.now();
    if (wait > 0) await s.net.advance(wait);
    event.run();
  }
  const rest = start + span - s.net.clock.now();
  if (rest > 0) await s.net.advance(rest);
}

/** Die Ausgabe des Prüfstücks als Ereignisse, ab `offset`. */
function outputEvents(s: Scene, chunks: { t: number; d: string }[], offset = 0): { t: number; run: () => void }[] {
  return chunks.map((c) => ({ t: offset + c.t, run: () => s.home.workspace.terminal.output(s.tab, c.d) }));
}

describe('Prüfstück: ständig zeichnende Claude-Session, eine Stunde', () => {
  it('höchstens 10’000 Nachrichten mit Ausgabe und 10’900 insgesamt; der Inhalt beim Gast ist am Ende gleich', async () => {
    const s = await scene();
    const before = tally(s);
    const { chunks, span } = drawingChunks(6);
    await play(s, chunks, span);
    const n = since(s, before);
    console.log(`Prüfstück, eine Stunde: ${JSON.stringify(n)}`);
    expect(span).toBeGreaterThanOrEqual(HOUR);
    expect(n.output).toBeLessThanOrEqual(10_000);
    expect(n.total).toBeLessThanOrEqual(10_900);
    // Die Zählung beider Rechner stimmt mit dem, was der Vermittler gezählt hat.
    expect(s.home.control.ownMessages()).toBe(s.net.relay.countOf(s.home.id) + attemptsOf(s.home));
    expect(s.notebook.control.ownMessages()).toBe(s.net.relay.countOf(s.notebook.id) + attemptsOf(s.notebook) + (s.net.relay.counted.get('join') ?? 0));
    await expectSameAsMirror(s);
  });

  it('in der Sparstufe höchstens 3’600 mit Ausgabe und 4’500 insgesamt; der Inhalt beim Gast ist am Ende gleich', async () => {
    const s = await scene({ homeUsage: 70_000 });
    expect(s.home.control.usage().sparing).toBe(true);
    const before = tally(s);
    const { chunks, span } = drawingChunks(6);
    await play(s, chunks, span);
    const n = since(s, before);
    console.log(`Prüfstück in der Sparstufe, eine Stunde: ${JSON.stringify(n)}`);
    expect(n.output).toBeLessThanOrEqual(3_600);
    expect(n.total).toBeLessThanOrEqual(4_500);
    // Das Notebook kennt die Zahl von Zuhause aus Paketen, die ohnehin gingen.
    expect(s.notebook.control.usage().sparing).toBe(true);
    await expectSameAsMirror(s);
  });
});

/** Wie oft ein Rechner eine Verbindung zum Vermittler aufzubauen begann (zum Raum eingeschlossen). */
function attemptsOf(machine: TestMachine): number {
  return machine.strand.attempts;
}

describe('Gemischter Tag', () => {
  it('4 h Prüfstück, 30 min Maus, 10’000 Tasten über 2 h, Rest Ruhe: unter 80’000 Nachrichten', async () => {
    const dayStart = Date.UTC(2026, 11, 10, 0, 0, 0);
    const s = await scene({ now: dayStart });
    // Claude im Vollbild meldet sich jede Mausbewegung.
    s.home.workspace.terminal.output(s.tab, '\x1b[?1049h\x1b[?1000h\x1b[?1002h\x1b[?1003h\x1b[?1006h');
    echoing(s);

    // 4 Stunden Prüfstück.
    const draw = drawingChunks(24);
    await play(s, draw.chunks, draw.span);
    const afterDrawing = since(s, ZERO);

    // Eine halbe Stunde Maus: zwölf Bewegungen pro Sekunde, alle 12 Sekunden unterstreicht Claude einen Link.
    const mouse: { t: number; run: () => void }[] = [];
    for (let t = 0; t < 30 * MINUTE; t += 83) {
      const x = 1 + Math.round(100 + 90 * Math.sin(t / 3000));
      const y = 1 + Math.round(25 + 20 * Math.sin(t / 7000));
      mouse.push({ t, run: () => key(s, move(x, y)) });
    }
    for (let t = 6000; t < 30 * MINUTE; t += 12 * SECOND) {
      mouse.push({ t, run: () => s.home.workspace.terminal.output(s.tab, '\x1b[10;5H\x1b]8;;https://example.com\x1b\\\x1b[4mLink\x1b[24m\x1b]8;;\x1b\\') });
    }
    await run(s, mouse, 30 * MINUTE);
    const afterMouse = since(s, ZERO);

    // 10'000 Tasten über 2 Stunden, jede mit einem Echo.
    const keys = typing(10_000, 2 * HOUR, 10_000);
    expect(keys).toHaveLength(10_000);
    await run(s, keys.map((k) => ({ t: k.t, run: () => key(s, k.ch) })), 2 * HOUR);
    const afterTyping = since(s, ZERO);
    expect(s.home.control.usage().sparing).toBe(true);

    // Rest des Tages Ruhe.
    await s.net.advance(dayStart + 24 * HOUR - SECOND - s.net.clock.now());
    const day = since(s, ZERO);
    console.log(
      `Gemischter Tag: nach dem Prüfstück ${afterDrawing.total}, nach der Maus ${afterMouse.total}, nach dem Tippen ${afterTyping.total}, am Ende ${JSON.stringify(day)}`,
    );
    expect(day.total).toBeLessThan(80_000);
  });
});

/** Zählt ab dem Beginn des Netzes. */
const ZERO = { host: 0, guest: 0, hostPings: 0, guestPings: 0, connects: 0 };

describe('Tippen', () => {
  it('während Claude zeichnet: höchstens 34’000 Nachrichten in einer Stunde', async () => {
    const s = await scene();
    echoing(s);
    const before = tally(s);
    const draw = drawingChunks(6, false);
    const keys = typing(30_000, draw.span, 4711);
    await run(s, [...outputEvents(s, draw.chunks), ...keys.map((k) => ({ t: k.t, run: () => key(s, k.ch) }))], draw.span);
    const n = since(s, before);
    console.log(`Tippen während Claude zeichnet, ${keys.length} Tasten in einer Stunde: ${JSON.stringify(n)}`);
    expect(n.total).toBeLessThanOrEqual(34_000);
    // Jede Taste kam an, in ihrer Reihenfolge.
    expect(written(s)).toBe(keys.map((k) => k.ch).join(''));
  });

  it('Echo: Nach einer Eingabe geht die erste Ausgabe ohne Wartezeit weg; die Uhr steht still', async () => {
    const s = await scene();
    echoing(s, 0);
    // Es wartet schon Ausgabe; sie geht mit dem Echo, nicht erst nach 250 ms.
    s.home.workspace.terminal.output(s.tab, 'vorher\r\n');
    await s.net.settle();
    const streams = s.guest.streams;
    const now = s.net.clock.now();
    key(s, 'x');
    await s.net.settle();
    await s.guest.idle();
    expect(s.net.clock.now()).toBe(now);
    expect(s.guest.streams).toBe(streams + 1);
    expect(s.guest.items.map((i) => ('data' in i ? i.data : '')).join('')).toContain(echoOf('x', 0));
    // Ohne Eingabe wartet Ausgabe 250 ms.
    s.home.workspace.terminal.output(s.tab, 'danach\r\n');
    await s.net.settle();
    expect(s.guest.streams).toBe(streams + 1);
    await s.net.advance(250);
    expect(s.guest.streams).toBe(streams + 2);
  });

  it('schnelles Tippen, Einfügen und Steuerzeichen kommen vollständig und in ihrer Reihenfolge, Stück für Stück', async () => {
    const s = await scene();
    const pieces: string[] = [];
    // Hundert Zeichen im Abstand von 5 ms, dazwischen Steuerzeichen.
    const controls = ['\x03', '\x1b', '\r', '\x7f', '\t', '\x1b[A', '\x1b[200~ein\r\nzwei\x1b[201~'];
    const events: { t: number; run: () => void }[] = [];
    for (let i = 0; i < 100; i++) {
      const data = i % 15 === 7 ? controls[(i / 15) | 0] : String.fromCharCode(0x41 + (i % 26));
      pieces.push(data);
      events.push({ t: i * 5, run: () => key(s, data) });
    }
    // Eine grosse Einfügung (über 64 KB) mitten drin, und gleichzeitig getippte Zeichen.
    const paste = `\x1b[200~${'Zeile mit Text.\r\n'.repeat(5000)}\x1b[201~`;
    events.push({ t: 251, run: () => key(s, paste) });
    pieces.splice(51, 0, paste);
    const before = tally(s);
    await run(s, events, 10 * SECOND);
    const writes = s.home.workspace.terminal.writes.filter((w) => w.tabId === s.tab).map((w) => w.data);
    // Jedes Stück einzeln, in der Reihenfolge, nichts fehlt, nichts doppelt.
    expect(writes).toEqual(pieces);
    // Gebündelt: deutlich weniger Pakete vom Gast als Stücke.
    expect(since(s, before).guest).toBeLessThan(60);
  });

  it('eine Mausbewegung und Enter im selben Bündel: Die Antwort auf Claudes Rückfrage wird erkannt', async () => {
    const net = new TestNetwork();
    const home = await net.machine('Zuhause', { relay: true, api: true });
    const notebook = await net.machine('Notebook');
    home.command({ type: 'setSharing', on: true });
    await net.settle();
    await net.pair(home, notebook);
    await net.settle();
    const tab = home.workspace.activeTab()!.id;
    home.workspace.workspace.viewReady(tab, 120, 30);
    const claude = await ClaudeTab.launch(home.workspace, tab);
    notebook.sides.guest.setShown(home.id, true, true);
    await net.advance(SECOND);
    notebook.sides.guest.command(home.id, { type: 'takeControl' });
    await net.advance(SECOND);
    await claude.askPermission();
    expect(claude.status()).toBe('waiting');
    const writes = home.workspace.terminal.writes.length;
    // Im selben Ablauf: eine Bewegung (wartet auf die Drosselung) und Enter; beide gehen im selben Bündel.
    notebook.sides.guest.command(home.id, { type: 'writeToTab', tabId: tab, data: move(10, 5) });
    await net.advance(100);
    notebook.sides.guest.command(home.id, { type: 'writeToTab', tabId: tab, data: move(11, 5) });
    notebook.sides.guest.command(home.id, { type: 'writeToTab', tabId: tab, data: '\r' });
    await net.settle();
    expect(home.workspace.terminal.writes.slice(writes).map((w) => w.data)).toEqual([move(10, 5), move(11, 5), '\r']);
    expect(claude.status()).toBe('working');
  });
});

describe('Nacharbeit nach dem Review: Bündel und Echo', () => {
  it('mehr als 1000 kurze Eingaben innerhalb von 15 ms kommen alle an, in ihrer Reihenfolge', async () => {
    const s = await scene();
    const pieces = Array.from({ length: 2500 }, (_, i) => String.fromCharCode(0x41 + (i % 26)));
    const writes = s.home.workspace.terminal.writes.length;
    const before = tally(s);
    for (const piece of pieces) key(s, piece);
    await s.net.advance(SECOND);
    expect(s.home.workspace.terminal.writes.slice(writes).map((w) => w.data)).toEqual(pieces);
    // In Bündeln zu höchstens 1000 Stücken.
    expect(since(s, before).guest).toBe(3);
  });

  it('eine Mausbewegung in einen anderen Tab überholt keine wartenden Tasten', async () => {
    const s = await scene({ secondTab: true });
    const b = s.second!;
    s.home.workspace.terminal.output(s.tab, '\x1b[?1003h\x1b[?1006h');
    s.home.workspace.terminal.output(b, '\x1b[?1003h\x1b[?1006h');
    await s.net.advance(SECOND);
    const writes = s.home.workspace.terminal.writes.length;
    // Im selben Ablauf: Taste in A (wartet), Bewegung in B (wartet), Taste in A.
    key(s, 'a');
    s.notebook.sides.guest.command(s.home.id, { type: 'writeToTab', tabId: b, data: move(3, 3) });
    key(s, 'b');
    await s.net.advance(SECOND);
    expect(s.home.workspace.terminal.writes.slice(writes).map((w) => [w.tabId === s.tab ? 'A' : 'B', w.data])).toEqual([
      ['A', 'a'],
      ['B', move(3, 3)],
      ['A', 'b'],
    ]);
  });

  it('eine Taste ohne Echo lässt spätere Ausgabe nicht sofort hinaus', async () => {
    const s = await scene();
    const streams = s.guest.streams;
    key(s, 'x');
    await s.net.advance(2 * SECOND);
    s.home.workspace.terminal.output(s.tab, 'viel später\r\n');
    await s.net.settle();
    expect(s.guest.streams).toBe(streams);
    await s.net.advance(250);
    expect(s.guest.streams).toBe(streams + 1);
  });
});

describe('Mausbewegungen ohne Taste', () => {
  it('nur die letzte, höchstens alle 250 ms, in der Sparstufe jede Sekunde; ohne Quittung und ohne Echo', async () => {
    for (const sparing of [false, true]) {
      const s = await scene(sparing ? { notebookUsage: 70_000 } : {});
      s.home.workspace.terminal.output(s.tab, '\x1b[?1003h\x1b[?1006h');
      await s.net.advance(SECOND);
      const before = tally(s);
      const writes = s.home.workspace.terminal.writes.length;
      // Zehn Sekunden lang 60 Bewegungen pro Sekunde.
      const events: { t: number; run: () => void }[] = [];
      for (let i = 0; i < 600; i++) events.push({ t: Math.round(i * (1000 / 60)), run: () => key(s, move(1 + (i % 200), 10)) });
      await run(s, events, 10 * SECOND + 500);
      const n = since(s, before);
      const arrived = s.home.workspace.terminal.writes.slice(writes).map((w) => w.data);
      const expected = sparing ? 10 : 40;
      expect(arrived.length, sparing ? 'Sparstufe' : 'normal').toBeGreaterThanOrEqual(expected - 1);
      expect(arrived.length).toBeLessThanOrEqual(expected + 1);
      // Die letzte Bewegung kommt immer an.
      expect(arrived.at(-1)).toBe(move(1 + (599 % 200), 10));
      // Keine Quittung des Gastgebers: Er schickt in dieser Zeit nichts (keine Ausgabe).
      expect(n.output).toBe(0);
      expect(n.guest).toBe(arrived.length);
    }
  });

  it('zählen beim Bündeln der Ausgabe nicht als Eingabe: Ausgabe danach wartet ihre 250 ms', async () => {
    const s = await scene();
    s.home.workspace.terminal.output(s.tab, '\x1b[?1003h\x1b[?1006h');
    await s.net.advance(SECOND);
    const streams = s.guest.streams;
    key(s, move(5, 5));
    await s.net.settle();
    s.home.workspace.terminal.output(s.tab, 'Link unterstrichen');
    await s.net.settle();
    expect(s.guest.streams).toBe(streams);
    await s.net.advance(250);
    expect(s.guest.streams).toBe(streams + 1);
  });
});

/** Was beim Gastgeber im Tab ankam. */
function written(s: Scene): string {
  return s.home.workspace.terminal.writes
    .filter((w) => w.tabId === s.tab)
    .map((w) => w.data)
    .join('');
}

// ---------- Rückstau ----------

/**
 * Ausgabe wie `dir /s` mit Prüfsummen: Zeilen aus Hex-Zeichen nach festem Zufall, die sich nur auf gut die Hälfte
 * komprimieren lassen, in Stücken zu 64 KB.
 */
function floodChunk(index: number): string {
  let state = (index * 2_654_435_761) >>> 0;
  const hex = '0123456789abcdef';
  let out = '';
  while (out.length < 64 * 1024) {
    let sum = '';
    for (let i = 0; i < 32; i++) {
      state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
      sum += hex[state >>> 28];
    }
    out += `${sum}  datei-${String(index).padStart(6, '0')}.txt\r\n`;
  }
  return out;
}

describe('Rückstau', () => {
  for (const variant of ['vom Gastgeber zum Vermittler', 'nur vom Vermittler zum Gast'] as const) {
    it(`50 MB Ausgabe, gestaut ${variant}: Speicher begrenzt, Ctrl+C sofort, Tabwechsel und Hinweis kommen an, danach stimmt das Bild`, async () => {
      const s = await scene({ secondTab: true });
      const ws = s.home.workspace.workspace;
      const b = s.second!;
      s.notebook.sides.guest.setNotifications(true);
      await s.net.advance(SECOND);
      const host = variant === 'vom Gastgeber zum Vermittler';
      const lane = host ? s.home.strand.up : s.notebook.strand.down;
      const strand = host ? s.home.strand : s.notebook.strand;
      const direction = host ? 'up' : 'down';
      // Eine langsame Leitung (1 Mbit/s), dazu von 30 bis 36 Sekunden ganz gestaut.
      strand.bandwidth(1_000_000, direction);
      lane.resetMax();
      let maxBuffered = 0;
      const link = () => (s.home.control as unknown as { link: { bufferedAmount(): number } | null }).link;
      let ctrlC: number | null = null;
      let switched: number | null = null;
      let toasted: number | null = null;
      // 50 MB mit 0,5 MB/s (so schnell liefert die ConPTY höchstens), 64 KB alle 125 ms.
      const chunks = Math.ceil((50 * 1024 * 1024) / (64 * 1024));
      for (let i = 0; i < chunks; i++) {
        const t = i * 125;
        if (t === 30 * SECOND) strand.jam(direction);
        if (t === 36 * SECOND) strand.release(direction);
        s.home.workspace.terminal.output(s.tab, floodChunk(i));
        await s.net.advance(125);
        maxBuffered = Math.max(maxBuffered, link()?.bufferedAmount() ?? 0);
        if (t === 32 * SECOND) {
          // Ctrl+C mitten im Stau: Es kommt sofort an, die Uhr läuft dafür nicht.
          const writes = s.home.workspace.terminal.writes.length;
          key(s, '\x03');
          await s.net.settle();
          if (s.home.workspace.terminal.writes.slice(writes).some((w) => w.data === '\x03')) ctrlC = t;
        }
        if (t === 33 * SECOND) {
          // Während des Staus: Tabwechsel des Gasts und ein Hinweis beim Gastgeber.
          s.notebook.sides.guest.command(s.home.id, { type: 'activateTab', tabId: b });
          s.home.workspace.keepAwakeFail = () => new Error('kaputt');
          ws.updateSettings({ keepAwake: true, keepAwakeMode: 'display' });
        }
        if (t > 33 * SECOND && switched === null && s.notebook.sides.guest.snapshot(s.home.id).activeTabId === b) switched = t;
        const entry = s.notebook.sides.guest.computers().computers.find((c) => c.id === s.home.id);
        if (t > 33 * SECOND && toasted === null && entry?.toasts?.some((r) => r.toast.kind === 'keepAwakeError')) toasted = t;
        if (t === 55 * SECOND) s.notebook.sides.guest.command(s.home.id, { type: 'activateTab', tabId: s.tab });
      }
      // Die Shell läuft ungebremst weiter, und danach holt die Ansicht auf.
      await s.net.advance(30 * SECOND);
      const mirror = s.home.workspace.mirrors.get(s.tab)!;
      console.log(
        `Rückstau ${variant}: höchstens ${Math.round(lane.maxPendingBytes / 1024)} KB auf der Strecke, ${Math.round(maxBuffered / 1024)} KB im Sendepuffer, Spiegel höchstens ${Math.round(mirror.stats.maxQueued / 1024)} KB, Bilder beim Gast ${s.guest.images}, Tabwechsel ${switched! - 36 * SECOND} ms und Hinweis ${toasted! - 36 * SECOND} ms nach dem Stau`,
      );
      expect(ctrlC).toBe(32 * SECOND);
      expect(lane.maxPendingBytes).toBeLessThan(1536 * 1024);
      expect(maxBuffered).toBeLessThan(1024 * 1024);
      expect(mirror.stats.maxQueued).toBeLessThan(8 * 1024 * 1024);
      // Tabwechsel und Hinweis kommen an, spätestens kurz nach dem Stau; nichts davon ging verloren.
      expect(switched).not.toBeNull();
      expect(toasted).not.toBeNull();
      expect(switched! - 36 * SECOND).toBeLessThan(10 * SECOND);
      expect(toasted! - 36 * SECOND).toBeLessThan(10 * SECOND);
      await expectSameAsMirror(s);
    });
  }
});

// ---------- Komprimieren ----------

describe('Komprimierte Pakete', () => {
  it('entpackt grösser als 16 MiB: abgelehnt, die Sitzung endet; knapp darunter bleibt sie', async () => {
    const s = await scene();
    const sessionOf = () =>
      (s.notebook.control.machines() as unknown as { hostLinks: Map<string, { session: Session | null }> }).hostLinks.get(s.home.id)!.session!;
    /** Gepackt wie in packing.ts: Byte 0x01, dann `deflateRaw` von Nachrichten mit je vier Bytes Länge davor. */
    const packed = (inner: Uint8Array): Uint8Array => {
      const framed = Buffer.alloc(4 + inner.length);
      framed.writeUInt32BE(inner.length, 0);
      framed.set(inner, 4);
      return new Uint8Array(Buffer.concat([Buffer.of(0x01), deflateRawSync(framed, { level: 9 })]));
    };
    // Knapp unter 16 MiB entpackt: eine unbekannte Nachricht, die der Gastgeber übergeht.
    const small = new TextEncoder().encode(JSON.stringify({ type: 'füllung', text: 'x'.repeat(15 * 1024 * 1024) }));
    s.net.relay.inject(s.notebook.id, s.home.id, sessionOf().seal([packed(small)]));
    await s.net.settle();
    expect(s.home.logs.some((l) => l.includes('passte nicht'))).toBe(false);
    expect(s.home.guest(s.notebook)?.connected).toBe(true);

    // Darüber: abgelehnt, die Sitzung endet; das Notebook baut eine neue auf.
    const big = new TextEncoder().encode(JSON.stringify({ type: 'füllung', text: 'x'.repeat(17 * 1024 * 1024) }));
    s.net.relay.inject(s.notebook.id, s.home.id, sessionOf().seal([packed(big)]));
    await s.net.settle();
    expect(s.home.logs.some((l) => l.includes('passte nicht'))).toBe(true);
    expect(s.home.guest(s.notebook)?.connected).toBe(false);
    await s.net.advance(30 * SECOND);
    expect(s.home.guest(s.notebook)?.connected).toBe(true);
  });
});

// ---------- Zählen ----------

describe('Zählen', () => {
  it('Neustart: Die Zahl des Tages zählt weiter; geschrieben wird höchstens einmal pro Minute', async () => {
    const s = await scene();
    const saved: number[] = [];
    const save = s.home.storage.save.bind(s.home.storage);
    s.home.storage.save = (file) => {
      if (file.usage && file.usage.sent !== saved.at(-1)) saved.push(file.usage.sent);
      save(file);
    };
    const started = s.net.clock.now();
    const { chunks } = drawingChunks(1, false);
    await play(s, chunks.filter((c) => c.t < 5 * MINUTE), 5 * MINUTE);
    // In fünf Minuten höchstens fünf Mal geschrieben, das erste Mal frühestens nach einer Minute.
    expect(saved.length).toBeGreaterThanOrEqual(4);
    expect(saved.length).toBeLessThanOrEqual(5);
    expect(s.net.clock.now() - started).toBeGreaterThanOrEqual(5 * MINUTE);
    const own = s.home.control.ownMessages();
    const stored = s.home.storage.file!.usage!.sent;
    expect(own - stored).toBeLessThan(250);
    await s.home.restart();
    // Beim geordneten Beenden kam die Zahl sofort in die Datei (Nacharbeit nach dem Review): Es fehlt nichts.
    expect(saved.at(-1)).toBe(own);
    await s.net.advance(5 * SECOND);
    expect(s.home.control.ownMessages()).toBeGreaterThan(own);
    expect(s.home.control.ownMessages()).toBeLessThan(own + 50);
  });

  it('ein Aufbau ohne Antwort (kein Netz) und Gesendetes ohne offene Verbindung zählen nicht (Nacharbeit nach dem Review)', async () => {
    const s = await scene();
    s.home.strand.mute();
    // Zwei Lebenszeichen ohne Antwort, danach Versuche ohne Antwort.
    await s.net.advance(3 * MINUTE);
    expect(s.home.view().status.kind).not.toBe('connected');
    const counted = s.home.control.ownMessages();
    const attempts = s.home.strand.attempts;
    await s.net.advance(5 * MINUTE);
    expect(s.home.strand.attempts).toBeGreaterThan(attempts + 3);
    expect(s.home.control.ownMessages()).toBe(counted);
    // Mit Netz zählt der Aufbau wieder.
    s.home.strand.unmute();
    await s.net.advance(MINUTE);
    expect(s.home.view().status.kind).toBe('connected');
    expect(s.home.control.ownMessages()).toBeGreaterThan(counted);
  });

  it('zwei Rechner: Jeder kennt die Zahl des anderen aus Paketen, die ohnehin gehen; die Summe gilt', async () => {
    const s = await scene();
    const { chunks } = drawingChunks(1, false);
    await play(s, chunks.filter((c) => c.t < 2 * MINUTE), 2 * MINUTE);
    const sum = s.home.control.ownMessages() + s.notebook.control.ownMessages();
    for (const machine of [s.home, s.notebook]) {
      // Die Zahl des anderen ist höchstens zehn Sekunden alt.
      expect(machine.control.usage().total).toBeLessThanOrEqual(sum);
      expect(machine.control.usage().total).toBeGreaterThan(sum - 100);
      expect(machine.view().usage?.approx).toBe(roundedUsage(machine.control.usage().total));
    }
  });

  it('Tageswechsel in UTC und Sparstufe an und wieder aus, auf beiden Rechnern', async () => {
    // Zuhause hat heute schon fast 70 % gezählt; um 00:00 UTC beginnt der neue Tag.
    const s = await scene({ now: Date.UTC(2026, 11, 10, 23, 50, 0), homeUsage: 69_700 });
    expect(s.home.control.usage().sparing).toBe(false);
    const { chunks } = drawingChunks(2, false);
    const rates: { at: string; sparingHome: boolean; sparingNotebook: boolean; output: number }[] = [];
    const start = s.net.clock.now();
    let before = tally(s);
    for (let minute = 1; minute <= 14; minute++) {
      await play(s, chunks.filter((c) => c.t >= (minute - 1) * MINUTE && c.t < minute * MINUTE).map((c) => ({ ...c, t: c.t - (minute - 1) * MINUTE })), MINUTE);
      const n = since(s, before);
      before = tally(s);
      rates.push({
        at: new Date(s.net.clock.now()).toISOString().slice(11, 16),
        sparingHome: s.home.control.usage().sparing,
        sparingNotebook: s.notebook.control.usage().sparing,
        output: n.output,
      });
    }
    void start;
    console.log(`Sparstufe an und aus: ${JSON.stringify(rates)}`);
    // Vor 00:00 UTC: die Sparstufe greift auf beiden Rechnern, Ausgabe höchstens einmal pro Sekunde.
    const on = rates.filter((r) => r.at < '23:59' && r.sparingHome);
    expect(on.length).toBeGreaterThan(3);
    expect(on.at(-1)!.sparingNotebook).toBe(true);
    for (const r of on.slice(1)) expect(r.output).toBeLessThanOrEqual(61);
    // Nach 00:00 UTC: neuer Tag, keine Sparstufe mehr, Ausgabe wieder alle 250 ms.
    const off = rates.filter((r) => r.at >= '00:01' && r.at < '23:00');
    expect(off.length).toBeGreaterThan(2);
    for (const r of off) {
      expect(r.sparingHome).toBe(false);
      expect(r.sparingNotebook).toBe(false);
      expect(r.output).toBeGreaterThan(120);
    }
    expect(s.home.control.ownMessages()).toBeLessThan(5_000);
  });
});

// ---------- Tageslimit ----------

describe('Tageslimit bei Cloudflare', () => {
  it('Zustand mit 00:00 UTC; kein Versuch davor, auch nicht nach dem Aufwachen; danach sofort; „Erneut versuchen“ einmal', async () => {
    const s = await scene({ now: Date.UTC(2026, 11, 10, 15, 0, 0) });
    const midnight = Date.UTC(2026, 11, 11, 0, 0, 0);
    s.net.relay.reachLimit();
    await s.net.advance(5 * SECOND);
    for (const machine of [s.home, s.notebook]) {
      expect(machine.view().status).toEqual({ kind: 'interrupted', reason: 'dailyLimit', retryAt: midnight });
    }
    expect(s.notebook.sides.guest.computers().limit).toEqual({ resumeAt: midnight });

    // Kein Versuch davor: weder mit der Zeit noch nach dem Aufwachen.
    const attempts = s.home.strand.attempts;
    await s.net.advance(4 * HOUR);
    s.home.energy.resume();
    await s.net.advance(SECOND);
    expect(s.home.strand.attempts).toBe(attempts);

    // „Erneut versuchen“: genau ein Versuch, er scheitert wieder am Limit, und THub wartet wieder bis 00:00 UTC.
    s.home.control.command({ type: 'retryRelay' });
    await s.net.advance(SECOND);
    expect(s.home.strand.attempts).toBe(attempts + 1);
    expect(s.home.view().status).toEqual({ kind: 'interrupted', reason: 'dailyLimit', retryAt: midnight });
    await s.net.advance(HOUR);
    expect(s.home.strand.attempts).toBe(attempts + 1);

    // Nach 00:00 UTC: sofort ein Versuch; das Limit gilt dann nicht mehr.
    s.net.relay.dailyLimit = false;
    await s.net.advance(midnight - s.net.clock.now() - SECOND);
    expect(s.home.strand.attempts).toBe(attempts + 1);
    await s.net.advance(2 * SECOND);
    expect(s.home.strand.attempts).toBe(attempts + 2);
    expect(s.home.view().status.kind).toBe('connected');
    await s.net.advance(10 * SECOND);
    expect(s.notebook.view().status.kind).toBe('connected');
    expect(s.notebook.sides.guest.computers().limit).toBeUndefined();
    expect(s.notebook.stateOf(s.home)).toBe('reachable');
  });

  it('Freigabe aus und wieder an nach dem Limit: vor 00:00 UTC trotzdem kein Versuch (Nacharbeit nach dem Review)', async () => {
    const s = await scene({ now: Date.UTC(2026, 11, 10, 19, 59, 0) });
    const midnight = Date.UTC(2026, 11, 11, 0, 0, 0);
    await s.net.advance(MINUTE);
    s.net.relay.reachLimit();
    await s.net.advance(5 * SECOND);
    expect(s.home.view().status).toEqual({ kind: 'interrupted', reason: 'dailyLimit', retryAt: midnight });
    // Zuhause hat die Kopplung mit dem Notebook; ohne Freigabe braucht es den Vermittler trotzdem. Deshalb hier auch die
    // Kopplung weg, damit nichts mehr verbunden sein will, und danach wieder an.
    s.home.command({ type: 'setSharing', on: false });
    s.home.command({ type: 'removeMachine', list: 'guests', id: s.notebook.id });
    await s.net.advance(SECOND);
    expect(s.home.view().status.kind).toBe('idle');
    const attempts = s.home.strand.attempts;
    s.home.command({ type: 'setSharing', on: true });
    await s.net.advance(SECOND);
    expect(s.home.view().status).toEqual({ kind: 'interrupted', reason: 'dailyLimit', retryAt: midnight });
    await s.net.advance(midnight - s.net.clock.now() - SECOND);
    expect(s.home.strand.attempts).toBe(attempts);
    s.net.relay.dailyLimit = false;
    await s.net.advance(2 * SECOND);
    expect(s.home.strand.attempts).toBe(attempts + 1);
    expect(s.home.view().status.kind).toBe('connected');
  });

  it('„Erneut versuchen“ nach dem Limit verbindet, wenn es nicht mehr gilt', async () => {
    const s = await scene();
    s.net.relay.reachLimit();
    await s.net.advance(5 * SECOND);
    expect(s.home.view().status).toMatchObject({ kind: 'interrupted', reason: 'dailyLimit' });
    s.net.relay.dailyLimit = false;
    s.home.control.command({ type: 'retryRelay' });
    await s.net.advance(SECOND);
    expect(s.home.view().status.kind).toBe('connected');
  });

  it('Ein anderer Grund nach dem Limit gilt mit den üblichen Abständen', async () => {
    const s = await scene();
    s.net.relay.reachLimit();
    await s.net.advance(5 * SECOND);
    // Jetzt ohne Netz: „Erneut versuchen“ scheitert nicht am Limit, also wieder alle paar Sekunden.
    s.home.strand.mute();
    const attempts = s.home.strand.attempts;
    s.home.control.command({ type: 'retryRelay' });
    // Der Aufbau bleibt 20 Sekunden ohne Antwort; danach „unterbrochen“ mit dem nächsten Versuch nach einer Sekunde.
    await s.net.advance(20 * SECOND + 500);
    expect(s.home.view().status).toMatchObject({ kind: 'interrupted', reason: 'timeout' });
    await s.net.advance(2 * MINUTE);
    expect(s.home.strand.attempts).toBeGreaterThan(attempts + 3);
  });
});

describe('Ein verbundener, ruhender Gast', () => {
  it('braucht höchstens 20 Nachrichten pro Stunde, ohne die Lebenszeichen', async () => {
    const s = await scene();
    await s.net.advance(MINUTE);
    const before = tally(s);
    await s.net.advance(HOUR);
    const n = since(s, before);
    console.log(`Ruhender Gast, eine Stunde: ${JSON.stringify(n)}`);
    expect(n.output + n.guest + n.connects).toBeLessThanOrEqual(20);
    expect(n.pings).toBe(120);
  });
});
