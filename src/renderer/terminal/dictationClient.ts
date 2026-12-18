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
  overflowRule,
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
 * Stehen so viele Leerzeichen am Stück in der Eingabe und in der Fusszeile nichts vom Diktat, nimmt Claude sie als Text:
 * Beim Beginn einer Aufnahme tippt es laut Dokumentation nur die ersten paar und zeigt dazu „keep holding…“. Weniger
 * beweisen nichts, denn Claude kann hängen und die übrigen noch vor sich haben. Begänne es danach doch eine Aufnahme,
 * entfernte es seine Leerzeichen selbst, und die Rücktaste träfe den Text des Nutzers.
 *
 * Nach einem Abbruch durch Claude gehen bis zur Meldung 7 bis 9 (`FOOTER_GONE_MS`); die Schwelle liegt darunter.
 */
export const TEXT_PROOF_BLANKS = 6;
/** Danach bleibt stehen, was noch dasteht. */
export const ERASE_GIVE_UP_MS = 6000;
/**
 * So lange wartet das Aufräumen höchstens auf eine Rücktaste, die im Bild nicht ankommt; dann gibt es auf, und der Knopf
 * geht wieder. Gefährlich ist das nicht: Claude verarbeitet alles der Reihe nach, die alte Rücktaste trifft also die
 * alten Leerzeichen, bevor die einer neuen Aufnahme kommen.
 */
export const ERASE_FLIGHT_MAX_MS = 3000;
/**
 * Gibt Claude so lange nach einer Eingabe etwas aus, hat es sie verarbeitet: Wer zeichnet, hat auch die Tasten davor
 * gelesen. Gilt für Tasten des Nutzers wie für die Leerzeichen von THub.
 */
export const INPUT_ECHO_MS = 250;
/** So lange wartet ein Klick, bis Claudes Eingabe bereit ist: Beim Zeichnen steht der Cursor kurz anderswo. */
export const CLICK_WAIT_MS = 1500;
/** So lange steht der Hinweis über dem Knopf. */
export const NOTICE_MS = 10_000;

/**
 * Hinweis über dem Knopf: Das Diktat ist nicht eingeschaltet (`notReady`), Claude hat nicht zu hören begonnen
 * (`notStarted`), oder seine Eingabe war beim Klick nicht bereit (`notNow`).
 */
export type VoiceNoticeKind = 'notReady' | 'notStarted' | 'notNow';

/** Was der Knopf zeigt. */
export interface VoiceView {
  /** Die Aufnahme, die beginnt oder läuft, auch ein Klick, der noch auf Claudes Eingabe wartet. */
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
  /** Wie viele Zeichen des Nutzers beim Klick womöglich noch nicht im Bild waren. */
  doubt: number;
  /** Was dem Kern zuletzt gemeldet wurde. */
  reported: DictationFooter;
  /** Seit wann „listening…“ fehlt. */
  goneSince: number | null;
  /** Als die Fusszeile zuletzt etwas vom Diktat zeigte, war das `❯` schon aus dem Bild (lange Eingabe). */
  overflowed: boolean;
  /** Die Schreibmarke, als „listening…“ zuletzt dastand, und wann. */
  heard: { mark: CaretMark; at: number } | null;
}

/** Zu Beginn: Von der Aufnahme ist noch nichts in der Fusszeile zu sehen. */
const UNHEARD = { reported: 'gone', goneSince: null, overflowed: false, heard: null } as const;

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
  awaiting: Erasing | null;
  /** Der Kern entfernt nichts mehr (`closed`); gewartet wird nur noch auf die Rücktaste, die schon unterwegs ist. */
  closed: boolean;
  /** Wann die Aufnahme endete, also spätestens das letzte Leerzeichen ging. */
  endedAt: number;
  /**
   * Claude hat alle Leerzeichen gelesen: Es hat danach noch etwas ausgegeben (`INPUT_ECHO_MS`), oder die Fusszeile zeigte
   * das Diktat noch nach dem Ende, und Claude nahm es weg. Dass „listening…“ schon vorher verschwand, belegt das nicht:
   * Danach gingen noch Leerzeichen, und Claude kann mit ihnen im Puffer hängen.
   */
  released: boolean;
  /**
   * Wie viele Zeichen des Nutzers `before` noch nicht zeigt. Ein Leerzeichen oder ein Pfeil darunter verschiebt die
   * Schreibmarke, ohne dass der Text sich ändert, und sähe aus wie ein Leerzeichen von THub.
   */
  doubt: number;
  /** Es ist belegt, dass die Leerzeichen in der Eingabe von THub sind und keines mehr aussteht. */
  proven: boolean;
}

/** Eine Rücktaste, die unterwegs ist. */
interface Erasing {
  /** Wo die Schreibmarke danach steht. */
  row: number;
  col: number;
  /** Das Bild, als sie ging, und wann. */
  from: CaretMark;
  at: number;
}

const IDLE: VoiceView = { active: null, notice: null };

export class DictationClient {
  view: VoiceView = IDLE;
  private active: Active | null = null;
  private cleanup: Cleanup | null = null;
  /** Ein Klick, der auf Claudes Eingabe wartet, und bis wann. */
  private click: { tabId: string; until: number } | null = null;
  /** Eingaben des Nutzers je Tab, deren Wirkung noch nicht im Bild belegt ist: wie viele Zeichen, und wann die letzte. */
  private readonly unseen = new Map<string, { length: number; at: number }>();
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
    if (this.click) {
      this.dropClick();
      return;
    }
    this.setNotice(null);
    if (!this.begin(tabId)) {
      this.click = { tabId, until: this.deps.now() + CLICK_WAIT_MS };
      this.evaluateIn(EVALUATE_MS);
    }
    this.show();
  }

  /**
   * Beginnt eine Aufnahme, wenn Claudes Eingabe dafür bereit ist.
   * @returns `false`, wenn der Klick noch warten muss
   */
  private begin(tabId: string): boolean {
    const before = this.inputAt(tabId);
    if (!before) return false;
    // Solange Leerzeichen der vorigen Aufnahme oder ihre Rücktasten noch unterwegs sein können oder eines dasteht, ist
    // der Anfang nicht zu messen; gleich sind sie weg.
    if (this.cleanup?.tabId === tabId && !this.settled(this.cleanup, before)) return false;
    this.cleanup = null;
    const doubt = this.unseen.get(tabId)?.length ?? 0;
    this.active = { tabId, run: null, phase: 'starting', before, doubt, ...UNHEARD };
    this.deps.send({ type: 'dictationStart', tabId });
    return true;
  }

  /**
   * Der Nutzer hat in diesem Tab etwas eingegeben: Ein Klick, der noch wartet, verfällt. Eine laufende Aufnahme und das
   * Aufräumen beendet der Kern, der dieselbe Eingabe bekommt. Bis Claude sie verarbeitet hat, stimmt das Bild nicht.
   */
  userInput(tabId: string, data: string): void {
    this.unseen.set(tabId, { length: (this.unseen.get(tabId)?.length ?? 0) + data.length, at: this.deps.now() });
    if (this.click?.tabId === tabId) this.dropClick();
  }

  /** Der Knopf dieses Tabs ist verschwunden: anderer Tab, anderer Rechner, eingeklappt. Ohne ihn keine Aufnahme. */
  buttonGone(tabId: string): void {
    if (this.active?.tabId === tabId) this.deps.send({ type: 'dictationStop' });
    if (this.click?.tabId === tabId) this.dropClick();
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
          this.active = { tabId, run, phase: 'starting', before: null, doubt: 0, ...UNHEARD };
        }
        this.evaluateIn(0);
        break;
      case 'recording':
        if (this.active?.run === state.run) this.active.phase = 'recording';
        break;
      case 'refused':
        this.active = null;
        this.setNotice({ tabId: state.tabId, kind: state.reason === 'notReady' ? 'notReady' : 'notNow' });
        break;
      case 'closed':
        if (this.cleanup?.run !== state.run) break;
        // Ist keine Rücktaste unterwegs, gibt es nichts mehr abzuwarten.
        if (this.cleanup.awaiting) this.cleanup.closed = true;
        else this.cleanup = null;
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

  /**
   * Im Terminal dieses Tabs hat sich etwas geändert.
   * @param output Claude hat etwas ausgegeben; Scrollen oder eine neue Grösse belegen nicht, dass es weiterläuft
   */
  screenChanged(tabId: string, output: boolean): void {
    const typed = this.unseen.get(tabId);
    if (output && typed && this.deps.now() - typed.at >= INPUT_ECHO_MS) this.unseen.delete(tabId);
    const { cleanup } = this;
    if (output && cleanup?.tabId === tabId && this.deps.now() - cleanup.endedAt >= INPUT_ECHO_MS) cleanup.released = true;
    const watched = [this.active?.tabId, this.cleanup?.tabId, this.click?.tabId];
    if (watched.includes(tabId)) this.evaluateIn(EVALUATE_MS);
  }

  dispose(): void {
    if (this.active) this.deps.send({ type: 'dictationStop' });
    this.active = null;
    this.cleanup = null;
    this.click = null;
    this.cancelEvaluate?.();
    this.cancelEvaluate = null;
    this.cancelNotice?.();
    this.cancelNotice = null;
  }

  // ---------- Vorgemerkter Klick ----------

  private dropClick(): void {
    this.click = null;
    this.show();
  }

  private retryClick(click: { tabId: string; until: number }): void {
    const left = click.until - this.deps.now();
    if (this.begin(click.tabId)) {
      this.click = null;
    } else if (left > 0) {
      // Meist meldet sich das Terminal vorher mit einer Änderung.
      this.evaluateIn(left);
    } else {
      this.click = null;
      this.setNotice({ tabId: click.tabId, kind: 'notNow' });
    }
    this.show();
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
      if (this.active) {
        this.readFooter(this.active);
        return;
      }
      if (this.cleanup) this.cleanStep(this.cleanup);
      if (this.click) this.retryClick(this.click);
    });
  }

  private readFooter(active: Active): void {
    if (active.run === null) return;
    const now = this.deps.now();
    const screen = this.deps.screen(active.tabId);
    const prompt = screen && findClaudePrompt(screen);
    // Ein langes Diktat schiebt den Anfang der Eingabe aus dem Bild; die Fusszeile steht weiter unter der untersten Linie.
    const rule = prompt ? prompt.bottomRule : screen && overflowRule(screen);
    const footer = screen ? dictationFooter(screen, rule) : 'gone';
    if (footer !== 'gone') {
      active.goneSince = null;
      active.overflowed = prompt === null;
      if (footer === 'recording' && screen && prompt && cursorInPrompt(screen, prompt)) {
        active.heard = { mark: markCaret(screen, prompt), at: now };
      }
      // „keep holding…“ nach „listening…“ meldet sie sofort: Der Kern beendet die Aufnahme damit.
      if (active.reported !== footer) this.report(active, footer);
      return;
    }
    if (active.reported !== 'recording') return;
    active.goneSince ??= now;
    // Eben stand die Eingabe noch da und jetzt nicht mehr: Eine Rückfrage oder ein Menü ist aufgegangen. Die Linie darüber
    // sieht bei leeren Zeilen aus wie die einer langen Eingabe, deshalb zählt sie nur, wenn es vorher schon eine war.
    const typing = prompt !== null || (rule !== null && active.overflowed);
    const left = active.goneSince + (typing ? FOOTER_GONE_MS : PROMPT_GONE_MS) - now;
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
    let { before, doubt } = ended;
    let left = state.sent;
    if (state.recorded) {
      if (state.reason !== 'lost' || !ended.heard) return null;
      // Als Claude zu hören begann, hatte es alles davor verarbeitet.
      before = ended.heard.mark;
      doubt = 0;
      left = Math.min(left, Math.ceil((now - ended.heard.at) / SPACE_INTERVAL_MS) + 1);
    } else if (!['notStarted', 'stopped', 'tab', 'setting', 'lost'].includes(state.reason)) {
      // Nach einer Eingabe des Nutzers, in einer Rückfrage und ohne Claude rührt THub nichts mehr an.
      return null;
    }
    if (!before || left === 0) return null;
    const { tabId, run } = state;
    const until = now + ERASE_GIVE_UP_MS;
    const start = { mark: null, since: now, awaiting: null, closed: false, released: false, proven: false };
    return { tabId, run, before, doubt, left, until, endedAt: now, ...start };
  }

  private cleanStep(cleanup: Cleanup): void {
    const now = this.deps.now();
    // `null` auch, solange die Fusszeile noch etwas vom Diktat zeigt: Dann entfernt Claude die Leerzeichen selbst.
    const mark = this.inputAt(cleanup.tabId);
    const flying = cleanup.awaiting !== null && (!mark || eraseInFlight(cleanup, cleanup.awaiting, mark));
    const deadline = flying && cleanup.awaiting ? cleanup.awaiting.at + ERASE_FLIGHT_MAX_MS : cleanup.until;
    // Solange eine Rücktaste unterwegs ist, beginnt auch keine neue Aufnahme; hängt Claude, hat das Warten ein Ende.
    if (now >= deadline || (cleanup.closed && !flying)) {
      this.cleanup = null;
      return;
    }
    // Die Rücktaste ist angekommen, und die Schreibmarke steht wieder am Anfang: fertig, ein neuer Klick geht sofort.
    if (cleanup.awaiting && mark && sameCaret(cleanup.before, mark)) {
      this.cleanup = null;
      return;
    }
    const wait = (ms: number): void => this.evaluateIn(Math.max(EVALUATE_MS, Math.min(ms, deadline - now)));
    if (!mark && this.footerAt(cleanup.tabId) !== 'gone') cleanup.released = true;
    if (!mark || !cleanup.mark || !sameMark(mark, cleanup.mark)) {
      cleanup.mark = mark;
      cleanup.since = now;
      wait(ERASE_SETTLE_MS);
      return;
    }
    if (flying) {
      wait(ERASE_SETTLE_MS);
      return;
    }
    const own = ownBlanks(cleanup.before, mark, cleanup.left);
    const { doubt } = cleanup;
    const added = addedBlanks(cleanup.before, mark) - doubt;
    if (added >= (doubt > 0 ? TEXT_PROOF_BLANKS : Math.min(cleanup.left, TEXT_PROOF_BLANKS))) cleanup.proven = true;
    const settle = own > 0 && cleanup.proven ? ERASE_SETTLE_MS : ERASE_UNSURE_MS;
    const steady = now - cleanup.since;
    // Steht keines mehr da und kann keines mehr kommen, ist nichts abzuwarten.
    const done = own === 0 && cleanup.left === 0;
    if (!done && steady < settle) {
      wait(settle - steady);
      return;
    }
    // Ohne Beleg bleiben sie stehen: Ein Leerzeichen zu viel stört weniger als ein Zeichen zu wenig.
    if (own === 0 || !(cleanup.proven || (cleanup.released && doubt === 0))) {
      this.cleanup = null;
      return;
    }
    // Nach dem ersten Schritt ist belegt, woher sie kommen; über einen Umbruch braucht es mehrere.
    cleanup.proven = true;
    cleanup.left -= own;
    cleanup.mark = null;
    cleanup.awaiting = { row: mark.row, col: mark.col - own, from: mark, at: now };
    // Über einen Umbruch folgt noch ein Schritt; die Grenze des Kerns (`ERASE_WINDOW_MS`) gilt weiter.
    cleanup.until = Math.max(cleanup.until, now + ERASE_FLIGHT_MAX_MS);
    // Lehnt der Kern ab, meldet er `closed`, womöglich noch in diesem Aufruf.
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
    return dictationFooter(screen, prompt.bottomRule) === 'gone' ? markCaret(screen, prompt) : null;
  }

  private footerAt(tabId: string): DictationFooter {
    const screen = this.deps.screen(tabId);
    return screen ? dictationFooter(screen, findClaudePrompt(screen)?.bottomRule ?? null) : 'gone';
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
    const shown = this.active ?? (this.click && { tabId: this.click.tabId, phase: 'starting' as const });
    const active = shown && { tabId: shown.tabId, phase: shown.phase };
    if (active?.tabId === this.view.active?.tabId && active?.phase === this.view.active?.phase) return;
    this.view = { ...this.view, active };
    this.deps.changed();
  }
}

/**
 * Ob eine Rücktaste noch nicht im Bild angekommen ist. Hat der Nutzer inzwischen etwas eingegeben (`closed`), sagt die
 * Stelle der Schreibmarke nichts mehr: Seine Pfeiltaste oder sein Leerzeichen verschiebt sie auch. Dann genügt, dass sich
 * das Bild überhaupt geändert hat. Ein anderer Text heisst in jedem Fall, dass Claude weiterläuft.
 */
function eraseInFlight({ before, closed }: Cleanup, awaiting: Erasing, mark: CaretMark): boolean {
  if (mark.text !== before.text || mark.cols !== before.cols) return false;
  if (closed) return sameMark(mark, awaiting.from);
  return mark.row > awaiting.row || (mark.row === awaiting.row && mark.col > awaiting.col);
}

function sameMark(a: CaretMark, b: CaretMark): boolean {
  return sameCaret(a, b) && a.blanks === b.blanks && a.bounded === b.bounded;
}
