import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ANSI_TOKENS, paletteColor, rgbString, TERMINAL_COLORS } from '../../src/shared/terminalColors';
import { answerColors } from '../../src/shared/terminalAnswers';
import { makeTerminal, writeAsync } from '../support/terminalState';

// Die Terminal-Farben für Antworten (Ticket 66) stehen an einer Stelle, die Hauptprozess (Spiegel) und Oberfläche lesen,
// für beide Designs. Dieser Test hält sie mit den Design-Variablen in styles/tokens.css gleich, nach dem Vorbild von
// test/main/theme.test.ts.

/** Design-Variablen eines Designs aus styles/tokens.css. */
function cssTokens(selector: string): Record<string, string> {
  const css = readFileSync(new URL('../../src/renderer/styles/tokens.css', import.meta.url), 'utf8');
  const escaped = selector.replace(/[[\]]/g, '\\$&');
  const block = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  if (!block) throw new Error(`Block ${selector} fehlt in tokens.css`);
  return Object.fromEntries([...block[1].matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const SELECTORS = { dark: ":root[data-theme='dark']", light: ":root[data-theme='light']" } as const;

describe('Terminal-Farben', () => {
  for (const theme of ['dark', 'light'] as const) {
    it(`${theme === 'dark' ? 'dunkel' : 'hell'}: gleich wie die Design-Variablen`, () => {
      const tokens = { ...cssTokens(':root'), ...cssTokens(SELECTORS[theme]) };
      const colors = TERMINAL_COLORS[theme];
      expect(colors.foreground).toBe(tokens['--term-fg']);
      expect(colors.background).toBe(tokens['--term-bg']);
      expect(colors.cursor).toBe(tokens['--accent']);
      expect(colors.ansi).toEqual(ANSI_TOKENS.map((name) => tokens[name]));
    });
  }

  it('im Format von xterm.js: 16 Bit je Kanal, Palette mit Würfel und Grautönen', () => {
    expect(rgbString('#141417')).toBe('rgb:1414/1414/1717');
    expect(paletteColor(TERMINAL_COLORS.dark, 1)).toBe('#f87171');
    expect(paletteColor(TERMINAL_COLORS.dark, 196)).toBe('#ff0000');
    expect(paletteColor(TERMINAL_COLORS.dark, 232)).toBe('#080808');
    expect(paletteColor(TERMINAL_COLORS.dark, 255)).toBe('#eeeeee');
  });

  it('der Spiegel nennt sie auf Farbanfragen, im geltenden Design; Setzen ohne Anfrage geht weiter', async () => {
    const term = makeTerminal('headless', 40, 5);
    const answers: string[] = [];
    let theme: 'dark' | 'light' = 'dark';
    answerColors(term, () => TERMINAL_COLORS[theme], (d) => answers.push(d));
    await writeAsync(term, '\x1b]10;?\x07\x1b]11;?\x1b\\\x1b]12;?\x07\x1b]4;1;?;196;?\x07');
    expect(answers).toEqual([
      '\x1b]10;rgb:d4d4/d4d4/dcdc\x1b\\',
      '\x1b]11;rgb:1414/1414/1717\x1b\\',
      '\x1b]12;rgb:f4f4/f4f4/f5f5\x1b\\',
      '\x1b]4;1;rgb:f8f8/7171/7171\x1b\\',
      '\x1b]4;196;rgb:ffff/0000/0000\x1b\\',
    ]);
    theme = 'light';
    answers.length = 0;
    await writeAsync(term, '\x1b]11;?\x07\x1b]4;1;#123456\x07');
    expect(answers).toEqual(['\x1b]11;rgb:ffff/ffff/ffff\x1b\\']);
    term.dispose();
  });
});
