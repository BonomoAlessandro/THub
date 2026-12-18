import { describe, expect, it } from 'vitest';
import { Dictation, START_SILENT_MS, START_TIMEOUT_MS } from '../../src/main/workspace/dictation';
import {
  CLICK_WAIT_MS,
  DictationClient,
  ERASE_FLIGHT_MAX_MS,
  ERASE_GIVE_UP_MS,
  ERASE_SETTLE_MS,
  ERASE_UNSURE_MS,
  EVALUATE_MS,
  FOOTER_GONE_MS,
  NOTICE_MS,
  PROMPT_GONE_MS,
} from '../../src/renderer/terminal/dictationClient';
import { findClaudePrompt, type PromptScreen } from '../../src/renderer/terminal/claudePrompt';
import { SPACE_INTERVAL_MS } from '../../src/shared/dictation';
import type { DictationEnd, WorkspaceCommand } from '../../src/shared/types';
import { FakeClock } from '../support/fakes';

// Der Sprach-Knopf von Anfang bis Ende (Ticket 81): die Oberfläche (DictationClient) zusammen mit dem echten Ablauf des
// Kerns (Dictation) und einem nachgemachten Claude, das Leerzeichen und Rücktasten verarbeitet, die Eingabe umbricht und
// die Fusszeile zeichnet. Geprüft wird vor allem, dass vom Text des Nutzers nie ein Zeichen fehlt.

const INDENT = 2;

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

  constructor(
    private readonly clock: FakeClock,
    private mode: Mode,
    text = '',
    private readonly cols = 60,
    caret = text.length,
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
    this.release = this.clock.schedule(200, () => this.released());
    if (this.recording) return;
    if (this.held <= 2) {
      this.insert(' ');
      this.typedByHold++;
    }
    if (this.mode === 'keepsTwoSilently') return;
    if (this.held >= 2) this.footer = 'keep holding…';
    if (this.held >= 6 && this.mode === 'records') {
      this.recording = true;
      this.recordings++;
      this.footer = 'listening…';
      // Wie Claude: Die Leerzeichen vom Anfang verschwinden wieder.
      this.text = this.text.slice(0, this.caret - this.typedByHold) + this.text.slice(this.caret);
      this.caret -= this.typedByHold;
    }
  }

  /** Die Taste gilt als losgelassen: Der gesprochene Text steht in der Eingabe. */
  private released(): void {
    // Ein Claude, das hängt, bemerkt auch das Loslassen nicht; die wartenden Leerzeichen kommen zuerst.
    if (this.stalled) return;
    if (this.recording) this.insert('diktiert');
    this.recording = false;
    this.footer = '';
    this.held = 0;
    this.typedByHold = 0;
  }

  /** Claude beendet die Aufnahme von sich aus; weitere Leerzeichen sind Text (oder was `mode` sagt). */
  fail(mode: Mode = 'types'): void {
    this.recording = false;
    this.footer = '';
    this.held = 0;
    this.typedByHold = 0;
    this.mode = mode;
    this.release?.();
  }

  private insert(text: string): void {
    this.text = this.text.slice(0, this.caret) + text + this.text.slice(this.caret);
    this.caret += text.length;
  }

  screen(): PromptScreen {
    const rule = '─'.repeat(this.cols);
    const width = this.cols - INDENT;
    const rows: string[] = [];
    for (let at = 0; at === 0 || at <= this.text.length; at += width) {
      rows.push((at === 0 ? '❯ ' : '  ') + this.text.slice(at, at + width));
    }
    const all = this.dialog
      ? [this.answer, rule, ' Do you want to proceed?', ' ❯ 1. Yes', '   2. No']
      : [this.answer, rule, ...rows, rule, `  ${this.footer}`];
    const cut = Math.max(0, all.length - this.height);
    const lines = all.slice(cut);
    const cursorRow = this.cursorAway ? 0 : this.dialog ? 3 : 2 + Math.floor(this.caret / width) - cut;
    const cursorCol = this.cursorAway ? 0 : this.dialog ? 1 : INDENT + (this.caret % width);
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
function setup(mode: Mode, options: { text?: string; cols?: number; caret?: number; latency?: number } = {}) {
  const clock = new FakeClock();
  const claude = new FakeClaude(clock, mode, options.text, options.cols, options.caret);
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
  let blocked: DictationEnd | null = null;
  let refusal: 'notReady' | 'blocked' | null = null;
  const core = new Dictation({
    clock,
    write: (_tabId, data) => {
      written.push(data);
      arrive(data);
    },
    blocked: () => blocked,
    eraseBlocked: () => claude.dialog,
    emit: (state) => client.event(state),
  });
  const client: DictationClient = new DictationClient({
    send: (command) => {
      sent.push(command);
      if (command.type === 'dictationStart') {
        if (refusal === null) core.start(command.tabId);
        else client.event({ phase: 'refused', tabId: command.tabId, reason: refusal });
      } else if (command.type === 'dictationStop') core.stop('stopped');
      else if (command.type === 'dictationSeen') core.seen(command.run, command.footer);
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
    s.clock.advance(400);
    expect(s.client.view.active).toEqual({ tabId: 'a', phase: 'recording' });
    expect(s.sent.map((c) => (c.type === 'dictationSeen' ? c.footer : c.type))).toEqual(['dictationStart', 'warming', 'recording']);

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
    s.clock.advance(500);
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
    s.clock.advance(500);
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
  it('„listening…“ verschwindet: THub hört auf und entfernt, was bis dahin noch ankam', () => {
    const s = setup('records', { text: 'bitte ' });
    s.client.toggle('a');
    s.clock.advance(5000);
    s.claude.fail();
    s.clock.advance(FOOTER_GONE_MS + 100);
    expect(s.core.tabId).toBeNull();
    expect(s.claude.text).toMatch(/^bitte {2,}$/);
    s.clock.advance(ERASE_GIVE_UP_MS);
    expect(s.claude.text).toBe('bitte ');
  });

  it('die, die bis zur Meldung noch kamen, verschwinden auch, wenn Claude danach nichts mehr ausgibt', () => {
    const s = setup('records', { text: 'bitte ' });
    s.client.toggle('a');
    s.clock.advance(5000);
    s.claude.fail('types');
    s.client.screenChanged('a', true);
    s.clock.advance(FOOTER_GONE_MS + EVALUATE_MS);
    expect(s.core.tabId).toBeNull();
    const left = s.claude.text.length - 'bitte '.length;
    expect(left).toBeGreaterThanOrEqual(6);
    expect(left).toBeLessThanOrEqual(10);
    s.clock.advance(1000);
    expect(s.claude.text).toBe('bitte ');
  });

  it('stehen davon nur wenige da, entfernt THub sie erst, wenn Claude danach noch etwas ausgibt', () => {
    for (const draws of [true, false]) {
      const s = setup('records', { text: 'bitte ' });
      s.client.toggle('a');
      s.clock.advance(5000);
      s.claude.fail('swallows');
      s.clock.advance(180);
      s.claude.fail('types');
      s.clock.advance(FOOTER_GONE_MS - 180 + 60);
      expect(s.core.tabId).toBeNull();
      expect(s.claude.text).toMatch(/^bitte {2,5}$/);
      s.clock.advance(500);
      if (draws) s.client.screenChanged('a', true);
      s.clock.advance(ERASE_GIVE_UP_MS);
      expect(s.claude.text).toMatch(draws ? /^bitte $/ : /^bitte {2,5}$/);
    }
  });

  it('hängt Claude gleich nach dem Abbruch mit Leerzeichen im Puffer, geht keine Rücktaste', () => {
    const s = setup('records', { text: 'bitte' });
    s.client.toggle('a');
    s.clock.advance(1000);
    s.claude.fail('records');
    s.client.screenChanged('a', true);
    s.clock.advance(SPACE_INTERVAL_MS);
    s.claude.stall();
    s.clock.advance(FOOTER_GONE_MS + 4000);
    expect(s.core.tabId).toBeNull();
    expect(s.claude.text).toBe('bitte ');
    // Claude liest jetzt den Puffer, beginnt noch einmal zu hören und entfernt seine Leerzeichen selbst.
    s.claude.resume();
    s.client.screenChanged('a', true);
    s.clock.advance(20_000);
    expect(s.written.every((d) => d === ' ')).toBe(true);
    expect(s.claude.text).toBe('bittediktiert');
  });

  it('beginnt Claude gleich wieder anzulaufen, ist trotzdem Schluss: keine zweite Aufnahme ohne Klick', () => {
    const s = setup('records', { text: 'bitte ' });
    s.client.toggle('a');
    s.clock.advance(3000);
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
    const s = setup('records', { text: 'wort '.repeat(20), cols: 24 });
    s.claude.height = 12;
    s.client.toggle('a');
    s.clock.advance(1000);
    expect(s.client.view.active?.phase).toBe('recording');
    // Der erkannte Text füllt mehr Zeilen, als das Terminal hat; unter der untersten Linie steht weiter „listening…“.
    s.claude.text += 'noch mehr Text '.repeat(20);
    s.claude.caret = s.claude.text.length;
    s.client.screenChanged('a', true);
    expect(findClaudePrompt(s.claude.screen())).toBeNull();
    s.clock.advance(20_000);
    expect(s.core.tabId).toBe('a');
    expect(s.client.view.active?.phase).toBe('recording');
    // Und sie lässt sich mit dem Knopf beenden.
    s.client.toggle('a');
    expect(s.core.tabId).toBeNull();
  });

  it('eine kurze Lücke beim Neuzeichnen beendet sie nicht', () => {
    const s = setup('records');
    s.client.toggle('a');
    s.clock.advance(1000);
    s.claude.footer = '';
    s.client.screenChanged('a', true);
    s.clock.advance(FOOTER_GONE_MS - 60);
    s.claude.footer = 'listening…';
    s.client.screenChanged('a', true);
    s.clock.advance(5000);
    expect(s.core.tabId).toBe('a');
  });

  it.each([['● Antwort'], [''], ['  eingerückte Ausgabe']])(
    'geht stattdessen eine Rückfrage auf, ist nach einem Zehntel Schluss, auch ohne Meldung von Claude (darüber: %j)',
    (answer) => {
      const s = setup('records');
      s.claude.answer = answer;
      s.client.toggle('a');
      s.clock.advance(1000);
      s.claude.dialog = true;
      s.client.screenChanged('a', true);
      s.clock.advance(PROMPT_GONE_MS + 2 * SPACE_INTERVAL_MS);
      expect(s.core.tabId).toBeNull();
      s.clock.advance(10_000);
      expect(s.written.every((d) => d === ' ')).toBe(true);
    },
  );
});

describe('Es beginnt keine Aufnahme', () => {
  const TEXTS = ['', 'mach das', 'mach das  ', ' ', 'x'.repeat(57), 'x'.repeat(58), 'x'.repeat(59), `${'x'.repeat(50)}  `, 'wort '.repeat(30)];

  it.each(TEXTS.map((text) => [text]))('die Leerzeichen sind wieder weg, der Text steht unverändert da: %j', (text) => {
    const s = setup('types', { text });
    s.client.toggle('a');
    s.clock.advance(START_SILENT_MS + 50);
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
      s.clock.advance(START_SILENT_MS + ERASE_GIVE_UP_MS + 1000);
      expect(s.claude.text, `Schreibmarke ${caret}`).toBe(text);
      expect(s.claude.caret).toBe(caret);
    }
  });

  it('verschluckt Claude die Leerzeichen, geht keine einzige Rücktaste', () => {
    const s = setup('swallows', { text: 'mach das' });
    s.client.toggle('a');
    s.clock.advance(20_000);
    expect(s.claude.text).toBe('mach das');
    expect(s.written.every((d) => d === ' ')).toBe(true);
  });

  it('nimmt Claude nur die ersten als Text, verschwinden nur diese', () => {
    const s = setup('keepsTwo', { text: 'mach das' });
    s.client.toggle('a');
    s.clock.advance(START_TIMEOUT_MS + ERASE_UNSURE_MS + 1000);
    expect(s.claude.text).toBe('mach das');
    expect(s.written.filter((d) => d !== ' ')).toEqual(['\x7f\x7f']);
  });

  it('ohne Beleg bleiben sie stehen: Claude könnte hängen und die übrigen noch vor sich haben', () => {
    const s = setup('keepsTwoSilently', { text: 'mach das' });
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
      s.clock.advance(START_SILENT_MS + hang);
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
    s.clock.advance(START_SILENT_MS + 50);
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
    swallowed.clock.advance(START_SILENT_MS + SPACE_INTERVAL_MS + ERASE_SETTLE_MS + 20);
    swallowed.client.toggle('a');
    expect(swallowed.sent.filter((c) => c.type === 'dictationStart')).toHaveLength(2);
    swallowed.clock.advance(20_000);
    expect(swallowed.claude.text).toBe('mach das');
  });

  it('viele schnelle Klicks, während Leerzeichen noch unterwegs sind: Am Ende stimmt der Text', () => {
    for (const latency of [0, 15, 60, 150]) {
      for (const pause of [20, 45, 90, 170, 330]) {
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
    s.clock.advance(START_SILENT_MS + 400);
    expect(s.client.view.notice).toMatchObject({ kind: 'notStarted' });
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
    s.clock.advance(START_SILENT_MS + ERASE_UNSURE_MS - 200);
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
    const s = setup('keepsTwo', { text: 'mach das' });
    s.client.toggle('a');
    s.clock.advance(START_TIMEOUT_MS + 400);
    s.claude.stall();
    s.clock.advance(20_000);
    s.claude.resume();
    expect(s.claude.text).toBe('mach das');
  });

  it('tippt der Nutzer inzwischen, bleibt alles stehen, wie es ist', () => {
    for (const at of [60, START_SILENT_MS + 100, START_SILENT_MS + 250]) {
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
      for (const at of [60, START_SILENT_MS + 60, START_SILENT_MS + 250, START_SILENT_MS + 420]) {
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
        moved.clock.advance(20_000);
        expect(moved.claude.text, `Pfeil, ${mode}, ${clicks} Klicks`).toMatch(/^mach das {2,}$/);
      }
    }
  });

  it('hat Claude die Taste vor dem Klick verarbeitet, räumt THub auf wie sonst', () => {
    const s = setup('keepsTwo', { text: 'mach das' });
    s.type(' ');
    s.clock.advance(400);
    s.client.screenChanged('a', true);
    s.client.toggle('a');
    s.clock.advance(START_TIMEOUT_MS + ERASE_UNSURE_MS + 1000);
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
    s.clock.advance(START_SILENT_MS + 50);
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
      const s = setup(mode, { text, caret, latency, cols: pick([24, 60, 120]) });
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
          if (s.client.view.active?.phase !== 'recording') early = true;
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
      if (!stalled && !early && latency <= 15) {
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
      if (typed === '' && !moved && !stalled && !away && mode === 'types' && s.claude.height === 1000) {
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
