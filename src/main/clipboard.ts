// Port Zwischenablage (Ticket 68, Spezifikation „Zwischenablage“): Text lesen und schreiben und, solange jemand beobachtet,
// neuen Text melden. Lädt nie Electron; der Text kommt über eine schmale Schnittstelle herein (im Betrieb `clipboard` von
// Electron), die Änderungsnummer und die Formate über koffi aus user32, erst beim ersten Beobachten.
//
// - Änderungen erkennt der Port an der Änderungsnummer von Windows (`GetClipboardSequenceNumber`), alle 300 ms und nur,
//   solange jemand beobachtet. Den Inhalt liest er nur nach einer Änderung.
// - Gemeldet wird nur, was sich nach dem Beginn des Beobachtens ändert; der Inhalt von vorher nie.
// - Vertrauliches meldet er nie: Inhalt mit dem Format `ExcludeClipboardContentFromMonitorProcessing` oder
//   `Clipboard Viewer Ignore` oder mit `CanUploadToCloudClipboard` gleich 0, wie ihn Passwortmanager markieren.
// - Was er selbst geschrieben hat, meldet er nicht (an der Änderungsnummer danach erkannt, und solange nichts anderes kam,
//   auch am Text, falls ein anderes Programm denselben Inhalt noch einmal ablegt).
// - Leerer und nicht als Text vorhandener Inhalt (etwa ein Bild) ergibt keine Meldung.
// - Im Testmodus eine eigene Zwischenablage im Speicher mit denselben Meldungen, nie die echte des Nutzers. Was ein anderes
//   Programm dort ablegt, samt Markierung, kommt aus einer Datei (`THUB_TEST_CLIPBOARD`).

import * as fs from 'node:fs';
import type { CancelTimer, Clock } from './workspace/ports';

/** So oft fragt der Port die Änderungsnummer ab, solange jemand beobachtet. */
export const CLIPBOARD_POLL_MS = 300;

/** Formate, mit denen ein Programm Inhalt als nicht zu überwachen markiert. */
export const EXCLUDE_FORMATS = ['ExcludeClipboardContentFromMonitorProcessing', 'Clipboard Viewer Ignore'] as const;
/** Format mit einem DWORD: 0 heisst „nicht übertragen“. */
export const CLOUD_FORMAT = 'CanUploadToCloudClipboard';

/** Die Zwischenablage als Text (im Betrieb `clipboard` von Electron, seit Electron 45 asynchron). */
export interface ClipboardText {
  readText(): Promise<string>;
  writeText(text: string): Promise<void>;
}

/** Was der Port von Windows über den Inhalt erfährt, ohne ihn zu lesen (user32 über koffi). */
export interface ClipboardWindows {
  /** `GetClipboardSequenceNumber`: ändert sich mit jedem neuen Inhalt. */
  sequenceNumber(): number;
  /** Ob der Inhalt ein Format dieses Namens hat (`RegisterClipboardFormatW`, `IsClipboardFormatAvailable`). */
  hasFormat(name: string): boolean;
  /**
   * Der Wert eines Formats als DWORD; `null`, wenn es fehlt, `busy`, wenn sich die Zwischenablage gerade nicht öffnen
   * lässt (ein anderes Programm hält sie).
   */
  dwordFormat(name: string): number | null | 'busy';
}

/** Der Port, wie THub ihn benutzt. */
export interface ClipboardPort {
  readText(): Promise<string>;
  /** Schreibt Text und erfüllt sich, sobald er in der Zwischenablage liegt; was er so schreibt, meldet `watch` nie. */
  writeText(text: string): Promise<void>;
  /**
   * Meldet jeden neuen Text, der ab jetzt in die Zwischenablage kommt, ausser Vertraulichem und Eigenem. Liefert, wie
   * man aufhört; ohne Beobachter fragt der Port nichts ab.
   */
  watch(listener: (text: string) => void): () => void;
}

/** Ob ein Inhalt vertraulich markiert ist; `busy`, wenn sich das gerade nicht klären lässt. */
function confidential(windows: ClipboardWindows): boolean | 'busy' {
  if (EXCLUDE_FORMATS.some((name) => windows.hasFormat(name))) return true;
  const cloud = windows.dwordFormat(CLOUD_FORMAT);
  if (cloud === 'busy') return 'busy';
  return cloud === 0;
}

/** Der Port über Text und Windows; Windows lädt er erst beim ersten Beobachten. */
export class WatchedClipboard implements ClipboardPort {
  private windows: ClipboardWindows | null = null;
  private loading: Promise<void> | null = null;
  /**
   * Die Beobachter mit der Änderungsnummer bei ihrem Beginn (`null`, solange Windows noch lädt): Was sie schon vorfand,
   * bekommt ein Beobachter nie, auch wenn eine Abfrage dafür schon lief.
   */
  private readonly listeners = new Map<(text: string) => void, number | null>();
  private timer: CancelTimer | null = null;
  /** Die laufende Abfrage; eine zweite beginnt erst danach. */
  private ticking: Promise<void> | null = null;
  /** Die zuletzt gesehene Änderungsnummer. */
  private seen = 0;
  /** Die Änderungsnummer nach dem eigenen Schreiben; `null`, solange Windows nicht geladen ist. */
  private ownSequence: number | null = null;
  /** Der zuletzt selbst geschriebene Text, bis zur nächsten fremden Änderung. */
  private ownText: string | null = null;
  /** Eigenes Schreiben läuft nacheinander: So gehört jede Änderungsnummer zu genau einem eigenen Text. */
  private writing: Promise<void> = Promise.resolve();

  constructor(
    private readonly text: ClipboardText,
    private readonly loadWindows: () => Promise<ClipboardWindows>,
    private readonly clock: Clock,
    private readonly logError: (message: string, err: unknown) => void = console.error,
  ) {}

  readText(): Promise<string> {
    return this.text.readText();
  }

  writeText(text: string): Promise<void> {
    const run = this.writing.then(() => this.writeNow(text));
    this.writing = run.catch(() => undefined);
    return run;
  }

  private async writeNow(text: string): Promise<void> {
    this.ownText = text;
    await this.text.writeText(text);
    if (!this.windows) return;
    try {
      this.ownSequence = this.windows.sequenceNumber();
    } catch (err) {
      this.logError('Zwischenablage: Änderungsnummer nicht lesbar:', err);
    }
  }

  watch(listener: (text: string) => void): () => void {
    // Was vor diesem Beobachter kam, bekommt er nie: Er merkt sich die jetzige Nummer.
    this.listeners.set(listener, this.windows && this.listeners.size > 0 ? this.currentSequence() : null);
    if (this.listeners.size === 1) this.begin();
    return () => {
      if (!this.listeners.delete(listener) || this.listeners.size > 0) return;
      this.timer?.();
      this.timer = null;
    };
  }

  /** Die jetzige Änderungsnummer; `null`, wenn sie sich nicht lesen lässt. */
  private currentSequence(): number | null {
    try {
      return this.windows!.sequenceNumber();
    } catch (err) {
      this.logError('Zwischenablage: Änderungsnummer nicht lesbar:', err);
      return null;
    }
  }

  /** Erster Beobachter: Windows laden, den jetzigen Inhalt als gesehen merken, dann regelmässig fragen. */
  private begin(): void {
    if (this.windows) {
      this.baseline();
      return;
    }
    this.loading ??= this.loadWindows().then(
      (windows) => {
        this.windows = windows;
      },
      (err: unknown) => {
        this.logError('Zwischenablage: koffi lässt sich nicht laden, Änderungen werden nicht gemeldet:', err);
      },
    );
    void this.loading.then(() => {
      if (this.listeners.size > 0 && this.windows && !this.timer) this.baseline();
    });
  }

  private baseline(): void {
    const sequence = this.currentSequence();
    if (sequence === null) return;
    this.seen = sequence;
    for (const [listener, start] of this.listeners) if (start === null) this.listeners.set(listener, sequence);
    this.schedule();
  }

  private schedule(): void {
    this.timer?.();
    this.timer = this.clock.schedule(CLIPBOARD_POLL_MS, () => {
      this.timer = null;
      if (this.listeners.size === 0) return;
      this.poll();
      void this.ticking?.then(() => {
        if (this.listeners.size > 0 && !this.timer) this.schedule();
      });
    });
  }

  /** Fragt ab, ausser es läuft schon eine Abfrage. */
  private poll(): void {
    if (this.ticking) return;
    this.ticking = this.tick().finally(() => {
      this.ticking = null;
    });
  }

  /** Eine Abfrage: Hat sich die Nummer geändert, und ist es weder Eigenes noch Vertrauliches, kommt der Text. */
  private async tick(): Promise<void> {
    const windows = this.windows;
    if (!windows) return;
    let text: string;
    let sequence: number;
    try {
      sequence = windows.sequenceNumber();
      if (sequence === this.seen) return;
      if (sequence === this.ownSequence) {
        this.seen = sequence;
        return;
      }
      const marked = confidential(windows);
      // Ein anderes Programm hält die Zwischenablage gerade: beim nächsten Mal.
      if (marked === 'busy') return;
      if (marked) {
        this.seen = sequence;
        this.ownText = null;
        return;
      }
      text = await this.text.readText();
      // Inzwischen kam schon wieder etwas: beim nächsten Mal, mit dem Neuen.
      if (windows.sequenceNumber() !== sequence) return;
      this.seen = sequence;
    } catch (err) {
      this.logError('Zwischenablage: Abfrage gescheitert:', err);
      return;
    }
    // Jede fremde Änderung beendet das Erkennen am Text: Nur dieselbe gleich danach (ein Verlauf der Zwischenablage legt
    // sie noch einmal ab) gilt noch als eigen; kopiert jemand den Text später wieder, kommt er an.
    const own = this.ownText;
    this.ownText = null;
    if (!text || text === own) return;
    for (const [listener, start] of [...this.listeners]) {
      if (start !== sequence && this.listeners.has(listener)) listener(text);
    }
  }
}

/** Was ein anderes Programm im Testmodus ablegt: Text und Formate (Name → DWORD oder `null` ohne Wert). */
interface TestClipboardFile {
  text: string;
  formats: Map<string, number | null>;
}

/**
 * Testmodus: eine Zwischenablage im Speicher mit Änderungsnummer und Formaten, die Text und Windows des Ports zugleich
 * spielt. Was ein anderes Programm dort ablegt, steht in einer Datei (`THUB_TEST_CLIPBOARD`): Ändert sich ihr Inhalt,
 * gilt er als neu abgelegt, als JSON `{ "text": "…", "formats": { "CanUploadToCloudClipboard": 0 } }`. Die Tests des Ports
 * benutzen dieselbe Klasse ohne Datei, mit `put`.
 */
export class MemoryClipboard implements ClipboardText, ClipboardWindows {
  private text = '';
  private formats = new Map<string, number | null>();
  private sequence = 1;
  private fileContent: string | null = null;

  constructor(
    private readonly file?: string,
    private readonly log: (line: string) => void = console.log,
  ) {}

  /** Ein anderes Programm legt Text ab, mit diesen Formaten. */
  put(text: string, formats: Record<string, number | null> = {}): void {
    this.text = text;
    this.formats = new Map(Object.entries(formats));
    this.sequence++;
  }

  readText(): Promise<string> {
    this.pull();
    return Promise.resolve(this.text);
  }

  writeText(text: string): Promise<void> {
    this.pull();
    this.put(String(text));
    return Promise.resolve();
  }

  sequenceNumber(): number {
    this.pull();
    return this.sequence;
  }

  hasFormat(name: string): boolean {
    this.pull();
    return this.formats.has(name);
  }

  dwordFormat(name: string): number | null {
    this.pull();
    return this.formats.get(name) ?? null;
  }

  /** Liest die Datei des Testmodus; ein neuer Inhalt gilt als neu abgelegt. */
  private pull(): void {
    if (!this.file) return;
    let content: string;
    try {
      content = fs.readFileSync(this.file, 'utf8');
    } catch {
      return;
    }
    if (content === this.fileContent) return;
    this.fileContent = content;
    const parsed = readTestFile(content);
    if (!parsed) {
      this.log('Testmodus: THUB_TEST_CLIPBOARD ist kein gültiges JSON mit "text"; übergangen.');
      return;
    }
    this.put(parsed.text, Object.fromEntries(parsed.formats));
    const marks = [...parsed.formats].map(([name, value]) => (value === null ? name : `${name}=${value}`));
    this.log(
      `Testmodus: Ein anderes Programm legt ${parsed.text.length} Zeichen in die Zwischenablage` +
        `${marks.length > 0 ? ` (${marks.join(', ')})` : ''}.`,
    );
  }
}

function readTestFile(content: string): TestClipboardFile | null {
  let raw: unknown;
  try {
    raw = JSON.parse(content);
  } catch {
    return null;
  }
  const { text, formats } = (raw ?? {}) as { text?: unknown; formats?: unknown };
  if (typeof text !== 'string') return null;
  const map = new Map<string, number | null>();
  if (typeof formats === 'object' && formats !== null) {
    for (const [name, value] of Object.entries(formats)) {
      if (value === null || (typeof value === 'number' && Number.isInteger(value))) map.set(name, value);
    }
  }
  return { text, formats: map };
}

/**
 * Der Port für THub: im Testmodus die Zwischenablage im Speicher (mit `testFile` für Inhalt anderer Programme), sonst die
 * echte über Electron und user32.
 */
export function createClipboard(options: {
  testMode: boolean;
  text: ClipboardText;
  clock: Clock;
  testFile?: string;
}): ClipboardPort {
  if (options.testMode) {
    const memory = new MemoryClipboard(options.testFile || undefined);
    return new WatchedClipboard(memory, () => Promise.resolve(memory), options.clock);
  }
  return new WatchedClipboard(options.text, loadClipboardWindows, options.clock);
}

/** `CF_*`-Werte und Grenzen aus winuser.h. */
const DWORD_BYTES = 4;

/** Die echten Aufrufe in user32 und kernel32 über koffi. */
export async function loadClipboardWindows(): Promise<ClipboardWindows> {
  const imported = await import('koffi');
  // Je nach Lader (esbuild-Bündel mit require, Vitest mit import) steckt das Modul in `default` oder ist es selbst.
  const koffi = imported.default ?? (imported as unknown as typeof imported.default);
  const user32 = koffi.load('user32.dll');
  const kernel32 = koffi.load('kernel32.dll');
  const GetClipboardSequenceNumber = user32.func('__stdcall', 'GetClipboardSequenceNumber', 'uint32_t', []);
  const RegisterClipboardFormatW = user32.func('__stdcall', 'RegisterClipboardFormatW', 'uint32_t', ['str16']);
  const IsClipboardFormatAvailable = user32.func('__stdcall', 'IsClipboardFormatAvailable', 'int', ['uint32_t']);
  const OpenClipboard = user32.func('__stdcall', 'OpenClipboard', 'int', ['void *']);
  const CloseClipboard = user32.func('__stdcall', 'CloseClipboard', 'int', []);
  const GetClipboardData = user32.func('__stdcall', 'GetClipboardData', 'void *', ['uint32_t']);
  const GlobalLock = kernel32.func('__stdcall', 'GlobalLock', 'void *', ['void *']);
  const GlobalUnlock = kernel32.func('__stdcall', 'GlobalUnlock', 'int', ['void *']);
  const GlobalSize = kernel32.func('__stdcall', 'GlobalSize', 'size_t', ['void *']);

  const formats = new Map<string, number>();
  const formatOf = (name: string): number => {
    let id = formats.get(name);
    if (id === undefined) {
      id = Number(RegisterClipboardFormatW(name));
      formats.set(name, id);
    }
    return id;
  };
  return {
    sequenceNumber: () => Number(GetClipboardSequenceNumber()),
    hasFormat: (name) => {
      const id = formatOf(name);
      return id !== 0 && IsClipboardFormatAvailable(id) !== 0;
    },
    dwordFormat: (name) => {
      const id = formatOf(name);
      if (id === 0 || IsClipboardFormatAvailable(id) === 0) return null;
      if (!OpenClipboard(null)) return 'busy';
      try {
        const handle = GetClipboardData(id);
        if (!handle) return null;
        if (Number(GlobalSize(handle)) < DWORD_BYTES) return null;
        const data = GlobalLock(handle);
        if (!data) return null;
        try {
          return Number(koffi.decode(data, 'uint32_t'));
        } finally {
          GlobalUnlock(handle);
        }
      } finally {
        CloseClipboard();
      }
    },
  };
}
