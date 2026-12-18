// Die Seite der Oberfläche einer Aufnahme über den Sprach-Knopf (Ticket 81), ohne DOM und ohne React. Den Takt der
// Leerzeichen führt der Kern (src/main/workspace/dictation.ts). Nur hier gibt es das Bild des Terminals; deshalb
//
// - prüft sie beim Klick, ob Claudes Eingabe im Bild steht und den Cursor hat,
// - meldet sie dem Kern, was im Bild belegt ist: Claude hört zu, die Leerzeichen sammeln sich als Text, eine Auswahlliste
//   ist aufgegangen,
// - misst sie nach einer Aufnahme, die nicht zustande kam, welche Leerzeichen von THub noch in der Eingabe stehen, und
//   lässt genau diese entfernen.
//
// Massgebend ist, was mit den Leerzeichen geschieht: Hört Claude zu, schluckt es sie; hört es nicht zu, sammeln sie sich
// links der Schreibmarke. Wie Claude dabei aussieht, ist nicht verlässlich bekannt. Was fehlt, beweist deshalb nie etwas:
// keine Fusszeile, kein Cursor, ein anderes Zeichen am Anfang der Eingabe. Ohne Beleg läuft die Aufnahme weiter, bis der
// Nutzer sie beendet.

import { SPACE_INTERVAL_MS } from '../../shared/dictation';
import type { DictationSign, DictationState, WorkspaceCommand } from '../../shared/types';
import {
  addedBlanks,
  choiceList,
  countLevels,
  cursorInPrompt,
  dictationFooter,
  findClaudePrompt,
  findLevel,
  markCaret,
  overflowedPrompt,
  ownBlanks,
  sameCaret,
  type CaretMark,
  type PromptScreen,
} from './claudePrompt';

/** Nach einer Änderung im Terminal wertet sie höchstens so oft aus. */
export const EVALUATE_MS = 30;
/**
 * So viele Leerzeichen müssen sich gesammelt haben, bis feststeht, dass Claude nicht zuhört. Beim Anlaufen erscheinen laut
 * Dokumentation nur die ersten paar als Text und verschwinden wieder; die Zahl liegt deutlich darüber.
 */
export const TYPING_BLANKS = 12;
/** Hörte Claude schon zu, genügen weniger: Dann hat es von sich aus aufgehört. Ebenso viele belegen sie beim Entfernen. */
export const TYPING_AGAIN_BLANKS = 6;
/**
 * In so vielen Schritten müssen sie gewachsen sein. Eine Stelle allein beweist nichts: Steht der Cursor während einer
 * Aufnahme rechts neben dem Text, ist dazwischen leerer Platz, der genauso aussieht.
 */
export const TYPING_STEPS = 3;
/** Ein Schritt darf höchstens um so viel grösser sein, als THub seit dem letzten schickte. */
const STEP_SLACK = 1;
/** So dicht müssen die Schritte aufeinander folgen; die Pause nach dem ersten Leerzeichen hat darin Platz. */
const STEP_GAP_MS = 400;
/** Eine Auswahlliste muss so lange dastehen, bis sie gilt: Claude zeichnet laufend neu. */
export const MENU_MS = 100;
/** Danach zeigt der Knopf die Aufnahme als laufend, auch wenn nichts sie belegt. */
export const ASSUME_MS = 1000;
/** Entfernt wird erst, wenn das Bild so lange gleich blieb. */
export const ERASE_SETTLE_MS = 300;
/** Ist bis dahin nicht belegt, dass die Leerzeichen von THub sind, bleiben sie stehen. */
export const ERASE_UNSURE_MS = 800;
/**
 * Bis zu so vielen Leerzeichen kann keine Aufnahme begonnen haben: Claude erkennt eine gehaltene Taste an mehreren schnell
 * hintereinander. Stehen genau so viele mehr da, sind es die von THub.
 */
export const HARMLESS_BLANKS = 2;
/** Danach bleibt stehen, was noch dasteht. */
export const ERASE_GIVE_UP_MS = 6000;
/**
 * So lange wartet das Aufräumen höchstens auf eine Rücktaste, die im Bild nicht ankommt; dann gibt es auf, und der Knopf
 * geht wieder. Gefährlich ist das nicht: Claude verarbeitet alles der Reihe nach, die alte Rücktaste trifft also die
 * alten Leerzeichen, bevor die einer neuen Aufnahme kommen.
 */
export const ERASE_FLIGHT_MAX_MS = 3000;
/**
 * Gibt Claude so lange nach einer Eingabe des Nutzers etwas aus, hat es sie verarbeitet: Wer zeichnet, hat auch die Tasten
 * davor gelesen.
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
  startedAt: number;
  /** Es ist belegt, dass Claude zuhört oder zuhörte. */
  heard: boolean;
  /** „listening…“ stand in der Fusszeile; nur dann heisst „keep holding…“ danach, dass es neu anläuft. */
  listened: boolean;
  /** Zeichen wie der Pegelbalken, die beim Klick schon im Text des Nutzers standen. */
  levels: number;
  /** Was beim Klick schon wie eine Auswahlliste aussah. */
  choice: string | null;
  /** Seit wann eine Auswahlliste dasteht. */
  menuSince: number | null;
  /** Leerzeichen, die sich womöglich gerade sammeln. */
  growth: Growth | null;
}

/** Wie die Leerzeichen links der Schreibmarke wachsen, seit der Text davor gleich ist. */
interface Growth {
  from: CaretMark;
  at: number;
  /**
   * Wie viele Zeichen des Nutzers `from` womöglich noch nicht zeigt. Ein Leerzeichen oder ein Pfeil darunter verschiebt die
   * Schreibmarke, ohne dass der Text sich ändert, und sähe aus wie ein Leerzeichen von THub.
   */
  doubt: number;
  added: number;
  /** `from` ist die Schreibmarke beim Klick: Seither gingen genau so viele, wie der Kern am Ende nennt. */
  first: boolean;
  /** Wann zum ersten und wann zum letzten Mal welche dazukamen, und in wie vielen Schritten. */
  grewFrom: number;
  grewAt: number;
  steps: number;
}

interface Cleanup {
  tabId: string;
  run: number;
  /** Ab wo und wie die Leerzeichen gewachsen sind. */
  growth: Growth;
  /** Wie viele Leerzeichen von THub höchstens noch dastehen. */
  left: number;
  endedAt: number;
  until: number;
  /** Das zuletzt gemessene Bild und seit wann es gleich ist. */
  mark: CaretMark | null;
  since: number;
  /** Nach einer Rücktaste: Bis die Schreibmarke so weit zurück ist, geht keine weitere. */
  awaiting: Erasing | null;
  /** Der Kern entfernt nichts mehr (`closed`); gewartet wird nur noch auf die Rücktaste, die schon unterwegs ist. */
  closed: boolean;
  /** Zeichen wie der Pegelbalken, die beim Klick schon im Text des Nutzers standen. */
  levels: number;
  /** Es ist belegt, dass die Leerzeichen in der Eingabe von THub sind. */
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
  /**
   * Was je Tab an Claude ging und noch nicht als verarbeitet belegt ist, vom Nutzer und von beendeten Aufnahmen: wie viele
   * Zeichen, und wann zuletzt.
   */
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
    this.active = { ...this.fresh(tabId), before, growth: { ...this.growthFrom(tabId, before), first: true } };
    this.deps.send({ type: 'dictationStart', tabId });
    return true;
  }

  /** Eine Aufnahme, von der noch nichts zu sehen ist, und wie das Bild gerade aussieht. */
  private fresh(tabId: string): Active {
    const screen = this.deps.screen(tabId);
    const prompt = screen && findClaudePrompt(screen);
    return {
      tabId,
      run: null,
      phase: 'starting',
      before: null,
      startedAt: this.deps.now(),
      heard: false,
      listened: false,
      levels: screen && prompt ? countLevels(screen, prompt) : 0,
      choice: screen && choiceList(screen),
      menuSince: null,
      growth: null,
    };
  }

  /**
   * Der Nutzer hat in diesem Tab etwas eingegeben: Ein Klick, der noch wartet, verfällt. Eine laufende Aufnahme und das
   * Aufräumen beendet der Kern, der dieselbe Eingabe bekommt. Bis Claude sie verarbeitet hat, stimmt das Bild nicht.
   */
  userInput(tabId: string, data: string): void {
    this.unconfirmed(tabId, data.length);
    if (this.click?.tabId === tabId) this.dropClick();
  }

  /** So viele Zeichen gingen an Claude, und es ist nicht belegt, dass es sie verarbeitet hat (`INPUT_ECHO_MS`). */
  private unconfirmed(tabId: string, length: number): void {
    this.unseen.set(tabId, { length: (this.unseen.get(tabId)?.length ?? 0) + length, at: this.deps.now() });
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
        else this.active = { ...this.fresh(state.tabId), run: state.run };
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
        // Hängt Claude, hat es diese Leerzeichen noch vor sich, auch wenn längst eine neue Aufnahme beginnt.
        this.unconfirmed(state.tabId, state.sent);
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

  // ---------- Was im Bild belegt ist ----------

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
        this.watch(this.active);
        return;
      }
      if (this.cleanup) this.cleanStep(this.cleanup);
      if (this.click) this.retryClick(this.click);
    });
  }

  private watch(active: Active): void {
    if (active.run === null) return;
    const now = this.deps.now();
    const screen = this.deps.screen(active.tabId);
    if (screen) this.read(active, screen, now);
    if (this.active !== active || active.phase === 'recording') return;
    const left = active.startedAt + ASSUME_MS - now;
    if (left > 0) this.evaluateIn(left);
    else {
      active.phase = 'recording';
      this.show();
    }
  }

  private read(active: Active, screen: PromptScreen, now: number): void {
    const found = findClaudePrompt(screen);
    if (!found && this.menuOpened(active, screen, now)) return;
    if (found) active.menuSince = null;
    // Ein langes Diktat schiebt den Anfang der Eingabe aus dem Bild; gemessen wird dann am Rest.
    const prompt = found ?? overflowedPrompt(screen);
    const footer = dictationFooter(screen, prompt);
    if (footer === 'recording') {
      active.listened = true;
      this.hears(active);
    } else if (footer === 'warming' && active.listened) {
      this.report(active, 'ended');
      return;
    }
    if (!prompt) return;
    const level = countLevels(screen, prompt) > active.levels ? findLevel(screen, prompt) : null;
    if (level) this.hears(active);
    const at = level ?? (cursorInPrompt(screen, prompt) ? { row: screen.cursorRow, col: screen.cursorCol } : null);
    if (!at) return;
    const mark = markCaret(screen, prompt, at);
    // Links der Schreibmarke kommt Text dazu, und der Nutzer tippt nicht: Claude schreibt mit.
    const { before } = active;
    const longer = before !== null && mark.text !== before.text && mark.text.startsWith(before.text);
    if (found && longer && !this.unseen.has(active.tabId)) this.hears(active);
    const growth = this.grow(active.tabId, active.growth, mark, now);
    active.growth = growth;
    const enough = growth.added >= (active.heard ? TYPING_AGAIN_BLANKS : TYPING_BLANKS);
    if (enough && growth.steps >= TYPING_STEPS) this.report(active, 'typing');
  }

  /**
   * Statt der Eingabe ist eine Auswahlliste aufgegangen. Dass die Eingabe nur nicht mehr zu finden ist, zählt nicht
   * (`choiceList`), ebenso wenig, was beim Klick schon so aussah, etwa eine nummerierte Liste im Text des Nutzers.
   */
  private menuOpened(active: Active, screen: PromptScreen, now: number): boolean {
    const choice = choiceList(screen);
    if (choice === null || (active.choice !== null && choice.startsWith(active.choice))) {
      active.menuSince = null;
      return false;
    }
    active.menuSince ??= now;
    const left = active.menuSince + MENU_MS - now;
    if (left > 0) this.evaluateIn(left);
    else this.report(active, 'menu');
    return true;
  }

  private growthFrom(tabId: string, from: CaretMark): Growth {
    const now = this.deps.now();
    const doubt = this.unseen.get(tabId)?.length ?? 0;
    return { from, at: now, doubt, first: false, added: 0, grewFrom: now, grewAt: now, steps: 0 };
  }

  /**
   * Verfolgt, ob sich die Leerzeichen von THub als Text sammeln: Links der Schreibmarke bleibt der Text gleich, und die
   * Leerzeichen wachsen in mehreren Schritten, dicht hintereinander und nie schneller, als THub sie schickt. Bei allem
   * anderen beginnt die Zählung neu: mehr Text (Claude schreibt mit), weniger Leerzeichen (es entfernt die vom Anlaufen),
   * ein Cursor, der springt.
   */
  private grow(tabId: string, growth: Growth | null, mark: CaretMark, now: number): Growth {
    const same = growth !== null && growth.from.text === mark.text && growth.from.cols === mark.cols;
    if (!same) return this.growthFrom(tabId, mark);
    const added = addedBlanks(growth.from, mark);
    const step = added - growth.added;
    const pause = now - growth.grewAt;
    if (step < 0 || step > pause / SPACE_INTERVAL_MS + STEP_SLACK) return this.growthFrom(tabId, mark);
    if (step > 0 && growth.steps > 0 && pause > STEP_GAP_MS) return this.growthFrom(tabId, mark);
    if (step > 0) {
      const grewFrom = growth.steps === 0 ? now : growth.grewFrom;
      return { ...growth, added, grewFrom, grewAt: now, steps: growth.steps + 1 };
    }
    // Links der ersten Stelle: Der Cursor ist zurückgesprungen.
    return added === 0 && !sameCaret(growth.from, mark) ? this.growthFrom(tabId, mark) : growth;
  }

  private hears(active: Active): void {
    if (active.heard) return;
    active.heard = true;
    // Was bis hier wuchs, war das Anlaufen. Gezählt wird neu, denn ab jetzt genügen weniger.
    active.growth = null;
    this.report(active, 'recording');
  }

  private report(active: Active, sign: DictationSign): void {
    if (active.run !== null) this.deps.send({ type: 'dictationSeen', run: active.run, sign });
  }

  // ---------- Eigene Leerzeichen entfernen ----------

  /**
   * Was nach dieser Aufnahme wegzuräumen ist. Hat Claude zugehört, hat es die Leerzeichen selbst geschluckt. Hörte es von
   * sich aus auf, sammelten sich danach welche. Ist nichts belegt, misst das Aufräumen wie immer, und ohne Beleg lässt es
   * alles stehen.
   */
  private cleanupAfter(ended: Active, state: Extract<DictationState, { phase: 'ended' }>): Cleanup | null {
    const now = this.deps.now();
    if (!['notStarted', 'stopped', 'tab', 'setting', 'lost'].includes(state.reason)) {
      // Nach einer Eingabe des Nutzers, in einer Rückfrage und ohne Claude rührt THub nichts mehr an.
      return null;
    }
    if (ended.heard && state.reason !== 'lost') return null;
    const { growth } = ended;
    if (!growth || state.sent === 0) return null;
    const { tabId, run } = state;
    // Gemessen wird ab dem zuletzt gesehenen Text; seither können höchstens so viele gegangen sein.
    const since = Math.ceil((now - growth.at) / SPACE_INTERVAL_MS) + 1;
    const left = growth.first ? state.sent : Math.min(state.sent, since);
    const start = { mark: null, since: now, awaiting: null, closed: false, proven: false };
    return { tabId, run, growth, left, endedAt: now, until: now + ERASE_GIVE_UP_MS, levels: ended.levels, ...start };
  }

  private cleanStep(cleanup: Cleanup): void {
    const now = this.deps.now();
    // `null` auch, solange die Fusszeile noch etwas vom Diktat zeigt: Dann entfernt Claude die Leerzeichen selbst.
    const mark = this.inputAt(cleanup.tabId, cleanup.levels);
    const flying = cleanup.awaiting !== null && (!mark || eraseInFlight(cleanup, cleanup.awaiting, mark));
    const deadline = flying && cleanup.awaiting ? cleanup.awaiting.at + ERASE_FLIGHT_MAX_MS : cleanup.until;
    // Solange eine Rücktaste unterwegs ist, beginnt auch keine neue Aufnahme; hängt Claude, hat das Warten ein Ende.
    if (now >= deadline || (cleanup.closed && !flying)) {
      this.cleanup = null;
      return;
    }
    // Die Rücktaste ist angekommen, und die Schreibmarke steht wieder am Anfang: fertig, ein neuer Klick geht sofort.
    if (cleanup.awaiting && mark && sameCaret(cleanup.growth.from, mark)) {
      this.cleanup = null;
      return;
    }
    const wait = (ms: number): void => this.evaluateIn(Math.max(EVALUATE_MS, Math.min(ms, deadline - now)));
    if (!mark || !cleanup.mark || !sameMark(mark, cleanup.mark)) {
      cleanup.mark = mark;
      cleanup.since = now;
      // Was beim Ende noch unterwegs war, wächst jetzt noch dazu.
      if (mark && !cleanup.proven) cleanup.growth = this.grow(cleanup.tabId, cleanup.growth, mark, now);
      wait(ERASE_SETTLE_MS);
      return;
    }
    if (flying) {
      wait(ERASE_SETTLE_MS);
      return;
    }
    const own = ownBlanks(cleanup.growth.from, mark, cleanup.left);
    if (!cleanup.proven) cleanup.proven = isOurs(cleanup, mark);
    const settle = own > 0 && cleanup.proven ? ERASE_SETTLE_MS : ERASE_UNSURE_MS;
    const steady = now - cleanup.since;
    // Steht keines mehr da und kann keines mehr kommen, ist nichts abzuwarten.
    const done = own === 0 && cleanup.left === 0;
    if (!done && steady < settle) {
      wait(settle - steady);
      return;
    }
    // Ohne Beleg bleiben sie stehen: Ein Leerzeichen zu viel stört weniger als ein Zeichen zu wenig.
    if (own === 0 || !cleanup.proven) {
      this.cleanup = null;
      return;
    }
    // Über einen Umbruch braucht es mehrere Schritte.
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
      ownBlanks(cleanup.growth.from, mark, cleanup.left) === 0
    );
  }

  /**
   * Die Schreibmarke in Claudes Eingabe; `null`, wenn der Cursor dort nicht steht oder Claude gerade aufnimmt.
   * @param levels Zeichen wie der Pegelbalken, die zum Text des Nutzers gehören; mehr davon heisst, dass Claude zuhört
   */
  private inputAt(tabId: string, levels = Infinity): CaretMark | null {
    const screen = this.deps.screen(tabId);
    const prompt = screen && findClaudePrompt(screen);
    if (!screen || !prompt || !cursorInPrompt(screen, prompt)) return null;
    if (dictationFooter(screen, prompt) !== 'none' || countLevels(screen, prompt) > levels) return null;
    return markCaret(screen, prompt);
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
 * Ob die Leerzeichen, die seit `growth.from` dazukamen, sicher von THub sind. Die Stelle der Schreibmarke allein beweist
 * das nicht: Während einer Aufnahme kann der Cursor rechts neben dem Text stehen, und der leere Platz dazwischen sieht
 * genauso aus. THub weiss aber, wie viele es schickte:
 *
 * - Bis zu `HARMLESS_BLANKS` kann keine Aufnahme begonnen haben. Es müssen genau so viele dazugekommen sein.
 * - Bis `TYPING_BLANKS` kann beides zugleich vorkommen, ein paar vom Anlaufen und ein Cursor, der springt: nie belegt.
 * - Darüber müssen es genau so viele sein, und sie müssen bis zum letzten gewachsen sein; ein Cursor, der steht, wächst
 *   nicht mit.
 * - Hörte Claude erst zu und dann auf, zählt THub ab dem letzten Text: genug, und so viele, wie seither gingen.
 *
 * Zeichen des Nutzers, die beim Klick noch nicht im Bild waren, machen alles unsicher.
 */
function isOurs({ growth, left, endedAt }: Cleanup, mark: CaretMark): boolean {
  const { added, steps, doubt, first, grewFrom, grewAt, from } = growth;
  if (doubt > 0) return false;
  // Über einen Umbruch ist die Zahl nur geschätzt (`addedBlanks`).
  const blur = 3 * Math.abs(mark.row - from.row);
  if (first && left <= HARMLESS_BLANKS) return Math.abs(added - left) <= blur;
  if (steps < TYPING_STEPS || grewAt < endedAt - 2 * SPACE_INTERVAL_MS) return false;
  if (first) return left >= TYPING_BLANKS && Math.abs(added - left) <= blur;
  return added >= TYPING_AGAIN_BLANKS && added >= (endedAt - grewFrom) / SPACE_INTERVAL_MS - 2 - blur;
}

/**
 * Ob eine Rücktaste noch nicht im Bild angekommen ist. Hat der Nutzer inzwischen etwas eingegeben (`closed`), sagt die
 * Stelle der Schreibmarke nichts mehr: Seine Pfeiltaste oder sein Leerzeichen verschiebt sie auch. Dann genügt, dass sich
 * das Bild überhaupt geändert hat. Ein anderer Text heisst in jedem Fall, dass Claude weiterläuft.
 */
function eraseInFlight({ growth, closed }: Cleanup, awaiting: Erasing, mark: CaretMark): boolean {
  if (mark.text !== growth.from.text || mark.cols !== growth.from.cols) return false;
  if (closed) return sameMark(mark, awaiting.from);
  return mark.row > awaiting.row || (mark.row === awaiting.row && mark.col > awaiting.col);
}

function sameMark(a: CaretMark, b: CaretMark): boolean {
  return sameCaret(a, b) && a.blanks === b.blanks && a.bounded === b.bounded;
}
