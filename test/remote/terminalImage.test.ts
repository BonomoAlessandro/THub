import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { missingInternals, serializeTerminal } from '../../src/shared/terminalSerializer';
import { incompleteTail, TailTracker } from '../../src/shared/terminalTail';
import { CASE_COLS as COLS, CASE_ROWS as ROWS, ESC, PROPERTIES, recording, SAMPLES, ST } from '../support/terminalCases';
import { makeTerminal, resizeInOrder, stateDiff, terminalState, writeAsync, type AnyTerminal } from '../support/terminalState';

// Das Bild eines Terminals (Ticket 66): eigener Serialisierer und angefangener Rest. Verglichen wird der Inhalt zweier
// xterm.js (Zellen samt Farben und Attributen, Cursor, Modi, aktiver Puffer, Scrollback, interne Ergänzungen), nicht die
// Zeichenkette: Ein Terminal bekommt alles am Stück, ein zweites baut sich aus dem Bild auf und bekommt danach den Rest.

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
