/**
 * Eigener Serialisierer für das Bild eines Terminals (Ticket 66, Entscheidung 1 der Vorprüfung in
 * docs/spikes/fernsteuerung.md).
 *
 * Herkunft: abgeleitet vom `StringSerializeHandler` und von `_serializeModes` in `@xterm/addon-serialize` 0.14.0
 * (src/SerializeAddon.ts, https://github.com/xtermjs/xterm.js/tree/master/addons/addon-serialize).
 * Lizenz des Originals: MIT, Copyright (c) 2019 The xterm.js authors. All rights reserved.
 *
 *   Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 *   documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
 *   rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
 *   permit persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 *   The above copyright notice and this permission notice shall be included in all copies or substantial portions of
 *   the Software.
 *
 *   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
 *   WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS
 *   OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
 *   OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 *
 * Anders als das Original:
 * - OSC-8-Links bleiben Links (das Original machte sie zu durchgehend unterstrichenem Text), Unterstreichungsart und
 *   -farbe bleiben erhalten (SGR 4:x und 58).
 * - Gerechnet wird überall mit den Spalten des Terminals, nicht mit der Länge einer Zeile; nach dem Verkleinern ist sie
 *   im Vollbild-Puffer noch die alte.
 * - Vor `?1049h` steht die gespeicherte Farbe des normalen Puffers, danach die Grundfarbe; sonst schriebe ein Programm
 *   nach dem Ende des Vollbilds in falscher Farbe weiter.
 * - Dazu, was die öffentliche Schnittstelle nicht zeigt (Scrollbereich, gespeicherter Cursor, Zeichensätze samt SO/SI,
 *   Tabstopps, Origin-Modus, Mauskodierung, versteckter Cursor, Cursorform, offener Link, angefangener Umbruch): gelesen
 *   aus dem Terminal, auch aus internen Feldern, statt mitverfolgt. So taugt er auch für das Terminal der Oberfläche.
 * - Jeder Stilwechsel setzt alle Attribute neu (`ESC[0;…m`), statt nur die geänderten.
 *
 * Die benutzten internen Felder stehen alle in `XtermCore` und den Typen daneben; `missingInternals` prüft sie, und ein
 * Test scheitert damit laut, wenn ein Update von xterm.js eines ändert. Darum stehen `@xterm/xterm` und
 * `@xterm/headless` in package.json auf genau einer Version.
 *
 * Gilt für das Browser-Paket (Oberfläche) und `@xterm/headless` (Spiegel) gleich, ohne DOM.
 */

import type { IBuffer, IBufferCell, IModes } from '@xterm/xterm';

/** Was der Serialisierer öffentlich von einem Terminal liest; dazu `_core` (intern). */
export interface ImageTerminal {
  readonly cols: number;
  readonly rows: number;
  readonly buffer: { readonly active: IBuffer; readonly normal: IBuffer; readonly alternate: IBuffer };
  readonly modes: IModes;
  readonly options: { readonly cursorBlink?: boolean };
}

// ---------- Interne Felder von xterm.js 6.0.0 ----------

/** Erweiterte Attribute einer Zelle bzw. Farbe: Unterstreichungsart und -farbe in `_ext`, Link in `urlId`. */
interface XtermExtended {
  /** Bits 0 bis 25 Farbe der Unterstreichung (Modus in 24 und 25), Bits 26 bis 28 ihre Art. */
  _ext: number;
  urlId: number;
}

/** Attribute (aktuelle Farbe, gespeicherte Farbe) und Zellen: dieselben Methoden wie `IBufferCell`, dazu die Rohwerte. */
interface XtermAttributes {
  /** Rohwert des Vordergrunds; Bit 28 ist das echte Unterstreichen (ohne Links). */
  fg: number;
  bg: number;
  extended: XtermExtended;
  hasExtendedAttrs(): number;
  getFgColorMode(): number;
  getFgColor(): number;
  getBgColorMode(): number;
  getBgColor(): number;
  isBold(): number;
  isItalic(): number;
  isDim(): number;
  isInverse(): number;
  isInvisible(): number;
  isStrikethrough(): number;
  isOverline(): number;
  isBlink(): number;
}

/** Ein Puffer von innen: Cursor, Scrollbereich, gespeicherter Cursor, Tabstopps. */
interface XtermBuffer {
  ybase: number;
  scrollTop: number;
  scrollBottom: number;
  savedX: number;
  /** Absolut, mit `ybase`. */
  savedY: number;
  savedCurAttrData: XtermAttributes;
  tabs: Record<number, boolean | undefined>;
}

/** Die internen Teile eines Terminals, die der Serialisierer liest. */
interface XtermCore {
  _inputHandler: {
    _curAttrData: XtermAttributes;
    _windowTitle: string;
    selectCharset(collectAndFlag: string): void;
  };
  coreService: {
    isCursorHidden: boolean;
    decPrivateModes: { origin: boolean; cursorStyle?: 'block' | 'underline' | 'bar'; cursorBlink?: boolean };
  };
  coreMouseService: { activeEncoding: string };
  /** Der aktive Puffer. */
  buffer: XtermBuffer;
  _bufferService: { buffers: { normal: XtermBuffer } };
  _charsetService: { glevel: number; _charsets: (object | undefined)[] };
  _oscLinkService: { getLinkData(id: number): { id?: string; uri: string } | undefined };
}

function coreOf(term: ImageTerminal): XtermCore {
  return (term as unknown as { _core: XtermCore })._core;
}

/**
 * Welche der benutzten internen Felder diesem Terminal fehlen oder anders aussehen; leer, wenn alle da sind. Prüft die
 * Felder an einem Terminal mit einer Zeile Inhalt, einem Link und einer Unterstreichungsfarbe.
 */
export function missingInternals(term: ImageTerminal): string[] {
  const missing: string[] = [];
  const has = (path: string, value: unknown, type: string): void => {
    const actual = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
    if (actual !== type) missing.push(`${path} (${actual} statt ${type})`);
  };
  const core = (term as unknown as { _core?: XtermCore })._core;
  has('_core', core, 'object');
  if (!core) return missing;
  const attrs = (path: string, a: XtermAttributes | undefined): void => {
    has(path, a, 'object');
    if (!a) return;
    has(`${path}.fg`, a.fg, 'number');
    has(`${path}.bg`, a.bg, 'number');
    has(`${path}.extended`, a.extended, 'object');
    has(`${path}.extended._ext`, a.extended?._ext, 'number');
    has(`${path}.extended.urlId`, a.extended?.urlId, 'number');
    for (const m of ['hasExtendedAttrs', 'getFgColorMode', 'getFgColor', 'getBgColorMode', 'isBold', 'isOverline'] as const) {
      has(`${path}.${m}`, a[m], 'function');
    }
  };
  const buffer = (path: string, b: XtermBuffer | undefined): void => {
    has(path, b, 'object');
    if (!b) return;
    for (const f of ['ybase', 'scrollTop', 'scrollBottom', 'savedX', 'savedY'] as const) has(`${path}.${f}`, b[f], 'number');
    has(`${path}.tabs`, b.tabs, 'object');
    attrs(`${path}.savedCurAttrData`, b.savedCurAttrData);
  };
  const ih = core._inputHandler;
  has('_core._inputHandler', ih, 'object');
  attrs('_core._inputHandler._curAttrData', ih?._curAttrData);
  has('_core._inputHandler._windowTitle', ih?._windowTitle, 'string');
  has('_core._inputHandler.selectCharset', ih?.selectCharset, 'function');
  has('_core.coreService.isCursorHidden', core.coreService?.isCursorHidden, 'boolean');
  has('_core.coreService.decPrivateModes.origin', core.coreService?.decPrivateModes?.origin, 'boolean');
  has('_core.coreMouseService.activeEncoding', core.coreMouseService?.activeEncoding, 'string');
  buffer('_core.buffer', core.buffer);
  buffer('_core._bufferService.buffers.normal', core._bufferService?.buffers?.normal);
  has('_core._charsetService.glevel', core._charsetService?.glevel, 'number');
  has('_core._charsetService._charsets', core._charsetService?._charsets, 'array');
  has('_core._oscLinkService.getLinkData', core._oscLinkService?.getLinkData, 'function');
  // Eine Zelle des Puffers: dieselben Rohwerte wie die Attribute.
  attrs('IBufferCell', term.buffer.active.getNullCell() as unknown as XtermAttributes);
  return missing;
}

// ---------- Stil einer Zelle ----------

/** Bit des echten Unterstreichens im Vordergrund (`FgFlags.UNDERLINE`); Links unterstreicht xterm.js nur im Anzeigen. */
const FG_UNDERLINE = 0x10000000;
/** Farbmodi (`Attributes.CM_*`). */
const CM_P16 = 0x1000000;
const CM_P256 = 0x2000000;
const CM_RGB = 0x3000000;

const BOLD = 1;
const ITALIC = 2;
const DIM = 4;
const INVERSE = 8;
const INVISIBLE = 16;
const STRIKETHROUGH = 32;
const OVERLINE = 64;
const BLINK = 128;

/** Wie eine Zelle aussieht, ohne Zeichen und Link: Farben mit Modus, Attribute, Unterstreichungsart und -farbe. */
interface Style {
  fg: number;
  bg: number;
  flags: number;
  /** Art des echten Unterstreichens: 0 keines, 1 einfach, 2 doppelt, 3 gewellt, 4 gepunktet, 5 gestrichelt. */
  underline: number;
  /** Farbe der Unterstreichung mit Modus (Bits 24 und 25); 0 ohne. */
  underlineColor: number;
}

const DEFAULT_STYLE: Style = { fg: 0, bg: 0, flags: 0, underline: 0, underlineColor: 0 };

function styleOf(a: XtermAttributes): Style {
  let flags = 0;
  if (a.isBold()) flags |= BOLD;
  if (a.isItalic()) flags |= ITALIC;
  if (a.isDim()) flags |= DIM;
  if (a.isInverse()) flags |= INVERSE;
  if (a.isInvisible()) flags |= INVISIBLE;
  if (a.isStrikethrough()) flags |= STRIKETHROUGH;
  if (a.isOverline()) flags |= OVERLINE;
  if (a.isBlink()) flags |= BLINK;
  const ext = a.hasExtendedAttrs() ? a.extended._ext : 0;
  const underline = a.fg & FG_UNDERLINE ? (ext >>> 26) & 7 || 1 : 0;
  // Die Grundfarbe hat Modus 0 und meldet die Farbe -1.
  const fgMode = a.getFgColorMode();
  const bgMode = a.getBgColorMode();
  return {
    fg: fgMode ? fgMode | (a.getFgColor() & 0xffffff) : 0,
    bg: bgMode ? bgMode | (a.getBgColor() & 0xffffff) : 0,
    flags,
    underline,
    underlineColor: ext & 0x3ffffff,
  };
}

function sameBg(a: Style, b: Style): boolean {
  return a.bg === b.bg;
}

function sameStyle(a: Style, b: Style): boolean {
  return a.fg === b.fg && a.bg === b.bg && a.flags === b.flags && a.underline === b.underline && a.underlineColor === b.underlineColor;
}

function colorParams(color: number, base: 30 | 40): (number | string)[] {
  const mode = color & 0x3000000;
  const value = color & 0xffffff;
  if (mode === CM_RGB) return [base + 8, 2, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
  if (mode === CM_P256) return [base + 8, 5, value & 255];
  if (mode === CM_P16) return [value & 8 ? base + 60 + (value & 7) : base + (value & 7)];
  return [];
}

/** Die SGR-Folge eines Stils ab der Grundfarbe: `ESC[0m` bzw. `ESC[0;…m`. */
function sgr(s: Style): string {
  const p: (number | string)[] = [0, ...colorParams(s.fg, 30), ...colorParams(s.bg, 40)];
  if (s.flags & BOLD) p.push(1);
  if (s.flags & DIM) p.push(2);
  if (s.flags & ITALIC) p.push(3);
  if (s.underline) p.push(s.underline === 1 ? 4 : `4:${s.underline}`);
  if (s.flags & BLINK) p.push(5);
  if (s.flags & INVERSE) p.push(7);
  if (s.flags & INVISIBLE) p.push(8);
  if (s.flags & STRIKETHROUGH) p.push(9);
  if (s.flags & OVERLINE) p.push(53);
  const uc = s.underlineColor;
  const ucMode = (uc >>> 24) & 3;
  if (ucMode === 3) p.push(`58:2::${(uc >>> 16) & 255}:${(uc >>> 8) & 255}:${uc & 255}`);
  else if (ucMode !== 0) p.push(`58:5:${uc & 255}`);
  return `\x1b[${p.join(';')}m`;
}

/** Kennung des OSC-8-Links einer Zelle; 0 ohne. */
function linkOf(cell: XtermAttributes): number {
  return cell.hasExtendedAttrs() ? cell.extended.urlId : 0;
}

/** OSC 8 für einen Link (0: Link zu), mit seiner Kennung `id=`, falls das Programm eine nannte. */
function osc8(core: XtermCore, link: number): string {
  if (!link) return '\x1b]8;;\x1b\\';
  const data = core._oscLinkService.getLinkData(link);
  if (!data) return '\x1b]8;;\x1b\\';
  return `\x1b]8;${data.id ? `id=${data.id}` : ''};${data.uri}\x1b\\`;
}

const cup = (row: number, col: number): string => `\x1b[${row + 1};${col + 1}H`;

// ---------- Ein Puffer ----------

/**
 * Schreibt die Zeilen `start` bis `end` eines Puffers so, dass ein frisches Terminal derselben Grösse sie gleich zeigt,
 * samt Cursor und aktueller Farbe am Ende. Abgeleitet vom `StringSerializeHandler` (siehe Kopf der Datei).
 */
class BufferWriter {
  private readonly rowTexts: string[] = [];
  private readonly separators: string[] = [];
  private current = '';
  private nullCells = 0;
  /** Der Stil, den das Ziel gerade hat. */
  private style: Style = DEFAULT_STYLE;
  /** Wie leere Zellen im Ziel aussehen: nach einem Scrollen mit der Hintergrundfarbe, die dabei galt. */
  private background: Style = DEFAULT_STYLE;
  /** Der Link, den das Ziel gerade offen hat; 0 ohne. */
  private link = 0;
  private lastCursorRow: number;
  private lastCursorCol = 0;
  private lastContentRow: number;
  private lastContentCol = 0;

  constructor(
    private readonly term: ImageTerminal,
    private readonly core: XtermCore,
    private readonly buffer: IBuffer,
    private readonly start: number,
    private readonly end: number,
  ) {
    this.lastCursorRow = start;
    this.lastContentRow = start;
  }

  write(): string {
    const cols = this.term.cols;
    // Eine Zelle zum Lesen genügt: Vom vorigen Stil merkt sich der Schreiber eine Kopie (`Style`), keine Zelle.
    const scratch = this.buffer.getNullCell();
    for (let row = this.start; row <= this.end; row++) {
      const line = this.buffer.getLine(row);
      if (line) {
        for (let col = 0; col < cols; col++) {
          const cell = line.getCell(col, scratch) as unknown as (IBufferCell & XtermAttributes) | undefined;
          // Kürzer als das Terminal (nach dem Vergrössern ohne Umbruch): der Rest ist leer.
          if (!cell) this.nullCells++;
          else this.nextCell(cell, row, col);
        }
      }
      this.rowEnd(row, row === this.end);
    }
    return this.finish();
  }

  private nextCell(cell: IBufferCell & XtermAttributes, row: number, col: number): void {
    // Der zweite Teil eines breiten Zeichens zählt nicht.
    if (cell.getWidth() === 0) return;
    const empty = cell.getChars() === '';
    const style = styleOf(cell);
    // Eine leere Zelle zeigt nur ihren Hintergrund.
    const changed = empty ? !sameBg(this.style, style) : !sameStyle(this.style, style);
    if (changed) {
      this.flushNulls();
      this.lastContentRow = this.lastCursorRow = row;
      this.lastContentCol = this.lastCursorCol = col;
      this.current += sgr(style);
      this.style = style;
    }
    if (empty) {
      this.nullCells += cell.getWidth();
      return;
    }
    this.flushNulls();
    const link = linkOf(cell);
    if (link !== this.link) {
      this.current += osc8(this.core, link);
      this.link = link;
    }
    this.current += cell.getChars();
    this.lastContentRow = this.lastCursorRow = row;
    this.lastContentCol = this.lastCursorCol = col + cell.getWidth();
  }

  /** Leere Zellen vor einem Wechsel: mit Hintergrund löschen (ECH), dann den Cursor weiter (CUF). */
  private flushNulls(): void {
    if (this.nullCells === 0) return;
    if (!sameBg(this.style, this.background)) this.current += `\x1b[${this.nullCells}X`;
    this.current += `\x1b[${this.nullCells}C`;
    this.nullCells = 0;
  }

  private rowEnd(row: number, lastRow: boolean): void {
    const cols = this.term.cols;
    // Leere Zellen mit Farbe am Zeilenende: Hintergrund nachtragen, sonst fehlt der Farbblock.
    if (this.nullCells > 0 && !sameBg(this.style, this.background)) this.current += `\x1b[${this.nullCells}X`;
    let separator = '';
    if (!lastRow) {
      // Ab hier scrollt das Ziel; neue Zeilen bekommen die Hintergrundfarbe, die beim Scrollen gilt (BCE).
      if (row - this.start >= this.term.rows) this.background = this.style;
      const line = this.buffer.getLine(row);
      const next = this.buffer.getLine(row + 1);
      if (!next?.isWrapped || !line) {
        separator = '\r\n';
        this.lastCursorRow = row + 1;
        this.lastCursorCol = 0;
      } else {
        const lastChar = line.getCell(cols - 1) as (IBufferCell & XtermAttributes) | undefined;
        const secondLast = line.getCell(cols - 2) as (IBufferCell & XtermAttributes) | undefined;
        const nextFirst = next.getCell(0) as (IBufferCell & XtermAttributes) | undefined;
        const nextWide = (nextFirst?.getWidth() ?? 1) > 1;
        let valid = false;
        // Ein natürlicher Umbruch entsteht nur, wenn Zeichen bis in die letzte Spalte stehen.
        if (lastChar && nextFirst && (nextFirst.getChars() && nextWide ? this.nullCells <= 1 : this.nullCells <= 0)) {
          const nextBg = styleOf(nextFirst);
          if ((lastChar.getChars() || lastChar.getWidth() === 0) && sameBg(styleOf(lastChar), nextBg)) valid = true;
          if (
            nextWide &&
            secondLast &&
            (secondLast.getChars() || secondLast.getWidth() === 0) &&
            sameBg(styleOf(lastChar), nextBg) &&
            sameBg(styleOf(secondLast), nextBg)
          ) {
            valid = true;
          }
        }
        if (!valid) {
          // Den Umbruch erzwingen: Zeichen bis über das Zeilenende, dann das überzählige wieder löschen.
          separator = '-'.repeat(this.nullCells + 1) + '\x1b[1D\x1b[1X';
          if (this.nullCells > 0) {
            const filled = cols - this.nullCells;
            separator += `\x1b[A\x1b[${filled}C\x1b[${this.nullCells}X\x1b[${filled}D\x1b[B`;
          }
          this.lastContentRow = row + 1;
          this.lastContentCol = 0;
          this.lastCursorRow = row + 1;
          this.lastCursorCol = 0;
        }
      }
    }
    this.rowTexts.push(this.current);
    this.separators.push(separator);
    this.current = '';
    this.nullCells = 0;
  }

  private finish(): string {
    let rowEnd = this.rowTexts.length;
    // Ohne Scrollback endet der Inhalt nach der letzten Zeile mit Inhalt; mit Scrollback steht die letzte Zeile unten.
    if (this.buffer.length - this.start <= this.term.rows) {
      rowEnd = this.lastContentRow + 1 - this.start;
      this.lastCursorCol = this.lastContentCol;
      this.lastCursorRow = this.lastContentRow;
    }
    let content = '';
    for (let i = 0; i < rowEnd; i++) {
      content += this.rowTexts[i];
      if (i + 1 < rowEnd) content += this.separators[i];
    }
    // Ein offener Link endet mit dem Inhalt; der des Programms kommt am Ende des Bilds wieder.
    if (this.link) content += osc8(this.core, 0);
    // Der Cursor absolut (CUP) statt wie im Original relativ: Steht das Ziel nach dem letzten Zeichen hinter der letzten
    // Spalte, rechnet xterm.js eine relative Bewegung ab der letzten Spalte, und der Cursor landete eine Spalte daneben.
    // Die letzte Zeile des Inhalts steht im Ziel unten wie beim Terminal, also stimmt die Zeile im sichtbaren Bereich.
    const cursorRow = this.buffer.baseY + this.buffer.cursorY;
    const cursorCol = this.buffer.cursorX;
    if (cursorRow !== this.lastCursorRow || cursorCol !== this.lastCursorCol) {
      content += cup(this.buffer.cursorY, Math.min(cursorCol, this.term.cols - 1));
    }
    // Die aktuelle Farbe des Programms (ohne Link).
    const current = styleOf(this.core._inputHandler._curAttrData);
    if (!sameStyle(current, this.style)) content += sgr(current);
    return content;
  }
}

// ---------- Zeichensätze ----------

const CHARSET_FINALS = ['0', 'A', 'B', '4', 'C', '5', 'R', 'Q', 'K', 'Y', 'E', '6', 'Z', 'H', '7', '=', '`'];
/** Je Bauart von Terminal (Browser-Paket, headless): Tabelle eines Zeichensatzes → Endzeichen von `ESC ( x`. */
const charsetNames = new WeakMap<object, Map<object, string>>();

/**
 * Das Endzeichen, mit dem ein Programm diesen Zeichensatz gewählt hat. Die Tabellen hängen am Modul von xterm.js;
 * gelernt wird die Zuordnung an einem Hilfsterminal derselben Bauart.
 */
function charsetFinal(term: ImageTerminal, set: object): string | null {
  const Ctor = term.constructor as new (options: object) => { _core: XtermCore; dispose(): void };
  let names = charsetNames.get(Ctor);
  if (!names) {
    names = new Map();
    const helper = new Ctor({ cols: 10, rows: 2, allowProposedApi: true });
    for (const final of CHARSET_FINALS) {
      helper._core._inputHandler.selectCharset(`(${final}`);
      const table = helper._core._charsetService._charsets[0];
      if (table && !names.has(table)) names.set(table, final);
    }
    helper.dispose();
    charsetNames.set(Ctor, names);
  }
  return names.get(set) ?? null;
}

// ---------- Das Bild ----------

/** So viele Zeilen Scrollback nimmt ein Bild höchstens mit (wie der Spiegel hat). */
export const IMAGE_SCROLLBACK = 1000;

/**
 * Das Bild eines Terminals als Text: Wer es in ein frisches Terminal gleicher Grösse schreibt, hat danach denselben
 * Inhalt (Zellen samt Farben, Attributen und Links, Cursor, aktive Farbe), denselben aktiven Puffer, dieselben Modi und
 * dieselben Ergänzungen aus der Tabelle der Vorprüfung. Ohne den angefangenen Rest der Ausgabe (`TailTracker`), den der
 * Aufrufer anhängt.
 */
export function serializeTerminal(term: ImageTerminal, scrollback = IMAGE_SCROLLBACK): string {
  const core = coreOf(term);
  const { cols, rows } = term;
  const normal = term.buffer.normal;
  let data = new BufferWriter(term, core, normal, Math.max(0, normal.length - (scrollback + rows)), normal.length - 1).write();
  const active = term.buffer.active;
  if (active.type === 'alternate') {
    // `?1049h` merkt sich Cursor und Farbe als gespeicherten Cursor des normalen Puffers; das Programm kehrt nach dem
    // Vollbild dorthin zurück. Also vorher genau diese setzen, danach rechnet der Vollbild-Puffer ab der Grundfarbe.
    const saved = core._bufferService.buffers.normal;
    const savedRow = saved.savedY - saved.ybase;
    if (savedRow >= 0 && savedRow < rows) data += cup(savedRow, Math.min(saved.savedX, cols - 1));
    data += sgr(styleOf(saved.savedCurAttrData));
    data += '\x1b[?1049h\x1b[H\x1b[0m';
    data += new BufferWriter(term, core, term.buffer.alternate, 0, term.buffer.alternate.length - 1).write();
  }
  return data + activeExtras(term, core) + modes(term, core);
}

/** Scrollbereich, gespeicherter Cursor, Tabstopps und angefangener Umbruch des aktiven Puffers; danach Cursor und Farbe. */
function activeExtras(term: ImageTerminal, core: XtermCore): string {
  const { cols, rows } = term;
  const active = term.buffer.active;
  const buffer = core.buffer;
  const current = styleOf(core._inputHandler._curAttrData);
  let out = '';
  const regionSet = buffer.scrollTop !== 0 || buffer.scrollBottom !== rows - 1;
  if (regionSet) out += `\x1b[${buffer.scrollTop + 1};${buffer.scrollBottom + 1}r`;
  // Gespeicherter Cursor (ESC 7, CSI s): Lage und Farbe. Liegt er im Scrollback, lässt er sich nicht setzen.
  const savedRow = buffer.savedY - buffer.ybase;
  const savedStyle = styleOf(buffer.savedCurAttrData);
  const savedSet = buffer.savedX !== 0 || savedRow !== 0 || !sameStyle(savedStyle, DEFAULT_STYLE);
  if (savedSet && savedRow >= 0 && savedRow < rows) {
    out += `${cup(savedRow, Math.min(buffer.savedX, cols - 1))}${sgr(savedStyle)}\x1b7`;
  }
  const stops = Object.keys(buffer.tabs)
    .map(Number)
    .filter((t) => buffer.tabs[t] && t < cols)
    .sort((a, b) => a - b);
  const standardTabs = stops.length === Math.ceil(cols / 8) && stops.every((t) => t % 8 === 0);
  if (!standardTabs) out += `\x1b[3g${stops.map((t) => `${cup(0, t)}\x1bH`).join('')}`;
  if (regionSet || savedSet || !standardTabs) out += `${cup(active.cursorY, Math.min(active.cursorX, cols - 1))}${sgr(current)}`;
  // Angefangener Umbruch: Der Cursor steht hinter der letzten Spalte. Das letzte Zeichen an seinem Platz noch einmal.
  if (active.cursorX >= cols) {
    const line = active.getLine(active.baseY + active.cursorY);
    let x = cols - 1;
    let cell = line?.getCell(x) as (IBufferCell & XtermAttributes) | undefined;
    if (cell && cell.getWidth() === 0 && x > 0) cell = line?.getCell(--x) as (IBufferCell & XtermAttributes) | undefined;
    if (cell) {
      const link = linkOf(cell);
      out += cup(active.cursorY, x) + sgr(styleOf(cell));
      if (link) out += osc8(core, link);
      out += cell.getChars() || ' ';
      if (link) out += osc8(core, 0);
      out += sgr(current);
    }
  }
  return out;
}

/** Modi und Einstellungen; zuletzt, weil manche (Einfügemodus, Zeichensatz, Origin-Modus) das Schreiben ändern. */
function modes(term: ImageTerminal, core: XtermCore): string {
  const m = term.modes;
  let out = '';
  if (m.applicationCursorKeysMode) out += '\x1b[?1h';
  if (m.applicationKeypadMode) out += '\x1b[?66h';
  if (m.bracketedPasteMode) out += '\x1b[?2004h';
  if (m.insertMode) out += '\x1b[4h';
  if (m.reverseWraparoundMode) out += '\x1b[?45h';
  if (m.sendFocusMode) out += '\x1b[?1004h';
  if (m.wraparoundMode === false) out += '\x1b[?7l';
  const protocol = { x10: 9, vt200: 1000, drag: 1002, any: 1003 }[m.mouseTrackingMode as string];
  if (protocol) out += `\x1b[?${protocol}h`;
  // Ohne Kodierung meldete xterm.js Klicks über `onBinary`; THub hört nur auf `onData`.
  const encoding = { SGR: 1006, SGR_PIXELS: 1016 }[core.coreMouseService.activeEncoding];
  if (encoding) out += `\x1b[?${encoding}h`;
  if (core.coreService.isCursorHidden) out += '\x1b[?25l';
  const { cursorStyle, cursorBlink } = core.coreService.decPrivateModes;
  if (cursorStyle) out += `\x1b[${{ block: 1, underline: 3, bar: 5 }[cursorStyle] + (cursorBlink === false ? 1 : 0)} q`;
  if (term.options.cursorBlink === false) out += '\x1b[?12l';
  const charsets = core._charsetService;
  ['(', ')', '*', '+'].forEach((designator, g) => {
    const set = charsets._charsets[g];
    const final = set ? charsetFinal(term, set) : null;
    if (final) out += `\x1b${designator}${final}`;
  });
  if (charsets.glevel === 1) out += '\x0e';
  else if (charsets.glevel === 2) out += '\x1bn';
  else if (charsets.glevel === 3) out += '\x1bo';
  const title = core._inputHandler._windowTitle;
  if (title) out += `\x1b]2;${title}\x1b\\`;
  if (core.coreService.decPrivateModes.origin) {
    // `?6h` setzt den Cursor an den Anfang des Scrollbereichs; danach liegt er relativ zu ihm.
    const active = term.buffer.active;
    out += `\x1b[?6h${cup(active.cursorY - core.buffer.scrollTop, Math.min(active.cursorX, term.cols - 1))}`;
  }
  // Ein offener Link: Was das Programm als Nächstes schreibt, gehört noch dazu.
  const openLink = linkOf(core._inputHandler._curAttrData);
  if (openLink) out += osc8(core, openLink);
  // Zuletzt: Eine angefangene synchronisierte Ausgabe hält das Zeichnen an, bis das Programm sie beendet.
  if (m.synchronizedOutputMode) out += '\x1b[?2026h';
  return out;
}
