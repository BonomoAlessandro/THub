// Der Ablauf einer Aufnahme über den Sprach-Knopf (Ticket 81), ohne Electron und ohne DOM. Das Diktat macht Claude Code:
// Es nimmt auf, solange die Leertaste gehalten wird, und erkennt das an schnell aufeinanderfolgenden Leerzeichen. THub
// hält die Taste für den Nutzer und schickt Leerzeichen im Muster der Tastenwiederholung von Windows: eines, eine kurze
// Pause, dann schnell hintereinander.
//
// Warum im Kern und nicht in der Oberfläche:
// - Chromium bremst Zeitgeber eines verdeckten oder minimierten Fensters auf rund eine Sekunde. Claude hielte die Taste
//   dann für losgelassen, und die Aufnahme bräche beim Wechsel in ein anderes Programm ab.
// - Was die Aufnahme beenden muss (Rückfrage von Claude, Ende von Claude oder der Shell, anderer Tab, steuernder Gast,
//   Einstellung), weiss der Kern zuerst. Er prüft es vor jedem Leerzeichen, im selben Schritt: Dazwischen kann sich
//   nichts ändern, und ein Leerzeichen geht nie an eine Stelle, die nicht mehr stimmt.
// - Die Oberfläche kann neu laden oder hängen; der Takt darf nicht von ihr abhängen. Sie meldet nur, was sie
//   sieht: Das Bild des Terminals hat nur sie.
//
// Enter während der Aufnahme (Ticket 83) beendet sie und wartet dann hier, bis Claude den Text fertig eingesetzt hat. Das
// sieht die Oberfläche; abgeschickt wird erst, wenn im selben Schritt im Kern nochmals alles stimmt. Ein Enter zu viel
// bestätigte womöglich eine Rückfrage, die der Nutzer nie gesehen hat. Im Zweifel geht deshalb keines ab.

import { REPEAT_DELAY_MS, SPACE_INTERVAL_MS } from '../../shared/dictation';
import type { DictationEnd, DictationSign, DictationState, DictationText, SubmitResult } from '../../shared/types';
import type { CancelTimer, Clock } from './ports';

/** Nach 10 Minuten ist in jedem Fall Schluss, etwa wenn der Nutzer die Aufnahme vergisst. */
export const MAX_RECORDING_MS = 10 * 60_000;
/**
 * Kam so lange kein Leerzeichen (Ruhezustand, blockierter Hauptprozess), hat Claude die Taste längst für losgelassen
 * gehalten. Weitere Leerzeichen begännen eine neue Aufnahme, die niemand wollte.
 */
export const GAP_MS = 1000;
/** So lange nach dem Ende darf die Oberfläche die eigenen Leerzeichen noch entfernen lassen. */
export const ERASE_WINDOW_MS = 10_000;
/** So lange wartet ein Enter höchstens auf Claudes Text; auch eine langsame Verbindung hat darin Platz. */
export const SUBMIT_LIMIT_MS = 15_000;
/**
 * Nach diesen Enden können eigene Leerzeichen in der Eingabe stehen, die THub wegräumen darf. Nach einer Eingabe des
 * Nutzers, in einer Rückfrage und ohne Claude rührt es nichts mehr an.
 */
const ERASABLE_ENDS: ReadonlySet<DictationEnd> = new Set([
  'notStarted',
  'stopped',
  'enter',
  'tab',
  'setting',
  'lost',
]);

/** Die Rücktaste und Enter, wie xterm.js sie schickt. */
const BACKSPACE = '\x7f';
const ENTER = '\r';

export interface DictationDeps {
  clock: Clock;
  /** Schickt Zeichen an den Tab, auf demselben Weg wie getippte Tasten. */
  write(tabId: string, data: string): void;
  /** Warum in diesem Tab jetzt nicht aufgenommen werden darf; `null`, wenn nichts dagegen spricht. */
  blocked(tabId: string): DictationEnd | null;
  /** Ob in diesem Tab jetzt keine Rücktaste ankommen darf (Rückfrage, Claude weg, ein Gast steuert). */
  eraseBlocked(tabId: string): boolean;
  /**
   * Ob das Terminal dieses Tabs gerade eben noch etwas ausgegeben hat: Dann kann das Bild, das die Oberfläche beurteilt
   * hat, schon überholt sein, etwa von einer Rückfrage.
   */
  justChanged(tabId: string): boolean;
  /** Meldet jeden Schritt an die Oberfläche. */
  emit(state: DictationState): void;
}

interface Run {
  run: number;
  tabId: string;
  startedAt: number;
  /** Wann das letzte Leerzeichen ging. */
  sentAt: number;
  sent: number;
  /** Claude hat gezeigt, dass es zuhört. */
  heard: boolean;
  cancel: CancelTimer | null;
}

/** Höchstens eine Aufnahme zugleich: THub hält eine Taste, und der Nutzer hat ein Mikrofon. */
export class Dictation {
  private current: Run | null = null;
  private runs = 0;
  /** Die letzte beendete Aufnahme, solange ihre Leerzeichen noch entfernt werden dürfen. */
  private ended: { run: number; tabId: string; left: number; cancel: CancelTimer } | null = null;
  /** Das Enter nach einer Aufnahme, das auf Claudes Text wartet. */
  private enter: { run: number; tabId: string; prompted: boolean; cancel: CancelTimer } | null = null;

  constructor(private readonly deps: DictationDeps) {}

  /** Der Tab, in dem gerade eine Aufnahme läuft oder beginnt oder ein Enter wartet. */
  get tabId(): string | null {
    return this.current?.tabId ?? this.enter?.tabId ?? null;
  }

  /**
   * Eine Aufnahme läuft, ihr Enter wartet, oder ihre Leerzeichen können noch entfernt werden: Solange wird Claudes Bild
   * gebraucht.
   */
  get busy(): boolean {
    return this.current !== null || this.enter !== null || this.ended !== null;
  }

  /** Beginnt eine Aufnahme; ob der Tab dafür taugt, prüft der Aufrufer. Das erste Leerzeichen geht sofort. */
  start(tabId: string): void {
    this.stop('stopped');
    this.close();
    const now = this.deps.clock.now();
    const run: Run = { run: ++this.runs, tabId, startedAt: now, sentAt: now, sent: 0, heard: false, cancel: null };
    this.current = run;
    this.deps.emit({ phase: 'starting', run: run.run, tabId });
    this.tick(run);
  }

  /**
   * Beendet die laufende Aufnahme: Claude hört keine Wiederholung mehr und nimmt den Text auf. Wartet schon ihr Enter,
   * hebt jeder Grund es auf.
   */
  stop(reason: DictationEnd): void {
    const run = this.current;
    if (!run) {
      this.finish(reason === 'waiting' ? 'waiting' : 'canceled');
      return;
    }
    this.current = null;
    if (reason === 'enter') {
      const cancel = this.deps.clock.schedule(SUBMIT_LIMIT_MS, () => this.finish('late'));
      this.enter = { run: run.run, tabId: run.tabId, prompted: false, cancel };
    }
    run.cancel?.();
    run.cancel = null;
    const recorded = run.heard;
    // Hat Claude aufgenommen, hat es die Leerzeichen selbst entfernt, ausser es hörte von sich aus auf.
    if (run.sent > 0 && ERASABLE_ENDS.has(reason) && (!recorded || reason === 'lost')) {
      const cancel = this.deps.clock.schedule(ERASE_WINDOW_MS, () => this.close());
      this.ended = { run: run.run, tabId: run.tabId, left: run.sent, cancel };
    }
    this.deps.emit({ phase: 'ended', run: run.run, tabId: run.tabId, reason, recorded, sent: run.sent });
  }

  /** Beendet die Aufnahme, sobald etwas gegen sie spricht, ohne auf das nächste Leerzeichen zu warten. */
  check(): void {
    const reason = this.tabId && this.deps.blocked(this.tabId);
    if (reason) this.stop(reason);
  }

  /** Enter während der Aufnahme: beenden, und der Text geht ab, sobald er fertig dasteht. Ein zweites ändert nichts. */
  submit(): void {
    if (this.current) this.stop('enter');
  }

  /**
   * Was die Oberfläche nach der Aufnahme in der Eingabe sieht. Bei `ready` geht genau ein Enter ab, wenn jetzt noch alles
   * stimmt. Hat sich das Bild gerade eben geändert, geschieht nichts: Die Oberfläche sieht noch einmal hin.
   */
  text(runId: number, text: DictationText): void {
    const enter = this.enter;
    if (!enter || enter.run !== runId) return;
    const blocked = this.deps.blocked(enter.tabId);
    if (blocked) {
      this.finish(blocked === 'waiting' ? 'waiting' : 'canceled');
    } else if (text === 'gone') {
      this.finish('waiting');
    } else if (text === 'cleared') {
      this.finish(enter.prompted ? 'taken' : 'empty');
    } else if (text !== 'ready') {
      this.finish(text);
    } else if (!this.deps.justChanged(enter.tabId)) {
      // Erst aufheben, dann schreiben: Was das Schreiben auch auslöst, ein zweites geht nie ab.
      this.finish('sent');
      this.deps.write(enter.tabId, ENTER);
    }
  }

  /**
   * Claude hat in diesem Tab einen Prompt angenommen. Stand gesprochener Text da und ist weg, war er es (`autoSubmit`).
   * Das wartende Enter hebt es nicht auf: Es kann auch ein früherer Prompt aus der Warteschlange sein.
   */
  prompted(tabId: string): void {
    if (this.enter?.tabId === tabId) this.enter.prompted = true;
  }

  private finish(result: SubmitResult): void {
    const { enter } = this;
    if (!enter) return;
    enter.cancel();
    this.enter = null;
    this.deps.emit({ phase: 'submitted', run: enter.run, tabId: enter.tabId, result });
  }

  /**
   * Eine Eingabe des Nutzers geht an diesen Tab. Sie beendet die Aufnahme, und danach entfernt THub nichts mehr: Links vom
   * Cursor kann jetzt Text des Nutzers stehen, den die Oberfläche noch nicht kennt.
   */
  input(tabId: string): void {
    if (this.tabId === tabId) this.stop('input');
    if (this.ended?.tabId === tabId) this.close();
  }

  /** Ab jetzt entfernt der Kern zur letzten Aufnahme nichts mehr; die Oberfläche soll nicht darauf warten. */
  private close(): void {
    const { ended } = this;
    if (!ended) return;
    ended.cancel();
    this.ended = null;
    this.deps.emit({ phase: 'closed', run: ended.run });
  }

  /** Was die Oberfläche zu dieser Aufnahme im Bild sieht. */
  seen(runId: number, sign: DictationSign): void {
    const run = this.current;
    if (!run || run.run !== runId) return;
    switch (sign) {
      case 'recording':
        if (run.heard) return;
        run.heard = true;
        this.deps.emit({ phase: 'recording', run: run.run, tabId: run.tabId });
        return;
      // Die Leerzeichen sind Text: Claude hörte nie zu oder hörte von sich aus auf (Fehler, Grenze). Oder es hängt.
      case 'typing':
      case 'silent':
        this.stop(run.heard ? 'lost' : 'notStarted');
        return;
      // Liefen die Leerzeichen weiter, begänne die nächste Aufnahme, ohne dass jemand geklickt hat.
      case 'ended':
        this.stop('lost');
        return;
      // Dort wählte die Leertaste womöglich etwas aus.
      case 'gone':
        this.stop('waiting');
        return;
    }
  }

  /**
   * Entfernt bis zu `count` eigene Leerzeichen der zuletzt beendeten Aufnahme. Wie viele noch links vom Cursor stehen, hat
   * die Oberfläche im Bild abgelesen; der Kern lässt nie mehr zu, als er geschickt hat. Entfernt er nichts, meldet er
   * `closed`: Die Oberfläche wartete sonst auf Rücktasten, die nie kommen.
   */
  erase(runId: number, count: number): void {
    const ended = this.ended;
    if (!ended || ended.run !== runId) {
      this.deps.emit({ phase: 'closed', run: runId });
      return;
    }
    const erased = Number.isInteger(count) && count > 0 ? Math.min(count, ended.left) : 0;
    if (erased === 0 || this.deps.eraseBlocked(ended.tabId)) {
      this.close();
      return;
    }
    ended.left -= erased;
    this.deps.write(ended.tabId, BACKSPACE.repeat(erased));
  }

  private tick(run: Run): void {
    run.cancel = null;
    // Ein Empfänger der Meldung kann die Aufnahme schon wieder beendet haben.
    if (this.current !== run) return;
    const now = this.deps.clock.now();
    const reason = this.deps.blocked(run.tabId) ?? this.expired(run, now);
    if (reason) {
      this.stop(reason);
      return;
    }
    run.sent++;
    run.sentAt = now;
    // Zuerst den nächsten vormerken: Wirft das Schreiben, endet die Aufnahme trotzdem über die nächste Prüfung.
    const pause = run.sent === 1 ? REPEAT_DELAY_MS : SPACE_INTERVAL_MS;
    run.cancel = this.deps.clock.schedule(pause, () => this.tick(run));
    this.deps.write(run.tabId, ' ');
  }

  private expired(run: Run, now: number): DictationEnd | null {
    if (now - run.sentAt > GAP_MS) return 'lost';
    return now - run.startedAt >= MAX_RECORDING_MS ? 'limit' : null;
  }
}
