import { describe, expect, it } from 'vitest';
import { Dictation } from '../../src/main/workspace/dictation';
import {
  ASSUME_MS,
  CLICK_WAIT_MS,
  DictationClient,
  ERASE_FLIGHT_MAX_MS,
  ERASE_GIVE_UP_MS,
  ERASE_SETTLE_MS,
  ERASE_UNSURE_MS,
  EVALUATE_MS,
  MENU_MS,
  NOTICE_MS,
  TYPING_AGAIN_BLANKS,
  TYPING_BLANKS,
} from '../../src/renderer/terminal/dictationClient';
import { findClaudePrompt, type PromptScreen } from '../../src/renderer/terminal/claudePrompt';
import { REPEAT_DELAY_MS, SPACE_INTERVAL_MS } from '../../src/shared/dictation';
import type { DictationEnd, WorkspaceCommand } from '../../src/shared/types';
import { FakeClock } from '../support/fakes';

// Der Sprach-Knopf von Anfang bis Ende (Ticket 81): die Oberfläche (DictationClient) zusammen mit dem echten Ablauf des
// Kerns (Dictation) und einem nachgemachten Claude, das Leerzeichen und Rücktasten verarbeitet, die Eingabe umbricht und
// die Fusszeile zeichnet. Geprüft wird vor allem, dass vom Text des Nutzers nie ein Zeichen fehlt.

const INDENT = 2;

/** So lange dauert es, bis feststeht, dass die Leerzeichen Text sind, mit etwas Luft für die Auswertung. */
const TYPED_MS = REPEAT_DELAY_MS + TYPING_BLANKS * SPACE_INTERVAL_MS + 2 * EVALUATE_MS;
/** Ebenso, nachdem Claude schon zugehört hat. */
const TYPED_AGAIN_MS = (TYPING_AGAIN_BLANKS + 3) * SPACE_INTERVAL_MS + 2 * EVALUATE_MS;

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
  /** Ebenso, aber ohne etwas in der Fusszeile. */
  | 'keepsTwoSilently';

/**
 * Wie Claude während einer Aufnahme aussieht. Belegt ist davon wenig: Im ersten Versuch mit dem echten Claude kam
 * „listening…“ in THub nicht an, und die Schreibmarke wird laut Dokumentation zu einem Balken, der mit dem Pegel steigt.
 */
interface Look {
  /** „keep holding…“ und „listening…“ stehen in der Fusszeile. */
  footer: boolean;
  /** An der Schreibmarke steht der Pegelbalken, bei Stille ein leeres Feld. */
  bar: boolean;
  /**
   * Wo der Cursor des Terminals so lange steht: an der Schreibmarke, ausserhalb, fest am rechten Rand der Zeile oder eine
   * Spalte hinter der Schreibmarke (nach dem Balken).
   */
  cursor: 'caret' | 'away' | 'edge' | 'next';
  /** Was vom Rahmen der Eingabe anders aussieht: das `❯`, die Linien oder beides. */
  frame: 'same' | 'prompt' | 'rules' | 'both';
  /** Der erkannte Text wächst laufend mit; sonst steht er erst am Ende da. */
  live: boolean;
  /** Wie viele Leerzeichen beim Anlaufen als Text erscheinen und wieder verschwinden, und ab wie vielen es zuhört. */
  warmup: number;
  startsAt: number;
}

const PLAIN: Look = { footer: true, bar: false, cursor: 'caret', frame: 'same', live: false, warmup: 2, startsAt: 6 };
/** Was der Nutzer beim ersten Versuch hatte: Claude nimmt auf, aber in der Fusszeile steht nichts davon. */
const SILENT: Look = { ...PLAIN, footer: false };

const LEVELS = ' ▁▂▃▄▅▆▇█';

class FakeClaude {
  text: string;
  caret: number;
  footer = '';
  dialog = false;
  recording = false;
  /** Wie oft es zu hören begann. */
  recordings = 0;
  /** Es zeichnet gerade und hat den Cursor anderswo. */
  cursorAway = false;
  /** Zeilen des Terminals; ist die Eingabe höher, fehlt ihr Anfang samt `❯`. */
  height = 1000;
  /** Was in Claudes Antwort steht. */
  answer = '● Antwort';
  /** Verarbeitet nichts, bis `resume`. */
  private stalled: string[] | null = null;
  private held = 0;
  private typedByHold = 0;
  private release: (() => void) | null = null;
  private speaking: (() => void) | null = null;
  /** Es hat gezeichnet, ohne dass eine Taste kam. */
  drawn: () => void = () => undefined;

  constructor(
    private readonly clock: FakeClock,
    private mode: Mode,
    text = '',
    private readonly cols = 60,
    caret = text.length,
    readonly look: Look = PLAIN,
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
    if (char !== ' ' && !this.recording) {
      // Eine andere Taste unterbricht das Halten; die Leerzeichen davor sind Text.
      this.held = 0;
      this.typedByHold = 0;
      this.footer = '';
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
    if (this.held >= 2 && this.look.footer) this.footer = 'keep holding…';
    if (this.held >= this.look.startsAt && this.mode === 'records') {
      this.recording = true;
      this.recordings++;
      if (this.look.footer) this.footer = 'listening…';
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
    if (this.recording && !this.look.live) this.insert('diktiert');
    this.silence();
    this.recording = false;
    this.footer = '';
    this.held = 0;
    this.typedByHold = 0;
  }

  /** Claude beendet die Aufnahme von sich aus; weitere Leerzeichen sind Text (oder was `mode` sagt). */
  fail(mode: Mode = 'types'): void {
    this.silence();
    this.recording = false;
    this.footer = '';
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
        if (this.look.live && beat % 4 === 0) this.insert('diktiert');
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
    const { look } = this;
    const frame = this.recording ? look.frame : 'same';
    const rule = frame === 'rules' || frame === 'both' ? '' : '─'.repeat(this.cols);
    const sign = frame === 'prompt' || frame === 'both' ? '● ' : '❯ ';
    const width = this.cols - INDENT;
    // Der Balken steht auf dem Feld der Schreibmarke; darunter ist sonst ein Leerzeichen oder das nächste Zeichen.
    const level = LEVELS[Math.floor(this.clock.now() / 70) % LEVELS.length];
    const shown =
      this.recording && look.bar ? this.text.slice(0, this.caret) + level + this.text.slice(this.caret + 1) : this.text;
    const rows: string[] = [];
    for (let at = 0; at === 0 || at <= this.text.length; at += width) {
      rows.push((at === 0 ? sign : '  ') + shown.slice(at, at + width));
    }
    const all = this.dialog
      ? [this.answer, rule, ' Do you want to proceed?', ' ❯ 1. Yes', '   2. No']
      : [this.answer, rule, ...rows, rule, `  ${this.footer}`];
    const cut = Math.max(0, all.length - this.height);
    const lines = all.slice(cut);
    const away = this.cursorAway || (this.recording && look.cursor === 'away');
    const edge = this.recording && look.cursor === 'edge';
    const cursorRow = away ? 0 : this.dialog ? 3 : 2 + Math.floor(this.caret / width) - cut;
    const next = this.recording && look.cursor === 'next' ? 1 : 0;
    const cursorCol = away ? 0 : this.dialog ? 1 : edge ? this.cols - 1 : INDENT + (this.caret % width) + next;
    return {
      rows: lines.length,
      cols: this.cols,
      cursorRow,
      cursorCol,
      lineAt: (row) => (lines[row] === undefined ? undefined : { text: lines[row].trimEnd(), isWrapped: false }),
      textBefore: (row, col) => (lines[row] ?? '').padEnd(col).slice(0, col),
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
  claude.drawn = draw;
  let blocked: DictationEnd | null = null;
  let refusal: 'notReady' | 'blocked' | null = null;
  /** Enden, die THub von sich aus meldete, während Claude noch zuhörte (nicht, wenn es hing). */
  const aborted: string[] = [];
  const ended: { reason: DictationEnd; sent: number }[] = [];
  const core = new Dictation({
    clock,
    write: (_tabId, data) => {
      written.push(data);
      arrive(data);
    },
    blocked: () => blocked,
    eraseBlocked: () => claude.dialog,
    emit: (state) => {
      const own = state.phase === 'ended' && ['notStarted', 'lost', 'waiting'].includes(state.reason);
      if (state.phase === 'ended') ended.push({ reason: state.reason, sent: state.sent });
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
    },
    screen: () => claude.screen(),
    now: () => clock.now(),
    schedule: (ms, callback) => clock.schedule(ms, callback),
    changed: () => undefined,
  });
  return {
    clock,
    claude,
    client,
    core,
    sent,
    written,
    aborted,
    ended,
    block: (reason: DictationEnd | null) => (blocked = reason),
    refuse: (reason: 'notReady' | 'blocked') => (refusal = reason),
    type: (text: string) => {
      // Wie in der Ansicht: Zuerst erfährt es die Oberfläche, dann schickt sie es dem Kern.
      client.userInput('a', text);
      core.input('a');
      arrive(text);
    },
    spaces: () => written.filter((d) => d === ' ').length,
  };
}

describe('Aufnahme', () => {
  it('Klick, sprechen, Klick: Der Text steht in der Eingabe, ohne Leerzeichen von THub', () => {
    const s = setup('records', { text: 'bitte ' });
    s.client.toggle('a');
    expect(s.client.view.active).toEqual({ tabId: 'a', phase: 'starting' });
    s.clock.advance(500);
    expect(s.client.view.active).toEqual({ tabId: 'a', phase: 'recording' });
    expect(s.sent.map((c) => (c.type === 'dictationSeen' ? c.sign : c.type))).toEqual(['dictationStart', 'recording']);

    s.clock.advance(20_000);
    expect(s.claude.recording).toBe(true);
    s.client.toggle('a');
    expect(s.client.view).toEqual({ active: null, notice: null });
    const sent = s.spaces();
    s.clock.advance(10_000);
    expect(s.claude.text).toBe('bitte diktiert');
    expect(s.spaces()).toBe(sent);
    expect(s.sent.some((c) => c.type === 'dictationErase')).toBe(false);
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
    const s = setup('records');
    s.claude.dialog = true;
    s.client.toggle('a');
    s.claude.dialog = false;
    s.claude.footer = 'listening…';
    s.client.toggle('a');
    expect(s.sent).toEqual([]);
    expect(s.client.view).toEqual({ active: null, notice: null });
  });

  it('auch ohne Beleg zeigt der Knopf nach einer Sekunde, dass die Aufnahme läuft', () => {
    const s = setup('swallows');
    s.client.toggle('a');
    s.clock.advance(ASSUME_MS - 50);
    expect(s.client.view.active?.phase).toBe('starting');
    s.clock.advance(50);
    expect(s.client.view.active?.phase).toBe('recording');
    expect(s.sent.map((c) => c.type)).toEqual(['dictationStart']);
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

describe('Der erste Versuch mit dem echten Claude: In der Fusszeile steht nichts von der Aufnahme', () => {
  it('die Aufnahme läuft weiter, bis der Nutzer sie beendet; kein Hinweis', () => {
    const s = setup('records', { text: 'bitte ', look: SILENT });
    s.client.toggle('a');
    s.clock.advance(3000);
    expect(s.claude.recording).toBe(true);
    expect(s.core.tabId).toBe('a');
    expect(s.client.view.notice).toBeNull();
    s.clock.advance(60_000);
    expect(s.claude.recordings).toBe(1);
    expect(s.core.tabId).toBe('a');

    s.client.toggle('a');
    s.clock.advance(10_000);
    expect(s.claude.text).toBe('bitte diktiert');
    expect(s.client.view).toEqual({ active: null, notice: null });
  });

  const looks: [string, Partial<Look>][] = [
    ['Pegelbalken an der Schreibmarke', { bar: true }],
    ['Cursor ausserhalb der Eingabe', { cursor: 'away' }],
    ['Cursor fest am Rand der Zeile', { cursor: 'edge' }],
    ['Cursor eine Spalte hinter der Schreibmarke', { cursor: 'next' }],
    ['live mitwachsender Text', { live: true }],
    ['das Zeichen am Anfang ist ein anderes', { frame: 'prompt' }],
    ['die Linien fehlen', { frame: 'rules' }],
    ['Zeichen und Linien anders', { frame: 'both' }],
    ['lange angelaufen', { warmup: 5, startsAt: 8 }],
    ['ohne sichtbares Anlaufen', { warmup: 0, startsAt: 3 }],
    ['alles zusammen', { bar: true, cursor: 'away', frame: 'both', live: true, warmup: 4, startsAt: 6 }],
    ['Balken, Cursor am Rand, live', { bar: true, cursor: 'edge', live: true }],
  ];
  it.each(looks)('ebenso: %s', (_name, look) => {
    for (const text of ['', 'bitte ', 'wort '.repeat(25)]) {
      const s = setup('records', { text, look: { ...SILENT, ...look } });
      s.client.toggle('a');
      s.clock.advance(30_000);
      expect(s.claude.recording).toBe(true);
      expect(s.claude.recordings).toBe(1);
      expect(s.core.tabId).toBe('a');
      s.client.toggle('a');
      s.clock.advance(10_000);
      expect(s.claude.recording).toBe(false);
      expect(s.client.view.notice).toBeNull();
      expect(s.claude.text.replaceAll('diktiert', '')).toBe(text);
      expect(s.written.every((d) => d === ' ')).toBe(true);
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
    s.client.screenChanged('a', true);
  };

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
    expect(s.sent).toEqual([]);
    expect(s.client.view).toEqual({ active: null, notice: { tabId: 'a', kind: 'notNow' } });
    back(s);
    s.clock.advance(60_000);
    expect(s.sent).toEqual([]);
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
    s.client.userInput('b', 'x');
    back(s);
    s.clock.advance(600);
    expect(s.client.view.active?.phase).toBe('recording');
  });

  it('lehnt der Kern ab, weil Claude inzwischen wartet, sagt er es ebenfalls', () => {
    const s = setup('records');
    s.refuse('blocked');
    s.client.toggle('a');
    expect(s.client.view).toEqual({ active: null, notice: { tabId: 'a', kind: 'notNow' } });
    expect(s.written).toEqual([]);
  });
});

describe('Claude beendet die Aufnahme selbst', () => {
  /** Claude hört zu, schon eine Weile. */
  function listening(text: string, look: Partial<Look> = {}) {
    const s = setup('records', { text, look });
    s.client.toggle('a');
    s.clock.advance(5000);
    expect(s.claude.recording).toBe(true);
    return s;
  }

  it('die Leerzeichen sammeln sich wieder: THub hört auf und entfernt, was bis dahin noch ankam', () => {
    for (const look of [PLAIN, SILENT, { ...SILENT, bar: true }, { ...SILENT, live: true }]) {
      const s = listening('bitte ', look);
      const text = s.claude.text;
      s.claude.fail();
      s.client.screenChanged('a', true);
      s.clock.advance(look.footer || look.bar || look.live ? TYPED_AGAIN_MS : TYPED_MS);
      expect(s.core.tabId).toBeNull();
      expect(s.claude.text.length).toBeGreaterThan(text.length + 4);
      s.clock.advance(ERASE_GIVE_UP_MS);
      expect(s.claude.text).toBe(text);
    }
  });

  it('dass „listening…“ verschwindet, beendet sie nicht: Das beweist nichts', () => {
    const s = listening('bitte ');
    s.claude.footer = '';
    s.client.screenChanged('a', true);
    s.clock.advance(30_000);
    expect(s.core.tabId).toBe('a');
    expect(s.claude.recording).toBe(true);
  });

  it('stehen nur wenige da, ist nicht belegt, dass sie von THub sind: Sie bleiben stehen', () => {
    const s = listening('bitte ');
    s.claude.fail();
    s.clock.advance(3 * SPACE_INTERVAL_MS);
    s.core.seen(1, 'ended');
    const { text } = s.claude;
    expect(text).toMatch(/^bitte {2,5}$/);
    s.clock.advance(500);
    s.client.screenChanged('a', true);
    s.clock.advance(ERASE_GIVE_UP_MS);
    expect(s.claude.text).toBe(text);
    expect(s.written.every((d) => d === ' ')).toBe(true);
  });

  it('hängt Claude noch mit den Leerzeichen der vorigen Aufnahme, geht nach einem kurzen Klick keine Rücktaste', () => {
    const s = setup('records', { text: 'bitte', look: { ...SILENT, cursor: 'next' } });
    s.claude.stall();
    s.client.toggle('a');
    s.clock.advance(3000);
    s.client.toggle('a');
    s.clock.advance(1500);
    // Ein einziges Leerzeichen, aber Claude beginnt jetzt mit den alten zuzuhören.
    s.client.toggle('a');
    s.clock.advance(20);
    s.client.toggle('a');
    s.claude.resume();
    s.claude.stayListening();
    s.client.screenChanged('a', true);
    expect(s.claude.recording).toBe(true);
    s.clock.advance(20_000);
    expect(s.written.every((d) => d === ' ')).toBe(true);
    expect(s.claude.text).toBe('bitte');
  });

  it('beendet der Nutzer sie, während der Cursor neben dem Text steht, ist der leere Platz dazwischen nichts', () => {
    // So kann das echte Claude beim Auswerten aussehen: kein Text dazu, der Cursor ein Stück weiter rechts.
    for (const text of ['bitte', 'x'.repeat(50), 'x'.repeat(55)]) {
      for (const cursor of ['edge', 'next'] as const) {
        const s = listening(text, { ...SILENT, cursor });
        s.client.toggle('a');
        s.claude.stayListening();
        s.clock.advance(500);
        s.client.screenChanged('a', true);
        s.clock.advance(20_000);
        expect(s.written.every((d) => d === ' '), `${cursor}, ${text.length}`).toBe(true);
        expect(s.claude.text).toBe(text);
      }
    }
  });

  it('hängt Claude gleich nach dem Abbruch mit Leerzeichen im Puffer, geht keine Rücktaste', () => {
    const s = listening('bitte');
    s.claude.fail('records');
    s.client.screenChanged('a', true);
    s.clock.advance(SPACE_INTERVAL_MS);
    s.claude.stall();
    s.clock.advance(4000);
    // Claude liest jetzt den Puffer, beginnt noch einmal zu hören und entfernt seine Leerzeichen selbst.
    s.claude.resume();
    s.client.screenChanged('a', true);
    s.clock.advance(2000);
    if (s.client.view.active) s.client.toggle('a');
    s.clock.advance(20_000);
    expect(s.written.every((d) => d === ' ')).toBe(true);
    expect(s.claude.text.replaceAll('diktiert', '')).toBe('bitte');
  });

  it('beginnt Claude gleich wieder anzulaufen, ist Schluss: keine zweite Aufnahme ohne Klick', () => {
    const s = listening('bitte ');
    expect(s.claude.recordings).toBe(1);
    // Die Aufnahme bricht ab, und die weiteren Leerzeichen von THub sehen für Claude wie eine gehaltene Taste aus.
    s.claude.fail('records');
    s.client.screenChanged('a', true);
    s.clock.advance(150);
    expect(s.core.tabId).toBeNull();
    s.clock.advance(60_000);
    expect(s.claude.recordings).toBe(1);
    expect(s.claude.text.replace(/ /g, '')).toBe('bitte');
  });

  it('ein langes Diktat läuft weiter, auch wenn der Anfang der Eingabe aus dem Bild ist', () => {
    for (const look of [PLAIN, SILENT, { ...SILENT, bar: true }]) {
      const s = setup('records', { text: 'wort '.repeat(20), cols: 24, look });
      s.claude.height = 12;
      s.client.toggle('a');
      s.clock.advance(1500);
      // Der erkannte Text füllt mehr Zeilen, als das Terminal hat.
      s.claude.text += 'noch mehr Text '.repeat(20);
      s.claude.caret = s.claude.text.length;
      s.client.screenChanged('a', true);
      expect(findClaudePrompt(s.claude.screen())).toBeNull();
      s.clock.advance(20_000);
      expect(s.core.tabId).toBe('a');
      expect(s.client.view.active?.phase).toBe('recording');
      // Hört Claude dann auf, merkt THub es auch dort.
      const ended = setup('records');
      ended.clock.advance(0);
      s.claude.fail();
      s.clock.advance(1500);
      expect(s.core.tabId).toBeNull();
      expect(s.claude.text.trimEnd()).toMatch(/noch mehr Text$/);
    }
  });

  it.each([['● Antwort'], [''], ['  eingerückte Ausgabe']])(
    'geht stattdessen eine Rückfrage auf, ist nach einem Zehntel Schluss, auch ohne Meldung von Claude (darüber: %j)',
    (answer) => {
      for (const look of [PLAIN, SILENT, { ...SILENT, frame: 'both' as const, cursor: 'away' as const }]) {
        const s = setup('records', { look });
        s.claude.answer = answer;
        s.client.toggle('a');
        s.clock.advance(1000);
        s.claude.dialog = true;
        s.client.screenChanged('a', true);
        s.clock.advance(MENU_MS + 2 * SPACE_INTERVAL_MS);
        expect(s.core.tabId).toBeNull();
        s.clock.advance(10_000);
        expect(s.written.every((d) => d === ' ')).toBe(true);
      }
    },
  );

  it('eine nummerierte Liste im Text des Nutzers ist keine Rückfrage, auch wenn die Eingabe anders aussieht', () => {
    for (const frame of ['rules', 'both', 'prompt'] as const) {
      const s = setup('records', { text: '1. eins 2. zwei', look: { ...SILENT, frame, live: true } });
      s.client.toggle('a');
      s.clock.advance(20_000);
      expect(s.core.tabId).toBe('a');
    }
  });
});

describe('Es beginnt keine Aufnahme', () => {
  const TEXTS = ['', 'mach das', 'mach das  ', ' ', 'x'.repeat(57), 'x'.repeat(58), 'x'.repeat(59), `${'x'.repeat(50)}  `, 'wort '.repeat(30)];

  it.each(TEXTS.map((text) => [text]))('die Leerzeichen sind wieder weg, der Text steht unverändert da: %j', (text) => {
    const s = setup('types', { text });
    s.client.toggle('a');
    s.clock.advance(TYPED_MS);
    expect(s.client.view).toEqual({ active: null, notice: { tabId: 'a', kind: 'notStarted' } });
    expect(s.claude.text.length).toBeGreaterThan(text.length + 10);
    s.clock.advance(ERASE_GIVE_UP_MS + 1000);
    expect(s.claude.text).toBe(text);
    expect(s.claude.caret).toBe(text.length);
  });

  it('auch mit der Schreibmarke mitten im Text und über einen Umbruch hinweg', () => {
    const text = 'vorher nachher '.repeat(6);
    for (const caret of [0, 3, 7, 40, 56, 57, 58, 59, 80]) {
      const s = setup('types', { text, caret });
      s.client.toggle('a');
      s.clock.advance(TYPED_MS + ERASE_GIVE_UP_MS + 1000);
      expect(s.claude.text, `Schreibmarke ${caret}`).toBe(text);
      expect(s.claude.caret).toBe(caret);
    }
  });

  it('verschluckt Claude die Leerzeichen, geht keine einzige Rücktaste', () => {
    const s = setup('swallows', { text: 'mach das' });
    s.client.toggle('a');
    s.clock.advance(20_000);
    expect(s.core.tabId).toBe('a');
    s.client.toggle('a');
    s.clock.advance(20_000);
    expect(s.claude.text).toBe('mach das');
    expect(s.written.every((d) => d === ' ')).toBe(true);
  });

  it('nimmt Claude nur die ersten als Text und verschluckt den Rest, bleiben sie stehen: Es könnte noch zuhören', () => {
    const s = setup('keepsTwo', { text: 'mach das' });
    s.client.toggle('a');
    s.clock.advance(3000);
    s.client.toggle('a');
    s.clock.advance(ERASE_UNSURE_MS + 1000);
    expect(s.claude.text).toBe('mach das  ');
    expect(s.written.every((d) => d === ' ')).toBe(true);
  });

  it('ohne Beleg bleiben sie stehen: Claude könnte hängen und die übrigen noch vor sich haben', () => {
    const s = setup('keepsTwoSilently', { text: 'mach das' });
    s.client.toggle('a');
    s.clock.advance(3000);
    s.client.toggle('a');
    s.clock.advance(20_000);
    expect(s.claude.text).toBe('mach das  ');
    expect(s.written.every((d) => d === ' ')).toBe(true);
  });

  it('hängt Claude nach dem ersten Leerzeichen beliebig lange und nimmt dann doch auf, fehlt nichts', () => {
    for (const hang of [500, ERASE_UNSURE_MS + 500, ERASE_GIVE_UP_MS + 500]) {
      const s = setup('records', { text: 'mach das  ' });
      s.client.toggle('a');
      s.claude.stall();
      s.clock.advance(1000);
      s.client.toggle('a');
      s.clock.advance(hang);
      s.claude.resume();
      s.client.screenChanged('a', true);
      s.clock.advance(20_000);
      expect(s.claude.text, `Hänger ${hang}`).toBe('mach das  diktiert');
    }
  });

  it('ein schneller Doppelklick räumt ebenso auf', () => {
    const s = setup('types', { text: 'mach das' });
    s.client.toggle('a');
    s.clock.advance(120);
    s.client.toggle('a');
    s.clock.advance(3000);
    expect(s.claude.text).toBe('mach das');
    expect(s.client.view.notice).toBeNull();
  });

  it('ein Klick während des Aufräumens wartet, bis keines mehr dasteht, und beginnt dann von selbst', () => {
    const s = setup('types', { text: 'mach das' });
    s.client.toggle('a');
    s.clock.advance(TYPED_MS);
    s.sent.length = 0;
    s.client.toggle('a');
    expect(s.sent).toEqual([]);
    expect(s.client.view).toEqual({ active: { tabId: 'a', phase: 'starting' }, notice: null });
    s.clock.advance(500);
    expect(s.sent.map((c) => c.type)).toEqual(['dictationErase', 'dictationStart']);
    s.clock.advance(20_000);
    expect(s.claude.text).toBe('mach das');

    // Verschluckt Claude alles, wartet das Aufräumen nur zur Sicherheit: Der Klick geht vor.
    const swallowed = setup('swallows', { text: 'mach das' });
    swallowed.client.toggle('a');
    swallowed.clock.advance(1500);
    swallowed.client.toggle('a');
    swallowed.clock.advance(ERASE_SETTLE_MS + 2 * EVALUATE_MS);
    swallowed.client.toggle('a');
    expect(swallowed.sent.filter((c) => c.type === 'dictationStart')).toHaveLength(2);
    swallowed.clock.advance(20_000);
    swallowed.client.toggle('a');
    swallowed.clock.advance(20_000);
    expect(swallowed.claude.text).toBe('mach das');
  });

  it('bricht der Nutzer nach einer halben Sekunde ab, ist nicht sicher, woher die Leerzeichen kommen: Sie bleiben', () => {
    for (const at of [320, 400, 500]) {
      const s = setup('types', { text: 'mach das' });
      s.client.toggle('a');
      s.clock.advance(at);
      s.client.toggle('a');
      s.clock.advance(5000);
      expect(s.claude.text).toMatch(/^mach das {3,11}$/);
      expect(s.written.every((d) => d === ' ')).toBe(true);
    }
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

  it('beginnt Claude verspätet doch aufzunehmen, entfernt THub nichts: Das tut Claude selbst', () => {
    const s = setup('records', { text: 'mach das' });
    s.claude.stall();
    s.client.toggle('a');
    // Hängt Claude, ist nichts belegt: THub hält weiter, bis der Nutzer aufgibt.
    s.clock.advance(3000);
    expect(s.core.tabId).toBe('a');
    expect(s.client.view.notice).toBeNull();
    s.client.toggle('a');
    s.clock.advance(400);
    s.claude.resume();
    s.client.screenChanged('a', true);
    s.clock.advance(20_000);
    expect(s.claude.text).toBe('mach dasdiktiert');
    expect(s.written.every((d) => d === ' ')).toBe(true);
  });

  it('steht erst ein Teil der Leerzeichen da, wartet THub länger: Claude kann noch zu hören beginnen', () => {
    const s = setup('records', { text: 'mach das' });
    s.client.toggle('a');
    // Claude hat das erste Leerzeichen als Text genommen und hängt dann bis kurz nach dem Ende.
    s.claude.stall();
    s.clock.advance(1000);
    s.client.toggle('a');
    s.clock.advance(ERASE_UNSURE_MS - 200);
    expect(s.claude.text).toBe('mach das ');
    s.claude.resume();
    s.client.screenChanged('a', true);
    s.clock.advance(20_000);
    expect(s.claude.text).toBe('mach dasdiktiert');
    expect(s.written.every((d) => d === ' ')).toBe(true);
  });

  it('hängt Claude mit einer Rücktaste, wartet der Knopf nicht ewig; der Text bleibt dabei ganz', () => {
    const starts = (s: ReturnType<typeof setup>) => s.sent.filter((c) => c.type === 'dictationStart').length;
    for (const resumeAfter of [100, 700, 5000]) {
      const s = setup('records', { text: 'mach das  ' });
      s.client.toggle('a');
      s.client.toggle('a');
      s.claude.stall();
      s.clock.advance(400);
      expect(s.written).toEqual([' ', '\x7f']);
      // Noch unterwegs: Der Klick wartet und sagt, wenn es nicht geht.
      s.client.toggle('a');
      s.clock.advance(CLICK_WAIT_MS + 50);
      expect(starts(s)).toBe(1);
      expect(s.client.view.notice).toMatchObject({ kind: 'notNow' });

      s.clock.advance(ERASE_FLIGHT_MAX_MS);
      s.client.toggle('a');
      expect(starts(s)).toBe(2);
      s.clock.advance(resumeAfter);
      s.claude.resume();
      s.client.screenChanged('a', true);
      s.clock.advance(1500);
      if (s.client.view.active) s.client.toggle('a');
      s.clock.advance(20_000);
      expect(s.claude.text.replace('diktiert', ''), `weiter nach ${resumeAfter}`).toMatch(/^mach das {2,}$/);
    }
  });

  it('steht Claude nach der Rücktaste still, geht keine zweite', () => {
    const s = setup('types', { text: 'mach das' });
    s.client.toggle('a');
    s.clock.advance(TYPED_MS + 100);
    s.claude.stall();
    s.clock.advance(20_000);
    s.claude.resume();
    expect(s.claude.text).toBe('mach das');
  });

  it('tippt der Nutzer inzwischen, bleibt alles stehen, wie es ist', () => {
    for (const at of [60, 400, TYPED_MS + 60, TYPED_MS + 150]) {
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
      for (const at of [60, 400, TYPED_MS + 60, TYPED_MS + 250, TYPED_MS + 420]) {
        for (const latency of [0, 60]) {
          const s = setup('types', { text: 'mach das', caret: 4, latency });
          s.client.toggle('a');
          s.clock.advance(at);
          s.type(key);
          s.clock.advance(5000);
          const name = `${JSON.stringify(key)} nach ${at} ms, Verzögerung ${latency}`;
          expect(s.claude.text.replace(/ /g, ''), name).toBe('machdas');
          const starts = () => s.sent.filter((c) => c.type === 'dictationStart').length;
          expect(starts(), name).toBe(1);
          s.client.toggle('a');
          expect(starts(), name).toBe(2);
          // Und nichts läuft im Hintergrund endlos weiter.
          s.client.toggle('a');
          s.clock.advance(60_000);
          expect(s.clock.pendingTimers(), name).toBe(0);
        }
      }
    }
  });

  it('eine Taste kurz vor dem Klick, die Claude noch nicht verarbeitet hat, zählt nie als Leerzeichen von THub', () => {
    // Das Leerzeichen des Nutzers bzw. sein Pfeil über eines ist beim Klick noch nicht im Bild.
    for (const mode of ['keepsTwo', 'keepsTwoSilently', 'types'] as const) {
      for (const clicks of [1, 2]) {
        const typed = setup(mode, { text: 'mach das' });
        typed.claude.stall();
        typed.type(' ');
        typed.client.toggle('a');
        if (clicks === 2) {
          typed.clock.advance(70);
          typed.client.toggle('a');
        }
        typed.clock.advance(200);
        typed.claude.resume();
        typed.client.screenChanged('a', true);
        typed.clock.advance(2000);
        if (typed.client.view.active) typed.client.toggle('a');
        typed.clock.advance(20_000);
        expect(typed.claude.text, `${mode}, ${clicks} Klicks`).toMatch(/^mach das +$/);

        const moved = setup(mode, { text: 'mach das  ', caret: 8 });
        moved.claude.stall();
        moved.type('\x1b[C');
        moved.client.toggle('a');
        if (clicks === 2) {
          moved.clock.advance(70);
          moved.client.toggle('a');
        }
        moved.clock.advance(200);
        moved.claude.resume();
        moved.client.screenChanged('a', true);
        moved.clock.advance(2000);
        if (moved.client.view.active) moved.client.toggle('a');
        moved.clock.advance(20_000);
        expect(moved.claude.text, `Pfeil, ${mode}, ${clicks} Klicks`).toMatch(/^mach das {2,}$/);
      }
    }
  });

  it('hat Claude die Taste vor dem Klick verarbeitet, räumt THub auf wie sonst', () => {
    const s = setup('types', { text: 'mach das' });
    s.type(' ');
    s.clock.advance(400);
    s.client.screenChanged('a', true);
    s.client.toggle('a');
    s.clock.advance(TYPED_MS);
    s.clock.advance(ERASE_UNSURE_MS + 1000);
    expect(s.claude.text).toBe('mach das ');
  });

  it('Scrollen oder eine neue Schriftgrösse belegen nicht, dass Claude die Taste verarbeitet hat', () => {
    const s = setup('keepsTwo', { text: 'mach das' });
    s.claude.stall();
    s.type(' ');
    s.clock.advance(1000);
    s.client.screenChanged('a', false);
    s.client.toggle('a');
    s.clock.advance(200);
    s.claude.resume();
    s.client.screenChanged('a', true);
    s.clock.advance(1500);
    s.client.toggle('a');
    s.clock.advance(20_000);
    expect(s.claude.text).toMatch(/^mach das +$/);
  });

  it('tippt der Nutzer ein Leerzeichen, während die Rücktaste unterwegs ist, sieht das Bild danach gleich aus', () => {
    // Ein Leerzeichen von THub weg, eines vom Nutzer dazu: Am Bild allein ist nicht zu erkennen, dass beides ankam.
    const s = setup('types', { text: 'mach das', latency: 100 });
    s.client.toggle('a');
    s.client.toggle('a');
    s.clock.advance(520);
    expect(s.written).toEqual([' ', '\x7f']);
    s.type(' ');
    s.clock.advance(5000);
    expect(s.claude.text).toBe('mach das ');
    s.client.toggle('a');
    expect(s.sent.at(-1)).toMatchObject({ type: 'dictationStart' });
  });

  it('erscheint inzwischen eine Rückfrage, geht keine Rücktaste', () => {
    const s = setup('types', { text: 'mach das' });
    s.client.toggle('a');
    s.clock.advance(TYPED_MS);
    s.claude.dialog = true;
    s.client.screenChanged('a', true);
    s.clock.advance(20_000);
    expect(s.written.every((d) => d === ' ')).toBe(true);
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
      // Eine gehaltene Taste erkennt Claude laut Dokumentation erst an mehreren schnellen Leerzeichen.
      const warmup = pick([0, 1, 2, 2, 5]);
      const look: Look = {
        footer: next() < 0.4,
        bar: next() < 0.4,
        cursor: pick(['caret', 'caret', 'away', 'edge', 'next']),
        frame: pick(['same', 'same', 'prompt', 'rules', 'both']),
        live: next() < 0.4,
        warmup,
        startsAt: Math.max(3, warmup + pick([1, 2, 4])),
      };
      const s = setup(mode, { text, caret, latency, cols: pick([24, 60, 120]), look });
      if (next() < 0.2) s.claude.height = pick([6, 8, 10]);
      let typed = '';
      let moved = false;
      let stalled = false;
      let away = false;
      let early = false;
      for (let step = 0; step < 16; step++) {
        const action = next();
        if (action < 0.4) s.client.toggle('a');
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
          // THub die Aufnahme noch gar nicht gesehen, gehört ein neuer Anlauf zum selben Klick.
          const run = s.sent.slice(s.sent.findLastIndex((c) => c.type === 'dictationStart'));
          if (!run.some((c) => c.type === 'dictationSeen' && c.sign === 'recording')) early = true;
          s.claude.fail(pick(['types', 'swallows', 'records'] as const));
          s.client.screenChanged('a', true);
        } else if (action < 0.84 && !s.claude.hangs) {
          away = true;
          s.claude.cursorAway = !s.claude.cursorAway;
          s.client.screenChanged('a', true);
        }
        s.clock.advance(Math.floor(next() * pick([40, 300, 2500])));
      }
      if (s.client.view.active) s.client.toggle('a');
      s.claude.resume();
      s.claude.cursorAway = false;
      s.client.screenChanged('a', true);
      s.clock.advance(30_000);
      // Solange Claude zuhört, hat THub sie nie von sich aus beendet.
      expect(s.aborted, `Startwert ${seed} (${mode}), ${JSON.stringify(look)}`).toEqual([]);

      const bare = (value: string): string => {
        // Nach einer Pfeiltaste kann etwas mitten im diktierten Wort landen, auch ein zweites.
        let rest = value.replace(/[Q ]/g, '');
        while (rest.includes('diktiert')) rest = rest.replace('diktiert', '');
        return rest;
      };
      const name = `Startwert ${seed} (${mode})`;
      expect(bare(s.claude.text), name).toBe(bare(text));
      const count = (value: string) => value.split(' ').length;
      expect(count(s.claude.text), name).toBeGreaterThanOrEqual(count(text));
      // Was der Nutzer als Leerzeichen tippt, bleibt ebenfalls stehen, solange Claude Leerzeichen als Text nimmt.
      const own = typed.replace(/Q/g, '').length;
      if (mode === 'types') expect(count(s.claude.text), name).toBeGreaterThanOrEqual(count(text) + own);
      // Nie eine Aufnahme ohne Klick. Hängt Claude oder kommt alles stark verzögert an, kann es aus Leerzeichen, die beim
      // Ende schon unterwegs waren, noch eine kurze machen; verhindern kann THub das nicht.
      // Ohne Fusszeile, oder wenn „keep holding…“ kürzer dasteht als ein Bild, ist ein neues Anlaufen nicht zu erkennen,
      // und es schadet nicht: Der Nutzer hat nicht aufgehört.
      if (!stalled && !early && latency <= 15 && look.footer && look.startsAt >= 6) {
        const clicks = s.sent.filter((c) => c.type === 'dictationStart').length;
        expect(s.claude.recordings, name).toBeLessThanOrEqual(clicks);
      }
      // Und danach ist Ruhe: kein Zeitgeber, der endlos weiterläuft.
      expect(s.core.tabId, name).toBeNull();
      expect(s.clock.pendingTimers(), name).toBe(0);
      // Der Knopf geht danach wieder.
      const starts = s.sent.filter((c) => c.type === 'dictationStart').length;
      if (findClaudePrompt(s.claude.screen())) {
        s.client.toggle('a');
        expect(s.sent.filter((c) => c.type === 'dictationStart').length, name).toBe(starts + 1);
        s.client.toggle('a');
      }
      // Ohne Eingabe des Nutzers dazwischen ist auch jedes Leerzeichen von THub wieder weg. Hängt Claude oder fehlt der
      // Cursor länger, als THub aufs Aufräumen wartet (`ERASE_GIVE_UP_MS`), bleiben welche stehen: lieber das als ein
      // Zeichen des Nutzers weniger.
      // Ebenso nach einem Klick in der ersten halben Sekunde, wo nicht sicher ist, woher sie kommen.
      const counts = s.ended.map((e) => e.sent);
      const sure = counts.every((sent) => sent <= 2 || sent >= TYPING_BLANKS);
      if (typed === '' && !moved && !stalled && !away && sure && mode === 'types' && s.claude.height === 1000) {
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
