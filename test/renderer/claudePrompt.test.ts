import { Terminal } from '@xterm/xterm';
import { describe, expect, it } from 'vitest';
import {
  cursorInPrompt,
  dictationFooter,
  findClaudePrompt,
  markCaret,
  ownBlanks,
  sameCaret,
  type CaretMark,
  type PromptScreen,
} from '../../src/renderer/terminal/claudePrompt';
import { bottomScreen } from '../../src/renderer/terminal/promptScreen';
import { fullscreenClaude, inlineClaude } from '../support/claudeScreens';

// Claudes Eingabe und Fusszeile im Bild (Ticket 81). Die Bildschirme sind der Aufzeichnung aus Ticket 35 nachgebaut
// (claudeScreens.ts); für Spalten, Umbruch und breite Zeichen zeichnet ein echtes xterm.js.

const COLS = 60;
const ROWS = 20;

/** Ein Bildschirm aus Zeilen Text; breite Zeichen kommen hier nicht vor. */
function screenOf(lines: string[], cursor: { row: number; col: number }, cols = COLS): PromptScreen {
  return {
    rows: lines.length,
    cols,
    cursorRow: cursor.row,
    cursorCol: cursor.col,
    lineAt: (row) => (lines[row] === undefined ? undefined : { text: lines[row].trimEnd(), isWrapped: false }),
    textBefore: (row, col) => (lines[row] ?? '').padEnd(col).slice(0, col),
  };
}

const RULE = '─'.repeat(COLS);

/** Claude mit dieser Eingabe und Fusszeile, die Schreibmarke am Ende der Eingabe. */
function claude(input: string[], footer = '  ? for shortcuts', cols = COLS): PromptScreen {
  const rule = '─'.repeat(cols);
  const lines = ['● Antwort', '', rule, ...input, rule, footer, ''];
  return screenOf(lines, { row: 2 + input.length, col: input.at(-1)!.length }, cols);
}

const mark = (screen: PromptScreen): CaretMark => markCaret(screen, findClaudePrompt(screen)!);

describe('Claudes Eingabe finden', () => {
  it('im Vollbild und ohne, ein- und mehrzeilig: die erste Zeile mit dem Zeichen davor', () => {
    for (const input of [['❯ '], ['❯ kurz'], ['❯ erste Zeile', '  zweite', '', '  vierte']]) {
      for (const screen of [
        fullscreenClaude({ rows: 30, cols: 80, input, status: 2 }),
        inlineClaude({ rows: 30, cols: 80, input, status: 2, ruleRow: 4 }),
      ]) {
        const found = findClaudePrompt({ rows: 30, cols: 80, cursorRow: 0, lineAt: (row) => screen.lines[row] });
        expect(found).toEqual({ promptRow: screen.ruleRow + 1, bottomRule: screen.ruleRow + 1 + input.length });
      }
    }
  });

  it('auch mit `>` und `!`, geschütztem Leerzeichen und einer beschrifteten Linie', () => {
    const labelled = `── api ${'─'.repeat(COLS - 7)}`;
    for (const start of ['>', '!', '❯\u00a0text']) {
      expect(findClaudePrompt(screenOf([labelled, start, RULE, ''], { row: 1, col: 2 }))).toEqual({ promptRow: 1, bottomRule: 2 });
    }
  });

  it('nicht in Rückfragen, Menüs, einer Shell oder einer Antwort', () => {
    const screens = [
      // Rückfrage: Die Auswahl steht nicht direkt unter der Linie.
      [RULE, ' Bash command', '', ' Do you want to proceed?', ' ❯ 1. Yes', '   2. No', ''],
      [RULE, ' Select model', '', '❯ 1. Default', '  2. Opus', RULE, ''],
      // Shell.
      ['C:\\proj>', '', ''],
      // Ein früherer Prompt im Gespräch, ohne Linien.
      ['❯ mach das', '', '● Antwort', '> Zitat', ''],
      // Eine Linie darüber, aber keine darunter.
      [RULE, '❯ text', 'noch Text', ''],
      [],
    ];
    for (const lines of screens) expect(findClaudePrompt(screenOf(lines, { row: 0, col: 0 }))).toBeNull();
  });

  it('das unterste zählt, auch wenn Claudes Antwort eines nachzeichnet', () => {
    const lines = [RULE, '❯ Beispiel', RULE, 'So sieht es aus.', RULE, '❯ echt', RULE, '  Fuss'];
    expect(findClaudePrompt(screenOf(lines, { row: 5, col: 6 }))).toEqual({ promptRow: 5, bottomRule: 6 });
  });

  it('der Cursor steht in der Eingabe oder nicht', () => {
    const screen = claude(['❯ eins', '  zwei']);
    const prompt = findClaudePrompt(screen)!;
    expect(cursorInPrompt(screen, prompt)).toBe(true);
    for (const at of [{ cursorRow: 2 }, { cursorRow: 5 }, { cursorRow: 6 }, { cursorCol: 0 }]) {
      expect(cursorInPrompt({ ...screen, ...at }, prompt)).toBe(false);
    }
  });
});

describe('Claudes Fusszeile', () => {
  it('erkennt „keep holding…“ und „listening…“', () => {
    const footer = (text: string) => {
      const screen = claude(['❯ '], text);
      return dictationFooter(screen, findClaudePrompt(screen));
    };
    expect(footer('  keep holding…')).toBe('warming');
    expect(footer('  listening…')).toBe('recording');
    expect(footer(`${' '.repeat(40)}listening...`)).toBe('recording');
    expect(footer('  ⏵⏵ auto mode on · listening…')).toBe('recording');
    expect(footer('  hold space to speak')).toBe('gone');
    expect(footer('')).toBe('gone');
  });

  it('nicht in der Eingabe und nicht in einer Antwort', () => {
    const typed = claude(['❯ was heisst listening… und keep holding…']);
    expect(dictationFooter(typed, findClaudePrompt(typed))).toBe('gone');
    const answer = screenOf(['● listening…', RULE, '❯ ', RULE, '  Fuss'], { row: 2, col: 2 });
    expect(dictationFooter(answer, findClaudePrompt(answer))).toBe('gone');
    expect(dictationFooter(answer, null)).toBe('gone');
  });
});

describe('Leerzeichen von THub in der Eingabe', () => {
  it('leere Eingabe, auch mit Claudes Vorschlag rechts der Schreibmarke', () => {
    const empty = claude(['❯ ']);
    const before = mark({ ...claude(['❯ Try "fix the tests"']), cursorCol: 2 });
    expect(sameCaret(before, mark(empty))).toBe(true);
    expect(ownBlanks(before, mark(claude(['❯ ' + ' '.repeat(7)])), 30)).toBe(7);
  });

  it('nach Text, auch wenn dieser selbst mit Leerzeichen endet', () => {
    const before = mark(claude(['❯ mach das  ']));
    expect(before).toMatchObject({ row: 0, col: 12, text: 'machdas', blanks: 2, bounded: true });
    expect(ownBlanks(before, mark(claude(['❯ mach das  ' + ' '.repeat(5)])), 30)).toBe(5);
    expect(ownBlanks(before, before, 30)).toBe(0);
  });

  it('mitten im Text: nur links der Schreibmarke', () => {
    const before = mark({ ...claude(['❯ vor nach']), cursorCol: 6 });
    const after = mark({ ...claude(['❯ vor    nach']), cursorCol: 9 });
    expect(ownBlanks(before, after, 30)).toBe(3);
  });

  it('nie mehr, als THub geschickt hat', () => {
    expect(ownBlanks(mark(claude(['❯ a'])), mark(claude(['❯ a' + ' '.repeat(9)])), 4)).toBe(4);
  });

  it('nichts, sobald etwas anderes nicht stimmt', () => {
    const before = mark(claude(['❯ mach das']));
    for (const [why, now] of [
      ['anderer Text', claude(['❯ mach das jetzt    '])],
      ['weniger Text', claude(['❯ mach da    '])],
      ['Text nach den Leerzeichen', claude(['❯ mach das    x'])],
      ['Schreibmarke weiter links', { ...claude(['❯ mach das']), cursorCol: 6 }],
      ['andere Breite', claude(['❯ mach das    '], '', COLS - 10)],
    ] as const) {
      expect(ownBlanks(before, mark(now), 30), why).toBe(0);
    }
    // Die Schreibmarke ist weiter rechts, aber dazwischen steht nicht nur Leerraum.
    const inside = mark({ ...claude(['❯ ab cd']), cursorCol: 4 });
    expect(ownBlanks(inside, { ...inside, col: 7, blanks: 1 }, 30)).toBe(0);
  });

  it('über einen Umbruch Zeile für Zeile zurück', () => {
    const before = mark(claude(['❯ ' + 'x'.repeat(50)]));
    // Die Leerzeichen füllen die Zeile und laufen in der nächsten weiter.
    const wrapped = mark(claude(['❯ ' + 'x'.repeat(50) + ' '.repeat(8), '  ' + ' '.repeat(12)]));
    expect(wrapped).toMatchObject({ row: 1, blanks: 12, bounded: false });
    expect(ownBlanks(before, wrapped, 20)).toBe(12);
    // Am Anfang der neuen Zeile: eines, danach steht die Schreibmarke wieder in der ersten.
    const edge = mark(claude(['❯ ' + 'x'.repeat(50) + ' '.repeat(8), '  ']));
    expect(ownBlanks(before, edge, 8)).toBe(1);
    expect(ownBlanks(before, mark(claude(['❯ ' + 'x'.repeat(50) + ' '.repeat(7)])), 7)).toBe(7);
  });

  it('rückt das Wort davor in eine andere Zeile, zählt der Zuwachs', () => {
    const before = mark({ ...claude(['❯ eins zwei', '  dreivier']), cursorCol: 6, cursorRow: 4 });
    const after = mark({ ...claude(['❯ eins zwei drei   ', '  vier']), cursorCol: 19, cursorRow: 3 });
    expect(ownBlanks(before, after, 30)).toBe(3);
  });
});

describe('auf dem Puffer eines echten xterm.js', () => {
  async function drawn(text: string, cols = COLS, rows = ROWS): Promise<Terminal> {
    const term = new Terminal({ cols, rows, allowProposedApi: true, scrollback: 100 });
    await new Promise<void>((resolve) => term.write(text, resolve));
    return term;
  }

  it('Spalten stimmen auch mit breiten Zeichen und Umlauten', async () => {
    const term = await drawn(`${RULE}\r\n❯ 日本 schön   \r\n${RULE}\r\n  listening…\x1b[2;16H`);
    const screen = bottomScreen(term);
    expect(screen).toMatchObject({ cursorRow: 1, cursorCol: 15 });
    expect(mark(screen)).toMatchObject({ col: 15, text: '日本schön', blanks: 3, bounded: true });
    expect(dictationFooter(screen, findClaudePrompt(screen))).toBe('recording');
  });

  it('liest das Ende des Puffers, auch wenn die Ansicht nach oben gescrollt ist', async () => {
    const filler = Array.from({ length: 40 }, (_, i) => `Zeile ${i}`).join('\r\n');
    const term = await drawn(`${filler}\r\n${RULE}\r\n❯ text\r\n${RULE}\r\n  listening…\x1b[2A\x1b[7G`);
    term.scrollLines(-30);
    const screen = bottomScreen(term);
    expect(findClaudePrompt(screen)).toEqual({ promptRow: ROWS - 3, bottomRule: ROWS - 2 });
    expect(cursorInPrompt(screen, findClaudePrompt(screen)!)).toBe(true);
    expect(dictationFooter(screen, findClaudePrompt(screen))).toBe('recording');
  });
});
