// Test-Gerüst für Spiegel und Bild (Ticket 66): eine Oberfläche mit echtem xterm.js und die Ansicht beim Gast.
//
// - `XtermRenderer` spielt die Oberfläche eines Rechners wie `TerminalView`: je Tab ein xterm.js (Browser-Paket ohne
//   `open()`), das die Ereignisse des Kerns mit denselben gemeinsamen Texten schreibt, Anfragen beantwortet, solange der
//   Tab keinen Spiegel hat (Farben wie das Farbschema der Oberfläche, das erst mit `open()` entsteht, hier nachgestellt),
//   sonst unterdrückt, und auf Wunsch Verlauf und Stand liefert. Was es beantwortet, geht wie Tastatureingaben über
//   `writeToTab` an die Shell.
// - `GuestView` ist die Ansicht beim Gast: Sie hört auf die Gast-Seite und baut sich mit `GuestScreen` aus jedem Bild neu
//   auf, mit dem Browser-Paket wie die Oberfläche.
// - `quiet` lässt Spiegel, Oberflächen, Ansichten und das Netz zur Ruhe kommen; xterm.js verarbeitet mit echter Zeit,
//   das Netz mit der Uhr des Tests.

import { SerializeAddon } from '@xterm/addon-serialize';
import type { MirrorHub } from '../../src/main/mirror/mirrors';
import type { Workspace } from '../../src/main/workspace/workspace';
import { GuestScreen } from '../../src/renderer/remote/guestScreen';
import { SCREEN_INTERVAL_MS } from '../../src/main/remote/hostSide';
import { answerColors, suppressAnswers } from '../../src/shared/terminalAnswers';
import { TERMINAL_COLORS } from '../../src/shared/terminalColors';
import type { ScreenItem, TerminalImage } from '../../src/shared/terminalImage';
import { serializeTerminal, type ImageTerminal } from '../../src/shared/terminalSerializer';
import { TailTracker } from '../../src/shared/terminalTail';
import { exitText, noticeText, restoredHistory, serializeHistory, startArea } from '../../src/shared/terminalText';
import type { WorkspaceEvent } from '../../src/shared/types';
import { makeTerminal, writeAsync, type AnyTerminal } from './terminalState';

/** Die Ansicht eines Tabs in `XtermRenderer`, wie `TerminalView`. */
export class XtermView {
  readonly term: AnyTerminal;
  private answering = true;
  private readonly tail = new TailTracker();
  private readonly history = new SerializeAddon();

  constructor(
    private readonly renderer: XtermRenderer,
    readonly tabId: string,
    cols: number,
    rows: number,
  ) {
    this.term = makeTerminal('browser', cols, rows);
    this.term.loadAddon(this.history);
    suppressAnswers(this.term, () => !this.answering);
    answerColors(this.term, () => TERMINAL_COLORS.dark, (d) => this.answer(d), () => this.answering);
    this.term.onData((d: string) => this.answer(d));
  }

  /** Was die Ansicht beantwortet hat, in der Reihenfolge. */
  readonly answers: string[] = [];

  handle(event: WorkspaceEvent): void {
    switch (event.type) {
      case 'output':
        this.put(event.data);
        return;
      case 'notice':
        this.put(noticeText(event.level, event.text, event.beforeStart === true, this.term.rows));
        return;
      case 'restoreHistory':
        this.put(restoredHistory(event.content, event.savedAt, this.term.cols, this.term.rows));
        return;
      case 'exit':
        this.put(exitText(event.exitCode));
        return;
      case 'restart':
        this.put(startArea(this.term.rows));
        return;
      // Steuert ein Gast, ändert eine folgende Ansicht ihre Grösse an dieser Stelle der Ausgabe (Ticket 67).
      case 'resize':
        this.term.write('', () => this.term.resize(event.cols, event.rows));
        return;
      case 'mirror': {
        const tail = this.tail.tail();
        this.term.write('', () => {
          this.answering = !event.on;
          if (!event.wantState || !this.renderer.answersState) return;
          const data = serializeTerminal(this.term as ImageTerminal) + tail;
          const image: TerminalImage = { cols: this.term.cols, rows: this.term.rows, seq: event.seq, data };
          this.renderer.workspace.mirrorState(this.tabId, event.seq, image);
        });
        return;
      }
      default:
        return;
    }
  }

  /** Neue Grösse der Ansicht, wie `onResize` der Oberfläche: sofort und an den Kern. */
  resize(cols: number, rows: number): void {
    this.term.resize(cols, rows);
    this.renderer.workspace.resizeTab(this.tabId, cols, rows);
  }

  /**
   * Die Fläche hat eine neue Grösse, während ein Gast steuert (Ticket 67): Die Ansicht meldet nur, was hineinpasst, und
   * behält ihre Grösse, bis der Kern eine neue schickt.
   */
  report(cols: number, rows: number): void {
    this.renderer.workspace.resizeTab(this.tabId, cols, rows);
  }

  historyContent(): Promise<string> {
    return new Promise((resolve) => this.term.write('', () => resolve(serializeHistory(this.term, this.history))));
  }

  idle(): Promise<void> {
    return writeAsync(this.term, '');
  }

  dispose(): void {
    this.term.dispose();
  }

  private answer(data: string): void {
    this.answers.push(data);
    this.renderer.workspace.writeToTab(this.tabId, data);
  }

  private put(data: string): void {
    this.tail.feed(data);
    this.term.write(data);
  }
}

/** Die Oberfläche eines Rechners mit echtem xterm.js (siehe Kopf). */
export class XtermRenderer {
  readonly views = new Map<string, XtermView>();
  /** Liefert den Stand für den Spiegel (`mirrorState`); sonst wie eine gebremste Oberfläche, die nie antwortet. */
  answersState = true;
  /** Liefert den Verlauf auf `requestHistory`. */
  answersHistory = true;
  private readonly stop: () => void;

  constructor(readonly workspace: Workspace) {
    this.stop = workspace.subscribe((event) => this.handle(event));
  }

  /**
   * Die Ansicht eines Tabs entsteht und meldet „bereit“, wie `TerminalPane`. Mit `follows` folgt sie der Grösse eines
   * steuernden Gasts (Ticket 67).
   */
  show(tabId: string, cols = 80, rows = 24, options: { follows?: boolean } = {}): XtermView {
    let view = this.views.get(tabId);
    if (!view) {
      view = new XtermView(this, tabId, cols, rows);
      this.views.set(tabId, view);
    }
    if (options.follows) this.workspace.viewReady(tabId, cols, rows, undefined, { follows: true });
    else this.workspace.viewReady(tabId, cols, rows);
    return view;
  }

  view(tabId: string): XtermView {
    const view = this.views.get(tabId);
    if (!view) throw new Error(`Keine Ansicht für ${tabId}`);
    return view;
  }

  async idle(): Promise<void> {
    await Promise.all([...this.views.values()].map((v) => v.idle()));
  }

  dispose(): void {
    this.stop();
    for (const view of this.views.values()) view.dispose();
    this.views.clear();
  }

  private handle(event: WorkspaceEvent): void {
    if (event.type === 'requestHistory') {
      if (!this.answersHistory) return;
      for (const tabId of event.tabIds) {
        const view = this.views.get(tabId);
        if (view) void view.historyContent().then((content) => this.workspace.saveHistory(tabId, content));
      }
      return;
    }
    if ('tabId' in event && typeof event.tabId === 'string') this.views.get(event.tabId)?.handle(event);
  }
}

/** Was die Gast-Seite eines Rechners meldet (`machine.sides.guest`). */
export interface GuestEvents {
  subscribe(listener: { event?(computerId: string, event: import('../../src/shared/types').ComputerEvent): void }): () => void;
}

/** Die Ansicht beim Gast für einen entfernten Rechner: höchstens eine, jedes Mal neu aus dem Bild. */
export class GuestView {
  term: AnyTerminal | null = null;
  tabId: string | null = null;
  screen: GuestScreen | null = null;
  /** Wie viele Bilder und Stücke kamen, und Bilder ohne Inhalt. */
  images = 0;
  emptyImages = 0;
  streams = 0;
  items: ScreenItem[] = [];
  /** Was die Ansicht als Eingabe weitergäbe (Ticket 67 schickt es); beim Aufbau aus dem Bild nie etwas. */
  readonly inputs: string[] = [];
  private readonly stop: () => void;

  constructor(
    guest: GuestEvents,
    private readonly hostId: string,
    private readonly kind: 'browser' | 'headless' = 'browser',
  ) {
    this.stop = guest.subscribe({
      event: (computerId, event) => {
        if (computerId !== this.hostId) return;
        if (event.type === 'image') this.show(event.tabId, event.image);
        else if (event.type === 'stream' && event.tabId === this.tabId) {
          this.streams++;
          this.items.push(...event.items);
          this.screen?.apply(event.items);
        }
      },
    });
  }

  private show(tabId: string, image: TerminalImage | null): void {
    this.screen?.dispose();
    this.term?.dispose();
    this.images++;
    this.tabId = tabId;
    this.items = [];
    if (!image) {
      this.emptyImages++;
      this.term = null;
      this.screen = null;
      return;
    }
    this.term = makeTerminal(this.kind, image.cols, image.rows);
    this.screen = new GuestScreen(this.term, (d) => this.inputs.push(d));
    this.screen.show(image);
  }

  idle(): Promise<void> {
    return this.term ? writeAsync(this.term, '') : Promise.resolve();
  }

  dispose(): void {
    this.stop();
    this.screen?.dispose();
    this.term?.dispose();
  }
}

/** Was `quiet` zur Ruhe kommen lässt. */
export interface QuietParts {
  /** Netz mit Uhr (`TestNetwork`), sonst nur die echte Zeit. */
  net?: { settle(): Promise<void>; advance(ms: number): Promise<void> };
  mirrors?: MirrorHub[];
  renderers?: XtermRenderer[];
  guests?: GuestView[];
}

/**
 * Bis nichts mehr ansteht: Spiegel, Oberflächen und Ansichten haben verarbeitet, was sie haben, das Netz hat geliefert,
 * und gebündelte Ausgabe ist unterwegs (die Uhr läuft dafür je Runde um ein Bündel weiter).
 */
export async function quiet(parts: QuietParts, rounds = 4): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    await parts.net?.settle();
    await Promise.all([
      ...(parts.mirrors ?? []).map((m) => m.whenIdle()),
      ...(parts.renderers ?? []).map((r) => r.idle()),
      ...(parts.guests ?? []).map((g) => g.idle()),
    ]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await parts.net?.advance(SCREEN_INTERVAL_MS);
  }
  await Promise.all([...(parts.renderers ?? []).map((r) => r.idle()), ...(parts.guests ?? []).map((g) => g.idle())]);
}
