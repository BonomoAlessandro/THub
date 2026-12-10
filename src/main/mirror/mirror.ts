// Der Spiegel eines Tabs (Ticket 66, Spezifikation „Spiegel und Bild“): ein xterm.js ohne Anzeige (`@xterm/headless`) im
// Hauptprozess, das dieselbe Ausgabe und dieselben Grössen bekommt wie die Ansicht. Er liefert Bilder für Gäste, die
// Ausgabe danach, den Verlauf zum Sichern und beantwortet die Anfragen der Programme. Ohne Electron.
//
// - Reihenfolge: Ausgabe, Grössen und was THub selbst schreibt kommen mit fortlaufender Nummer und werden der Reihe nach
//   verarbeitet. Eine neue Grösse gilt erst, wenn alles davor verarbeitet ist (`write('', …)`); ein direktes `resize`
//   zöge sie vor.
// - Flusskontrolle: Stücke bis 64 KB mit Rückruf, höchstens 1 MB bei xterm.js, der Rest in einer eigenen Liste. Wächst
//   sie über 8 MB, verwirft der Spiegel sie und beginnt mit einem neuen Terminal, sobald das alte verarbeitet hat, was
//   es schon hat (höchstens 1 MB); wer zuschaut, braucht dann ein neues Bild. So erreicht xterm.js seine Grenze von 50 MB
//   nie (dort wirft es und verarbeitet das Angenommene trotzdem noch sekundenlang), es gibt nie zwei Terminals mit
//   Arbeit, und die Shell merkt nichts.
// - Bild und Verlauf entstehen erst, wenn alles davor verarbeitet ist; das Bild nennt die Nummer der letzten enthaltenen
//   Ausgabe und hängt einen angefangenen Rest roh an.
// - Antworten gehen an die Shell (`answer`), nie solange er ein Bild der Oberfläche einliest.

import type { SerializeAddon } from '@xterm/addon-serialize';
import type { Terminal } from '@xterm/headless';
import { answerColors } from '../../shared/terminalAnswers';
import type { TerminalColors } from '../../shared/terminalColors';
import { isResize, type ScreenItem, type TerminalImage } from '../../shared/terminalImage';
import { serializeTerminal, type ImageTerminal } from '../../shared/terminalSerializer';
import { TailTracker } from '../../shared/terminalTail';
import { exitText, noticeText, restoredHistory, serializeHistory, startArea } from '../../shared/terminalText';
import type { MirrorOptions, TerminalMirror, TerminalStreamItem } from '../workspace/ports';
import type { HeadlessKit } from './headless';

/** Zeilen Scrollback eines Spiegels; so viele nimmt auch ein Bild mit. */
export const MIRROR_SCROLLBACK = 1000;
/** Grösstes Stück, das der Spiegel xterm.js auf einmal gibt. */
export const MIRROR_CHUNK = 64 * 1024;
/** Höchstens so viel Ausgabe liegt bei xterm.js, noch nicht verarbeitet. */
export const MIRROR_IN_FLIGHT = 1024 * 1024;
/** Wächst die eigene Liste darüber, verwirft der Spiegel sie und beginnt neu. */
export const MIRROR_QUEUE_LIMIT = 8 * 1024 * 1024;

/** Wer zuschaut (Gastgeber-Seite): jedes verarbeitete Stück, und wann ein neues Bild nötig ist. */
export interface ScreenListener {
  /** Ein Stück, nachdem der Spiegel es verarbeitet hat, in der Reihenfolge der Nummern. */
  item?(item: ScreenItem): void;
  /** Der Spiegel hat nach einem Überlauf neu begonnen: Was ein Gast bisher hat, passt nicht mehr dazu. */
  reset?(): void;
}

/** Was ein Spiegel ausser `MirrorOptions` braucht. */
export interface TabMirrorOptions extends MirrorOptions {
  /** Die Terminal-Farben des geltenden Designs, für Antworten auf Farbanfragen. */
  colors(): TerminalColors;
}

type Request =
  | { kind: 'image'; scrollback: number; done: (image: TerminalImage) => void }
  | { kind: 'history'; done: (content: string | null) => void };
type Entry = { kind: 'item'; item: ScreenItem; offset: number } | Request;

/** Zahlen für Tests und Fehlersuche. */
export interface MirrorStats {
  /** Grösste eigene Liste in Zeichen. */
  maxQueued: number;
  /** Grösste Menge bei xterm.js in Zeichen. */
  maxInFlight: number;
  /** So oft hat der Spiegel nach einem Überlauf neu begonnen. */
  resets: number;
  /** So oft hat xterm.js beim Schreiben geworfen (sollte nie vorkommen). */
  writeErrors: number;
}

export class TabMirror implements TerminalMirror {
  private term: Terminal;
  private historyAddon: SerializeAddon;
  private readonly queue: Entry[] = [];
  private head = 0;
  private queuedChars = 0;
  private inFlight = 0;
  /** Schreibaufträge bei xterm.js, deren Rückruf noch aussteht. */
  private pending = 0;
  /** Anfragen, deren `write('')` schon bei xterm.js liegt. */
  private readonly requestsInFlight = new Set<Request>();
  /** Nummer des zuletzt angenommenen Stücks. */
  private lastSeq = 0;
  /** Nummer des zuletzt verarbeiteten Stücks. */
  private doneSeq = 0;
  /** Die Grösse am Ende des Angenommenen; mit ihr entstehen die Texte von THub. */
  private streamSize: { cols: number; rows: number };
  /** Wartet auf den Stand der Oberfläche (`begin`). */
  private waiting: boolean;
  /** Hat alles, was die Ansicht zeigt: begann mit der Shell oder mit dem Stand der Oberfläche, seither kein Überlauf. */
  private whole: boolean;
  /** Antworten unterdrückt, solange er ein Bild der Oberfläche einliest. */
  private silent = false;
  /**
   * Zählt die Überläufe. Was vor dem letzten geschrieben wurde, verarbeitet das alte Terminal noch zu Ende; es zählt aber
   * nicht mehr für Bild, Verlauf und Zuschauer.
   */
  private epoch = 0;
  /** Nach einem Überlauf: Das alte Terminal verarbeitet noch, was es hat; danach kommt ein neues. */
  private resetting = false;
  private tail = new TailTracker();
  private closing = false;
  private disposed = false;
  private readonly listeners = new Set<ScreenListener>();
  private idleWaiters: (() => void)[] = [];
  readonly stats: MirrorStats = { maxQueued: 0, maxInFlight: 0, resets: 0, writeErrors: 0 };

  constructor(
    private readonly kit: HeadlessKit,
    private readonly options: TabMirrorOptions,
  ) {
    this.streamSize = { cols: options.cols, rows: options.rows };
    // Was vor dieser Stelle kam, kennt er nicht als Stück; sein erstes Bild nennt diese Nummer.
    this.lastSeq = options.seq;
    this.doneSeq = options.seq;
    this.waiting = options.awaitState;
    this.whole = !options.awaitState;
    [this.term, this.historyAddon] = this.newTerminal(options.cols, options.rows);
  }

  /** Das Terminal, für Tests: Es soll denselben Inhalt haben wie die Ansicht. */
  get terminal(): Terminal {
    return this.term;
  }

  /** Ob der Spiegel noch auf den Stand der Oberfläche wartet. */
  get awaitingState(): boolean {
    return this.waiting;
  }

  get complete(): boolean {
    return !this.waiting && this.whole;
  }

  push(seq: number, item: TerminalStreamItem): void {
    if (this.disposed || this.closing) return;
    this.lastSeq = seq;
    const { cols, rows } = this.streamSize;
    let screen: ScreenItem;
    switch (item.kind) {
      case 'resize':
        this.streamSize = { cols: item.cols, rows: item.rows };
        screen = { seq, cols: item.cols, rows: item.rows };
        break;
      case 'output':
        screen = { seq, data: item.data };
        break;
      case 'history':
        screen = { seq, data: restoredHistory(item.content, item.savedAt, cols, rows) };
        break;
      case 'notice':
        screen = { seq, data: noticeText(item.level, item.text, item.beforeStart, rows) };
        break;
      case 'exit':
        screen = { seq, data: exitText(item.exitCode) };
        break;
      case 'restart':
        screen = { seq, data: startArea(rows) };
        break;
    }
    this.queue.push({ kind: 'item', item: screen, offset: 0 });
    if (!isResize(screen)) this.queuedChars += screen.data.length;
    this.stats.maxQueued = Math.max(this.stats.maxQueued, this.queuedChars);
    if (this.queuedChars > MIRROR_QUEUE_LIMIT) this.overflow();
    this.pump();
  }

  begin(state: TerminalImage | null): void {
    if (!this.waiting || this.disposed) return;
    this.waiting = false;
    this.whole = state !== null;
    if (state) {
      if (this.term.cols !== state.cols || this.term.rows !== state.rows) this.term.resize(state.cols, state.rows);
      this.silent = true;
      this.tail.feed(state.data);
      this.write(state.data, () => {
        this.silent = false;
        this.doneSeq = Math.max(this.doneSeq, state.seq);
      });
      // Weiter in der Grösse, in der der Spiegel beginnen sollte.
      const { cols, rows } = this.options;
      if (state.cols !== cols || state.rows !== rows) this.write('', () => this.term.resize(cols, rows));
    }
    this.pump();
    this.checkIdle();
  }

  history(): Promise<string | null> {
    return new Promise((resolve) => this.request({ kind: 'history', done: resolve }));
  }

  /**
   * Ein Bild, sobald alles bisher Angenommene verarbeitet ist. Der Rückruf kommt mitten in der Verarbeitung: Wer danach
   * Stücke über `onScreen` bekommt, bekommt genau die nach dem Bild.
   * @param scrollback so viele Zeilen Scrollback höchstens (weniger, wenn ein ganzes Bild nicht durchging)
   */
  requestImage(done: (image: TerminalImage) => void, scrollback = MIRROR_SCROLLBACK): void {
    this.request({ kind: 'image', scrollback, done });
  }

  /** Wie `requestImage`, als Versprechen (für Tests). */
  image(): Promise<TerminalImage> {
    return new Promise((resolve) => this.requestImage(resolve));
  }

  onScreen(listener: ScreenListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Erfüllt sich, wenn alles Angenommene verarbeitet ist oder er auf den Stand der Oberfläche wartet (für Tests). */
  whenIdle(): Promise<void> {
    if (this.waiting || this.idle()) return Promise.resolve();
    return new Promise((resolve) => this.idleWaiters.push(resolve));
  }

  /**
   * Endet, nachdem er verarbeitet hat, was er schon hat; so beantwortet er Anfragen darin noch. Wartet er noch auf den
   * Stand der Oberfläche, wartet er weiter: Mit dem Stand (`begin`) beantwortet er die Anfragen richtig und endet danach;
   * kommt keiner, beendet ihn der Kern ohne Antworten (`dispose`). Leer begonnen antwortete er aus einem falschen Stand.
   */
  close(): void {
    if (this.disposed) return;
    this.closing = true;
    if (!this.waiting && this.idle()) this.dispose();
  }

  /** Endet sofort. Ein ausstehender Verlauf bekommt, was bis jetzt verarbeitet ist. */
  dispose(): void {
    if (this.disposed) return;
    const requests = [...this.requestsInFlight, ...this.queuedRequests()];
    for (const request of requests) if (request.kind === 'history') request.done(this.complete ? this.historyNow() : null);
    this.disposed = true;
    this.queue.length = 0;
    this.head = 0;
    this.requestsInFlight.clear();
    this.listeners.clear();
    this.term.dispose();
    this.resolveIdle();
  }

  private request(request: Request): void {
    if (this.disposed) {
      if (request.kind === 'history') request.done(null);
      return;
    }
    this.queue.push(request);
    this.pump();
  }

  private queuedRequests(): Request[] {
    return this.queue.slice(this.head).filter((e): e is Request => e.kind !== 'item');
  }

  private newTerminal(cols: number, rows: number): [Terminal, SerializeAddon] {
    // Wie die Ansicht: ConPTY-Angabe, blinkender Cursor (ein Bild meldet `?12l` nur, wenn ein Programm es ausschaltet).
    // `@xterm/headless` 6.0.0 verlangt `allowProposedApi` schon für `buffer` und `parser`.
    const term = new this.kit.Terminal({
      cols,
      rows,
      scrollback: MIRROR_SCROLLBACK,
      allowProposedApi: true,
      cursorBlink: true,
      windowsPty: { backend: 'conpty' },
    });
    const answer = (data: string): void => {
      if (!this.silent && !this.disposed && term === this.term) this.options.answer(data);
    };
    term.onData(answer);
    answerColors(term, () => this.options.colors(), answer);
    const addon = new this.kit.SerializeAddon();
    term.loadAddon(addon as unknown as Parameters<Terminal['loadAddon']>[0]);
    return [term, addon];
  }

  /**
   * Die eigene Liste ist übergelaufen: Sie fällt weg, nur Anfragen nach Bild und Verlauf bleiben. Das Terminal verarbeitet
   * noch, was es schon hat, und wird danach durch ein neues ersetzt (`finishReset`).
   */
  private overflow(): void {
    const requests: Entry[] = [...this.requestsInFlight, ...this.queuedRequests()];
    this.requestsInFlight.clear();
    this.queue.length = 0;
    this.head = 0;
    this.queue.push(...requests);
    this.queuedChars = 0;
    this.epoch++;
    this.stats.resets++;
    this.waiting = false;
    // Was wegfiel, fehlt ihm für immer; den Verlauf liefert danach die Ansicht.
    this.whole = false;
    this.silent = false;
    this.resetting = true;
    if (this.pending === 0) this.finishReset();
  }

  private completeReset(): void {
    if (this.disposed || !this.resetting || this.pending !== 0) return;
    this.finishReset();
    this.pump();
    this.checkIdle();
  }

  /** Das alte Terminal hat alles verarbeitet: ein neues in der aktuellen Grösse, und wer zuschaut, braucht ein neues Bild. */
  private finishReset(): void {
    this.resetting = false;
    this.term.dispose();
    [this.term, this.historyAddon] = this.newTerminal(this.streamSize.cols, this.streamSize.rows);
    this.tail = new TailTracker();
    // Was bis zum Überlauf kam, gilt als verarbeitet (verworfen); Neues folgt in der Liste.
    const firstQueued = this.queue.slice(this.head).find((e): e is Extract<Entry, { kind: 'item' }> => e.kind === 'item');
    this.doneSeq = firstQueued ? firstQueued.item.seq - 1 : this.lastSeq;
    for (const listener of [...this.listeners]) listener.reset?.();
  }

  /** Gibt xterm.js, was die Flusskontrolle erlaubt. */
  private pump(): void {
    if (this.waiting || this.disposed || this.resetting) return;
    while (this.head < this.queue.length && this.inFlight < MIRROR_IN_FLIGHT) {
      const entry = this.queue[this.head];
      if (entry.kind !== 'item') {
        this.head++;
        this.requestsInFlight.add(entry);
        // Der Rest gehört zu genau dem, was vor dieser Stelle steht.
        const tail = this.tail.tail();
        this.write('', () => {
          if (this.requestsInFlight.delete(entry)) this.serve(entry, tail);
        });
        continue;
      }
      const item = entry.item;
      if (isResize(item)) {
        this.head++;
        this.write('', () => {
          this.term.resize(item.cols, item.rows);
          this.processed(item);
        });
        continue;
      }
      const chunk = item.data.slice(entry.offset, entry.offset + MIRROR_CHUNK);
      entry.offset += chunk.length;
      const last = entry.offset >= item.data.length;
      if (last) this.head++;
      this.queuedChars -= chunk.length;
      this.inFlight += chunk.length;
      this.stats.maxInFlight = Math.max(this.stats.maxInFlight, this.inFlight);
      this.tail.feed(chunk);
      this.write(chunk, () => {
        if (last) this.processed(item);
      }, chunk.length);
      // Ein Fehler beim Schreiben hat die Liste schon geleert.
      if (this.resetting) return;
    }
    if (this.head > 1024 && this.head * 2 > this.queue.length) {
      this.queue.splice(0, this.head);
      this.head = 0;
    }
  }

  /**
   * Schreibt mit Rückruf. Der Rückruf zählt nur, wenn seither kein Überlauf war; danach geht es weiter, und ein leerer
   * Spiegel meldet sich.
   * @param size so viele Zeichen zählen bis zum Rückruf für die Flusskontrolle
   */
  private write(data: string, done: () => void, size = 0): void {
    const epoch = this.epoch;
    this.pending++;
    try {
      this.term.write(data, () => {
        if (this.disposed) return;
        this.pending--;
        this.inFlight -= size;
        if (epoch === this.epoch) done();
        if (this.resetting) {
          // Das alte Terminal ersetzen, sobald es fertig ist, aber nicht mitten in seiner eigenen Schreibschleife.
          if (this.pending === 0) queueMicrotask(() => this.completeReset());
          return;
        }
        this.pump();
        this.checkIdle();
      });
    } catch (err) {
      this.pending--;
      this.inFlight -= size;
      this.stats.writeErrors++;
      console.error('Spiegel: xterm.js hat beim Schreiben geworfen; der Spiegel beginnt neu.', err);
      this.overflow();
    }
  }

  private serve(request: Request, tail: string): void {
    if (request.kind === 'history') {
      request.done(this.complete ? this.historyNow() : null);
      return;
    }
    request.done({
      cols: this.term.cols,
      rows: this.term.rows,
      seq: this.doneSeq,
      data: serializeTerminal(this.term as unknown as ImageTerminal, request.scrollback) + tail,
    });
  }

  private historyNow(): string {
    return serializeHistory(this.term, this.historyAddon);
  }

  private processed(item: ScreenItem): void {
    this.doneSeq = item.seq;
    for (const listener of this.listeners) listener.item?.(item);
  }

  private idle(): boolean {
    return !this.resetting && this.pending === 0 && this.head >= this.queue.length;
  }

  private checkIdle(): void {
    if (this.waiting || !this.idle()) return;
    this.resolveIdle();
    if (this.closing) this.dispose();
  }

  private resolveIdle(): void {
    const waiters = this.idleWaiters;
    this.idleWaiters = [];
    for (const resolve of waiters) resolve();
  }
}
