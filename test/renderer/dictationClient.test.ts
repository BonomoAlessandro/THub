import { describe, expect, it } from 'vitest';
import { Dictation, START_SILENT_MS, START_TIMEOUT_MS } from '../../src/main/workspace/dictation';
import {
  DictationClient,
  ERASE_GIVE_UP_MS,
  ERASE_SETTLE_MS,
  ERASE_UNSURE_MS,
  FOOTER_GONE_MS,
  NOTICE_MS,
  PROMPT_GONE_MS,
} from '../../src/renderer/terminal/dictationClient';
import type { PromptScreen } from '../../src/renderer/terminal/claudePrompt';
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
    for (const char of data) this.key(char);
  }

  private key(char: string): void {
    if (char !== ' ' && !this.recording) {
      // Eine andere Taste unterbricht das Halten; die Leerzeichen davor sind Text.
      this.held = 0;
      this.typedByHold = 0;
      this.footer = '';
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
    const lines = this.dialog
      ? [rule, ' Do you want to proceed?', ' ❯ 1. Yes', '   2. No']
      : ['● Antwort', rule, ...rows, rule, `  ${this.footer}`];
    const cursorRow = this.dialog ? 2 : 2 + Math.floor(this.caret / width);
    const cursorCol = this.dialog ? 1 : INDENT + (this.caret % width);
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
  let blocked: DictationEnd | null = null;
  let ready = true;
  const core = new Dictation({
    clock,
    write: (_tabId, data) => {
      written.push(data);
      const arrive = (): void => {
        claude.input(data);
        client.screenChanged('a');
      };
      if (options.latency) clock.schedule(options.latency, arrive);
      else arrive();
    },
    blocked: () => blocked,
    eraseBlocked: () => claude.dialog,
    emit: (state) => client.event(state),
  });
  const client: DictationClient = new DictationClient({
    send: (command) => {
      sent.push(command);
      if (command.type === 'dictationStart') {
        if (ready) core.start(command.tabId);
        else client.event({ phase: 'refused', tabId: command.tabId, reason: 'notReady' });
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
    notReady: () => (ready = false),
    type: (text: string) => {
      core.input('a');
      claude.input(text);
      client.screenChanged('a');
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

  it('auch wenn davon nur wenige dastehen: Die Fusszeile belegt, dass Claude nicht hängt', () => {
    const s = setup('records', { text: 'bitte ' });
    s.client.toggle('a');
    s.clock.advance(5000);
    s.claude.fail('swallows');
    s.clock.advance(180);
    s.claude.fail('types');
    s.clock.advance(FOOTER_GONE_MS - 180 + 60);
    expect(s.core.tabId).toBeNull();
    expect(s.claude.text).toMatch(/^bitte {2,6}$/);
    s.clock.advance(ERASE_GIVE_UP_MS);
    expect(s.claude.text).toBe('bitte ');
  });

  it('eine kurze Lücke beim Neuzeichnen beendet sie nicht', () => {
    const s = setup('records');
    s.client.toggle('a');
    s.clock.advance(1000);
    s.claude.footer = '';
    s.client.screenChanged('a');
    s.clock.advance(FOOTER_GONE_MS - 60);
    s.claude.footer = 'listening…';
    s.client.screenChanged('a');
    s.clock.advance(5000);
    expect(s.core.tabId).toBe('a');
  });

  it('geht stattdessen eine Rückfrage auf, ist nach einem Zehntel Schluss, auch ohne Meldung von Claude', () => {
    const s = setup('records');
    s.client.toggle('a');
    s.clock.advance(1000);
    s.claude.dialog = true;
    s.client.screenChanged('a');
    s.clock.advance(PROMPT_GONE_MS + 2 * SPACE_INTERVAL_MS);
    expect(s.core.tabId).toBeNull();
    s.clock.advance(10_000);
    expect(s.written.every((d) => d === ' ')).toBe(true);
  });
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
      s.client.screenChanged('a');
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

  it('ein Klick während des Aufräumens zählt erst, wenn keines mehr dasteht, dann aber sofort', () => {
    const s = setup('types', { text: 'mach das' });
    s.client.toggle('a');
    s.clock.advance(START_SILENT_MS + 50);
    s.sent.length = 0;
    s.client.toggle('a');
    expect(s.sent).toEqual([]);
    s.clock.advance(1000);
    expect(s.claude.text).toBe('mach das');
    s.client.toggle('a');
    expect(s.sent.at(-1)).toEqual({ type: 'dictationStart', tabId: 'a' });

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
    s.client.screenChanged('a');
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
    s.client.screenChanged('a');
    s.clock.advance(20_000);
    expect(s.claude.text).toBe('mach dasdiktiert');
    expect(s.written.every((d) => d === ' ')).toBe(true);
  });

  it('solange eine Rücktaste unterwegs ist, beginnt keine neue Aufnahme, auch wenn Claude lange hängt', () => {
    const s = setup('records', { text: 'mach das' });
    s.client.toggle('a');
    s.client.toggle('a');
    s.claude.stall();
    s.clock.advance(ERASE_GIVE_UP_MS + 3000);
    expect(s.written).toEqual([' ', '\x7f']);
    s.client.toggle('a');
    expect(s.sent.filter((c) => c.type === 'dictationStart')).toHaveLength(1);

    s.claude.resume();
    s.clock.advance(3000);
    expect(s.claude.text).toBe('mach das');
    s.client.toggle('a');
    s.clock.advance(1000);
    expect(s.client.view.active?.phase).toBe('recording');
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

  it('erscheint inzwischen eine Rückfrage, geht keine Rücktaste', () => {
    const s = setup('types', { text: 'mach das' });
    s.client.toggle('a');
    s.clock.advance(START_SILENT_MS + 50);
    s.claude.dialog = true;
    s.client.screenChanged('a');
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
      const s = setup(mode, { text, caret, latency: pick([0, 0, 15, 60, 200]), cols: pick([24, 60, 120]) });
      let typed = '';
      let stalled = false;
      for (let step = 0; step < 14; step++) {
        const action = next();
        if (action < 0.45) s.client.toggle('a');
        else if (action < 0.52) {
          stalled = true;
          s.claude.stall();
        }
        else if (action < 0.62) s.claude.resume();
        else if (action < 0.68 && typed.length < 3) {
          typed += 'Q';
          s.type('Q');
        }
        s.clock.advance(Math.floor(next() * pick([40, 300, 2500])));
      }
      if (s.client.view.active) s.client.toggle('a');
      s.claude.resume();
      s.clock.advance(30_000);

      const bare = (value: string) => value.replace(/diktiert|Q/g, '').replace(/ /g, '');
      const name = `Startwert ${seed} (${mode})`;
      expect(bare(s.claude.text), name).toBe(bare(text));
      const count = (value: string) => value.split(' ').length;
      expect(count(s.claude.text), name).toBeGreaterThanOrEqual(count(text));
      expect(s.core.tabId, name).toBeNull();
      // Ohne Eingabe des Nutzers dazwischen ist auch jedes Leerzeichen von THub wieder weg. Hängt Claude länger, als THub
      // aufs Aufräumen wartet (`ERASE_GIVE_UP_MS`), bleiben welche stehen: lieber das als ein Zeichen des Nutzers weniger.
      if (typed === '' && !stalled && mode === 'types') expect(s.claude.text, name).toBe(text);
    }
  });
});

describe('Hinweis über dem Knopf', () => {
  it('„nicht bereit“ ohne ein einziges Leerzeichen; er geht von selbst, mit × und beim nächsten Klick', () => {
    const s = setup('records');
    s.notReady();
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
