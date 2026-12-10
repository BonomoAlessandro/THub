import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { missingInternals, serializeTerminal } from '../../src/shared/terminalSerializer';
import { incompleteTail, TailTracker } from '../../src/shared/terminalTail';
import { makeTerminal, resizeInOrder, stateDiff, terminalState, writeAsync, type AnyTerminal } from '../support/terminalState';

// Das Bild eines Terminals (Ticket 66): eigener Serialisierer und angefangener Rest. Verglichen wird der Inhalt zweier
// xterm.js (Zellen samt Farben und Attributen, Cursor, Modi, aktiver Puffer, Scrollback, interne Ergänzungen), nicht die
// Zeichenkette: Ein Terminal bekommt alles am Stück, ein zweites baut sich aus dem Bild auf und bekommt danach den Rest.

const ESC = '\x1b';
const ST = `${ESC}\\`;
const COLS = 40;
const ROWS = 10;

type Kind = 'headless' | 'browser';

/** Ein Bild aus `term` mitsamt angefangenem Rest von `written`. */
function imageOf(term: AnyTerminal, written: string): string {
  return serializeTerminal(term) + incompleteTail(written);
}

/**
 * Bezug: `before + after` am Stück. Spiegel: `before`, dann ein Bild; ein drittes Terminal baut sich daraus auf und
 * bekommt `after`. Liefert die Unterschiede zum Bezug.
 */
async function roundTrip(before: string, after: string, kind: Kind = 'headless', size = { cols: COLS, rows: ROWS }): Promise<string[]> {
  const reference = makeTerminal(kind, size.cols, size.rows);
  await writeAsync(reference, before + after);
  const mirror = makeTerminal(kind, size.cols, size.rows);
  await writeAsync(mirror, before);
  const guest = makeTerminal(kind, size.cols, size.rows);
  await writeAsync(guest, imageOf(mirror, before));
  await writeAsync(guest, after);
  const diff = stateDiff(terminalState(reference), terminalState(guest));
  for (const t of [reference, mirror, guest]) t.dispose();
  return diff;
}

/** Je Eigenschaft der Tabelle der Vorprüfung ein Fall: Zustand setzen, Bild, ein Rest, der den Zustand sichtbar macht. */
const PROPERTIES: [string, string, string][] = [
  ['Zellen, Farben, Attribute', `${ESC}[1;31mrot fett${ESC}[0m ${ESC}[3;4;38;5;208mkursiv${ESC}[0m ${ESC}[48;2;10;20;30;7mRGB invers${ESC}[0m`, ' weiter'],
  ['weitere Attribute', `${ESC}[2mgedämpft${ESC}[0m ${ESC}[5mblinkt${ESC}[0m ${ESC}[8munsichtbar${ESC}[0m ${ESC}[9mdurch${ESC}[0m ${ESC}[53mOverline${ESC}[0m`, '!'],
  ['16 und 256 Farben', `${ESC}[33mgelb ${ESC}[93mhell ${ESC}[38;5;3mpalette ${ESC}[48;5;100mhinten${ESC}[0m`, '.'],
  ['breite Zeichen und Emoji', 'ä日本語 🎉 ✅ 👍🏽 é', ' weiter'],
  ['aktuelle Farbe (SGR offen)', `${ESC}[32mgrün`, ' noch grün'],
  ['Scrollback', Array.from({ length: 40 }, (_, i) => `Zeile ${i}`).join('\r\n'), '\r\nneu'],
  ['mehr als 1000 Zeilen Scrollback', Array.from({ length: 1300 }, (_, i) => `${ESC}[3${i % 8}mZeile ${i}${ESC}[0m`).join('\r\n'), '\r\nneu'],
  ['umbrochene Zeile', 'x'.repeat(COLS + 10), ' weiter'],
  ['Hintergrund bis zum Zeilenende', `${ESC}[44m${ESC}[K blau${ESC}[0m\r\nnormal`, '\r\nX'],
  ['Vollbild-Puffer aktiv', `normal\r\n${ESC}[?1049h${ESC}[HVollbild${ESC}[5;5Hmitte`, 'X'],
  ['Rückkehr aus Vollbild (Cursor von ?1049)', `a\r\nbc${ESC}[?1049h${ESC}[HVollbild`, `${ESC}[?1049lX`],
  ['Farbe nach dem Ende eines Vollbildprogramms', `a\r\n${ESC}[?1049h${ESC}[H${ESC}[35mVoll`, `${ESC}[?1049lnach`],
  ['gespeicherte Farbe beim Wechsel ins Vollbild', `${ESC}[36ma\r\n${ESC}[?1049h${ESC}[H${ESC}[0mVoll${ESC}[31m`, `${ESC}[?1049lnach`],
  ['Vollbild-Puffer, Grundfarbe vor offener Farbe', `a\r\n${ESC}[?1049h${ESC}[Hplain${ESC}[35m`, 'x'],
  ['versteckter Cursor ?25l', `${ESC}[?25ltext`, 'mehr'],
  ['Cursorform DECSCUSR', `${ESC}[5 qtext`, 'mehr'],
  ['Cursorform DECSCUSR ohne Blinken', `${ESC}[4 qtext`, 'mehr'],
  ['Cursor blinkt nicht ?12l', `${ESC}[?12ltext`, 'mehr'],
  ['Scrollbereich DECSTBM', `${Array.from({ length: ROWS }, (_, i) => `L${i}`).join('\r\n')}${ESC}[3;8r${ESC}[8;1H`, '\n\n\nX'],
  ['gespeicherter Cursor ESC 7', `${ESC}[3;7H${ESC}[33m${ESC}7${ESC}[0m${ESC}[1;1Htext`, `${ESC}8gelb?`],
  ['gespeicherter Cursor CSI s', `${ESC}[4;9H${ESC}[s${ESC}[1;1Htext`, `${ESC}[uX`],
  ['offener OSC-8-Link', `vor ${ESC}]8;;https://example.com/a${ST}Link`, `text${ESC}]8;;${ST} nach`],
  ['offener OSC-8-Link mit echtem Unterstreichen', `${ESC}[4mvor ${ESC}]8;id=k;https://example.com/u${ST}Link`, `text${ESC}]8;;${ST} nach`],
  ['OSC-8-Links in Zellen', `vor ${ESC}]8;;https://example.com/b${ST}Link${ESC}]8;;${ST} nach ${ESC}]8;id=z;https://example.com/c${ST}zwei${ESC}]8;;${ST}`, ' weiter'],
  ['OSC-8-Link über einen Umbruch', `${'.'.repeat(COLS - 3)}${ESC}]8;;https://example.com/lang${ST}langer Link${ESC}]8;;${ST}`, ' weiter'],
  ['Unterstreichung Art und Farbe', `${ESC}[4:3m${ESC}[58:2::255:0:0mgewellt${ESC}[0m ${ESC}[4:2;58:5:9mdoppelt${ESC}[0m ${ESC}[21mauch${ESC}[0m`, ' weiter'],
  ['Unterstreichungsfarbe ohne Unterstreichen', `${ESC}[58:5:200mfarbe${ESC}[4mjetzt`, ' weiter'],
  ['Mausprotokoll ?1003', `${ESC}[?1003h`, 'x'],
  ['Mausprotokoll ?9 und ?1002', `${ESC}[?9h${ESC}[?1002h`, 'x'],
  ['Mauskodierung ?1006', `${ESC}[?1000h${ESC}[?1006h`, 'x'],
  ['Mauskodierung ?1016', `${ESC}[?1000h${ESC}[?1016h`, 'x'],
  ['Bracketed Paste ?2004', `${ESC}[?2004h`, 'x'],
  ['Fokusmeldungen ?1004', `${ESC}[?1004h`, 'x'],
  ['synchronisierte Ausgabe ?2026', `${ESC}[?2026hteil`, 'x'],
  ['Anwendungs-Cursortasten ?1', `${ESC}[?1h`, 'x'],
  ['Anwendungs-Ziffernblock ESC =', `${ESC}=`, 'x'],
  ['Einfügemodus IRM 4h', `abc${ESC}[1G${ESC}[4h`, 'X'],
  ['Rückwärts-Umbruch ?45', `${ESC}[?45h`, 'x'],
  ['Zeilenumbruch aus ?7l', `${ESC}[?7l`, 'y'.repeat(COLS + 5)],
  ['Origin-Modus ?6h', `${ESC}[3;8r${ESC}[?6h${ESC}[2;2H`, 'X'],
  ['Zeichensatz G0 ESC ( 0', `${ESC}(0lqk`, 'lqk'],
  ['Zeichensatz G1 mit SO', `${ESC})0\x0elqk`, 'lqk'],
  ['Zeichensatz zurück (ESC ( B, SI)', `${ESC}(0lq${ESC}(B\x0f`, 'lq'],
  ['Tabstopps HTS/TBC', `${ESC}[3g${ESC}[1;6H${ESC}H${ESC}[1;1H`, '\tX'],
  ['Fenstertitel OSC 2', `${ESC}]2;Titel${ST}text`, 'x'],
  ['angefangener Umbruch (letzte Spalte)', 'z'.repeat(COLS), 'Y'],
  ['angefangener Umbruch, Inhalt darunter', `oben\r\nmitte\r\nunten${ESC}[2;1H${'z'.repeat(COLS)}`, 'Y'],
  ['angefangener Umbruch mit breitem Zeichen', `${'z'.repeat(COLS - 2)}日`, 'Y'],
  ['Tastatur kitty CSI >1u', `${ESC}[>1u`, 'x'],
  ['win32-input-mode ?9001h', `${ESC}[?9001h`, 'x'],
  ['Kombinationszeichen geteilt', 'e', '́x'],
  ['Bild mitten in CSI', `abc${ESC}[3`, '1mrot'],
  ['Bild mitten in CSI mit C0 darin', `a${ESC}[1\n`, '2mX'],
  ['Bild mitten in OSC 8', `${ESC}]8;;https://exa`, `mple.com${ST}Link${ESC}]8;;${ST}`],
  ['Bild mitten in OSC (ESC des ST)', `${ESC}]2;Titel${ESC}`, '\\x'],
  ['Bild mitten in DCS (DECRQSS)', `x${ESC}P$q`, `m${ST}y`],
  ['Bild mitten in ESC ( 0', `${ESC}(`, '0lqk'],
  ['Bild mitten in UTF-16 (Surrogat)', 'a\ud83c', '\udf89b'],
];

describe('Bild eines Terminals: jede Eigenschaft der Tabelle', () => {
  for (const kind of ['headless', 'browser'] as const) {
    describe(kind === 'headless' ? '@xterm/headless (Spiegel)' : 'Browser-Paket (Oberfläche, Gast)', () => {
      for (const [name, before, after] of PROPERTIES) {
        it(name, async () => {
          expect(await roundTrip(before, after, kind)).toEqual([]);
        });
      }
    });
  }

  it('Vollbild-Puffer nach dem Verkleinern: keine Striche, gleiche Zeilen', async () => {
    const lines = Array.from({ length: 20 }, (_, i) => `${String(i).padStart(2, '0')} ${'abcdefghij'.repeat(8)}`);
    const before = `${ESC}[?1049h${ESC}[H${lines.join('\r\n')}`;
    const reference = makeTerminal('headless', 100, 20);
    const mirror = makeTerminal('headless', 100, 20);
    await writeAsync(reference, before);
    await writeAsync(mirror, before);
    await resizeInOrder(reference, 60, 20);
    await resizeInOrder(mirror, 60, 20);
    const image = imageOf(mirror, before);
    expect(image).not.toContain('-\x1b[1D\x1b[1X');
    const guest = makeTerminal('headless', 60, 20);
    await writeAsync(guest, image);
    await writeAsync(reference, 'X');
    await writeAsync(guest, 'X');
    expect(stateDiff(terminalState(reference), terminalState(guest))).toEqual([]);
  });

  it('OSC-8-Links bleiben Links, ohne zu unterstreichen', async () => {
    const term = makeTerminal('headless', COLS, ROWS);
    await writeAsync(term, `vor ${ESC}]8;;https://example.com/b${ST}Link${ESC}]8;;${ST} nach`);
    const image = serializeTerminal(term);
    expect(image).toContain(`${ESC}]8;;https://example.com/b${ST}Link`);
    expect(image).not.toMatch(/\x1b\[[0-9;:]*\b4\b/);
  });
});

describe('angefangener Rest', () => {
  // Die festen Fälle der Vorprüfung (spikes/fernsteuerung/bild/bild.mjs, TAIL_CASES).
  const CASES: [string, string][] = [
    ['abc', ''],
    ['abc\x1b', '\x1b'],
    ['abc\x1b[', '\x1b['],
    ['abc\x1b[12;3', '\x1b[12;3'],
    ['abc\x1b[?25', '\x1b[?25'],
    ['abc\x1b[1 ', '\x1b[1 '],
    ['abc\x1b[1\n2', '\x1b[12'],
    ['abc\x1b[31mX', ''],
    ['x\x1b]0;Titel', '\x1b]0;Titel'],
    ['x\x1b]0;Titel\x1b', '\x1b'],
    ['x\x1b]0;Titel\x07', ''],
    ['x\x1b]8;;https://a.b/c', '\x1b]8;;https://a.b/c'],
    ['x\x1bP$q', '\x1bP$q'],
    ['x\x1bP$qm', '\x1bP$qm'],
    ['x\x1bP$qm\x1b\\', ''],
    ['x\x1b(', '\x1b('],
    ['x\x1b(0', ''],
    ['x\x1b_apc daten', '\x1b_apc daten'],
    ['x\x9b31', '\x9b31'],
    ['x\x1b[31\x18', ''],
    ['a\ud83c', '\ud83c'],
    ['a🎉', ''],
    ['a\x1b[3\ud83c', '\x1b[3\ud83c'],
    ['ä日本', ''],
  ];

  for (const [input, tail] of CASES) {
    it(`${JSON.stringify(input)} → ${JSON.stringify(tail)}`, () => {
      expect(incompleteTail(input)).toBe(tail);
      // Stück für Stück gefüttert, mit jeder Grenze, ergibt sich derselbe Rest.
      for (let cut = 0; cut <= input.length; cut++) {
        const tracker = new TailTracker();
        tracker.feed(input.slice(0, cut));
        tracker.feed(input.slice(cut));
        expect(tracker.tail()).toBe(tail);
      }
    });
  }
});

/** Die Aufnahmen aus spikes/fernsteuerung/samples: Stücke von Claude mit und ohne Vollbild, 200×50. */
function recording(name: string): { cols: number; rows: number; chunks: string[] } {
  const raw = gunzipSync(readFileSync(new URL(`../../spikes/fernsteuerung/samples/${name}.jsonl.gz`, import.meta.url))).toString('utf8');
  const lines = raw.split('\n').filter(Boolean).map((l) => JSON.parse(l) as { kopf?: boolean; cols?: number; rows?: number; d?: string; n?: number });
  const head = lines[0];
  return { cols: head.cols ?? 200, rows: head.rows ?? 50, chunks: lines.filter((l) => typeof l.n === 'number' && typeof l.d === 'string').map((l) => l.d as string) };
}

const SAMPLES = ['claude-zeichnet-vollbild', 'claude-zeichnet-normal', 'claude-bedienen-vollbild', 'claude-bedienen-normal'];

describe('Aufnahmen aus der Vorprüfung', () => {
  for (const name of SAMPLES) {
    it(`${name}: Bilder an Stückgrenzen, mitten im Text und mitten in Sequenzen, danach der Rest`, async () => {
      const { cols, rows, chunks } = recording(name);
      const text = chunks.join('');
      const reference = makeTerminal('headless', cols, rows);
      await writeAsync(reference, text);
      const referenceState = terminalState(reference);
      // Schnitte: gleichmässig verteilt, dazu gezielt mitten in CSI und OSC und zwischen zwei UTF-16-Teilen.
      const cuts = new Set<number>();
      for (let i = 1; i < 12; i++) cuts.add(Math.floor((text.length * i) / 12));
      const inCsi = text.indexOf('\x1b[', text.length / 3);
      if (inCsi > 0) cuts.add(inCsi + 3);
      const inOsc = text.indexOf('\x1b]', text.length / 4);
      if (inOsc > 0) cuts.add(inOsc + 4);
      const surrogate = text.search(/[\ud800-\udbff]/);
      if (surrogate > 0) cuts.add(surrogate + 1);
      const mirror = makeTerminal('headless', cols, rows);
      const tracker = new TailTracker();
      let done = 0;
      for (const cut of [...cuts].sort((a, b) => a - b)) {
        const piece = text.slice(done, cut);
        await writeAsync(mirror, piece);
        tracker.feed(piece);
        done = cut;
        // Der Rest stimmt mit dem Zustand des Parsers von xterm.js überein.
        const ground = mirror._core._inputHandler._parser.currentState === 0 && !mirror._core._inputHandler._stringDecoder._interim;
        expect(tracker.tail() === '', `Schnitt bei ${cut}`).toBe(ground);
        const guest = makeTerminal('browser', cols, rows);
        const guestData: string[] = [];
        guest.onData((d: string) => guestData.push(d));
        await writeAsync(guest, serializeTerminal(mirror) + tracker.tail());
        await writeAsync(guest, text.slice(cut));
        expect(stateDiff(referenceState, terminalState(guest)), `Schnitt bei ${cut}`).toEqual([]);
        guest.dispose();
      }
      mirror.dispose();
      reference.dispose();
    }, 60_000);
  }
});

describe('interne Felder von xterm.js', () => {
  it('der Serialisierer findet jedes interne Feld, das er liest, in beiden Paketen', async () => {
    for (const kind of ['headless', 'browser'] as const) {
      const term = makeTerminal(kind, COLS, ROWS);
      await writeAsync(term, `a${ESC}]8;;https://example.com${ST}b${ESC}[4:3;58:5:9mc`);
      expect(missingInternals(term), kind).toEqual([]);
      term.dispose();
    }
  });

  it('@xterm/xterm und @xterm/headless stehen auf genau derselben Version', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
    const xterm = JSON.parse(readFileSync(new URL('../../node_modules/@xterm/xterm/package.json', import.meta.url), 'utf8'));
    const headless = JSON.parse(readFileSync(new URL('../../node_modules/@xterm/headless/package.json', import.meta.url), 'utf8'));
    // Ein Update ändert womöglich interne Felder: Dann erst diesen Test und den darüber neu prüfen.
    expect(pkg.dependencies['@xterm/xterm']).toBe('6.0.0');
    expect(pkg.dependencies['@xterm/headless']).toBe('6.0.0');
    expect(xterm.version).toBe('6.0.0');
    expect(headless.version).toBe('6.0.0');
  });
});
