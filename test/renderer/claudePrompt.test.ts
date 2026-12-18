import { Terminal } from '@xterm/xterm';
import { describe, expect, it } from 'vitest';
import {
  allArrived,
  cursorInPrompt,
  dictationShown,
  findClaudePrompt,
  markCaret,
  overflowedPrompt,
  ownBlanks,
  sameCaret,
  type CaretMark,
  type PromptScreen,
} from '../../src/renderer/terminal/claudePrompt';
import { bottomScreen } from '../../src/renderer/terminal/promptScreen';
import { fullscreenClaude, inlineClaude } from '../support/claudeScreens';

// Claudes Eingabe und seine Anzeige zum Diktat im Bild (Ticket 81). Die Bildschirme sind der Aufzeichnung aus Ticket 35 nachgebaut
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
    dimBetween: () => false,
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

describe('Claudes Anzeige zum Diktat', () => {
  /** Wie auf dem Bild vom echten Claude (2026-12-18): die Anzeige über der Linie, darunter Modus und Agenten. */
  function real(above: string, below = '  ⏵⏵ auto mode on (shift+tab to cycle) · ↓ to manage'): PromptScreen {
    const named = `${'─'.repeat(COLS - 7)} THub ─`;
    return screenOf(
      ['● Antwort', above, named, '> ▄', RULE, '', below, '● main', '( ) code-review  wartet auf listening…'],
      { row: 3, col: 2 },
    );
  }
  const shown = (screen: PromptScreen) => dictationShown(screen, findClaudePrompt(screen)!);

  it('steht rechtsbündig über der oberen Linie', () => {
    expect(shown(real('listening…'.padStart(COLS - 2)))).toBe('recording');
    expect(shown(real('listening...'.padStart(COLS)))).toBe('recording');
    expect(shown(real('keep holding…'.padStart(COLS - 2)))).toBe('warming');
    expect(shown(real('Transcribing…'.padStart(COLS - 2)))).toBe('processing');
    expect(shown(real(''))).toBe('none');
  });

  it('auch wenn links davon in derselben Zeile noch etwas steht, mit deutlichem Abstand', () => {
    const left = '  Ein Hinweis von Claude';
    expect(shown(real(left + 'listening…'.padStart(COLS - 2 - left.length)))).toBe('recording');
  });

  it('eine Antwort, die dort endet, zählt nie', () => {
    for (const line of [
      'listening…',
      '  listening…',
      '● listening…',
      'Der Server ist listening…'.padStart(COLS - 2),
      'listening… und wartet'.padStart(COLS - 2),
      'listening'.padStart(COLS - 2),
      `${' '.repeat(30)}listening…`,
    ]) {
      expect(shown(real(line)), line).toBe('none');
    }
  });

  it('oder in der ersten Zeile unter der Eingabe, nicht weiter unten und nicht in der Eingabe selbst', () => {
    expect(shown(real('', '  listening…'))).toBe('recording');
    expect(shown(real('', '  ⏵⏵ auto mode on · keep holding…'))).toBe('warming');
    expect(shown(claude(['❯ was heisst listening… und keep holding…']))).toBe('none');
  });

  it('ist die Zeile darüber nicht im Bild, ist sie unbekannt', () => {
    expect(shown(screenOf([RULE, '❯ ', RULE, '  Fuss'], { row: 1, col: 2 }))).toBeNull();
  });
});

describe('Die Eingabe ist höher als das Terminal (laufende Aufnahme)', () => {
  const overflowed = (lines: string[]) => {
    const screen = screenOf(lines, { row: 0, col: 2 });
    expect(findClaudePrompt(screen)).toBeNull();
    return overflowedPrompt(screen, true);
  };

  it('über der untersten Linie stehen nur eingerückte Zeilen, zuoberst vielleicht noch das Zeichen', () => {
    const footer = ['', '  ⏵⏵ auto mode on', '● main'];
    expect(overflowed(['  Zeile 7', '', '  Zeile 9', RULE, ...footer])).toEqual({ promptRow: 0, bottomRule: 3 });
    expect(overflowed(['❯ Zeile 1', '  Zeile 2', RULE, ...footer])).toEqual({ promptRow: 0, bottomRule: 2 });
  });

  it('scrollt die Eingabe in ihrem Rahmen, beginnt sie unter der oberen Linie, auch wenn sie nie hoch war', () => {
    const screen = screenOf(['● Antwort', '', RULE, '  Zeile 7', '  Zeile 8', RULE, '  Fuss'], { row: 4, col: 5 });
    expect(findClaudePrompt(screen)).toBeNull();
    for (const tall of [true, false]) expect(overflowedPrompt(screen, tall)).toEqual({ promptRow: 3, bottomRule: 5 });
    // Ohne obere Linie im Bild zählt das nur, wenn die Eingabe schon vorher hoch war.
    expect(overflowedPrompt(screenOf(['  Zeile 7', RULE], { row: 0, col: 5 }), false)).toBeNull();
  });

  it('eine Antwort, eine Shell oder eine Rückfrage ist es nicht', () => {
    for (const lines of [
      ['● Antwort', '  weiter', RULE, '  Fuss'],
      ['C:\\proj> type text.txt', RULE, '  Fuss'],
      ['  lange Antwort', '  noch mehr', RULE, ' Bash command', ' ❯ 1. Yes', '   2. No'],
      ['  eingerückt', '❯ Zitat', '  eingerückt', RULE, ''],
      [RULE, '  Welche Datei?', '  ❯ eins.ts', '    zwei.ts', RULE, ''],
      [RULE, RULE, '  Fuss'],
      ['  ohne Linie'],
      [RULE, '  Fuss'],
      [],
    ]) {
      expect(overflowed(lines), lines.join('|')).toBeNull();
    }
  });
});

describe('Leerzeichen von THub in der Eingabe', () => {
  it('leere Eingabe, auch mit Claudes Vorschlag rechts der Schreibmarke', () => {
    const empty = claude(['❯ ']);
    const before = mark({ ...claude(['❯ Try "fix the tests"']), cursorCol: 2 });
    expect(sameCaret(before, mark(empty))).toBe(true);
    expect(ownBlanks(before, mark(claude(['❯ ' + ' '.repeat(7)])))).toBe(7);
  });

  it('nach Text, auch wenn dieser selbst mit Leerzeichen endet', () => {
    const before = mark(claude(['❯ mach das  ']));
    expect(before).toMatchObject({ row: 0, col: 12, text: 'machdas', blanks: 2, bounded: true });
    expect(ownBlanks(before, mark(claude(['❯ mach das  ' + ' '.repeat(5)])))).toBe(5);
    expect(ownBlanks(before, before)).toBe(0);
  });

  it('mitten im Text: nur links der Schreibmarke', () => {
    const before = mark({ ...claude(['❯ vor nach']), cursorCol: 6 });
    const after = mark({ ...claude(['❯ vor    nach']), cursorCol: 9 });
    expect(ownBlanks(before, after)).toBe(3);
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
      expect(ownBlanks(before, mark(now)), why).toBe(0);
    }
    // Die Schreibmarke ist weiter rechts, aber dazwischen steht nicht nur Leerraum.
    const inside = mark({ ...claude(['❯ ab cd']), cursorCol: 4 });
    expect(ownBlanks(inside, { ...inside, col: 7, blanks: 1 })).toBe(0);
  });

  it('nach einem Umbruch nur die in der Zeile der Schreibmarke', () => {
    const before = mark(claude(['❯ ' + 'x'.repeat(50)]));
    // Die Leerzeichen füllen die Zeile und laufen in der nächsten weiter.
    const wrapped = mark(claude(['❯ ' + 'x'.repeat(50) + ' '.repeat(8), '  ' + ' '.repeat(12)]));
    expect(wrapped).toMatchObject({ row: 1, blanks: 12, bounded: false });
    expect(ownBlanks(before, wrapped)).toBe(12);
  });

  it('stehen genau so viele da, wie THub schickte, sind es alle', () => {
    const before = mark(claude(['❯ mach das']));
    const after = mark(claude(['❯ mach das' + ' '.repeat(5)]));
    expect([4, 5, 6].map((sent) => allArrived(before, after, sent))).toEqual([false, true, false]);
    expect(allArrived(before, mark(claude(['❯ mach dazu    '])), 5)).toBe(false);
  });

  it('über einen Umbruch zählt das mit etwas Spielraum, aber erst ab zwölf', () => {
    const text = 'x'.repeat(50);
    const before = mark(claude([`❯ ${text}`]));
    // Claude bricht hier drei Spalten früher um als am Rand: 5 Leerzeichen in der ersten Zeile, 10 in der zweiten.
    const wrapped = mark(claude([`❯ ${text}     `, ' '.repeat(12)]));
    expect(allArrived(before, wrapped, 15)).toBe(true);
    expect(allArrived(before, wrapped, 30)).toBe(false);
    // Hat es nur wenige genommen und den Rest verschluckt, sieht das bei wenigen gleich aus.
    expect(allArrived(before, mark(claude([`❯ ${text}     `, '  '])), 8)).toBe(false);
  });

  it('rückt das Wort davor in eine andere Zeile, zählt der Zuwachs', () => {
    const before = mark({ ...claude(['❯ eins zwei', '  dreivier']), cursorCol: 6, cursorRow: 4 });
    const after = mark({ ...claude(['❯ eins zwei drei   ', '  vier']), cursorCol: 19, cursorRow: 3 });
    expect(ownBlanks(before, after)).toBe(3);
  });
});

describe('auf dem Puffer eines echten xterm.js', () => {
  async function drawn(text: string, cols = COLS, rows = ROWS): Promise<Terminal> {
    const term = new Terminal({ cols, rows, allowProposedApi: true, scrollback: 100 });
    await new Promise<void>((resolve) => term.write(text, resolve));
    return term;
  }

  it('Spalten stimmen auch mit breiten Zeichen und Umlauten', async () => {
    const sign = 'listening…'.padStart(COLS - 2);
    const term = await drawn(`● Antwort\r\n${sign}\r\n${RULE}\r\n❯ 日本 schön   \r\n${RULE}\x1b[4;16H`);
    const screen = bottomScreen(term);
    expect(screen).toMatchObject({ cursorRow: 3, cursorCol: 15 });
    expect(mark(screen)).toMatchObject({ col: 15, text: '日本schön', blanks: 3, bounded: true });
    expect(dictationShown(screen, findClaudePrompt(screen)!)).toBe('recording');
  });

  it('zählt nur, was innerhalb der Spalten steht: Nach dem Verkleinern behält xterm.js rechts davon Reste', async () => {
    // Im Vollbild, wie Claude zeichnet: eine breite Linie, dann ein schmaleres Fenster, neu gezeichnet ohne die Reste.
    const term = await drawn(`\x1b[?1049h\x1b[6;1H${'─'.repeat(120)}`, 120, 8);
    term.resize(50, 8);
    const rule = '─'.repeat(50);
    await new Promise<void>((resolve) =>
      term.write(`\x1b[H  Zeile 8\r\n  Zeile 9\r\n${rule}\r\n  listening…\x1b[6;1H${' '.repeat(50)}`, resolve),
    );
    const screen = bottomScreen(term);
    expect(screen.lineAt(5)?.text).toBe('');
    expect(overflowedPrompt(screen, true)).toEqual({ promptRow: 0, bottomRule: 2 });
    expect(dictationShown(screen, overflowedPrompt(screen, true)!)).toBe('recording');
  });

  it('liest das Ende des Puffers, auch wenn die Ansicht nach oben gescrollt ist', async () => {
    const filler = Array.from({ length: 40 }, (_, i) => `Zeile ${i}`).join('\r\n');
    const term = await drawn(`${filler}\r\n${RULE}\r\n❯ text\r\n${RULE}\r\n  listening…\x1b[2A\x1b[7G`);
    term.scrollLines(-30);
    const screen = bottomScreen(term);
    expect(findClaudePrompt(screen)).toEqual({ promptRow: ROWS - 3, bottomRule: ROWS - 2 });
    expect(cursorInPrompt(screen, findClaudePrompt(screen)!)).toBe(true);
    expect(dictationShown(screen, findClaudePrompt(screen)!)).toBe('recording');
  });
});
