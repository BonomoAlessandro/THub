import { Terminal } from '@xterm/xterm';
import { describe, expect, it } from 'vitest';
import {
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

const footerOf = (screen: PromptScreen) => dictationFooter(screen, findClaudePrompt(screen));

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
      return footerOf(screen);
    };
    expect(footer('  keep holding…')).toBe('warming');
    expect(footer('  listening…')).toBe('recording');
    expect(footer(`${' '.repeat(40)}listening...`)).toBe('recording');
    expect(footer('  ⏵⏵ auto mode on · listening…')).toBe('recording');
    expect(footer('  Transcribing…')).toBe('processing');
    expect(footer('  hold space to speak')).toBe('none');
    expect(footer('')).toBe('none');
  });

  it('nicht in der Eingabe und nicht in einer Antwort', () => {
    const typed = claude(['❯ was heisst listening… und keep holding…']);
    expect(footerOf(typed)).toBe('none');
    const answer = screenOf(['● listening…', RULE, '❯ ', RULE, '  Fuss'], { row: 2, col: 2 });
    expect(footerOf(answer)).toBe('none');
    expect(dictationFooter(answer, null)).toBe('none');
  });
});

describe('Die Eingabe ist höher als das Terminal (laufende Aufnahme)', () => {
  const at = { row: 0, col: 2 };
  const heard = (lines: string[]) => {
    const screen = screenOf(lines, at);
    expect(findClaudePrompt(screen)).toBeNull();
    return dictationFooter(screen, overflowedPrompt(screen));
  };

  it('die Fusszeile steht unter der untersten Linie, mit und ohne die obere im Bild', () => {
    expect(heard(['  Zeile 7', '  Zeile 8', '', '  Zeile 10', RULE, '  listening…'])).toBe('recording');
    expect(heard([RULE, '  Zeile 7', '  Zeile 8', RULE, '  keep holding…'])).toBe('warming');
    expect(heard(['  Zeile 7', '  listening… sagte ich', RULE, '  ⏵⏵ auto mode on'])).toBe('none');
  });

  it('eine Antwort von Claude oder eine Rückfrage zählt nie', () => {
    // Eine Linie in der Antwort, darunter das Wort; darüber Text in der ersten Spalte.
    expect(heard(['● Das Diktat zeigt', RULE, '  listening…'])).toBe('none');
    expect(heard(['● Bash(echo listening…)', '  ⎿ ok', RULE, ' Bash command', '   echo listening…', ' ❯ 1. Yes'])).toBe('none');
    expect(heard(['C:\\proj> type text.txt', RULE, '  listening…'])).toBe('none');
    expect(heard(['  listening…', '  ohne Linie'])).toBe('none');
    expect(heard([])).toBe('none');
  });
});

describe('Auswahlliste statt der Eingabe', () => {
  const choice = (lines: string[]) => choiceList(screenOf(lines, { row: 0, col: 0 }));

  it('erkennt Rückfragen und Menüs: ein Zeiger und eine zweite Auswahl oder der Hinweis, wie man wählt', () => {
    expect(choice([RULE, ' Do you want to proceed?', ' ❯ 1. Yes', '   2. No', ''])).toBe('❯ 1. Yes');
    expect(choice(['Select model', '   1. Default', ' ❯ 2. Opus', '   3. Haiku', '', ' Enter to confirm · Esc to exit'])).toBe('❯ 2. Opus');
    expect(choice(['Welche Teile?', '❯ [ ] Tests', '  [✔] Doku', 'Space to toggle'])).toBe('❯ [ ] Tests');
    expect(choice(['Ablage', '❯ Default', '  Compact', 'Enter to select · ↑/↓ to navigate · Esc to cancel'])).toBe('❯ Default');
  });

  it('nicht die Eingabe, auch wenn Zeichen oder Linien anders aussehen', () => {
    for (const lines of [
      ['● Antwort', '❯ mach das', '  ⏵⏵ auto mode on (shift+tab to cycle)'],
      ['● Antwort', '❯ mach das', '  ctrl+o to toggle verbose output · esc to cancel'],
      ['● Antwort', '● mach das', '  listening…'],
      ['● Antwort', '❯ ', ''],
      ['● 1. Erstens', '  2. Zweitens', '', '❯ ', ''],
      ['C:\\proj>', ''],
      [],
    ]) {
      expect(choice(lines), lines.join('|')).toBeNull();
    }
  });

  it('nicht weit oben im Gespräch, sondern nur unten im Bild', () => {
    const old = ['❯ 1. eins', '  2. zwei', ...Array.from({ length: 12 }, (_, i) => `● Antwort ${i}`)];
    expect(choice(old)).toBeNull();
  });
});

describe('Pegelbalken an der Schreibmarke', () => {
  it('findet ihn in der Eingabe, auch nach breiten Zeichen und in einer Folgezeile', async () => {
    const term = new Terminal({ cols: 30, rows: 6, allowProposedApi: true });
    const rule = '─'.repeat(30);
    const text = `${rule}\r\n❯ 日本 schön\r\n  weiter ▅\r\n${rule}\r\n  ▂▃ Fuss`;
    await new Promise<void>((resolve) => term.write(text, resolve));
    const screen = bottomScreen(term);
    const prompt = findClaudePrompt(screen)!;
    expect(countLevels(screen, prompt)).toBe(1);
    expect(findLevel(screen, prompt)).toEqual({ row: 2, col: 9 });
    // Er gehört nicht zum Text des Nutzers, auch wenn der Cursor rechts davon steht.
    expect(markCaret(screen, prompt, { row: 2, col: 10 }).text).toBe('日本schönweiter');
  });

  it('keiner, solange Claude nicht zuhört', () => {
    const screen = claude(['❯ mach das']);
    expect(countLevels(screen, findClaudePrompt(screen)!)).toBe(0);
    expect(findLevel(screen, findClaudePrompt(screen)!)).toBeNull();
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
    expect(footerOf(screen)).toBe('recording');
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
    expect(overflowedPrompt(screen)).toEqual({ promptRow: 0, bottomRule: 2 });
    expect(dictationFooter(screen, overflowedPrompt(screen))).toBe('recording');
  });

  it('liest das Ende des Puffers, auch wenn die Ansicht nach oben gescrollt ist', async () => {
    const filler = Array.from({ length: 40 }, (_, i) => `Zeile ${i}`).join('\r\n');
    const term = await drawn(`${filler}\r\n${RULE}\r\n❯ text\r\n${RULE}\r\n  listening…\x1b[2A\x1b[7G`);
    term.scrollLines(-30);
    const screen = bottomScreen(term);
    expect(findClaudePrompt(screen)).toEqual({ promptRow: ROWS - 3, bottomRule: ROWS - 2 });
    expect(cursorInPrompt(screen, findClaudePrompt(screen)!)).toBe(true);
    expect(footerOf(screen)).toBe('recording');
  });
});
