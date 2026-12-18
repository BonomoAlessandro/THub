// Der Ablauf einer Aufnahme über den Sprach-Knopf (Ticket 81), ohne Electron und ohne DOM. Das Diktat macht Claude Code:
// Es nimmt auf, solange die Leertaste gehalten wird, und erkennt das an schnell aufeinanderfolgenden Leerzeichen. THub
// hält die Taste für den Nutzer und schickt Leerzeichen im Takt der Tastenwiederholung von Windows.
//
// Warum im Kern und nicht in der Oberfläche:
// - Chromium bremst Zeitgeber eines verdeckten oder minimierten Fensters auf rund eine Sekunde. Claude hielte die Taste
//   dann für losgelassen, und die Aufnahme bräche beim Wechsel in ein anderes Programm ab.
// - Was die Aufnahme beenden muss (Rückfrage von Claude, Ende von Claude oder der Shell, anderer Tab, steuernder Gast,
//   Einstellung), weiss der Kern zuerst. Er prüft es vor jedem Leerzeichen, im selben Schritt: Dazwischen kann sich
//   nichts ändern, und ein Leerzeichen geht nie an eine Stelle, die nicht mehr stimmt.
// - Die Oberfläche kann neu laden oder hängen; der Takt darf nicht von ihr abhängen. Sie meldet nur, was in Claudes
//   Fusszeile steht: Das Bild des Terminals hat nur sie.

import { SPACE_INTERVAL_MS } from '../../shared/dictation';
import type { DictationEnd, DictationFooter, DictationState } from '../../shared/types';
import type { CancelTimer, Clock } from './ports';

/** Steht so lange gar nichts vom Diktat in der Fusszeile, beginnt keine Aufnahme. Bis dahin sind es rund 30 Leerzeichen. */
export const START_SILENT_MS = 1000;
/** Steht dort „keep holding…“, bekommt Claude insgesamt so lange, bis es aufnimmt. */
export const START_TIMEOUT_MS = 2500;
/** Nach 10 Minuten ist in jedem Fall Schluss, etwa wenn der Nutzer die Aufnahme vergisst. */
export const MAX_RECORDING_MS = 10 * 60_000;
/**
 * Kam so lange kein Leerzeichen (Ruhezustand, blockierter Hauptprozess), hat Claude die Taste längst für losgelassen
 * gehalten. Weitere Leerzeichen begännen eine neue Aufnahme, die niemand wollte.
 */
export const GAP_MS = 1000;
/** So lange nach dem Ende darf die Oberfläche die eigenen Leerzeichen noch entfernen lassen. */
export const ERASE_WINDOW_MS = 10_000;
/**
 * Nach diesen Enden können eigene Leerzeichen in der Eingabe stehen, die THub wegräumen darf. Nach einer Eingabe des
 * Nutzers, in einer Rückfrage und ohne Claude rührt es nichts mehr an.
 */
const ERASABLE_ENDS: ReadonlySet<DictationEnd> = new Set(['notStarted', 'stopped', 'tab', 'setting', 'lost']);

/** Die Rücktaste, wie xterm.js sie schickt. */
const BACKSPACE = '\x7f';

export interface DictationDeps {
  clock: Clock;
  /** Schickt Zeichen an den Tab, auf demselben Weg wie getippte Tasten. */
  write(tabId: string, data: string): void;
  /** Warum in diesem Tab jetzt nicht aufgenommen werden darf; `null`, wenn nichts dagegen spricht. */
  blocked(tabId: string): DictationEnd | null;
  /** Ob in diesem Tab jetzt keine Rücktaste ankommen darf (Rückfrage, Claude weg, ein Gast steuert). */
  eraseBlocked(tabId: string): boolean;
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
  /** Was die Oberfläche zuletzt in der Fusszeile sah; `gone`, solange noch nichts dort stand. */
  footer: DictationFooter;
  cancel: CancelTimer | null;
}

/** Höchstens eine Aufnahme zugleich: THub hält eine Taste, und der Nutzer hat ein Mikrofon. */
export class Dictation {
  private current: Run | null = null;
  private runs = 0;
  /** Die letzte beendete Aufnahme, solange ihre Leerzeichen noch entfernt werden dürfen. */
  private ended: { run: number; tabId: string; left: number; cancel: CancelTimer } | null = null;

  constructor(private readonly deps: DictationDeps) {}

  /** Der Tab, in dem gerade eine Aufnahme läuft oder beginnt. */
  get tabId(): string | null {
    return this.current?.tabId ?? null;
  }

  /** Eine Aufnahme läuft, oder ihre Leerzeichen können noch entfernt werden: Solange wird Claudes Bild gebraucht. */
  get busy(): boolean {
    return this.current !== null || this.ended !== null;
  }

  /** Beginnt eine Aufnahme; ob der Tab dafür taugt, prüft der Aufrufer. Das erste Leerzeichen geht sofort. */
  start(tabId: string): void {
    this.stop('stopped');
    this.close();
    const now = this.deps.clock.now();
    const run: Run = { run: ++this.runs, tabId, startedAt: now, sentAt: now, sent: 0, footer: 'gone', cancel: null };
    this.current = run;
    this.deps.emit({ phase: 'starting', run: run.run, tabId });
    this.tick(run);
  }

  /** Beendet die laufende Aufnahme: Claude hört keine Wiederholung mehr und nimmt den Text auf. */
  stop(reason: DictationEnd): void {
    const run = this.current;
    if (!run) return;
    this.current = null;
    run.cancel?.();
    run.cancel = null;
    const recorded = run.footer === 'recording';
    // Hat Claude aufgenommen, hat es die Leerzeichen selbst entfernt, ausser es hörte von sich aus auf.
    if (run.sent > 0 && ERASABLE_ENDS.has(reason) && (!recorded || reason === 'lost')) {
      const cancel = this.deps.clock.schedule(ERASE_WINDOW_MS, () => this.close());
      this.ended = { run: run.run, tabId: run.tabId, left: run.sent, cancel };
    }
    this.deps.emit({ phase: 'ended', run: run.run, tabId: run.tabId, reason, recorded, sent: run.sent });
  }

  /** Beendet die Aufnahme, sobald etwas gegen sie spricht, ohne auf das nächste Leerzeichen zu warten. */
  check(): void {
    const reason = this.current && this.deps.blocked(this.current.tabId);
    if (reason) this.stop(reason);
  }

  /**
   * Eine Eingabe des Nutzers geht an diesen Tab. Sie beendet die Aufnahme, und danach entfernt THub nichts mehr: Links vom
   * Cursor kann jetzt Text des Nutzers stehen, den die Oberfläche noch nicht kennt.
   */
  input(tabId: string): void {
    if (this.current?.tabId === tabId) this.stop('input');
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

  /** Was die Oberfläche zu dieser Aufnahme in Claudes Fusszeile sieht. */
  seen(runId: number, footer: DictationFooter): void {
    const run = this.current;
    if (!run || run.run !== runId || run.footer === footer) return;
    if (run.footer === 'recording') {
      // Claude hat die Aufnahme selbst beendet (Fehler, Grenze, anderes Fenster). Auch „keep holding…“ heisst das: Die
      // Leerzeichen, die danach noch kamen, sehen aus wie eine neu gehaltene Taste. Liefen sie weiter, begänne die
      // nächste Aufnahme, ohne dass jemand geklickt hat.
      this.stop('lost');
      return;
    }
    // Vor dem Beginn zählt die Frist (`expired`); dass noch nichts dasteht, ändert nichts.
    if (footer === 'gone') return;
    run.footer = footer;
    if (footer === 'recording') this.deps.emit({ phase: 'recording', run: run.run, tabId: run.tabId });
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
    run.cancel = this.deps.clock.schedule(SPACE_INTERVAL_MS, () => this.tick(run));
    this.deps.write(run.tabId, ' ');
  }

  private expired(run: Run, now: number): DictationEnd | null {
    if (now - run.sentAt > GAP_MS) return 'lost';
    const age = now - run.startedAt;
    if (age >= MAX_RECORDING_MS) return 'limit';
    if (run.footer === 'recording') return null;
    return age >= (run.footer === 'warming' ? START_TIMEOUT_MS : START_SILENT_MS) ? 'notStarted' : null;
  }
}
