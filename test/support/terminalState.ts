// Inhalt zweier xterm.js vergleichen (Ticket 66), nicht ihre Zeichenkette: je Zelle Zeichen, Breite, Farben mit Modus,
// Attribute, Unterstreichungsart und -farbe und Link-Adresse; je Zeile die Umbruch-Markierung; Zeilenzahl, Cursor,
// aktiver Puffer, Scrollback, Modi und was nur intern steht (versteckter Cursor, Cursorform, Mauskodierung,
// Scrollbereich, gespeicherter Cursor samt Farbe, aktuelle Farbe, Zeichensätze, Tabstopps, Titel, offener Link,
// angefangener Umbruch). Vorlage: `termState` und `diffStates` in spikes/fernsteuerung/bild/lib.mjs.

import { Terminal as HeadlessTerminal } from '@xterm/headless';
import { Terminal as BrowserTerminal } from '@xterm/xterm';

/** Was diese Hilfen von einem Terminal lesen; das Browser-Paket und `@xterm/headless` haben dasselbe. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyTerminal = any;

const FLAG_NAMES = ['isBold', 'isItalic', 'isDim', 'isUnderline', 'isBlink', 'isInverse', 'isInvisible', 'isStrikethrough', 'isOverline'];

function cellKey(cell: AnyTerminal, core: AnyTerminal): string {
  let flags = 0;
  FLAG_NAMES.forEach((f, i) => {
    if (cell[f]()) flags |= 1 << i;
  });
  let ext = '';
  if (cell.hasExtendedAttrs?.()) {
    const e = cell.extended;
    const uri = e.urlId ? (core._oscLinkService?.getLinkData(e.urlId)?.uri ?? `#${e.urlId}`) : '';
    // Echtes Unterstreichen (Bit 28 des Vordergrunds) mit seiner Art; Links unterstreicht xterm.js nur im Anzeigen.
    const style = cell.fg & 0x10000000 ? (e._ext >>> 26) & 7 || 1 : 0;
    ext = `${style}:${e._ext & 0x3ffffff}:${uri}`;
  }
  return `${cell.getChars()}|${cell.getWidth()}|${cell.getFgColorMode()}:${cell.getFgColor()}|${cell.getBgColorMode()}:${cell.getBgColor()}|${flags}|${ext}`;
}

interface LineState {
  wrapped: boolean;
  cells: string[];
}

interface BufferState {
  type: string;
  length: number;
  baseY: number;
  cursorX: number;
  cursorY: number;
  lines: LineState[];
}

function dumpBuffer(term: AnyTerminal, b: AnyTerminal, maxLines: number): BufferState {
  const core = term._core;
  const cell = b.getNullCell();
  const empty = cellKey(b.getNullCell(), core);
  const blank = (k: string): boolean => k === empty || /^ \|1\|0:0\|0:0\|0\|$/.test(k);
  const lines: LineState[] = [];
  const start = Math.max(0, b.length - maxLines);
  for (let y = start; y < b.length; y++) {
    const line = b.getLine(y);
    const cells: string[] = [];
    for (let x = 0; x < term.cols; x++) {
      const c = line.getCell(x, cell);
      cells.push(c ? cellKey(c, core) : empty);
    }
    while (cells.length && blank(cells[cells.length - 1])) cells.pop();
    lines.push({ wrapped: line.isWrapped, cells });
  }
  return { type: b.type, length: b.length, baseY: b.baseY, cursorX: b.cursorX, cursorY: b.cursorY, lines };
}

export interface TerminalState {
  size: string;
  activeBuffer: string;
  normal: BufferState;
  alternate: BufferState | null;
  modes: Record<string, unknown>;
  cursorBlinkOption: unknown;
  intern: Record<string, unknown>;
}

/** Alles, was zwischen zwei Terminals gleich sein soll. */
export function terminalState(term: AnyTerminal, maxLines = 1000 + term.rows): TerminalState {
  const core = term._core;
  const ih = core._inputHandler;
  const active = core.buffer;
  const ds = core.coreService.decPrivateModes;
  const cs = core._charsetService;
  const tabs = Object.keys(active.tabs)
    .map(Number)
    .filter((x) => active.tabs[x] && x < term.cols)
    .join(',');
  const defaultTabs = Array.from({ length: Math.ceil(term.cols / 8) }, (_, i) => i * 8)
    .filter((x) => x < term.cols)
    .join(',');
  const cur = ih._curAttrData;
  const saved = active.savedCurAttrData;
  // Nach Bedeutung, nicht nach Rohbits: xterm.js lässt etwa nach `38;2;…` und `31` alte RGB-Bits stehen.
  const attrKey = (a: AnyTerminal): string => {
    let flags = 0;
    FLAG_NAMES.filter((f) => f !== 'isUnderline').forEach((f, i) => {
      if (a[f]()) flags |= 1 << i;
    });
    const ext = a.hasExtendedAttrs() ? a.extended._ext : 0;
    const underline = a.fg & 0x10000000 ? (ext >>> 26) & 7 || 1 : 0;
    return `${a.getFgColorMode()}:${a.getFgColor()},${a.getBgColorMode()}:${a.getBgColor()},${flags},${underline}:${ext & 0x3ffffff}`;
  };
  return {
    size: `${term.cols}x${term.rows}`,
    activeBuffer: term.buffer.active.type,
    normal: dumpBuffer(term, term.buffer.normal, maxLines),
    alternate: term.buffer.active.type === 'alternate' ? dumpBuffer(term, term.buffer.alternate, maxLines) : null,
    modes: { ...term.modes },
    cursorBlinkOption: term.options.cursorBlink,
    intern: {
      cursorHidden: core.coreService.isCursorHidden,
      cursorStyle: ds.cursorStyle ?? null,
      cursorBlink: ds.cursorBlink ?? null,
      mouseEncoding: core.coreMouseService.activeEncoding,
      mouseProtocol: core.coreMouseService.activeProtocol,
      scrollRegion: `${active.scrollTop}-${active.scrollBottom}`,
      savedCursor: `${active.savedX},${active.savedY - active.ybase}`,
      savedAttr: attrKey(saved),
      curAttr: attrKey(cur),
      // Zeichensätze ohne Zuordnung (ESC ( B) gelten wie keiner.
      charset: `g${cs.glevel}:${[0, 1, 2, 3].map((i) => (cs._charsets[i] ? Object.keys(cs._charsets[i]).length : 0)).join(',')}`,
      tabs: tabs === defaultTabs ? 'standard' : tabs,
      title: ih._windowTitle ?? '',
      openLink: cur.extended?.urlId ? (core._oscLinkService.getLinkData(cur.extended.urlId)?.uri ?? '?') : '',
      pendingWrap: term.buffer.active.cursorX >= term.cols,
    },
  };
}

/** Die Unterschiede zweier Zustände als lesbare Zeilen, je Art höchstens `examples` Beispiele; leer, wenn gleich. */
export function stateDiff(a: TerminalState, b: TerminalState, examples = 3): string[] {
  const out = new Map<string, { count: number; examples: string[] }>();
  const note = (kind: string, detail: string): void => {
    const entry = out.get(kind) ?? { count: 0, examples: [] };
    entry.count++;
    if (entry.examples.length < examples) entry.examples.push(detail);
    out.set(kind, entry);
  };
  if (a.size !== b.size) note('Grösse', `${a.size} / ${b.size}`);
  if (a.activeBuffer !== b.activeBuffer) note('aktiver Puffer', `${a.activeBuffer} / ${b.activeBuffer}`);
  for (const name of ['normal', 'alternate'] as const) {
    const x = a[name];
    const y = b[name];
    if (!x && !y) continue;
    if (!x || !y) {
      note(`${name}: fehlt`, `${!!x} / ${!!y}`);
      continue;
    }
    if (x.length !== y.length) note(`${name}: Zeilenzahl`, `${x.length} / ${y.length}`);
    for (const f of ['cursorX', 'cursorY', 'baseY'] as const) if (x[f] !== y[f]) note(`${name}: ${f}`, `${x[f]} / ${y[f]}`);
    // Von unten her vergleichen: Beide enden am sichtbaren Bereich.
    const n = Math.min(x.lines.length, y.lines.length);
    for (let i = 1; i <= n; i++) {
      const lx = x.lines[x.lines.length - i];
      const ly = y.lines[y.lines.length - i];
      const row = `Zeile -${i}`;
      if (lx.wrapped !== ly.wrapped) note(`${name}: Umbruch-Markierung`, `${row}: ${lx.wrapped} / ${ly.wrapped}`);
      const m = Math.max(lx.cells.length, ly.cells.length);
      for (let c = 0; c < m; c++) {
        const cx = lx.cells[c] ?? '';
        const cy = ly.cells[c] ?? '';
        if (cx === cy) continue;
        const [chx, wx, fgx, bgx, flx, extx] = cx.split('|');
        const [chy, wy, fgy, bgy, fly, exty] = cy.split('|');
        const blankx = !cx || (chx.trim() === '' && bgx === '0:0' && !extx);
        const blanky = !cy || (chy.trim() === '' && bgy === '0:0' && !exty);
        if (blankx && blanky) continue;
        if (chx !== chy || wx !== wy) note(`${name}: Zeichen`, `${row} Spalte ${c}: ${JSON.stringify(chx)} / ${JSON.stringify(chy)}`);
        else if (fgx !== fgy || bgx !== bgy) note(`${name}: Farbe`, `${row} Spalte ${c}: ${fgx},${bgx} / ${fgy},${bgy}`);
        else if (flx !== fly) note(`${name}: Attribute`, `${row} Spalte ${c}: ${flx} / ${fly}`);
        else if (extx !== exty) note(`${name}: Unterstreichung oder Link`, `${row} Spalte ${c}: ${extx} / ${exty}`);
      }
    }
  }
  for (const [k, v] of Object.entries(a.modes)) if (b.modes[k] !== v) note(`Modus ${k}`, `${String(v)} / ${String(b.modes[k])}`);
  if (a.cursorBlinkOption !== b.cursorBlinkOption) note('Option cursorBlink (?12)', `${String(a.cursorBlinkOption)} / ${String(b.cursorBlinkOption)}`);
  for (const [k, v] of Object.entries(a.intern)) {
    if (b.intern[k] !== v) note(`intern ${k}`, `${JSON.stringify(v)} / ${JSON.stringify(b.intern[k])}`);
  }
  return [...out].map(([kind, v]) => `${kind}: ${v.count} (${v.examples.join('; ')})`);
}

/** Ein Terminal wie Spiegel bzw. Ansicht: 1000 Zeilen Scrollback, ConPTY-Angabe, blinkender Cursor wie in THub. */
export function makeTerminal(kind: 'headless' | 'browser', cols: number, rows: number): AnyTerminal {
  const options = { cols, rows, scrollback: 1000, allowProposedApi: true, cursorBlink: true, windowsPty: { backend: 'conpty' as const } };
  return kind === 'browser' ? new BrowserTerminal(options) : new HeadlessTerminal(options);
}

/** Schreibt und wartet, bis xterm.js es verarbeitet hat. */
export function writeAsync(term: AnyTerminal, data: string): Promise<void> {
  return new Promise((resolve) => term.write(data, resolve));
}

/** Neue Grösse an der Stelle der Ausgabe: erst nach allem, was vorher geschrieben wurde. */
export function resizeInOrder(term: AnyTerminal, cols: number, rows: number): Promise<void> {
  return new Promise((resolve) =>
    term.write('', () => {
      term.resize(cols, rows);
      resolve();
    }),
  );
}
