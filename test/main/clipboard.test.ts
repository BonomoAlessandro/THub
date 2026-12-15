import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CLIPBOARD_POLL_MS,
  CLOUD_FORMAT,
  createClipboard,
  loadClipboardWindows,
  MemoryClipboard,
  WatchedClipboard,
  type ClipboardText,
  type ClipboardWindows,
} from '../../src/main/clipboard';
import { FakeClock } from '../support/fakes';

// Port Zwischenablage (Ticket 68) mit nachgemachtem Windows: Änderungsnummer, Formate und Text kommen aus einer
// Zwischenablage im Speicher, die jeden Aufruf zählt. Nie die echte Zwischenablage, auch nicht ihre Änderungsnummer: Von
// den echten Aufrufen in user32 prüft ein Test nur, dass koffi sie binden kann, ohne einen davon aufzurufen.

/** Windows und Text im Speicher; zählt, wie oft der Port fragt und liest. */
class FakeWindows implements ClipboardWindows, ClipboardText {
  text = '';
  formats = new Map<string, number | null>();
  sequence = 7;
  calls = { sequence: 0, format: 0, read: 0, write: 0 };
  /** So oft meldet `dwordFormat` noch, die Zwischenablage sei belegt. */
  busy = 0;
  /** Beim nächsten Lesen legt ein anderes Programm schon wieder etwas ab. */
  changeWhileReading: string | null = null;
  /** Lesen und Schreiben warten, bis der Test sie freigibt (`release`). */
  hold = false;
  readonly held: (() => void)[] = [];

  /** Gibt das älteste wartende Lesen oder Schreiben frei. */
  release(): void {
    this.held.shift()?.();
  }

  put(text: string, formats: Record<string, number | null> = {}): void {
    this.text = text;
    this.formats = new Map(Object.entries(formats));
    this.sequence++;
  }

  sequenceNumber(): number {
    this.calls.sequence++;
    return this.sequence;
  }

  hasFormat(name: string): boolean {
    this.calls.format++;
    return this.formats.has(name);
  }

  dwordFormat(name: string): number | null | 'busy' {
    this.calls.format++;
    if (this.busy > 0) {
      this.busy--;
      return 'busy';
    }
    return this.formats.get(name) ?? null;
  }

  readText(): Promise<string> {
    this.calls.read++;
    if (this.hold) return new Promise((resolve) => this.held.push(() => resolve(this.text)));
    const text = this.text;
    if (this.changeWhileReading !== null) {
      this.put(this.changeWhileReading);
      this.changeWhileReading = null;
    }
    return Promise.resolve(text);
  }

  writeText(text: string): Promise<void> {
    this.calls.write++;
    if (this.hold) {
      return new Promise((resolve) =>
        this.held.push(() => {
          this.put(text);
          resolve();
        }),
      );
    }
    this.put(text);
    return Promise.resolve();
  }
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

function setup(options: { load?: () => Promise<ClipboardWindows> } = {}) {
  const clock = new FakeClock();
  const windows = new FakeWindows();
  const load = vi.fn(options.load ?? (() => Promise.resolve(windows as ClipboardWindows)));
  const errors: string[] = [];
  const port = new WatchedClipboard(windows, load, clock, (message) => errors.push(message));
  const seen: string[] = [];
  const tick = async (times = 1) => {
    for (let i = 0; i < times; i++) {
      clock.advance(CLIPBOARD_POLL_MS);
      await flush();
    }
  };
  const watch = async () => {
    const stop = port.watch((text) => seen.push(text));
    await flush();
    return stop;
  };
  return { clock, windows, load, port, seen, tick, watch, errors };
}

describe('Port Zwischenablage mit nachgemachtem Windows', () => {
  it('ohne Beobachter fragt er nichts ab und lädt koffi nicht; Lesen und Schreiben gehen trotzdem', async () => {
    const { clock, windows, load, port } = setup();
    windows.put('Text');
    expect(await port.readText()).toBe('Text');
    await port.writeText('neu');
    clock.advance(60_000);
    await flush();
    expect(load).not.toHaveBeenCalled();
    expect(windows.calls.sequence).toBe(0);
    expect(windows.calls.format).toBe(0);
    expect(windows.text).toBe('neu');
  });

  it('meldet neuen Text an der Änderungsnummer, alle 300 ms, und liest nur nach einer Änderung', async () => {
    const { windows, seen, tick, watch } = setup();
    windows.put('von vorher');
    await watch();
    await tick(5);
    expect(seen).toEqual([]);
    expect(windows.calls.read).toBe(0);
    expect(windows.calls.sequence).toBe(6);

    windows.put('kopiert');
    expect(seen).toEqual([]);
    await tick();
    expect(seen).toEqual(['kopiert']);
    expect(windows.calls.read).toBe(1);
    await tick(3);
    expect(windows.calls.read).toBe(1);

    // Zwei Änderungen zwischen zwei Abfragen: Der letzte Text gilt.
    windows.put('eins');
    windows.put('zwei');
    await tick();
    expect(seen).toEqual(['kopiert', 'zwei']);
  });

  it('meldet nichts Vertrauliches: jede Markierung, auch mit „CanUploadToCloudClipboard“ gleich 0', async () => {
    const { windows, seen, tick, watch } = setup();
    await watch();
    const marks: Record<string, number | null>[] = [
      { ExcludeClipboardContentFromMonitorProcessing: null },
      { 'Clipboard Viewer Ignore': null },
      { [CLOUD_FORMAT]: 0 },
      { ExcludeClipboardContentFromMonitorProcessing: null, [CLOUD_FORMAT]: 1 },
    ];
    for (const formats of marks) {
      windows.put('Passwort', formats);
      await tick();
    }
    expect(seen).toEqual([]);
    // Den Inhalt eines markierten liest er gar nicht erst.
    expect(windows.calls.read).toBe(0);
    windows.put('erlaubt', { [CLOUD_FORMAT]: 1 });
    await tick();
    expect(seen).toEqual(['erlaubt']);
  });

  it('kein Text (Bild) und leerer Text ergeben keine Meldung', async () => {
    const { windows, seen, tick, watch } = setup();
    await watch();
    windows.put('', { PNG: null });
    await tick();
    expect(seen).toEqual([]);
  });

  it('was er selbst schreibt, meldet er nie, auch nicht, wenn es ein anderes Programm gleich noch einmal ablegt', async () => {
    const { windows, port, seen, tick, watch } = setup();
    await watch();
    await port.writeText('eingefügt');
    await tick(2);
    // Ein Verlauf der Zwischenablage legt denselben Text noch einmal ab.
    windows.put('eingefügt');
    await tick();
    expect(seen).toEqual([]);
    windows.put('anderes');
    await tick();
    windows.put('eingefügt');
    await tick();
    expect(seen).toEqual(['anderes', 'eingefügt']);
  });

  it('belegte Zwischenablage und eine Änderung während des Lesens: beim nächsten Mal, mit dem neuen Inhalt', async () => {
    const { windows, seen, tick, watch } = setup();
    await watch();
    windows.busy = 1;
    windows.put('wartet');
    await tick();
    expect(seen).toEqual([]);
    await tick();
    expect(seen).toEqual(['wartet']);

    windows.put('alt');
    windows.changeWhileReading = 'neuer';
    await tick();
    expect(seen).toEqual(['wartet']);
    await tick();
    expect(seen).toEqual(['wartet', 'neuer']);
  });

  it('nach dem letzten Beobachter fragt er nichts mehr ab; ein neuer bekommt nur, was danach kommt', async () => {
    const { windows, seen, tick, watch, port } = setup();
    const stop = await watch();
    stop();
    const calls = windows.calls.sequence;
    windows.put('dazwischen');
    await tick(10);
    expect(windows.calls.sequence).toBe(calls);

    await watch();
    await tick();
    expect(seen).toEqual([]);
    windows.put('danach');
    // Ein zweiter Beobachter bekommt nicht, was vor ihm kam.
    const second: string[] = [];
    port.watch((text) => second.push(text));
    await tick();
    expect(seen).toEqual(['danach']);
    expect(second).toEqual([]);
    windows.put('für beide');
    await tick();
    expect(second).toEqual(['für beide']);
  });

  // Nacharbeit nach dem Review.
  it('zwei eigene Schreibvorgänge kurz nacheinander: beide gelten als eigen', async () => {
    const { windows, port, seen, tick, watch } = setup();
    await watch();
    windows.hold = true;
    const first = port.writeText('eins');
    const second = port.writeText('zwei');
    await flush();
    // Das zweite beginnt erst nach dem ersten.
    expect(windows.held).toHaveLength(1);
    windows.release();
    await first;
    await tick();
    await flush();
    windows.release();
    await second;
    await tick(2);
    expect(seen).toEqual([]);
  });

  it('nach einer fremden Änderung (auch vertraulich oder leer) kommt derselbe Text wieder an, wenn ihn jemand kopiert', async () => {
    const { windows, port, seen, tick, watch } = setup();
    await watch();
    await port.writeText('eingefügt');
    await tick();
    windows.put('Passwort', { [CLOUD_FORMAT]: 0 });
    await tick();
    windows.put('eingefügt');
    await tick();
    await port.writeText('noch einmal');
    await tick();
    windows.put('');
    await tick();
    windows.put('noch einmal');
    await tick();
    expect(seen).toEqual(['eingefügt', 'noch einmal']);
  });

  it('ein Beobachter, der während einer laufenden Abfrage dazukommt, bekommt nicht, was vor ihm da war', async () => {
    const { windows, port, seen, clock, watch, tick } = setup();
    await watch();
    windows.put('eins');
    windows.hold = true;
    clock.advance(CLIPBOARD_POLL_MS);
    await flush();
    // Während die Abfrage liest, kommt Neues, und erst dann der zweite Beobachter.
    windows.put('vor dem zweiten');
    const second: string[] = [];
    port.watch((text) => second.push(text));
    windows.hold = false;
    windows.release();
    await flush();
    await tick();
    expect(seen).toEqual(['vor dem zweiten']);
    expect(second).toEqual([]);
    windows.put('für beide');
    clock.advance(CLIPBOARD_POLL_MS);
    await flush();
    expect(second).toEqual(['für beide']);
  });

  it('lässt sich koffi nicht laden, meldet er nichts und schreibt es in die Ausgabe', async () => {
    const { windows, seen, tick, watch, errors, port } = setup({ load: () => Promise.reject(new Error('fehlt')) });
    await watch();
    windows.put('Text');
    await tick(3);
    expect(seen).toEqual([]);
    expect(errors).toEqual([expect.stringContaining('koffi')]);
    expect(await port.readText()).toBe('Text');
  });
});

describe('Testmodus: Zwischenablage im Speicher', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
  });

  /** Ein Text-Port, der laut scheitert: Der Testmodus darf die echte Zwischenablage (Electron) nie anfassen. */
  const never: ClipboardText = {
    readText: () => {
      throw new Error('echte Zwischenablage gelesen');
    },
    writeText: () => {
      throw new Error('echte Zwischenablage geschrieben');
    },
  };

  it('liest und schreibt im Speicher, nie die echte', async () => {
    const port = createClipboard({ testMode: true, text: never, clock: new FakeClock() });
    expect(await port.readText()).toBe('');
    await port.writeText('Pfad');
    expect(await port.readText()).toBe('Pfad');
  });

  it('was ein anderes Programm ablegt, kommt aus THUB_TEST_CLIPBOARD, mit denselben Meldungen und einstellbarer Markierung', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thub-clipboard-'));
    dirs.push(dir);
    const file = path.join(dir, 'zwischenablage.json');
    const clock = new FakeClock();
    const lines: string[] = [];
    const log = vi.spyOn(console, 'log').mockImplementation((line: string) => void lines.push(line));
    try {
      fs.writeFileSync(file, JSON.stringify({ text: 'von vorher' }));
      const port = createClipboard({ testMode: true, text: never, clock, testFile: file });
      const seen: string[] = [];
      port.watch((text) => seen.push(text));
      await flush();
      const tick = async () => {
        clock.advance(CLIPBOARD_POLL_MS);
        await flush();
      };
      await tick();
      expect(seen).toEqual([]);
      fs.writeFileSync(file, JSON.stringify({ text: '/copy aus Claude' }));
      await tick();
      fs.writeFileSync(file, JSON.stringify({ text: 'geheim', formats: { [CLOUD_FORMAT]: 0 } }));
      await tick();
      fs.writeFileSync(file, JSON.stringify({ text: 'geheim', formats: { 'Clipboard Viewer Ignore': null } }));
      await tick();
      fs.writeFileSync(file, 'kein JSON');
      await tick();
      expect(seen).toEqual(['/copy aus Claude']);
      expect(await port.readText()).toBe('geheim');
      expect(lines).toEqual(
        expect.arrayContaining([
          'Testmodus: Ein anderes Programm legt 16 Zeichen in die Zwischenablage.',
          'Testmodus: Ein anderes Programm legt 6 Zeichen in die Zwischenablage (CanUploadToCloudClipboard=0).',
          'Testmodus: THUB_TEST_CLIPBOARD ist kein gültiges JSON mit "text"; übergangen.',
        ]),
      );
    } finally {
      log.mockRestore();
    }
  });

  it('MemoryClipboard zählt jede Änderung', async () => {
    const memory = new MemoryClipboard();
    const before = memory.sequenceNumber();
    await memory.writeText('a');
    memory.put('b', { [CLOUD_FORMAT]: 0 });
    expect(memory.sequenceNumber()).toBe(before + 2);
    expect(memory.hasFormat(CLOUD_FORMAT)).toBe(true);
    expect(memory.dwordFormat(CLOUD_FORMAT)).toBe(0);
  });
});

describe.runIf(process.platform === 'win32')('echte Aufrufe in user32', () => {
  it('koffi bindet sie, ohne dass einer aufgerufen wird', async () => {
    const windows = await loadClipboardWindows();
    expect(typeof windows.sequenceNumber).toBe('function');
    expect(typeof windows.hasFormat).toBe('function');
    expect(typeof windows.dwordFormat).toBe('function');
  });
});
