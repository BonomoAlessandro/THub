// Die Seite der Oberfläche einer Aufnahme über den Sprach-Knopf (Ticket 81), ohne DOM und ohne React. Den Takt der
// Leerzeichen führt der Kern (src/main/workspace/dictation.ts). Nur hier gibt es das Bild des Terminals; deshalb
//
// - prüft sie beim Klick, ob Claudes Eingabe im Bild steht und den Cursor hat,
// - sagt sie dem Kern, was sie während der Aufnahme sieht: Claude zeigt „listening…“, das verschwindet wieder, die
//   Eingabe ist weg, oder die Leerzeichen sammeln sich als Text,
// - lässt sie danach die Leerzeichen von THub entfernen, die in der Eingabe stehen geblieben sind,
// - sagt sie nach Enter (Ticket 83), wann Claude mit dem Text fertig ist und er abgehen kann.
//
// Wie Claude während einer Aufnahme aussieht, zeigt ein Bild vom 2026-12-18 (claudePrompt.ts). Zeigt eine andere Version
// nichts davon, läuft die Aufnahme trotzdem, bis der Nutzer sie beendet oder die Leerzeichen sich sammeln.

import { SPACE_INTERVAL_MS } from '../../shared/dictation';
import type { DictationSign, DictationState, DictationText, WorkspaceCommand } from '../../shared/types';
import {
  addedBlanks,
  allArrived,
  cursorInPrompt,
  dictationShown,
  findClaudePrompt,
  inputLines,
  inputTextAt,
  markCaret,
  overflowedPrompt,
  ownBlanks,
  provisionalText,
  sameCaret,
  sameText,
  textAdded,
  type CaretMark,
  type ClaudePrompt,
  type InputText,
  type PromptScreen,
} from './claudePrompt';

/** Nach einer Änderung im Terminal wertet sie höchstens so oft aus. */
export const EVALUATE_MS = 30;
/** Claude zeichnet laufend neu: So lange muss „listening…“ bzw. die Eingabe fehlen, bis es gilt. */
export const SIGN_GONE_MS = 250;
export const PROMPT_GONE_MS = 100;
/**
 * Gibt Claude nach dem Klick so lange gar nichts aus und hat nie „listening…“ gezeigt, hängt es. Ohne diese Frist stauten
 * sich bis zu zehn Minuten lang Leerzeichen, die es danach alle auf einmal verarbeitet.
 */
export const SILENT_MS = 5000;
/**
 * So viele Leerzeichen müssen sich gesammelt haben, bis feststeht, dass Claude nicht zuhört, und in so vielen Schritten.
 * Beim Anlaufen erscheinen laut Dokumentation nur die ersten paar als Text und verschwinden wieder. Die Schritte
 * schliessen einen Cursor aus, der neben den Text springt: Der leere Platz dazwischen sieht aus wie Leerzeichen.
 */
export const TYPING_BLANKS = 12;
export const TYPING_STEPS = 8;
/** Entfernt wird erst, wenn die Eingabe so lange gleich blieb: Dann ist nichts mehr unterwegs. */
export const ERASE_SETTLE_MS = 500;
/** Danach bleibt stehen, was noch dasteht. */
export const ERASE_GIVE_UP_MS = 3000;
/** So lange wartet ein neuer Klick höchstens darauf, dass die Rücktasten im Bild ankommen. */
export const ERASE_LAND_MS = 1000;
/** So lange nach einer Taste des Nutzers kann das Bild noch ohne sie sein; ein Klick wartet das ab. */
export const KEY_ECHO_MS = 250;
/** Ist nicht zu sehen, dass eine Taste die Schreibmarke bewegt hat, gilt sie erst nach dieser Zeit als verarbeitet. */
export const KEY_QUIET_MS = 2000;
/** So lange wartet ein Klick, bis Claudes Eingabe bereit ist: Beim Zeichnen steht der Cursor kurz anderswo. */
export const CLICK_WAIT_MS = 1500;
/** So oft sieht ein wartender Klick auch ohne Änderung im Terminal nach. */
const CLICK_RETRY_MS = 100;
/**
 * So lange muss die Eingabe nach Enter ruhig sein, bis der Text abgeht (Ticket 83). Stand „Transcribing…“ da und ist weg,
 * hat Claude ihn eingesetzt; dann genügt kurz. Sonst ist nicht zu sehen, ob noch etwas kommt: Dann wartet THub lange genug
 * für eine langsame Verbindung. Zu früh, und Claude bekäme den halben Satz.
 */
export const TEXT_SETTLE_MS = 500;
export const TEXT_UNSURE_MS = 2500;
/** So lange steht der Hinweis über dem Knopf. */
export const NOTICE_MS = 10_000;

/**
 * Hinweis über dem Knopf: Das Diktat ist nicht eingeschaltet (`notReady`), Claude hat nicht zu hören begonnen
 * (`notStarted`), seine Eingabe war beim Klick nicht bereit (`notNow`), oder es wurde nach Enter nicht fertig (`late`).
 */
export type VoiceNoticeKind = 'notReady' | 'notStarted' | 'notNow' | 'late';

/** `sending`: Enter ist gedrückt, und THub wartet auf den Text. */
export type VoicePhase = 'starting' | 'recording' | 'sending';

/** Was der Knopf zeigt. */
export interface VoiceView {
  /** Die Aufnahme, die beginnt oder läuft, auch ein Klick, der noch auf Claudes Eingabe wartet, oder ein Enter. */
  active: { tabId: string; phase: VoicePhase } | null;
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

/** Wie viele Leerzeichen seit `from` dazukamen, in wie vielen Schritten. */
interface Growth {
  from: CaretMark;
  added: number;
  steps: number;
}

interface Active {
  tabId: string;
  /** `null`, bis der Kern geantwortet hat. */
  run: number | null;
  phase: 'starting' | 'recording';
  /** Gemessen seit dem Klick, also bevor ein Leerzeichen ging. */
  sinceClick: Growth | null;
  /** Gemessen, seit der Text links der Schreibmarke zum letzten Mal ein anderer wurde. */
  sinceText: Growth | null;
  /** Claude hat etwas zum Diktat angezeigt; `heard`: „listening…“. */
  shown: boolean;
  heard: boolean;
  /**
   * Was vor der Aufnahme in der Eingabe stand. War der Anfang beim Klick nicht zu messen, können noch Tasten des Nutzers
   * unterwegs sein. Dann ist es erst mit „listening…“ sicher (`beforeSure`): Bis dahin hat Claude sie verarbeitet, und
   * gesprochener Text braucht länger.
   */
  before: InputText | null;
  beforeSure: boolean;
  /** Gesprochener Text stand schon in der Eingabe. */
  spoke: boolean;
  /** Der zuletzt gesehene Text; ein Stand zählt erst, wenn er zweimal nacheinander gleich ist. */
  seen: InputText | null;
  /** Wann Claude zuletzt etwas ausgegeben hat, frühestens der Beginn. */
  outputAt: number;
  /** Was im Bild fehlt, und seit wann. */
  missing: { what: 'prompt' | 'sign'; at: number } | null;
  /** Die Eingabe füllte zuletzt mindestens das halbe Bild: Ihr Anfang kann hinausgeschoben werden. */
  tall: boolean;
}

/** Ein Enter, das auf Claudes Text wartet. */
interface Sending {
  /** Die beendete Aufnahme. */
  of: Active;
  /** Was zuletzt in der Eingabe stand, und seit wann sie ruhig ist. */
  input: string;
  since: number;
  /** „Transcribing…“ stand da: Ist es weg, ist der Text eingesetzt. */
  transcribed: boolean;
  /** Seit wann die Eingabe fehlt. */
  goneAt: number | null;
}

/** Ein Klick, der auf Claudes Eingabe wartet, und bis wann. */
interface Click {
  tabId: string;
  until: number;
  /** Es ist unsicher, ob sie bereit ist: Dann muss die Schreibmarke `CLICK_RETRY_MS` lang am selben Ort stehen. */
  doubtful: boolean;
  caret: CaretMark | null;
  since: number;
}

/** Was nach einer Aufnahme wegzuräumen ist. */
interface Cleanup {
  /** Die beendete Aufnahme. */
  of: Active;
  /** Wie viele Leerzeichen THub geschickt hat, und wie viele davon mindestens nach dem Ende von „listening…“. */
  sent: number;
  atLeast: number;
  /** Danach gibt sie auf. */
  until: number;
  /** Das zuletzt gemessene Bild und seit wann es gleich ist. */
  mark: CaretMark | null;
  since: number;
  /** Die Rücktasten sind unterwegs. */
  erased: boolean;
}

/** Nach diesen Enden darf THub eigene Leerzeichen entfernen; wie im Kern (`ERASABLE_ENDS`). */
const ERASABLE = new Set(['notStarted', 'stopped', 'enter', 'tab', 'setting', 'lost']);

const IDLE: VoiceView = { active: null, notice: null };

export class DictationClient {
  view: VoiceView = IDLE;
  private active: Active | null = null;
  private cleanup: Cleanup | null = null;
  private sending: Sending | null = null;
  private click: Click | null = null;
  /** Die letzte Taste des Nutzers je Tab: wann, wo die Schreibmarke stand, und ob Claude seither etwas ausgegeben hat. */
  private readonly typed = new Map<string, { at: number; mark: CaretMark | null; output: boolean }>();
  private cancelEvaluate: (() => void) | null = null;
  private evaluateAt = 0;
  private cancelNotice: (() => void) | null = null;

  constructor(private readonly deps: DictationClientDeps) {}

  /**
   * Klick auf den Knopf: beginnen oder beenden.
   * @param doubtful Claudes Eingabe schien zuletzt nicht bereit; das kann überholt sein, oder ein Menü ist offen
   */
  toggle(tabId: string, doubtful = false): void {
    if (this.active || this.sending) {
      // Auch bevor der Kern geantwortet hat: Er bekommt beide Befehle in dieser Reihenfolge.
      this.deps.send({ type: 'dictationStop' });
      return;
    }
    if (this.click) {
      this.dropClick();
      return;
    }
    this.setNotice(null);
    if (doubtful || !this.begin(tabId)) {
      const now = this.deps.now();
      this.click = { tabId, until: now + CLICK_WAIT_MS, doubtful, caret: null, since: now };
      this.evaluateIn(EVALUATE_MS);
    }
    this.show();
  }

  /**
   * Enter im Terminal dieses Tabs (Ticket 83): Während einer Aufnahme beendet es sie und wartet auf den Text, ein zweites
   * ändert daran nichts.
   * @returns `false`, wenn es keine gibt: Dann gehört das Enter dem Programm
   */
  submit(tabId: string): boolean {
    if (this.sending?.of.tabId === tabId) return true;
    if (this.active?.tabId !== tabId) return false;
    this.deps.send({ type: 'dictationSubmit' });
    return true;
  }

  /**
   * Beginnt eine Aufnahme, wenn Claudes Eingabe dafür bereit ist. Solange noch eine Taste des Nutzers oder Leerzeichen der
   * vorigen Aufnahme unterwegs sein können, wartet der Klick. Zeigt das Bild die letzte Taste danach immer noch nicht,
   * hängt Claude vielleicht: Dann ist der Anfang nicht zu messen, und THub entfernt nachher nichts.
   * @returns `false`, wenn der Klick noch warten muss
   */
  private begin(tabId: string): boolean {
    if (this.cleanup?.of.tabId === tabId) return false;
    const typed = this.typed.get(tabId);
    const since = typed ? this.deps.now() - typed.at : Infinity;
    if (since < KEY_ECHO_MS) return false;
    const mark = this.inputAt(tabId);
    if (!mark) return false;
    const moved = !!typed?.mark && !sameCaret(typed.mark, mark.caret);
    const settled = !typed || (typed.output && (moved || since >= KEY_QUIET_MS));
    this.cleanup = null;
    this.active = fresh(tabId, settled ? mark.caret : null, mark.text);
    this.deps.send({ type: 'dictationStart', tabId });
    return true;
  }

  /**
   * Der Nutzer hat in diesem Tab etwas eingegeben: Ein Klick, der noch wartet, verfällt. Eine laufende Aufnahme und das
   * Aufräumen beendet der Kern, der dieselbe Eingabe bekommt.
   */
  userInput(tabId: string): void {
    this.typed.set(tabId, { at: this.deps.now(), mark: this.inputAt(tabId)?.caret ?? null, output: false });
    if (this.click?.tabId === tabId) this.dropClick();
  }

  /** Der Knopf dieses Tabs ist verschwunden: anderer Tab, anderer Rechner, eingeklappt. Ohne ihn keine Aufnahme. */
  buttonGone(tabId: string): void {
    if ((this.active ?? this.sending?.of)?.tabId === tabId) this.deps.send({ type: 'dictationStop' });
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
        if (this.active?.tabId !== state.tabId || this.active.run !== null) this.active = fresh(state.tabId, null, null);
        this.active.run = state.run;
        this.active.outputAt = this.deps.now();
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
        // Sind Rücktasten unterwegs, wartet ein neuer Klick trotzdem noch auf sie.
        if (this.cleanup?.of.run === state.run && !this.cleanup.erased) this.cleanup = null;
        break;
      case 'ended': {
        const ended = this.active;
        if (ended?.run !== state.run) break;
        this.active = null;
        if (state.reason === 'notStarted') this.setNotice({ tabId: state.tabId, kind: 'notStarted' });
        // Hörte Claude bis zum Schluss zu, hat es die Leerzeichen selbst geschluckt.
        if (ERASABLE.has(state.reason) && (!ended.heard || state.reason === 'lost')) this.cleanAfter(ended, state.sent);
        if (state.reason === 'enter') {
          this.sending = { of: ended, input: '', since: this.deps.now(), transcribed: false, goneAt: null };
          this.evaluateIn(0);
        }
        break;
      }
      case 'submitted':
        if (this.sending?.of.run !== state.run) break;
        this.sending = null;
        if (state.result === 'notHeard') this.setNotice({ tabId: state.tabId, kind: 'notStarted' });
        if (state.result === 'late') this.setNotice({ tabId: state.tabId, kind: 'late' });
        break;
    }
    this.show();
  }

  /**
   * Im Terminal dieses Tabs hat sich etwas geändert.
   * @param output Claude hat etwas ausgegeben; Scrollen oder eine neue Grösse belegen nicht, dass es läuft
   */
  screenChanged(tabId: string, output: boolean): void {
    const typed = this.typed.get(tabId);
    if (output && typed) typed.output = true;
    if (output && this.active?.tabId === tabId) this.active.outputAt = this.deps.now();
    const watched = [this.active?.tabId, this.sending?.of.tabId, this.cleanup?.of.tabId, this.click?.tabId];
    if (watched.includes(tabId)) this.evaluateIn(EVALUATE_MS);
  }

  dispose(): void {
    if (this.active || this.sending) this.deps.send({ type: 'dictationStop' });
    this.active = null;
    this.sending = null;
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

  private retryClick(click: Click): void {
    const now = this.deps.now();
    const left = click.until - now;
    const caret = this.inputAt(click.tabId)?.caret ?? null;
    if (!caret || !click.caret || !sameCaret(caret, click.caret)) {
      click.caret = caret;
      click.since = now;
    }
    const steady = !click.doubtful || now - click.since >= CLICK_RETRY_MS;
    if (steady && this.begin(click.tabId)) {
      this.click = null;
    } else if (left > 0) {
      this.evaluateIn(Math.min(left, CLICK_RETRY_MS));
    } else {
      this.click = null;
      this.setNotice({ tabId: click.tabId, kind: 'notNow' });
      // Kam der Druck aus einem anderen Programm, sagt es das Anzeigefenster.
      this.deps.send({ type: 'dictationMissed', reason: 'notNow' });
    }
    this.show();
  }

  // ---------- Während der Aufnahme ----------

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
      if (this.sending) this.watchText(this.sending);
      if (this.click) this.retryClick(this.click);
    });
  }

  private watch(active: Active): void {
    const screen = this.deps.screen(active.tabId);
    if (active.run === null || !screen) return;
    const found = findClaudePrompt(screen);
    if (found) active.tall = (found.bottomRule - found.promptRow) * 2 >= screen.rows;
    const prompt = found ?? overflowedPrompt(screen, active.tall);
    const shown = prompt && dictationShown(screen, prompt);
    if (shown === 'recording' && !active.heard) {
      active.heard = true;
      this.report(active, 'recording');
    }
    if (!active.heard) {
      const left = active.outputAt + SILENT_MS - this.deps.now();
      if (left <= 0) {
        this.report(active, 'silent');
        return;
      }
      this.evaluateIn(left);
    }
    if (shown !== null && shown !== 'none') active.shown = true;
    // Ist die Zeile mit der Anzeige nicht im Bild (`null`), sagt das nichts.
    const lost = active.heard && shown !== null && shown !== 'recording';
    if (this.isMissing(active, prompt === null ? 'prompt' : lost ? 'sign' : null, shown === 'warming')) return;
    if (!prompt || !cursorInPrompt(screen, prompt)) return;

    const mark = markCaret(screen, prompt);
    const { sinceClick, sinceText } = active;
    noteText(active, inputTextAt(screen, prompt));
    if (sinceClick) grow(sinceClick, mark);
    if (!sinceText || !sameText(sinceText.from, mark)) active.sinceText = { from: mark, added: 0, steps: 0 };
    // Solange Claude zuhört, kommt kein Leerzeichen dazu: Steht die Marke weiter rechts, stand sie vorher falsch.
    else if (shown === 'recording' && addedBlanks(sinceText.from, mark) > 0) sinceText.from = mark;
    else grow(sinceText, mark);
    if (collected(active.sinceClick) || collected(active.sinceText)) this.report(active, 'typing');
  }

  /**
   * Fehlt die Eingabe, ist statt ihr etwas anderes aufgegangen, etwa eine Rückfrage. Fehlt „listening…“, hat Claude
   * aufgehört. Steht dann schon „keep holding…“ da (`again`), hält es die weiteren Leerzeichen für eine neue gehaltene
   * Taste; ohne sofortiges Ende begänne die nächste Aufnahme ohne Klick.
   * @returns ob die Aufnahme damit zu Ende ist
   */
  private isMissing(active: Active, what: 'prompt' | 'sign' | null, again: boolean): boolean {
    const now = this.deps.now();
    if (what !== (active.missing?.what ?? null)) active.missing = what && { what, at: now };
    if (!active.missing) return false;
    const wait = what === 'prompt' ? PROMPT_GONE_MS : again ? 0 : SIGN_GONE_MS;
    const left = active.missing.at + wait - now;
    if (left > 0) this.evaluateIn(left);
    else this.report(active, what === 'prompt' ? 'gone' : 'ended');
    return left <= 0;
  }

  private report(active: Active, sign: DictationSign): void {
    if (active.run !== null) this.deps.send({ type: 'dictationSeen', run: active.run, sign });
  }

  // ---------- Nach Enter: auf den Text warten ----------

  /**
   * Meldet dem Kern, wenn Claude den Text fertig eingesetzt hat. Zuständig für das Enter ist er: Passt ihm der Augenblick
   * nicht, sieht die Oberfläche gleich noch einmal hin; gibt es keine Antwort mehr, hat er eine Grenze.
   */
  private watchText(sending: Sending): void {
    const ended = sending.of;
    const screen = this.deps.screen(ended.tabId);
    if (ended.run === null || !screen) return;
    const now = this.deps.now();
    const prompt = findClaudePrompt(screen) ?? overflowedPrompt(screen, ended.tall);
    if (!prompt) {
      // Statt der Eingabe steht etwas anderes da, etwa eine Rückfrage: Dort darf nie ein Enter hin.
      sending.goneAt ??= now;
      if (now - sending.goneAt >= PROMPT_GONE_MS) this.reportText(ended.run, 'gone');
      this.evaluateIn(PROMPT_GONE_MS);
      return;
    }
    sending.goneAt = null;
    const shown = dictationShown(screen, prompt);
    if (shown === 'processing') sending.transcribed = true;
    const input = inputLines(screen, prompt);
    const inside = cursorInPrompt(screen, prompt);
    if (inside) noteText(ended, inputTextAt(screen, prompt));
    const ready = (shown === null || shown === 'none') && !provisionalText(screen, prompt) && inside;
    if (!ready || input !== sending.input || this.cleanup) {
      sending.input = input;
      sending.since = now;
    }
    const left = sending.since + (sending.transcribed ? TEXT_SETTLE_MS : TEXT_UNSURE_MS) - now;
    if (left <= 0) this.reportText(ended.run, textToSend(ended, inputTextAt(screen, prompt)));
    this.evaluateIn(Math.max(left, EVALUATE_MS));
  }

  private reportText(run: number, text: DictationText): void {
    this.deps.send({ type: 'dictationText', run, text });
  }

  // ---------- Eigene Leerzeichen entfernen ----------

  private cleanAfter(ended: Active, sent: number): void {
    if (sent === 0) return;
    const now = this.deps.now();
    const gone = ended.missing?.what === 'sign' ? now - ended.missing.at : 0;
    // Zwei weniger: Eines kann noch von der Aufnahme geschluckt worden sein, und der Takt ist nicht auf die ms genau.
    const atLeast = Math.floor(gone / SPACE_INTERVAL_MS) - 2;
    this.cleanup = { of: ended, sent, atLeast, until: now + ERASE_GIVE_UP_MS, mark: null, since: now, erased: false };
    this.evaluateIn(0);
  }

  private cleanStep(cleanup: Cleanup): void {
    const now = this.deps.now();
    const { of: ended, erased } = cleanup;
    const mark = this.inputAt(ended.tabId)?.caret ?? null;
    const back = erased && mark && ended.sinceText && sameCaret(ended.sinceText.from, mark);
    if (now >= cleanup.until || back) {
      this.cleanup = null;
      return;
    }
    if (!mark || !cleanup.mark || !sameCaret(mark, cleanup.mark)) {
      cleanup.mark = mark;
      cleanup.since = now;
      // Was beim Ende noch unterwegs war, kommt jetzt noch dazu.
      if (mark && ended.sinceClick) grow(ended.sinceClick, mark);
      if (mark && ended.sinceText) grow(ended.sinceText, mark);
    }
    const left = cleanup.since + ERASE_SETTLE_MS - now;
    if (erased || !mark || left > 0) {
      this.evaluateIn(Math.max(EVALUATE_MS, Math.min(mark && !erased ? left : ERASE_SETTLE_MS, cleanup.until - now)));
      return;
    }
    const count = blanksToErase(cleanup, mark);
    if (count === 0) {
      this.cleanup = null;
      return;
    }
    cleanup.erased = true;
    cleanup.until = now + ERASE_LAND_MS;
    this.deps.send({ type: 'dictationErase', run: ended.run ?? 0, count });
    this.evaluateIn(EVALUATE_MS);
  }

  /**
   * Die Schreibmarke in Claudes Eingabe und ihr Text; `null`, wenn der Cursor dort nicht steht oder Claude etwas zum
   * Diktat anzeigt.
   */
  private inputAt(tabId: string): { caret: CaretMark; text: InputText } | null {
    const screen = this.deps.screen(tabId);
    const prompt = screen && findClaudePrompt(screen);
    if (!screen || !prompt || !cursorInPrompt(screen, prompt)) return null;
    const shown = dictationShown(screen, prompt);
    if (shown !== null && shown !== 'none') return null;
    return { caret: markCaret(screen, prompt), text: inputTextAt(screen, prompt) };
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
    const waiting = this.sending && { tabId: this.sending.of.tabId, phase: 'sending' as const };
    const shown = this.active ?? waiting ?? (this.click && { tabId: this.click.tabId, phase: 'starting' as const });
    const active = shown && { tabId: shown.tabId, phase: shown.phase };
    if (active?.tabId === this.view.active?.tabId && active?.phase === this.view.active?.phase) return;
    this.view = { ...this.view, active };
    this.deps.changed();
  }
}

/** Eine Aufnahme, von der noch nichts zu sehen ist. */
function fresh(tabId: string, mark: CaretMark | null, before: InputText | null): Active {
  const growth = (): Growth | null => mark && { from: mark, added: 0, steps: 0 };
  return {
    tabId,
    run: null,
    phase: 'starting',
    sinceClick: growth(),
    sinceText: growth(),
    shown: false,
    heard: false,
    before,
    beforeSure: mark !== null,
    spoke: false,
    seen: null,
    outputAt: 0,
    missing: null,
    tall: false,
  };
}

/**
 * Zählt mit, wenn links der Schreibmarke mehr Leerzeichen stehen als je zuvor. Steht dort anderer Text oder weniger, hat
 * Claude den Cursor vielleicht nur kurz versetzt: Das ändert nichts.
 */
function grow(growth: Growth, mark: CaretMark): void {
  const added = addedBlanks(growth.from, mark);
  if (added <= growth.added) return;
  growth.added = added;
  growth.steps++;
}

/** So viele Leerzeichen sammeln sich nur, wenn Claude nicht zuhört. */
function collected(growth: Growth | null): boolean {
  return growth !== null && growth.added >= TYPING_BLANKS && growth.steps >= TYPING_STEPS;
}

/** Merkt sich, was vor der Aufnahme in der Eingabe stand und ob gesprochener Text dazukam. */
function noteText(active: Active, text: InputText): void {
  const { seen, before } = active;
  active.seen = text;
  if (seen?.left !== text.left || seen.all !== text.all) return;
  if (!active.beforeSure) {
    active.before = text;
    active.beforeSure = active.heard;
  } else if (before && textAdded(before, text)) active.spoke = true;
}

/**
 * Ob in der ruhigen Eingabe gesprochener Text zum Abschicken steht, links der Schreibmarke: Rechts davon kann Claudes
 * Vorschlag stehen, und Enter nähme ihn an. Ist seit dem Beginn nichts dazugekommen, bleibt auch ein früherer Entwurf
 * stehen; aus einem anderen Programm sähe der Nutzer gar nicht, was da abginge.
 */
function textToSend({ sinceClick, heard, before, spoke }: Active, text: InputText): DictationText {
  if (text.left === '') return spoke ? 'cleared' : 'empty';
  // War der Anfang nicht zu messen und hat Claude nie zugehört, kann neuer Text vom Nutzer sein.
  if ((sinceClick || heard) && before && textAdded(before, text)) return 'ready';
  return heard ? 'empty' : 'notHeard';
}

/**
 * Wie viele Rücktasten nur Leerzeichen von THub treffen; die Eingabe ist inzwischen ruhig.
 *
 * - Stehen genau so viele da, wie THub schickte, und sind sie nach und nach erschienen, sind es alle.
 * - Hat Claude etwas zum Diktat angezeigt und damit aufgehört, hat es die Leerzeichen davor verarbeitet. Dann zählt, was
 *   seit dem letzten Text dazukam. Fehlen noch welche, die danach gingen (`atLeast`), hängt Claude: nichts entfernen.
 *   Stand nie „listening…“ da, muss jedes einzeln erschienen sein: Der Cursor kann beim Klick falsch gestanden haben.
 *   Und war der Anfang nicht zu messen (`sinceClick` fehlt), kann eine Taste des Nutzers dabei sein: nichts entfernen.
 */
function blanksToErase({ of: ended, sent, atLeast }: Cleanup, mark: CaretMark): number {
  const { sinceClick, sinceText, shown, heard } = ended;
  const grown = sinceClick !== null && (sinceClick.steps > 1 || sent <= 2);
  if (grown && allArrived(sinceClick.from, mark, sent)) return sent;
  if (!shown || !sinceText || (!sinceClick && !heard)) return 0;
  const own = Math.min(ownBlanks(sinceText.from, mark), sent);
  return own >= atLeast && (heard || own <= sinceText.steps) ? own : 0;
}
