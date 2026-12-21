import { describe, expect, it } from 'vitest';
import { Dictation, SUBMIT_LIMIT_MS } from '../../src/main/workspace/dictation';
import {
  CLICK_WAIT_MS,
  DictationClient,
  ERASE_GIVE_UP_MS,
  ERASE_LAND_MS,
  ERASE_SETTLE_MS,
  EVALUATE_MS,
  KEY_ECHO_MS,
  KEY_QUIET_MS,
  NOTICE_MS,
  PROMPT_GONE_MS,
  SIGN_GONE_MS,
  TEXT_SETTLE_MS,
  TEXT_UNSURE_MS,
  SILENT_MS,
  TYPING_BLANKS,
} from '../../src/renderer/terminal/dictationClient';
import { findClaudePrompt, type PromptScreen } from '../../src/renderer/terminal/claudePrompt';
import { REPEAT_DELAY_MS, SPACE_INTERVAL_MS } from '../../src/shared/dictation';
import type { DictationEnd, WorkspaceCommand } from '../../src/shared/types';
import { FakeClock } from '../support/fakes';

// Der Sprach-Knopf von Anfang bis Ende (Ticket 81): die Oberfläche (DictationClient) zusammen mit dem echten Ablauf des
// Kerns (Dictation) und einem nachgemachten Claude, das Leerzeichen und Rücktasten verarbeitet, die Eingabe umbricht und
// die Aufnahme anzeigt wie das echte. Geprüft wird vor allem, dass vom Text des Nutzers nie ein Zeichen fehlt.

const INDENT = 2;

/** So lange dauert es, bis feststeht, dass die Leerzeichen Text sind, mit etwas Luft für die Auswertung. */
const TYPED_MS = REPEAT_DELAY_MS + TYPING_BLANKS * SPACE_INTERVAL_MS + 2 * EVALUATE_MS;
/** Und so lange, bis sie danach wieder weg sind. */
const CLEAN_MS = ERASE_SETTLE_MS + ERASE_LAND_MS;

/** Wie das nachgemachte Claude mit gehaltener Leertaste umgeht. */
type Mode =
  /** Nimmt auf: erst „keep holding…“, dann „listening…“, und entfernt die ersten Leerzeichen selbst. */
  | 'records'
  /** Diktat aus: Leerzeichen sind Text. */
  | 'types'
  /** Verschluckt jedes Leerzeichen. */
  | 'swallows'
  /** Nimmt die ersten zwei als Text, zeigt „keep holding…“ und verschluckt den Rest, ohne je aufzunehmen. */
  | 'keepsTwo'
  /** Ebenso, aber ohne etwas anzuzeigen. */
  | 'keepsTwoSilently';

/**
 * Wie Claude während einer Aufnahme aussieht. `REAL` ist einem Bild des echten Claude vom 2026-12-18 nachgestellt: Die
 * Anzeige steht rechtsbündig über der oberen Linie, an der Schreibmarke steht der Pegelbalken. Alles andere sind
 * Spielarten, denn andere Versionen können anders aussehen.
 */
interface Look {
  /** Wo „keep holding…“ und „listening…“ stehen: über der Linie, in der Zeile unter der Eingabe oder gar nicht. */
  sign: 'above' | 'below' | 'none';
  /** Das Zeichen am Anfang der Eingabe. */
  start: '>' | '❯';
  /** An der Schreibmarke steht der Pegelbalken, bei Stille ein leeres Feld. */
  bar: boolean;
  /**
   * Wo der Cursor des Terminals so lange steht: an der Schreibmarke, ausserhalb, fest am rechten Rand der Zeile oder eine
   * Spalte hinter der Schreibmarke (nach dem Balken).
   */
  cursor: 'caret' | 'away' | 'edge' | 'next';
  /** Der erkannte Text wächst laufend mit; sonst steht er erst am Ende da. */
  live: boolean;
  /** Wie viele Leerzeichen beim Anlaufen als Text erscheinen und wieder verschwinden, und ab wie vielen es zuhört. */
  warmup: number;
  startsAt: number;
  /** So viele Spalten früher als üblich bricht es die Eingabe um. */
  narrower: number;
  /** So lange rechnet es nach dem Loslassen noch, bis das letzte Wort dasteht, und ob es so lange „Transcribing…“ zeigt. */
  finishMs: number;
  transcribing: boolean;
  /** Vorläufiger Text ist abgedunkelt. */
  dims: boolean;
  /** Es schickt den fertigen Text selbst ab. */
  autoSubmit: boolean;
  /** Es arbeitet noch am vorigen Prompt: Das Zeichen vor der Eingabe ist abgedunkelt. */
  busy: boolean;
}

const REAL: Look = {
  sign: 'above',
  start: '>',
  bar: true,
  cursor: 'caret',
  live: true,
  warmup: 2,
  startsAt: 6,
  narrower: 0,
  finishMs: 0,
  transcribing: true,
  dims: true,
  autoSubmit: false,
  busy: false,
};
/** Dasselbe, aber der Text steht erst am Ende da: So sind Zeichen einfacher zu vergleichen. */
const PLAIN: Look = { ...REAL, live: false };
/** Claude nimmt auf, aber nirgends steht etwas davon. */
const SILENT: Look = { ...PLAIN, sign: 'none' };

const LEVELS = ' ▁▂▃▄▅▆▇█';

class FakeClaude {
  text: string;
  caret: number;
  /** Was vom Diktat dasteht, etwa „listening…“; wo, sagt `look.sign`. */
  sign = '';
  /** Was statt der Eingabe dasteht: eine Rückfrage oder ein Menü. */
  dialog: string[] | null = null;
  recording = false;
  /** Wie oft es zu hören begann. */
  recordings = 0;
  /** Es zeichnet gerade und hat den Cursor anderswo: ausserhalb der Eingabe oder an deren Anfang. */
  cursorAway = false;
  cursorAtStart = false;
  /** Zeilen des Terminals; ist die Eingabe höher, fehlt ihr Anfang samt `❯`. */
  height = 1000;
  /** So viele Zeilen zeigt der Rahmen der Eingabe höchstens; eine längere scrollt darin. */
  boxHeight = 1000;
  /** Was in Claudes Antwort steht. */
  answer = '● Antwort';
  /** Verarbeitet nichts, bis `resume`. */
  private stalled: string[] | null = null;
  private held = 0;
  private typedByHold = 0;
  private release: (() => void) | null = null;
  private speaking: (() => void) | null = null;
  /** Niemand sagt etwas: Es setzt auch am Ende keinen Text ein. */
  silent = false;
  /** Das Auswerten scheitert: Der vorläufige Text verschwindet wieder. */
  discards = false;
  /** Es rechnet nach dem Loslassen noch. */
  finishing = false;
  /** Was mit Enter oder `autoSubmit` abging, und wer es wie der Hook `UserPromptSubmit` erfährt. */
  submitted: string[] = [];
  accepts: () => void = () => undefined;
  /** Was Claude in der leeren Eingabe abgedunkelt vorschlägt, und was der Nutzer sagt. */
  suggestion = '';
  speech = 'diktiert';
  /** Enter in einer Rückfrage, und in der leeren Eingabe: Dort nähme es Claudes Vorschlag an. */
  confirmed = 0;
  accepted = 0;
  private provisional = false;
  private finishDue = false;
  /** Es hat gezeichnet, ohne dass eine Taste kam. */
  drawn: () => void = () => undefined;

  constructor(
    private readonly clock: FakeClock,
    private mode: Mode,
    text = '',
    private readonly cols = 60,
    caret = text.length,
    public look: Look = PLAIN,
  ) {
    this.text = text;
    this.caret = caret;
  }

  /** Es hängt gerade: Dann zeichnet es auch nicht. */
  get hangs(): boolean {
    return this.stalled !== null;
  }

  stall(): void {
    this.stalled ??= [];
  }

  resume(): void {
    const waiting = this.stalled ?? [];
    this.stalled = null;
    for (const data of waiting) this.input(data);
    if (this.finishDue) this.finish();
    // Das Loslassen, das es im Hänger verpasst hat, bemerkt es jetzt.
    if (this.held > 0) {
      this.release?.();
      this.release = this.clock.schedule(200, () => this.released());
    }
  }

  input(data: string): void {
    if (this.stalled) {
      this.stalled.push(data);
      return;
    }
    for (const char of data.match(/\x1b\[[A-Z]|[^]/g) ?? []) this.key(char);
  }

  private key(char: string): void {
    if (char === '\r') {
      if (this.dialog) this.confirmed++;
      else if (this.text.trim() === '') this.accepted++;
      else this.send();
      return;
    }
    if (char !== ' ' && !this.recording) {
      // Eine andere Taste unterbricht das Halten; die Leerzeichen davor sind Text.
      this.held = 0;
      this.typedByHold = 0;
      if (!this.finishing) this.sign = '';
    }
    if (char === '\x1b[C' || char === '\x1b[D') {
      this.caret = Math.max(0, Math.min(this.caret + (char === '\x1b[C' ? 1 : -1), this.text.length));
      return;
    }
    if (char === '\x7f') {
      if (this.caret === 0) return;
      this.text = this.text.slice(0, this.caret - 1) + this.text.slice(this.caret);
      this.caret--;
      return;
    }
    if (char !== ' ' || this.mode === 'types') {
      this.insert(char);
      return;
    }
    if (this.mode === 'swallows') return;
    this.held++;
    this.release?.();
    // Nach dem ersten Druck wartet eine echte Taste bis zu einer halben Sekunde, bevor sie sich wiederholt.
    this.release = this.clock.schedule(this.held === 1 ? 600 : 200, () => this.released());
    if (this.recording) return;
    if (this.held <= (this.mode === 'records' ? this.look.warmup : 2)) {
      this.insert(' ');
      this.typedByHold++;
    }
    if (this.mode === 'keepsTwoSilently') return;
    if (this.held >= 2) this.sign = 'keep holding…';
    if (this.held >= this.look.startsAt && this.mode === 'records') {
      this.recording = true;
      this.recordings++;
      this.sign = 'listening…';
      this.speak();
      // Wie Claude: Die Leerzeichen vom Anfang verschwinden wieder.
      this.text = this.text.slice(0, this.caret - this.typedByHold) + this.text.slice(this.caret);
      this.caret -= this.typedByHold;
    }
  }

  /** Die Taste gilt als losgelassen: Der gesprochene Text steht in der Eingabe. */
  private released(): void {
    // Ein Claude, das hängt, bemerkt auch das Loslassen nicht; die wartenden Leerzeichen kommen zuerst.
    if (this.stalled) return;
    const { finishMs, live, transcribing } = this.look;
    const spoke = this.recording;
    this.silence();
    this.recording = false;
    this.sign = '';
    this.held = 0;
    this.typedByHold = 0;
    if (spoke && finishMs > 0) {
      this.finishing = true;
      if (transcribing) this.sign = 'Transcribing…';
      this.clock.schedule(finishMs, () => {
        this.finishDue = true;
        if (this.stalled) return;
        this.finish();
        this.drawn();
      });
    } else if (spoke) {
      if (!live && !this.silent) this.insert('diktiert');
      this.provisional = false;
    }
  }

  /** Das letzte Wort steht da, und nichts ist mehr vorläufig. */
  private finish(): void {
    this.finishDue = false;
    if (!this.finishing) return;
    this.finishing = false;
    this.provisional = false;
    if (!this.recording) this.sign = '';
    if (this.discards) {
      this.text = this.text.replaceAll('diktiert', '');
      this.caret = this.text.length;
      return;
    }
    // Läuft schon die nächste Aufnahme an, gehört der Text vor ihre Leerzeichen.
    this.caret -= this.typedByHold;
    if (!this.silent) this.insert(this.speech);
    this.caret += this.typedByHold;
    if (this.look.autoSubmit) this.send();
  }

  private send(): void {
    this.submitted.push(this.text);
    this.accepts();
    this.text = '';
    this.caret = 0;
    this.typedByHold = 0;
  }

  /** Claude beendet die Aufnahme von sich aus; weitere Leerzeichen sind Text (oder was `mode` sagt). */
  fail(mode: Mode = 'types'): void {
    this.silence();
    this.recording = false;
    this.sign = '';
    this.held = 0;
    this.typedByHold = 0;
    this.mode = mode;
    this.release?.();
  }

  /** Solange es zuhört, zeichnet es: den Pegel und, wenn es live mitschreibt, jedes erkannte Wort. */
  private speak(): void {
    let beat = 0;
    const next = (): void => {
      this.speaking = this.clock.schedule(130, () => {
        next();
        if (this.stalled) return;
        beat++;
        if (this.look.live && beat % 4 === 0) {
          this.insert('diktiert');
          this.provisional = true;
        }
        if (this.look.live || this.look.bar) this.drawn();
      });
    };
    next();
  }

  /** Es wertet nach dem Loslassen noch aus und sieht so lange aus wie beim Zuhören. */
  stayListening(): void {
    this.release?.();
    this.release = null;
  }

  private silence(): void {
    this.speaking?.();
    this.speaking = null;
  }

  private insert(text: string): void {
    this.text = this.text.slice(0, this.caret) + text + this.text.slice(this.caret);
    this.caret += text.length;
  }

  screen(): PromptScreen {
    const { look, cols } = this;
    const recording = this.recording && !this.dialog;
    const width = cols - INDENT - look.narrower;
    // Der Balken steht auf dem Feld der Schreibmarke; darunter ist sonst ein Leerzeichen oder das nächste Zeichen.
    const level = LEVELS[Math.floor(this.clock.now() / 70) % LEVELS.length];
    const suggests = this.text === '' && this.suggestion !== '' && !recording;
    const shown =
      recording && look.bar
        ? this.text.slice(0, this.caret) + level + this.text.slice(this.caret + 1)
        : suggests
          ? this.suggestion
          : this.text;
    const input: string[] = [];
    for (let at = 0; at === 0 || at <= this.text.length; at += width) {
      input.push((at === 0 ? `${look.start} ` : '  ') + shown.slice(at, at + width));
    }
    const scrolled = Math.max(0, input.length - this.boxHeight);
    input.splice(0, scrolled);
    const name = cols > 40 ? ' THub ─' : '';
    const all = [
      ...this.answer.split('\n'),
      ...(this.dialog ?? [
        look.sign === 'above' ? this.sign.padStart(cols - 2) : '',
        '─'.repeat(cols - name.length) + name,
        ...input,
        '─'.repeat(cols),
        '',
        `  ${look.sign === 'below' && this.sign ? this.sign : '⏵⏵ auto mode on (shift+tab to cycle) · ↓ to manage'}`,
        '● main',
        '( ) code-review  Wartet auf listening…',
      ]),
    ];
    const cut = Math.max(0, all.length - this.height);
    const lines = all.slice(cut);
    const first = this.answer.split('\n').length + 2 - cut;
    const at = this.cursorAtStart ? 0 : this.caret;
    let cursorRow = first + Math.floor(at / width) - scrolled;
    let cursorCol = INDENT + (at % width);
    if (this.dialog) [cursorRow, cursorCol] = [lines.findIndex((line) => /^\W*❯/.test(line)), 1];
    else if (this.cursorAway || (recording && look.cursor === 'away')) [cursorRow, cursorCol] = [0, 0];
    else if (recording && look.cursor === 'edge') cursorCol = cols - 1;
    else if (recording && look.cursor === 'next') cursorCol++;
    return {
      rows: lines.length,
      cols,
      cursorRow,
      cursorCol,
      lineAt: (row) => (lines[row] === undefined ? undefined : { text: lines[row].trimEnd(), isWrapped: false }),
      textBefore: (row, col) => (lines[row] ?? '').padEnd(col).slice(0, col),
      dimBetween: (row, from, to) => {
        if (this.dialog) return false;
        if (look.busy && row === first - scrolled && from === 0 && to > 0) return true;
        if (suggests && row === cursorRow && to > INDENT) return true;
        return look.dims && this.provisional && row === cursorRow && to > INDENT;
      },
    };
  }
}

/** @param options.latency so lange braucht ein Zeichen vom Kern bis ins Bild */
function setup(
  mode: Mode,
  options: { text?: string; cols?: number; caret?: number; latency?: number; look?: Partial<Look> } = {},
) {
  const clock = new FakeClock();
  const look = { ...PLAIN, ...options.look };
  const claude = new FakeClaude(clock, mode, options.text, options.cols, options.caret, look);
  const sent: WorkspaceCommand[] = [];
  const written: string[] = [];
  /** Zeichen kommen mit Verzögerung bei Claude an; es zeichnet danach, ausser es hängt. */
  const arrive = (data: string): void => {
    const process = (): void => {
      claude.input(data);
      if (!claude.hangs) draw();
    };
    if (options.latency) clock.schedule(options.latency, process);
    else process();
  };
  const draw = (): void => client.screenChanged('a', true);
  /** Was im Bild stand, als THub ein Enter schickte: nie eine Rückfrage, nie ein unfertiger Satz. */
  const entered: { dialog: boolean; early: boolean; empty: boolean }[] = [];
  claude.drawn = draw;
  claude.accepts = () => core.prompted('a');
  let blocked: DictationEnd | null = null;
  let refusal: 'notReady' | 'blocked' | null = null;
  /** Enden, die THub von sich aus meldete, während Claude noch zuhörte (nicht, wenn es hing). */
  const aborted: string[] = [];
  const ended: { reason: DictationEnd; sent: number }[] = [];
  /** Was aus jedem Enter wurde. */
  const results: string[] = [];
  const core = new Dictation({
    clock,
    write: (_tabId, data) => {
      written.push(data);
      if (data === '\r') {
        const early = claude.recording || claude.finishing;
        entered.push({ dialog: claude.dialog !== null, early, empty: claude.text.trim() === '' });
      }
      arrive(data);
    },
    blocked: () => blocked,
    eraseBlocked: () => claude.dialog !== null,
    justChanged: () => false,
    emit: (state) => {
      const own = state.phase === 'ended' && ['notStarted', 'lost', 'waiting'].includes(state.reason);
      if (state.phase === 'ended') ended.push({ reason: state.reason, sent: state.sent });
      if (state.phase === 'submitted') results.push(state.result);
      if (own && claude.recording && !claude.dialog && !claude.hangs) aborted.push(state.reason);
      client.event(state);
    },
  });
  const client: DictationClient = new DictationClient({
    send: (command) => {
      sent.push(command);
      if (command.type === 'dictationStart') {
        if (refusal === null) core.start(command.tabId);
        else client.event({ phase: 'refused', tabId: command.tabId, reason: refusal });
      } else if (command.type === 'dictationStop') core.stop('stopped');
      else if (command.type === 'dictationSeen') core.seen(command.run, command.sign);
      else if (command.type === 'dictationErase') core.erase(command.run, command.count);
      else if (command.type === 'dictationSubmit') core.submit();
      else if (command.type === 'dictationText') core.text(command.run, command.text);
    },
    screen: () => claude.screen(),
    now: () => clock.now(),
    schedule: (ms, callback) => clock.schedule(ms, callback),
    changed: () => undefined,
  });
  const type = (text: string): void => {
    // Wie in der Ansicht: Zuerst erfährt es die Oberfläche, dann schickt sie es dem Kern.
    client.userInput('a');
    core.input('a');
    arrive(text);
  };
  return {
    clock,
    claude,
    client,
    core,
    sent,
    written,
    entered,
    type,
    /** Enter im Terminal: Gehört es nicht THub, geht es wie jede Taste an Claude. */
    enter: (): void => {
      if (!client.submit('a')) type('\r');
    },
    aborted,
    ended,
    results,
    draw,
    block: (reason: DictationEnd | null) => (blocked = reason),
    refuse: (reason: 'notReady' | 'blocked') => (refusal = reason),
    spaces: () => written.filter((d) => d === ' ').length,
  };
}

/** Was die Oberfläche dem Kern geschickt hat, in kurzer Form. */
const steps = (s: { sent: WorkspaceCommand[] }): string[] =>
  s.sent.map((c) => (c.type === 'dictationSeen' ? c.sign : c.type));

const starts = (s: { sent: WorkspaceCommand[] }): number => steps(s).filter((step) => step === 'dictationStart').length;

const onlyBlanks = (s: { written: string[] }): boolean => s.written.every((d) => d === ' ');

const QUESTION = ['─'.repeat(60), ' Do you want to proceed?', ' ❯ 1. Yes', '   2. No'];
const LONG_MENU = [
  '─'.repeat(60),
  ' Select model',
  ' ❯ 1. Default',
  ...Array.from({ length: 14 }, (_, i) => `   ${i + 2}. Modell ${i}`),
];
const FRAMED = [
  `╭${'─'.repeat(58)}╮`,
  `${'│ ❯ Ja'.padEnd(59)}│`,
  `${'│   Nein'.padEnd(59)}│`,
  `╰${'─'.repeat(58)}╯`,
];
const FREE = [' Welche Datei?', ' ❯ eins.ts', '   zwei.ts', ' Enter to select'];

describe('Aufnahme, wie sie beim echten Claude aussieht', () => {
  it.each(['>', '❯'] as const)('Klick, sprechen, Klick: Der Text steht in der Eingabe, ohne Leerzeichen (%s)', (start) => {
    const s = setup('records', { text: 'bitte ', look: { live: true, start } });
    s.client.toggle('a');
    expect(s.client.view.active).toEqual({ tabId: 'a', phase: 'starting' });
    s.clock.advance(500);
    expect(s.client.view.active).toEqual({ tabId: 'a', phase: 'recording' });
    expect(steps(s)).toEqual(['dictationStart', 'recording']);

    s.clock.advance(60_000);
    expect(s.claude.recordings).toBe(1);
    expect(s.core.tabId).toBe('a');
    s.client.toggle('a');
    expect(s.client.view).toEqual({ active: null, notice: null });
    const sent = s.spaces();
    s.clock.advance(10_000);
    expect(s.claude.text).toMatch(/^bitte (diktiert)+$/);
    expect(s.spaces()).toBe(sent);
    expect(steps(s)).toEqual(['dictationStart', 'recording', 'dictationStop']);
  });

  it('ein Satz mit „listening…“ in Claudes Antwort gilt nie als Anzeige, auch nicht direkt über der Linie', () => {
    const s = setup('types', { text: 'mach das', look: { sign: 'none' } });
    s.claude.answer = `● Der Server ist\n  listening…\n${'Er ist listening…'.padStart(58)}`;
    s.client.toggle('a');
    s.clock.advance(5000);
    expect(s.client.view.notice).toEqual({ tabId: 'a', kind: 'notStarted' });
    expect(steps(s)).not.toContain('recording');
    expect(s.claude.text).toBe('mach das');
  });

  it('ein zweiter Klick vor der Antwort des Kerns bricht sofort wieder ab', () => {
    const sent: WorkspaceCommand[] = [];
    const claude = new FakeClaude(new FakeClock(), 'types');
    const client = new DictationClient({
      send: (c) => sent.push(c),
      screen: () => claude.screen(),
      now: () => 0,
      schedule: () => () => undefined,
      changed: () => undefined,
    });
    client.toggle('a');
    client.toggle('a');
    expect(sent.map((c) => c.type)).toEqual(['dictationStart', 'dictationStop']);
  });

  it('ohne Eingabe im Bild, ohne Cursor darin und während schon aufgenommen wird, schickt ein Klick nichts', () => {
    const blocks: ((claude: FakeClaude) => void)[] = [
      (claude) => (claude.dialog = QUESTION),
      (claude) => (claude.cursorAway = true),
      (claude) => (claude.sign = 'listening…'),
    ];
    for (const block of blocks) {
      const s = setup('records');
      block(s.claude);
      s.client.toggle('a');
      s.clock.advance(10_000);
      expect(steps(s)).toEqual(['dictationMissed']);
      expect(s.client.view.notice).toEqual({ tabId: 'a', kind: 'notNow' });
    }
  });

  it('das erste Leerzeichen kommt wie bei einer echten Taste mit einer Pause vor den übrigen', () => {
    const s = setup('records');
    s.client.toggle('a');
    s.clock.advance(REPEAT_DELAY_MS - 1);
    expect(s.spaces()).toBe(1);
    s.clock.advance(1 + 4 * SPACE_INTERVAL_MS);
    expect(s.spaces()).toBe(6);
  });

  it('verschwindet der Knopf, endet die Aufnahme; der eines anderen Tabs ändert nichts', () => {
    const s = setup('records');
    s.client.toggle('a');
    s.clock.advance(400);
    s.client.buttonGone('b');
    expect(s.core.tabId).toBe('a');
    s.client.buttonGone('a');
    expect(s.core.tabId).toBeNull();
  });
});

describe('Andere Versionen: Die Anzeige steht anderswo oder fehlt', () => {
  const looks: [string, Partial<Look>][] = [
    ['unter der Eingabe', { sign: 'below' }],
    ['gar keine Anzeige', { sign: 'none' }],
    ['weder Anzeige noch Balken', { sign: 'none', bar: false }],
    ['Cursor ausserhalb der Eingabe', { sign: 'none', cursor: 'away' }],
    ['Cursor fest am Rand der Zeile', { sign: 'none', cursor: 'edge' }],
    ['Cursor eine Spalte hinter der Schreibmarke', { sign: 'none', cursor: 'next' }],
    ['live mitwachsender Text', { sign: 'none', live: true }],
    ['lange angelaufen', { sign: 'none', warmup: 5, startsAt: 8 }],
    ['ohne sichtbares Anlaufen', { sign: 'none', warmup: 0, startsAt: 3 }],
    ['Cursor am Rand, live, lange angelaufen', { sign: 'none', cursor: 'edge', live: true, warmup: 5, startsAt: 8 }],
  ];
  it.each(looks)('die Aufnahme läuft, bis der Nutzer sie beendet: %s', (_name, look) => {
    for (const text of ['', 'bitte ', 'wort '.repeat(25)]) {
      const s = setup('records', { text, look });
      s.client.toggle('a');
      s.clock.advance(30_000);
      expect(s.claude.recordings).toBe(1);
      expect(s.core.tabId).toBe('a');
      s.client.toggle('a');
      s.clock.advance(10_000);
      expect(s.claude.recording).toBe(false);
      expect(s.client.view.notice).toBeNull();
      expect(s.claude.text.replaceAll('diktiert', '')).toBe(text);
      expect(onlyBlanks(s)).toBe(true);
    }
  });

  it('hört Claude dort von sich aus auf, sammeln sich die Leerzeichen: Daran merkt es THub auch', () => {
    for (const look of [{}, { live: true }, { bar: false }, { cursor: 'next' as const }]) {
      const s = setup('records', { text: 'bitte ', look: { sign: 'none', ...look } });
      s.client.toggle('a');
      s.clock.advance(5000);
      s.claude.fail();
      s.draw();
      s.clock.advance(1000);
      expect(s.core.tabId).toBeNull();
      expect(s.claude.text).toMatch(/^bitte (diktiert)* *$/);
    }
  });
});

describe('Ein Klick, während Claude zeichnet', () => {
  /** Claude hat den Cursor gerade anderswo; der Klick ist vorgemerkt. */
  function pending() {
    const s = setup('records', { text: 'mach das' });
    s.claude.cursorAway = true;
    s.client.toggle('a');
    expect(s.sent).toEqual([]);
    expect(s.client.view.active).toEqual({ tabId: 'a', phase: 'starting' });
    return s;
  }
  const back = (s: ReturnType<typeof pending>): void => {
    s.claude.cursorAway = false;
    s.draw();
  };

  it('ist unsicher, ob die Eingabe bereit ist, muss der Cursor erst eine Weile darin stehen bleiben', () => {
    const ready = setup('records');
    ready.client.toggle('a', true);
    expect(ready.written).toEqual([]);
    expect(ready.client.view.active).toEqual({ tabId: 'a', phase: 'starting' });
    ready.clock.advance(300);
    expect(ready.written.length).toBeGreaterThan(0);
    // In einem Menü, das die Eingabe stehen lässt, kommt er beim Zeichnen nur kurz vorbei.
    const menu = setup('records');
    menu.claude.cursorAway = true;
    menu.client.toggle('a', true);
    for (let i = 0; i < 20; i++) {
      menu.clock.advance(150);
      menu.claude.cursorAway = false;
      menu.draw();
      menu.clock.advance(50);
      menu.claude.cursorAway = true;
      menu.draw();
    }
    expect(menu.written).toEqual([]);
    expect(menu.client.view).toEqual({ active: null, notice: { tabId: 'a', kind: 'notNow' } });
    expect(steps(menu)).toEqual(['dictationMissed']);
  });

  it('beginnt, sobald der Cursor wieder in der Eingabe steht', () => {
    const s = pending();
    s.clock.advance(200);
    back(s);
    s.clock.advance(600);
    expect(s.client.view.active?.phase).toBe('recording');
    expect(s.client.view.notice).toBeNull();
  });

  it('gelingt es nicht, schickt er nichts und sagt es', () => {
    const s = pending();
    s.clock.advance(CLICK_WAIT_MS + 50);
    expect(steps(s)).toEqual(['dictationMissed']);
    expect(s.client.view).toEqual({ active: null, notice: { tabId: 'a', kind: 'notNow' } });
    back(s);
    s.clock.advance(60_000);
    expect(steps(s)).toEqual(['dictationMissed']);
    expect(s.clock.pendingTimers()).toBe(0);
  });

  it('verfällt bei einer Taste, einem Tabwechsel und einem zweiten Klick, ohne Hinweis', () => {
    const ways: ((s: ReturnType<typeof pending>) => void)[] = [
      (s) => s.type('x'),
      (s) => s.type(' '),
      (s) => s.client.buttonGone('a'),
      (s) => s.client.toggle('a'),
    ];
    for (const way of ways) {
      const s = pending();
      s.clock.advance(100);
      way(s);
      expect(s.client.view.active).toBeNull();
      back(s);
      s.clock.advance(10_000);
      expect(s.sent.filter((c) => c.type !== 'dictationStop')).toEqual([]);
      expect(s.client.view.notice).toBeNull();
    }
  });

  it('eine Taste in einem anderen Tab ändert nichts', () => {
    const s = pending();
    s.client.userInput('b');
    back(s);
    s.clock.advance(600);
    expect(s.client.view.active?.phase).toBe('recording');
  });

  it('gleich nach einer Taste wartet er, bis Claude sie verarbeitet haben kann', () => {
    const s = setup('records', { text: 'mach das' });
    s.type('x');
    s.client.toggle('a');
    expect(s.sent).toEqual([]);
    s.clock.advance(KEY_ECHO_MS + 150);
    expect(starts(s)).toBe(1);
  });

  it('lehnt der Kern ab, weil Claude inzwischen wartet, sagt er es ebenfalls', () => {
    const s = setup('records');
    s.refuse('blocked');
    s.client.toggle('a');
    expect(s.client.view).toEqual({ active: null, notice: { tabId: 'a', kind: 'notNow' } });
    expect(s.written).toEqual([]);
  });
});

/** Claude hört zu, schon eine Weile. */
function listening(text: string, look: Partial<Look> = {}) {
  const s = setup('records', { text, look });
  s.client.toggle('a');
  s.clock.advance(5000);
  expect(s.claude.recording).toBe(true);
  return s;
}

describe('Claude beendet die Aufnahme selbst', () => {
  it.each(['above', 'below'] as const)(
    '„listening…“ verschwindet: THub hört auf und entfernt, was bis dahin noch ankam (%s)',
    (sign) => {
      for (const mode of ['types', 'swallows', 'records'] as const) {
        const s = listening('bitte ', { sign });
        s.claude.fail(mode);
        s.draw();
        s.clock.advance(SIGN_GONE_MS + 2 * EVALUATE_MS);
        expect(s.core.tabId, mode).toBeNull();
        s.clock.advance(60_000);
        // Auch nach „keep holding…“ bleibt keines stehen, und es beginnt keine zweite Aufnahme ohne Klick.
        expect(s.claude.text, mode).toBe('bitte ');
        expect(s.claude.recordings, mode).toBe(1);
        expect(s.client.view).toEqual({ active: null, notice: null });
      }
    },
  );

  it('fehlt die Anzeige nur kurz, weil Claude gerade zeichnet, läuft sie weiter', () => {
    const s = listening('bitte ');
    for (let i = 0; i < 20; i++) {
      s.claude.sign = '';
      s.draw();
      s.clock.advance(SIGN_GONE_MS - 100);
      s.claude.sign = 'listening…';
      s.draw();
      s.clock.advance(100);
    }
    expect(s.core.tabId).toBe('a');
    s.claude.sign = 'Transcribing…';
    s.draw();
    s.clock.advance(SIGN_GONE_MS + 2 * EVALUATE_MS);
    expect(s.core.tabId).toBeNull();
  });

  it('hängt Claude gleich nach dem Abbruch mit Leerzeichen im Puffer, geht keine Rücktaste', () => {
    for (const before of [10, SPACE_INTERVAL_MS, 2 * SPACE_INTERVAL_MS]) {
      const s = listening('bitte');
      s.claude.fail('records');
      s.draw();
      s.clock.advance(before);
      s.claude.stall();
      s.clock.advance(4000);
      // Claude liest jetzt den Puffer, beginnt noch einmal zu hören und entfernt seine Leerzeichen selbst.
      s.claude.resume();
      s.draw();
      s.clock.advance(20_000);
      expect(onlyBlanks(s)).toBe(true);
      expect(s.claude.text.replaceAll('diktiert', '').trimEnd()).toBe('bitte');
    }
  });

  /** Der erkannte Text wächst, bis er mehr Zeilen füllt, als das Terminal hat. */
  function overflowing(look: Partial<Look> = {}) {
    const s = setup('records', { text: 'wort '.repeat(5), cols: 24, look });
    s.claude.height = 14;
    s.client.toggle('a');
    s.clock.advance(1500);
    for (let i = 0; i < 30; i++) {
      s.claude.text += 'noch mehr Text ';
      s.claude.caret = s.claude.text.length;
      s.draw();
      s.clock.advance(200);
    }
    expect(findClaudePrompt(s.claude.screen())).toBeNull();
    return s;
  }

  it('ein langes Diktat läuft weiter, auch wenn der Anfang der Eingabe aus dem Bild ist', () => {
    for (const sign of ['above', 'below', 'none'] as const) {
      const s = overflowing({ sign });
      s.clock.advance(20_000);
      expect(s.core.tabId, sign).toBe('a');
      // Hört Claude dann auf, merkt THub es auch dort.
      s.claude.fail();
      s.draw();
      s.clock.advance(1500);
      expect(s.core.tabId, sign).toBeNull();
      expect(s.claude.text.trimEnd()).toMatch(/noch mehr Text$/);
    }
  });

  it('auch wenn Claude die Eingabe in ihrem Rahmen scrollt, also schon bei einer niedrigen', () => {
    const s = setup('records', { look: { live: true }, cols: 40 });
    s.claude.boxHeight = 4;
    s.claude.answer = Array.from({ length: 20 }, () => '● Antwort').join('\n');
    s.client.toggle('a');
    s.clock.advance(60_000);
    expect(findClaudePrompt(s.claude.screen())).toBeNull();
    expect(s.core.tabId).toBe('a');
    s.claude.fail();
    s.draw();
    s.clock.advance(1500);
    expect(s.core.tabId).toBeNull();
  });

  it('auch dann beendet sie eine Rückfrage', () => {
    for (const dialog of [QUESTION, LONG_MENU, FRAMED, FREE]) {
      const s = overflowing();
      s.claude.answer = Array.from({ length: 30 }, () => '  eingerückt').join('\n');
      s.claude.dialog = dialog.map((row) => row.slice(0, 24));
      s.draw();
      s.clock.advance(PROMPT_GONE_MS + 2 * EVALUATE_MS);
      expect(s.core.tabId, dialog[1]).toBeNull();
    }
  });
});

describe('Statt der Eingabe geht etwas anderes auf', () => {
  const dialogs: [string, string[]][] = [
    ['Rückfrage', QUESTION],
    ['langes Menü, der Zeiger weit oben', LONG_MENU],
    ['Auswahl in einem Rahmen', FRAMED],
    ['Auswahl ohne Linie', FREE],
  ];
  it.each(dialogs)('nach einem Zehntel ist Schluss, auch ohne Meldung von Claude: %s', (_name, dialog) => {
    for (const sign of ['above', 'none'] as const) {
      for (const answer of ['● Antwort', '', Array.from({ length: 40 }, () => '  eingerückt').join('\n')]) {
        const s = listening('bitte ', { sign });
        s.claude.answer = answer;
        s.claude.height = 30;
        s.claude.dialog = dialog;
        s.draw();
        const sent = s.spaces();
        s.clock.advance(PROMPT_GONE_MS + EVALUATE_MS);
        expect(s.core.tabId).toBeNull();
        expect(s.spaces() - sent).toBeLessThanOrEqual(5);
        s.clock.advance(10_000);
        expect(onlyBlanks(s)).toBe(true);
        expect(s.client.view).toEqual({ active: null, notice: null });
      }
    }
  });
});

describe('Es beginnt keine Aufnahme', () => {
  const TEXTS = ['', 'mach das', 'mach das  ', ' ', 'x'.repeat(57), 'x'.repeat(58), 'x'.repeat(59), `${'x'.repeat(50)}  `, 'wort '.repeat(30)];

  it.each(TEXTS.map((text) => [text]))('die Leerzeichen sind wieder weg, der Text steht unverändert da: %j', (text) => {
    for (const narrower of [0, 1, 4]) {
      const s = setup('types', { text, look: { narrower } });
      s.client.toggle('a');
      s.clock.advance(TYPED_MS);
      expect(s.client.view).toEqual({ active: null, notice: { tabId: 'a', kind: 'notStarted' } });
      expect(s.claude.text.length).toBeGreaterThan(text.length + 10);
      s.clock.advance(CLEAN_MS);
      expect(s.claude.text, `${narrower} Spalten schmaler`).toBe(text);
      expect(s.claude.caret).toBe(text.length);
    }
  });

  it('auch mit der Schreibmarke mitten im Text und über einen Umbruch hinweg', () => {
    const text = 'vorher nachher '.repeat(6);
    for (const caret of [0, 3, 7, 40, 56, 57, 58, 59, 80]) {
      const s = setup('types', { text, caret });
      s.client.toggle('a');
      s.clock.advance(TYPED_MS + CLEAN_MS);
      expect(s.claude.text, `Schreibmarke ${caret}`).toBe(text);
      expect(s.claude.caret).toBe(caret);
    }
  });

  it('auch wenn der Nutzer den Text gerade getippt hat', () => {
    for (const wait of [0, 100, 300, 10_000]) {
      const s = setup('types', { latency: 30 });
      for (const key of 'bitte ') {
        s.type(key);
        s.clock.advance(90);
      }
      s.clock.advance(wait);
      s.client.toggle('a');
      s.clock.advance(KEY_ECHO_MS + TYPED_MS + CLEAN_MS);
      expect(s.client.view.notice, `${wait} ms`).toEqual({ tabId: 'a', kind: 'notStarted' });
      expect(s.claude.text, `${wait} ms`).toBe('bitte ');
    }
  });

  it('auch wenn Claude dazwischen kurz hängt', () => {
    for (const at of [100, 300, 450]) {
      for (const hang of [150, 600, 1200]) {
        const s = setup('types', { text: 'mach das' });
        s.client.toggle('a');
        s.clock.advance(at);
        s.claude.stall();
        s.clock.advance(hang);
        s.claude.resume();
        s.draw();
        s.clock.advance(TYPED_MS + CLEAN_MS);
        expect(s.client.view.notice).toEqual({ tabId: 'a', kind: 'notStarted' });
        expect(s.claude.text, `Hänger ${hang} nach ${at}`).toBe('mach das');
      }
    }
  });

  it('auch wenn Claude den Cursor beim Zeichnen immer wieder kurz versetzt', () => {
    const s = setup('types', { text: 'mach das' });
    s.client.toggle('a');
    for (let i = 0; i < 30; i++) {
      s.claude.cursorAtStart = i % 3 === 0;
      s.draw();
      s.clock.advance(25);
    }
    s.claude.cursorAtStart = false;
    s.draw();
    expect(steps(s)).not.toContain('recording');
    s.clock.advance(CLEAN_MS);
    expect(s.client.view.notice).toEqual({ tabId: 'a', kind: 'notStarted' });
    expect(s.claude.text).toBe('mach das');
  });

  it('auch wenn der Nutzer selbst gleich wieder abbricht', () => {
    for (const at of [0, 120, 260, 320, 400, 500]) {
      const s = setup('types', { text: 'mach das' });
      s.client.toggle('a');
      s.clock.advance(at);
      s.client.toggle('a');
      s.clock.advance(CLEAN_MS);
      expect(s.claude.text, `nach ${at} ms`).toBe('mach das');
      expect(s.client.view.notice).toBeNull();
    }
  });

  it('auch wenn Claude erst anläuft und dann doch nicht aufnimmt', () => {
    const s = setup('keepsTwo', { text: 'mach das' });
    s.client.toggle('a');
    s.clock.advance(3000);
    s.client.toggle('a');
    s.clock.advance(CLEAN_MS + 1000);
    expect(s.claude.text).toBe('mach das');
  });

  it('verschluckt Claude die Leerzeichen, geht keine einzige Rücktaste', () => {
    const s = setup('swallows', { text: 'mach das' });
    s.client.toggle('a');
    s.clock.advance(20_000);
    expect(s.core.tabId).toBe('a');
    expect(s.client.view.active?.phase).toBe('starting');
    s.client.toggle('a');
    s.clock.advance(20_000);
    expect(s.claude.text).toBe('mach das');
    expect(onlyBlanks(s)).toBe(true);
  });

  it('gibt Claude gar nichts mehr aus, hängt es: Nach ein paar Sekunden hört THub auf', () => {
    const s = setup('records', { text: 'mach das' });
    s.client.toggle('a');
    s.claude.stall();
    s.clock.advance(SILENT_MS + 2 * EVALUATE_MS);
    expect(s.core.tabId).toBeNull();
    expect(s.ended.at(-1)?.reason).toBe('notStarted');
    expect(s.client.view.notice?.kind).toBe('notStarted');
    s.clock.advance(60_000);
    expect(s.spaces()).toBeLessThan(200);
  });

  it('hört es schon zu, darf es beliebig lange still sein', () => {
    const s = setup('records', { text: 'mach das' });
    s.client.toggle('a');
    s.clock.advance(1000);
    s.claude.stall();
    s.clock.advance(4 * SILENT_MS);
    expect(s.core.tabId).toBe('a');
  });

  it('stehen weniger da, als THub schickte, bleiben sie: Claude könnte die übrigen noch vor sich haben', () => {
    const s = setup('keepsTwoSilently', { text: 'mach das' });
    s.client.toggle('a');
    s.clock.advance(3000);
    s.client.toggle('a');
    s.clock.advance(20_000);
    expect(s.claude.text).toBe('mach das  ');
    expect(onlyBlanks(s)).toBe(true);
  });

  it('hängt Claude nach dem ersten Leerzeichen beliebig lange und nimmt dann doch auf, fehlt nichts', () => {
    for (const hang of [300, 500, 1500, ERASE_GIVE_UP_MS + 500]) {
      const s = setup('records', { text: 'mach das  ' });
      s.client.toggle('a');
      s.claude.stall();
      s.clock.advance(3000);
      // Hängt Claude, ist nichts belegt: THub hält weiter, bis der Nutzer aufgibt.
      expect(s.core.tabId).toBe('a');
      s.client.toggle('a');
      s.clock.advance(hang);
      s.claude.resume();
      s.draw();
      s.clock.advance(20_000);
      expect(s.claude.text, `Hänger ${hang}`).toBe('mach das  diktiert');
      expect(onlyBlanks(s)).toBe(true);
    }
  });

  it('ein Klick während des Aufräumens wartet, bis keines mehr dasteht, und beginnt dann von selbst', () => {
    const s = setup('types', { text: 'mach das' });
    s.client.toggle('a');
    s.clock.advance(TYPED_MS);
    s.sent.length = 0;
    s.client.toggle('a');
    expect(s.sent).toEqual([]);
    expect(s.client.view).toEqual({ active: { tabId: 'a', phase: 'starting' }, notice: null });
    s.clock.advance(800);
    expect(steps(s)).toEqual(['dictationErase', 'dictationStart']);
    s.clock.advance(20_000);
    expect(s.claude.text).toBe('mach das');
  });

  it('viele schnelle Klicks, während Leerzeichen noch unterwegs sind: Am Ende stimmt der Text', () => {
    for (const latency of [0, 15, 60, 150]) {
      for (const pause of [20, 45, 90, 170, 190]) {
        const s = setup('types', { text: 'mach das', latency });
        for (let i = 0; i < 9; i++) {
          s.client.toggle('a');
          s.clock.advance(pause + i * 7);
        }
        if (s.client.view.active) s.client.toggle('a');
        s.clock.advance(20_000);
        expect(s.claude.text, `Verzögerung ${latency}, Pause ${pause}`).toBe('mach das');
        expect(s.core.tabId).toBeNull();
      }
    }
  });

  it('hängt Claude mit einer Rücktaste, wartet der Knopf nicht ewig; der Text bleibt dabei ganz', () => {
    for (const resumeAfter of [100, 700, 5000]) {
      const s = setup('records', { text: 'mach das  ' });
      s.client.toggle('a');
      s.client.toggle('a');
      s.claude.stall();
      s.clock.advance(ERASE_SETTLE_MS + EVALUATE_MS);
      expect(s.written).toEqual([' ', '\x7f']);
      s.client.toggle('a');
      s.clock.advance(CLICK_WAIT_MS);
      expect(starts(s)).toBe(2);
      s.clock.advance(resumeAfter);
      s.claude.resume();
      s.draw();
      s.clock.advance(1500);
      if (s.client.view.active) s.client.toggle('a');
      s.clock.advance(20_000);
      expect(s.claude.text.replace('diktiert', ''), `weiter nach ${resumeAfter}`).toMatch(/^mach das {2,}$/);
    }
  });

  it('tippt der Nutzer inzwischen, bleibt alles stehen, wie es ist', () => {
    for (const at of [60, 400, TYPED_MS + 60, TYPED_MS + 350]) {
      const s = setup('types', { text: 'mach das' });
      s.client.toggle('a');
      s.clock.advance(at);
      s.type('x');
      const text = s.claude.text;
      s.clock.advance(20_000);
      expect(s.claude.text).toBe(text);
      expect(text).toMatch(/^mach das +x$/);
    }
  });

  it('eine Taste, die den Text nicht ändert, lässt den Knopf nicht tot zurück', () => {
    for (const key of [' ', '\x1b[C', '\x1b[D']) {
      for (const at of [60, 400, TYPED_MS + 60, TYPED_MS + 450, TYPED_MS + 620]) {
        for (const latency of [0, 60]) {
          const s = setup('types', { text: 'mach das', caret: 4, latency });
          s.client.toggle('a');
          s.clock.advance(at);
          s.type(key);
          s.clock.advance(5000);
          const name = `${JSON.stringify(key)} nach ${at} ms, Verzögerung ${latency}`;
          expect(s.claude.text.replace(/ /g, ''), name).toBe('machdas');
          expect(starts(s), name).toBe(1);
          s.client.toggle('a');
          expect(starts(s), name).toBe(2);
          // Und nichts läuft im Hintergrund endlos weiter.
          s.client.toggle('a');
          s.clock.advance(60_000);
          expect(s.clock.pendingTimers(), name).toBe(0);
        }
      }
    }
  });

  it('hängt Claude mit einer Taste des Nutzers, zählt sie nie als Leerzeichen von THub', () => {
    for (const mode of ['swallows', 'types', 'keepsTwo', 'keepsTwoSilently'] as const) {
      for (const [key, caret] of [['\x1b[C', 8], [' ', 10]] as const) {
        const s = setup(mode, { text: 'mach das  ', caret });
        s.claude.stall();
        s.type(key);
        s.clock.advance(1000);
        // Scrollen belegt nicht, dass Claude läuft.
        s.client.screenChanged('a', false);
        s.client.toggle('a');
        s.client.toggle('a');
        s.claude.resume();
        s.draw();
        s.clock.advance(20_000);
        expect(onlyBlanks(s), mode).toBe(true);
      }
    }
  });

  it('kommt eine Taste des Nutzers erst nach dem Klick an, bleibt auch sein Leerzeichen', () => {
    for (const mode of ['keepsTwo', 'keepsTwoSilently', 'types'] as const) {
      for (const latency of [300, 350, 400, 450]) {
        for (const hold of [300, 500, 700, 900, 1200, 2000]) {
          const s = setup(mode, { text: 'hello', latency });
          s.type(' ');
          s.clock.advance(KEY_ECHO_MS);
          s.client.toggle('a');
          s.clock.advance(hold);
          if (s.core.tabId) s.client.toggle('a');
          s.clock.advance(20_000);
          expect(s.claude.text.startsWith('hello '), `${mode} ${latency} ${hold}`).toBe(true);
        }
      }
    }
  });

  it('eine Ausgabe gleich nach der Taste kann noch zu einer früheren gehören', () => {
    for (const away of [false, true]) {
      const s = setup('swallows', { text: 'mach das  ', caret: 8 });
      s.claude.stall();
      s.claude.cursorAway = away;
      s.type('\x1b[C');
      s.claude.cursorAway = false;
      s.client.screenChanged('a', true);
      s.clock.advance(400);
      s.client.toggle('a');
      s.client.toggle('a');
      s.claude.resume();
      s.draw();
      s.clock.advance(20_000);
      expect(s.claude.text).toBe('mach das  ');
    }
  });

  it('eine Taste ohne sichtbare Wirkung hindert THub später nicht am Aufräumen', () => {
    const s = setup('types', { text: 'mach das' });
    s.type('\x1b[C');
    s.draw();
    s.clock.advance(KEY_QUIET_MS);
    s.client.toggle('a');
    s.clock.advance(TYPED_MS + CLEAN_MS);
    expect(s.claude.text).toBe('mach das');
  });

  it('erscheint inzwischen eine Rückfrage, geht keine Rücktaste', () => {
    const s = setup('types', { text: 'mach das' });
    s.client.toggle('a');
    s.clock.advance(TYPED_MS);
    s.claude.dialog = QUESTION;
    s.draw();
    s.clock.advance(20_000);
    expect(onlyBlanks(s)).toBe(true);
  });

  it('auch nach einem Tabwechsel oder Ausschalten ganz am Anfang', () => {
    for (const reason of ['tab', 'setting'] as const) {
      const s = setup('types', { text: 'mach das' });
      s.client.toggle('a');
      s.clock.advance(100);
      s.block(reason);
      s.core.check();
      s.clock.advance(3000);
      expect(s.claude.text).toBe('mach das');
    }
  });
});

describe('Enter während der Aufnahme (Ticket 83)', () => {
  const enters = (s: { written: string[] }): number => s.written.filter((d) => d === '\r').length;

  it('schickt den ganzen gesprochenen Text genau einmal ab, auch wenn Claude ihn erst nach zwei Sekunden einsetzt', () => {
    for (const transcribing of [true, false]) {
      for (const finishMs of [0, 300, 2000]) {
        const s = listening('Bitte: ', { live: true, finishMs, transcribing });
        s.enter();
        expect(s.client.view.active).toEqual({ tabId: 'a', phase: 'sending' });
        // Weitere Drücke, solange es wartet, zählen nicht.
        s.clock.advance(100);
        s.enter();
        s.clock.advance(10_000);
        s.enter();
        const name = `${finishMs} ms, ${transcribing ? 'mit' : 'ohne'} Transcribing…`;
        expect(s.claude.submitted, name).toHaveLength(1);
        expect(s.claude.submitted[0], name).toMatch(/^Bitte: (diktiert)+$/);
        expect(enters(s), name).toBe(1);
        expect(s.entered, name).toEqual([{ dialog: false, early: false, empty: false }]);
        expect(s.client.view).toEqual({ active: null, notice: null });
      }
    }
  });

  it('war „Transcribing…“ zu sehen, geht er rasch ab, sonst mit Luft für eine langsame Verbindung', () => {
    const quick = listening('', { finishMs: 800, transcribing: true });
    quick.enter();
    quick.clock.advance(200 + 800 + TEXT_SETTLE_MS + 100);
    expect(enters(quick)).toBe(1);
    const slow = listening('', { finishMs: 0 });
    slow.enter();
    slow.clock.advance(200 + TEXT_UNSURE_MS - 100);
    expect(enters(slow)).toBe(0);
    slow.clock.advance(300);
    expect(enters(slow)).toBe(1);
  });

  it('solange noch abgedunkelter Text dasteht, geht nichts ab', () => {
    const s = listening('', { live: true, finishMs: 9000, transcribing: false });
    s.enter();
    s.clock.advance(8500);
    expect(enters(s)).toBe(0);
    s.clock.advance(5000);
    expect(s.entered).toEqual([{ dialog: false, early: false, empty: false }]);
  });

  it('arbeitet Claude noch am vorigen Prompt, ist das Zeichen davor abgedunkelt; der Text geht trotzdem ab', () => {
    for (const text of ['', 'und dann: ']) {
      const s = listening(text, { live: true, finishMs: 500, busy: true });
      s.enter();
      s.clock.advance(5000);
      expect(s.results).toEqual(['sent']);
      expect(s.claude.submitted).toEqual([expect.stringMatching(/(diktiert)+$/)]);
      expect(s.entered).toEqual([{ dialog: false, early: false, empty: false }]);
    }
    const nothing = setup('records', { look: { busy: true } });
    nothing.claude.silent = true;
    nothing.client.toggle('a');
    nothing.clock.advance(3000);
    nothing.enter();
    nothing.clock.advance(20_000);
    expect(nothing.results).toEqual(['empty']);
  });

  it('eine leere Eingabe schickt nichts ab: Enter nähme dort Claudes Vorschlag an', () => {
    const s = setup('swallows');
    s.client.toggle('a');
    s.clock.advance(1000);
    s.enter();
    s.clock.advance(20_000);
    expect(enters(s)).toBe(0);
    expect(s.claude.accepted).toBe(0);
    expect(s.client.view).toEqual({ active: null, notice: null });
  });

  it('sagt der Nutzer nichts, bleibt auch ein früherer Entwurf stehen', () => {
    for (const finishMs of [0, 800]) {
      const s = setup('records', { text: 'halber Entwurf ', look: { finishMs } });
      s.claude.silent = true;
      s.client.toggle('a');
      s.clock.advance(3000);
      s.enter();
      s.clock.advance(20_000);
      expect(enters(s)).toBe(0);
      expect(s.claude.text).toBe('halber Entwurf ');
      expect(s.client.view).toEqual({ active: null, notice: null });
    }
  });

  it('auch dann nicht, wenn eine Taste ohne sichtbare Wirkung den Anfang unklar macht', () => {
    for (const silent of [true, false]) {
      const s = setup('records', { text: 'halber Entwurf ' });
      s.claude.silent = silent;
      // „Ende“ am Ende der Zeile: Die Schreibmarke bleibt, wo sie ist.
      s.type('\x1b[C');
      s.clock.advance(KEY_ECHO_MS + 50);
      s.client.toggle('a');
      s.clock.advance(3000);
      s.enter();
      s.clock.advance(20_000);
      expect(s.results).toEqual([silent ? 'empty' : 'sent']);
      expect(enters(s)).toBe(silent ? 0 : 1);
      if (silent) expect(s.claude.text).toBe('halber Entwurf ');
      else expect(s.claude.submitted).toEqual(['halber Entwurf diktiert']);
    }
  });

  it('der Pegelbalken und ein Cursor neben dem Text zählen dabei nie als gesprochen', () => {
    for (const cursor of ['caret', 'next', 'edge', 'away'] as const) {
      for (const unclear of [true, false]) {
        for (const text of ['halber Entwurf', '']) {
          const s = setup('records', { text, look: { cursor } });
          s.claude.silent = true;
          if (unclear) {
            s.type('\x1b[C');
            s.clock.advance(KEY_ECHO_MS + 50);
          }
          s.client.toggle('a');
          // Gerade wenn Claude zu hören beginnt, steht der Cursor kurz am Anfang.
          s.clock.advance(300);
          s.claude.cursorAtStart = true;
          s.draw();
          s.clock.advance(60);
          s.claude.cursorAtStart = false;
          s.draw();
          s.clock.advance(3000);
          s.enter();
          s.clock.advance(20_000);
          const name = `${cursor}, ${unclear ? 'unklarer' : 'klarer'} Anfang, „${text}“`;
          expect(s.results, name).toEqual(['empty']);
          expect(enters(s), name).toBe(0);
          expect(s.claude.text.trim(), name).toBe(text);
        }
      }
    }
  });

  it('hängt Claude mit den letzten Tasten des Nutzers, zählen sie nicht als gesprochen', () => {
    for (const silent of [true, false]) {
      const s = setup('records', { text: 'lösch ' });
      s.claude.silent = silent;
      s.claude.stall();
      s.type('alles');
      s.clock.advance(KEY_ECHO_MS + 50);
      s.client.toggle('a');
      s.clock.advance(400);
      s.claude.resume();
      s.draw();
      s.clock.advance(3000);
      s.enter();
      s.clock.advance(20_000);
      expect(s.results).toEqual([silent ? 'empty' : 'sent']);
      expect(s.claude.submitted).toEqual(silent ? [] : ['lösch allesdiktiert']);
    }
  });

  it('spricht der Nutzer genau Claudes Vorschlag, geht der Text ab; sagt er nichts, nimmt THub ihn nicht an', () => {
    for (const silent of [true, false]) {
      const s = setup('records', { look: { finishMs: 500 } });
      s.claude.suggestion = 'run the tests';
      s.claude.speech = 'run the tests';
      s.claude.silent = silent;
      s.client.toggle('a');
      s.clock.advance(3000);
      s.enter();
      s.clock.advance(20_000);
      expect(s.results).toEqual([silent ? 'empty' : 'sent']);
      expect(s.claude.submitted).toEqual(silent ? [] : ['run the tests']);
      expect(s.claude.accepted).toBe(0);
    }
  });

  it('verwirft Claude den vorläufigen Text wieder, gilt er nicht als abgeschickt', () => {
    const s = listening('', { live: true, finishMs: 800 });
    s.claude.discards = true;
    s.enter();
    s.clock.advance(20_000);
    expect(s.results).toEqual(['empty']);
    expect(enters(s)).toBe(0);
  });

  it('hat Claude mit `autoSubmit` schon selbst abgeschickt, kommt keines dazu, und es gilt nicht als „kein Text“', () => {
    for (const text of ['', 'Entwurf ']) {
      for (const finishMs of [300, 2000]) {
        const s = listening(text, { live: true, finishMs, autoSubmit: true });
        s.enter();
        s.clock.advance(20_000);
        expect(s.claude.submitted).toHaveLength(1);
        expect(enters(s)).toBe(0);
        expect(s.results).toEqual(['taken']);
        expect(s.client.view).toEqual({ active: null, notice: null });
      }
    }
  });

  it('hört Claude nicht zu, geht der alte Text nicht ab; die Leerzeichen sind weg, und ein Hinweis sagt es', () => {
    for (const at of [60, 300, 500]) {
      const s = setup('types', { text: 'mach das' });
      s.client.toggle('a');
      s.clock.advance(at);
      s.enter();
      s.clock.advance(TEXT_UNSURE_MS + CLEAN_MS);
      expect(enters(s)).toBe(0);
      expect(s.claude.text).toBe('mach das');
      expect(s.client.view).toEqual({ active: null, notice: { tabId: 'a', kind: 'notStarted' } });
    }
  });

  it('zeigt Claude gar nichts an, geht ein neuer Text trotzdem ab', () => {
    const s = setup('records', { text: 'Bitte: ', look: { sign: 'none' } });
    s.client.toggle('a');
    s.clock.advance(5000);
    s.enter();
    s.clock.advance(5000);
    expect(s.claude.submitted).toEqual(['Bitte: diktiert']);
  });

  it('eine andere Taste, der Knopf, ein anderer Tab und das Neuladen heben es auf', () => {
    const ways: [string, (s: ReturnType<typeof setup>) => void][] = [
      ['Taste', (s) => s.type('x')],
      ['Pfeil', (s) => s.type('\x1b[D')],
      ['Knopf', (s) => s.client.toggle('a')],
      ['Tab', (s) => s.client.buttonGone('a')],
      ['Neuladen', (s) => s.client.dispose()],
    ];
    for (const [name, way] of ways) {
      const s = listening('', { live: true, finishMs: 1000 });
      s.enter();
      s.clock.advance(400);
      way(s);
      s.clock.advance(20_000);
      expect(enters(s), name).toBe(0);
      expect(s.claude.submitted, name).toEqual([]);
      expect(s.client.view.active, name).toBeNull();
      expect(s.clock.pendingTimers(), name).toBe(0);
    }
  });

  it.each([['Rückfrage', QUESTION], ['langes Menü', LONG_MENU], ['Rahmen', FRAMED], ['ohne Linie', FREE]])(
    'geht inzwischen etwas anderes auf, landet dort nie ein Enter: %s',
    (_name, dialog) => {
      for (const at of [10, 300, 900, 1400]) {
        const s = listening('', { live: true, finishMs: 1000 });
        s.enter();
        s.clock.advance(at);
        s.claude.dialog = dialog;
        s.draw();
        s.clock.advance(20_000);
        expect(s.claude.confirmed, `nach ${at} ms`).toBe(0);
        expect(enters(s), `nach ${at} ms`).toBe(0);
        expect(s.client.view.active).toBeNull();
      }
    },
  );

  it('wird Claude nicht fertig, geht nach der Grenze nichts ab, und ein Hinweis sagt es', () => {
    const s = listening('', { live: true, finishMs: SUBMIT_LIMIT_MS + 5000 });
    s.enter();
    s.clock.advance(SUBMIT_LIMIT_MS);
    expect(s.client.view).toEqual({ active: null, notice: { tabId: 'a', kind: 'late' } });
    s.clock.advance(20_000);
    expect(enters(s)).toBe(0);
  });

  it('ohne Aufnahme bleibt Enter, wie es ist', () => {
    const s = setup('records', { text: 'mach das' });
    expect(s.client.submit('a')).toBe(false);
    s.enter();
    expect(s.claude.submitted).toEqual(['mach das']);
    expect(enters(s)).toBe(0);
    // Auch nicht, wenn die Aufnahme in einem anderen Tab läuft.
    const other = listening('');
    expect(other.client.submit('b')).toBe(false);
  });
});

describe('Zufällige Abläufe', () => {
  /** Feste Folge von Zufallszahlen (mulberry32), damit ein Fehlschlag sich wiederholen lässt. */
  function random(seed: number): () => number {
    let a = seed;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  it('nie fehlt ein Zeichen des Nutzers, und am Ende läuft nichts mehr', () => {
    for (let seed = 1; seed <= 1500; seed++) {
      const next = random(seed);
      const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)];
      const text = pick(['', 'mach das', 'mach das  ', 'x'.repeat(57), 'wort '.repeat(25), '  eingerückt']);
      const mode = pick(['records', 'types', 'swallows', 'keepsTwo', 'keepsTwoSilently'] as const);
      const caret = next() < 0.6 ? text.length : Math.floor(next() * (text.length + 1));
      const latency = pick([0, 0, 15, 60, 200]);
      // Die Hälfte sieht aus wie das echte Claude, die andere mischt die Spielarten.
      const warmup = pick([0, 1, 2, 2, 5]);
      const look: Look =
        next() < 0.5
          ? { ...REAL, start: pick(['>', '❯']) }
          : {
              sign: pick(['above', 'below', 'none', 'none']),
              start: pick(['>', '❯']),
              bar: next() < 0.5,
              cursor: pick(['caret', 'caret', 'away', 'edge', 'next']),
              live: next() < 0.5,
              warmup,
              // Eine gehaltene Taste erkennt Claude laut Dokumentation erst an mehreren schnellen Leerzeichen.
              startsAt: Math.max(3, warmup + pick([1, 2, 4])),
              narrower: pick([0, 0, 1, 3]),
              finishMs: 0,
              transcribing: next() < 0.5,
              dims: next() < 0.5,
              autoSubmit: next() < 0.2,
              busy: next() < 0.3,
            };
      // Wie lange Claude nach dem Loslassen noch rechnet.
      look.finishMs = pick([0, 0, 50, 400, 1200, 2000]);
      const s = setup(mode, { text, caret, latency, cols: pick([24, 60, 120]), look });
      if (next() < 0.2) s.claude.height = pick([12, 14, 18]);
      let typed = '';
      let moved = false;
      let stalled = false;
      let away = false;
      let asked = false;
      let early = false;
      /** Enter, und wie viele davon THub zurückhielt. */
      let presses = 0;
      let held = 0;
      for (let step = 0; step < 16; step++) {
        const action = next();
        if (action < 0.3) s.client.toggle('a');
        else if (action < 0.4) {
          presses++;
          if (s.client.submit('a')) held++;
          else if (s.claude.dialog === null) {
            // Ohne Aufnahme geht es wie jede Taste an Claude und schickt den Text ab; hier genügt, dass THub es nicht nimmt.
            s.type('Q');
            typed += 'Q';
          }
        }
        else if (action < 0.46) {
          stalled = true;
          s.claude.stall();
        } else if (action < 0.55) s.claude.resume();
        else if (action < 0.6 && typed.length < 4) {
          typed += 'Q';
          s.type('Q');
        } else if (action < 0.66 && typed.length < 4) {
          typed += ' ';
          s.type(' ');
        } else if (action < 0.72) {
          moved = true;
          s.type(pick(['\x1b[C', '\x1b[D']));
        } else if (action < 0.78 && s.claude.recording && !s.claude.hangs) {
          // Claude hört von sich aus auf: danach Text, verschluckt, oder die Leerzeichen sehen wieder gehalten aus. Hat
          // THub „listening…“ noch gar nicht gesehen, gehört ein neuer Anlauf zum selben Klick.
          const run = steps(s);
          if (!run.slice(run.lastIndexOf('dictationStart')).includes('recording')) early = true;
          s.claude.fail(pick(['types', 'swallows', 'records'] as const));
          s.draw();
        } else if (action < 0.81 && !s.claude.hangs) {
          away = true;
          s.claude.cursorAway = !s.claude.cursorAway;
          s.draw();
        } else if (action < 0.84 && !s.claude.hangs) {
          // Beim Zeichnen steht der Cursor für einen Augenblick am Anfang der Eingabe.
          s.claude.cursorAtStart = true;
          s.draw();
          s.clock.advance(Math.floor(next() * 50));
          s.claude.cursorAtStart = false;
          if (!s.claude.hangs) s.draw();
        } else if (action < 0.87 && !s.claude.hangs) {
          // Eine Rückfrage geht auf oder wird beantwortet.
          asked = true;
          s.claude.dialog = s.claude.dialog ? null : pick([QUESTION, LONG_MENU, FRAMED, FREE]);
          s.draw();
        }
        s.clock.advance(Math.floor(next() * pick([40, 300, 2500])));
      }
      if (s.client.view.active) s.client.toggle('a');
      s.claude.resume();
      s.claude.cursorAway = false;
      s.claude.dialog = null;
      s.draw();
      s.clock.advance(30_000);
      const name = `Startwert ${seed} (${mode}), ${JSON.stringify(look)}`;
      // Solange Claude zuhört, hat THub sie nie von sich aus beendet.
      expect(s.aborted, name).toEqual([]);

      // Enter: nie in eine Rückfrage, nie mehr als eines je Druck, nie in eine leere Eingabe und nie vor dem Text. Hängt
      // Claude, ohne etwas anzuzeigen, oder kommt alles stark verzögert an, ist ihm das nicht anzusehen.
      const entered = s.written.filter((d) => d === '\r').length;
      expect(entered, name).toBeLessThanOrEqual(held);
      expect(held, name).toBeLessThanOrEqual(presses);
      expect(s.entered.some((e) => e.dialog || e.empty), name).toBe(false);
      const plainSight = look.sign !== 'none' && look.transcribing && s.claude.height === 1000;
      if (plainSight || (!stalled && latency <= 60)) expect(s.entered.some((e) => e.early), name).toBe(false);
      if (latency === 0 && !stalled) expect(s.claude.confirmed, name).toBe(0);

      const bare = (value: string): string => {
        // Nach einer Pfeiltaste kann etwas mitten im diktierten Wort landen, auch ein zweites.
        let rest = value.replace(/[Q ]/g, '');
        while (rest.includes('diktiert')) rest = rest.replace('diktiert', '');
        return rest;
      };
      // Was abgeschickt ist, zählt mit.
      const all = s.claude.submitted.join('') + s.claude.text;
      // Rechnet Claude, ohne es zu zeigen, kann es den Text genau dann einsetzen, wenn Rücktasten unterwegs sind.
      const racing = latency > 0 && look.finishMs > 0 && (!look.transcribing || look.sign === 'none');
      if (!racing) expect(bare(all), name).toBe(bare(text));
      const count = (value: string) => value.split(' ').length;
      expect(count(all), name).toBeGreaterThanOrEqual(count(text));
      // Was der Nutzer als Leerzeichen tippt, bleibt ebenfalls stehen, solange Claude Leerzeichen als Text nimmt.
      const own = typed.replace(/Q/g, '').length;
      if (mode === 'types') expect(count(all), name).toBeGreaterThanOrEqual(count(text) + own);
      // Nie eine Aufnahme ohne Klick. Hängt Claude oder kommt alles stark verzögert an, kann es aus Leerzeichen, die beim
      // Ende schon unterwegs waren, noch eine kurze machen; verhindern kann THub das nicht. Ebenso wenig, wenn es die
      // Anzeige nicht sieht oder Claude schon nach wenigen Leerzeichen neu beginnt. Hinter einer Rückfrage nimmt nur das
      // nachgemachte Claude noch Leerzeichen an.
      const tells = look.sign !== 'none' && look.startsAt >= 6 && s.claude.height === 1000;
      if (!stalled && !early && !asked && latency <= 15 && tells) {
        expect(s.claude.recordings, name).toBeLessThanOrEqual(starts(s));
      }
      // Und danach ist Ruhe: kein Zeitgeber, der endlos weiterläuft.
      expect(s.core.tabId, name).toBeNull();
      expect(s.clock.pendingTimers(), name).toBe(0);
      // Der Knopf geht danach wieder.
      const before = starts(s);
      if (findClaudePrompt(s.claude.screen())) {
        s.client.toggle('a');
        expect(starts(s), name).toBe(before + 1);
        s.client.toggle('a');
      }
      // Ohne Eingabe des Nutzers dazwischen ist auch jedes Leerzeichen von THub wieder weg. Hängt Claude, versetzt es den
      // Cursor oder geht eine Rückfrage auf, bleiben welche stehen: lieber das als ein Zeichen des Nutzers weniger.
      // Ebenso nach einem frühen Abbruch gleich vor einem Umbruch, wo sie nicht genau zu zählen sind.
      const width = s.claude.screen().cols - INDENT - look.narrower;
      const wraps = (caret % width) + TYPING_BLANKS >= width && s.ended.some((end) => end.sent < TYPING_BLANKS);
      const plain = typed === '' && !moved && !stalled && !away && !asked && !wraps;
      if (plain && mode === 'types' && s.claude.height === 1000) {
        s.clock.advance(10_000);
        expect(s.claude.text, name).toBe(text);
      }
    }
  });
});

describe('Hinweis über dem Knopf', () => {
  it('„nicht bereit“ ohne ein einziges Leerzeichen; er geht von selbst, mit × und beim nächsten Klick', () => {
    const s = setup('records');
    s.refuse('notReady');
    s.client.toggle('a');
    expect(s.client.view).toEqual({ active: null, notice: { tabId: 'a', kind: 'notReady' } });
    s.clock.advance(NOTICE_MS);
    expect(s.client.view.notice).toBeNull();
    s.client.toggle('a');
    s.client.dismissNotice();
    expect(s.client.view.notice).toBeNull();
    s.client.toggle('a');
    s.client.buttonGone('a');
    expect(s.client.view.notice).toBeNull();
    expect(s.written).toEqual([]);
  });
});
