// Die Seite der Oberfläche einer Aufnahme über den Sprach-Knopf (Ticket 81), ohne DOM und ohne React. Den Takt der
// Leerzeichen führt der Kern (src/main/workspace/dictation.ts). Nur hier gibt es das Bild des Terminals; deshalb
//
// - prüft sie beim Klick, ob Claudes Eingabe im Bild steht und den Cursor hat,
// - liest sie Claudes Fusszeile und meldet dem Kern, ob die Aufnahme läuft oder verschwunden ist,
// - misst sie nach einer Aufnahme, die nie begann, welche Leerzeichen von THub noch in der Eingabe stehen, und lässt
//   genau diese entfernen.

import { SPACE_INTERVAL_MS } from '../../shared/dictation';
import type { DictationFooter, DictationState, WorkspaceCommand } from '../../shared/types';
import {
  addedBlanks,
  cursorInPrompt,
  dictationFooter,
  findClaudePrompt,
  markCaret,
  ownBlanks,
  sameCaret,
  type CaretMark,
  type PromptScreen,
} from './claudePrompt';

/** Nach einer Änderung im Terminal wertet sie höchstens so oft aus. */
export const EVALUATE_MS = 30;
/**
 * „listening…“ muss so lange fehlen, bis die Aufnahme als verschwunden gilt: Claude zeichnet laufend neu. Steht auch
 * keine Eingabe mehr da, ist wohl eine Rückfrage oder ein Menü aufgegangen, und es eilt.
 */
export const FOOTER_GONE_MS = 250;
export const PROMPT_GONE_MS = 100;
/**
 * Entfernt wird erst, wenn das Bild so lange gleich blieb: kurz, wenn die Leerzeichen als Text dastehen, länger, wenn
 * Claude die Taste für gehalten hielt und die Aufnahme wieder aufgab.
 */
export const ERASE_SETTLE_MS = 300;
export const ERASE_UNSURE_MS = 1500;
/**
 * Stehen so viele Leerzeichen am Stück in der Eingabe, nimmt Claude sie als Text: Beim Beginn einer Aufnahme tippt es
 * nur die ersten paar. Weniger beweisen nichts, denn Claude kann hängen und die übrigen noch vor sich haben. Begänne es
 * danach doch eine Aufnahme, entfernte es seine Leerzeichen selbst, und die Rücktaste träfe den Text des Nutzers.
 */
export const TEXT_PROOF_BLANKS = 10;
/** Danach bleibt stehen, was noch dasteht. */
export const ERASE_GIVE_UP_MS = 6000;
/** So lange steht der Hinweis über dem Knopf. */
export const NOTICE_MS = 10_000;

/** Hinweis über dem Knopf: Das Diktat ist nicht eingeschaltet, oder Claude hat nicht zu hören begonnen. */
export type VoiceNoticeKind = 'notReady' | 'notStarted';

/** Was der Knopf zeigt. */
export interface VoiceView {
  /** Die Aufnahme, die beginnt oder läuft. */
  active: { tabId: string; phase: 'starting' | 'recording' } | null;
  notice: { tabId: string; kind: VoiceNoticeKind } | null;
}

export interface DictationClientDeps {
  send(command: WorkspaceCommand): void;
  /** Der Bildschirm des Programms in diesem Tab; `null` ohne Ansicht. */
  screen(tabId: string): PromptScreen | null;
  now(): number;
  schedule(ms: number, callback: () => void): () => void;
  /** Die Anzeige (`view`) hat sich geändert. */
  changed(): void;
}

interface Active {
  tabId: string;
  /** `null`, bis der Kern geantwortet hat. */
  run: number | null;
  phase: 'starting' | 'recording';
  /** Die Schreibmarke beim Klick, also bevor ein Leerzeichen ging. */
  before: CaretMark | null;
  /** Was dem Kern zuletzt gemeldet wurde. */
  reported: DictationFooter;
  /** Seit wann „listening…“ fehlt. */
  goneSince: number | null;
  /** Die Schreibmarke, als „listening…“ zuletzt dastand, und wann. */
  heard: { mark: CaretMark; at: number } | null;
}

interface Cleanup {
  tabId: string;
  run: number;
  before: CaretMark;
  /** Wie viele Leerzeichen von THub höchstens noch dastehen. */
  left: number;
  until: number;
  /** Das zuletzt gemessene Bild und seit wann es gleich ist. */
  mark: CaretMark | null;
  since: number;
  /** Nach einer Rücktaste: Bis die Schreibmarke so weit zurück ist, geht keine weitere. */
  awaiting: { row: number; col: number } | null;
  /**
   * Die Fusszeile zeigte das Diktat und zeigt es nicht mehr: Claude hat das Loslassen bemerkt, also alle Leerzeichen
   * davor verarbeitet.
   */
  released: boolean;
  /** Es ist belegt, dass die Leerzeichen in der Eingabe von THub sind und keines mehr aussteht. */
  proven: boolean;
}

const IDLE: VoiceView = { active: null, notice: null };

export class DictationClient {
  view: VoiceView = IDLE;
  private active: Active | null = null;
  private cleanup: Cleanup | null = null;
  private cancelEvaluate: (() => void) | null = null;
  private evaluateAt = 0;
  private cancelNotice: (() => void) | null = null;

  constructor(private readonly deps: DictationClientDeps) {}

  /** Klick auf den Knopf: beginnen oder beenden. */
  toggle(tabId: string): void {
    if (this.active) {
      // Auch bevor der Kern geantwortet hat: Er bekommt beide Befehle in dieser Reihenfolge.
      this.deps.send({ type: 'dictationStop' });
      return;
    }
    const before = this.inputAt(tabId);
    if (!before) return;
    // Solange Leerzeichen der vorigen Aufnahme oder ihre Rücktasten noch unterwegs sein können oder eines dasteht, ist
    // der Anfang nicht zu messen; gleich sind sie weg.
    if (this.cleanup?.tabId === tabId && !this.settled(this.cleanup, before)) return;
    this.cleanup = null;
    this.setNotice(null);
    this.active = { tabId, run: null, phase: 'starting', before, reported: 'gone', goneSince: null, heard: null };
    this.deps.send({ type: 'dictationStart', tabId });
    this.show();
  }

  /** Der Knopf dieses Tabs ist verschwunden: anderer Tab, anderer Rechner, eingeklappt. Ohne ihn keine Aufnahme. */
  buttonGone(tabId: string): void {
    if (this.active?.tabId === tabId) this.deps.send({ type: 'dictationStop' });
    if (this.view.notice?.tabId === tabId) this.setNotice(null);
  }

  dismissNotice(): void {
    this.setNotice(null);
  }

  /** Der Kern meldet einen Schritt der Aufnahme. */
  event(state: DictationState): void {
    switch (state.phase) {
      case 'starting':
        if (this.active?.tabId === state.tabId && this.active.run === null) this.active.run = state.run;
        else {
          const { tabId, run } = state;
          this.active = { tabId, run, phase: 'starting', before: null, reported: 'gone', goneSince: null, heard: null };
        }
        this.evaluateIn(0);
        break;
      case 'recording':
        if (this.active?.run === state.run) this.active.phase = 'recording';
        break;
      case 'refused':
        this.active = null;
        if (state.reason === 'notReady') this.setNotice({ tabId: state.tabId, kind: 'notReady' });
        break;
      case 'ended': {
        const ended = this.active?.run === state.run ? this.active : null;
        if (!ended) break;
        this.active = null;
        if (state.reason === 'notStarted') this.setNotice({ tabId: state.tabId, kind: 'notStarted' });
        this.cleanup = this.cleanupAfter(ended, state);
        if (this.cleanup) this.evaluateIn(0);
        break;
      }
    }
    this.show();
  }

  /** Im Terminal dieses Tabs hat sich etwas geändert. */
  screenChanged(tabId: string): void {
    if (tabId === this.active?.tabId || tabId === this.cleanup?.tabId) this.evaluateIn(EVALUATE_MS);
  }

  dispose(): void {
    if (this.active) this.deps.send({ type: 'dictationStop' });
    this.active = null;
    this.cleanup = null;
    this.cancelEvaluate?.();
    this.cancelEvaluate = null;
    this.cancelNotice?.();
    this.cancelNotice = null;
  }

  // ---------- Fusszeile ----------

  /** Wertet spätestens in `ms` Millisekunden aus; eine frühere Anmeldung gilt. */
  private evaluateIn(ms: number): void {
    const at = this.deps.now() + ms;
    if (this.cancelEvaluate) {
      if (this.evaluateAt <= at) return;
      this.cancelEvaluate();
    }
    this.evaluateAt = at;
    this.cancelEvaluate = this.deps.schedule(ms, () => {
      this.cancelEvaluate = null;
      if (this.active) this.readFooter(this.active);
      else if (this.cleanup) this.cleanStep(this.cleanup);
    });
  }

  private readFooter(active: Active): void {
    if (active.run === null) return;
    const now = this.deps.now();
    const screen = this.deps.screen(active.tabId);
    const prompt = screen && findClaudePrompt(screen);
    const footer = screen ? dictationFooter(screen, prompt) : 'gone';
    if (footer !== 'gone') {
      active.goneSince = null;
      if (footer === 'recording' && screen && prompt && cursorInPrompt(screen, prompt)) {
        active.heard = { mark: markCaret(screen, prompt), at: now };
      }
      if (active.reported !== 'recording' && active.reported !== footer) this.report(active, footer);
      return;
    }
    if (active.reported !== 'recording') return;
    active.goneSince ??= now;
    const left = active.goneSince + (prompt ? FOOTER_GONE_MS : PROMPT_GONE_MS) - now;
    if (left > 0) this.evaluateIn(left);
    else this.report(active, 'gone');
  }

  private report(active: Active, footer: DictationFooter): void {
    active.reported = footer;
    if (active.run !== null) this.deps.send({ type: 'dictationSeen', run: active.run, footer });
  }

  // ---------- Eigene Leerzeichen entfernen ----------

  /**
   * Was nach dieser Aufnahme wegzuräumen ist. Hat Claude sie angenommen, hat es die Leerzeichen selbst entfernt. Endete
   * sie aber von Claude aus, gingen bis zur Meldung noch welche, und die landen als Text in der Eingabe.
   */
  private cleanupAfter(ended: Active, state: Extract<DictationState, { phase: 'ended' }>): Cleanup | null {
    const now = this.deps.now();
    let before = ended.before;
    let left = state.sent;
    if (state.recorded) {
      if (state.reason !== 'lost' || !ended.heard) return null;
      before = ended.heard.mark;
      left = Math.min(left, Math.ceil((now - ended.heard.at) / SPACE_INTERVAL_MS) + 1);
    } else if (!['notStarted', 'stopped', 'tab', 'setting', 'lost'].includes(state.reason)) {
      // Nach einer Eingabe des Nutzers, in einer Rückfrage und ohne Claude rührt THub nichts mehr an.
      return null;
    }
    if (!before || left === 0) return null;
    const { tabId, run } = state;
    const released = ended.reported !== 'gone' || state.recorded;
    const until = now + ERASE_GIVE_UP_MS;
    return { tabId, run, before, left, until, mark: null, since: now, awaiting: null, released, proven: false };
  }

  private cleanStep(cleanup: Cleanup): void {
    const now = this.deps.now();
    if (now >= cleanup.until) {
      // Ist noch eine Rücktaste unterwegs, hängt Claude. Bis sie ankommt, beginnt auch keine neue Aufnahme: Sie träfe
      // sonst mitten in deren Leerzeichen. Entfernt wird danach nichts mehr.
      const last = this.inputAt(cleanup.tabId);
      if (last && eraseInFlight(cleanup, last)) this.evaluateIn(ERASE_UNSURE_MS);
      else this.cleanup = null;
      return;
    }
    const wait = (ms: number): void => this.evaluateIn(Math.max(EVALUATE_MS, Math.min(ms, cleanup.until - now)));
    // `null` auch, solange die Fusszeile noch etwas vom Diktat zeigt: Dann entfernt Claude die Leerzeichen selbst.
    const mark = this.inputAt(cleanup.tabId);
    if (!mark && this.footerAt(cleanup.tabId) !== 'gone') cleanup.released = true;
    if (!mark || !cleanup.mark || !sameMark(mark, cleanup.mark)) {
      cleanup.mark = mark;
      cleanup.since = now;
      wait(ERASE_SETTLE_MS);
      return;
    }
    if (eraseInFlight(cleanup, mark)) {
      wait(ERASE_SETTLE_MS);
      return;
    }
    const own = ownBlanks(cleanup.before, mark, cleanup.left);
    if (addedBlanks(cleanup.before, mark) >= Math.min(cleanup.left, TEXT_PROOF_BLANKS)) cleanup.proven = true;
    const settle = own > 0 && cleanup.proven ? ERASE_SETTLE_MS : ERASE_UNSURE_MS;
    const steady = now - cleanup.since;
    // Nach einer Rücktaste ist nichts mehr unterwegs, und die Schreibmarke steht wieder am Anfang: fertig.
    const done = own === 0 && (cleanup.left === 0 || (cleanup.awaiting !== null && sameCaret(cleanup.before, mark)));
    if (!done && steady < settle) {
      wait(settle - steady);
      return;
    }
    // Ohne Beleg bleiben sie stehen: Ein Leerzeichen zu viel stört weniger als ein Zeichen zu wenig.
    if (own === 0 || !(cleanup.proven || cleanup.released)) {
      this.cleanup = null;
      return;
    }
    // Nach dem ersten Schritt ist belegt, woher sie kommen; über einen Umbruch braucht es mehrere.
    cleanup.proven = true;
    cleanup.left -= own;
    cleanup.mark = null;
    cleanup.awaiting = { row: mark.row, col: mark.col - own };
    this.deps.send({ type: 'dictationErase', run: cleanup.run, count: own });
    wait(EVALUATE_MS);
  }

  /**
   * Ob nach kurzer Ruhe kein eigenes Leerzeichen dasteht und keine Rücktaste unterwegs ist: Dann wartet das Aufräumen
   * nur noch zur Sicherheit, und ein neuer Klick geht vor.
   */
  private settled(cleanup: Cleanup, mark: CaretMark): boolean {
    return (
      cleanup.awaiting === null &&
      cleanup.mark !== null &&
      sameMark(cleanup.mark, mark) &&
      this.deps.now() - cleanup.since >= ERASE_SETTLE_MS &&
      ownBlanks(cleanup.before, mark, cleanup.left) === 0
    );
  }

  /** Die Schreibmarke in Claudes Eingabe; `null`, wenn sie dort nicht steht oder Claude gerade aufnimmt. */
  private inputAt(tabId: string): CaretMark | null {
    const screen = this.deps.screen(tabId);
    const prompt = screen && findClaudePrompt(screen);
    if (!screen || !prompt || !cursorInPrompt(screen, prompt)) return null;
    return dictationFooter(screen, prompt) === 'gone' ? markCaret(screen, prompt) : null;
  }

  private footerAt(tabId: string): DictationFooter {
    const screen = this.deps.screen(tabId);
    return screen ? dictationFooter(screen, findClaudePrompt(screen)) : 'gone';
  }

  // ---------- Anzeige ----------

  private setNotice(notice: VoiceView['notice']): void {
    this.cancelNotice?.();
    this.cancelNotice = notice && this.deps.schedule(NOTICE_MS, () => this.setNotice(null));
    if (notice === this.view.notice) return;
    this.view = { ...this.view, notice };
    this.deps.changed();
  }

  private show(): void {
    const active = this.active && { tabId: this.active.tabId, phase: this.active.phase };
    if (active?.tabId === this.view.active?.tabId && active?.phase === this.view.active?.phase) return;
    this.view = { ...this.view, active };
    this.deps.changed();
  }
}

/** Die letzte Rücktaste ist noch nicht im Bild angekommen; ein geänderter Text heisst, dass Claude weiterläuft. */
function eraseInFlight({ awaiting, before }: Cleanup, mark: CaretMark): boolean {
  if (!awaiting || mark.text !== before.text || mark.cols !== before.cols) return false;
  return mark.row > awaiting.row || (mark.row === awaiting.row && mark.col > awaiting.col);
}

function sameMark(a: CaretMark, b: CaretMark): boolean {
  return sameCaret(a, b) && a.blanks === b.blanks && a.bounded === b.bounded;
}
