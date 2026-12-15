// Die Farben der Terminals für beide Designs (Ticket 66): eine Stelle, die die Oberfläche für ihr Farbschema und der
// Spiegel im Hauptprozess für Antworten auf Farbanfragen (OSC 4, 10, 11, 12) lesen. Sie entsprechen den
// Design-Variablen `--term-*` und `--a-*` in src/renderer/styles/tokens.css; test/main/terminalColors.test.ts hält beide
// gleich.

import type { ResolvedTheme } from './types';

/** Vorder- und Hintergrund, Cursor und die 16 Grundfarben (0 bis 7, dann hell 8 bis 15) eines Designs. */
export interface TerminalColors {
  foreground: string;
  background: string;
  cursor: string;
  ansi: readonly string[];
}

/** Die Terminal-Farben je Design, als `#rrggbb`. */
export const TERMINAL_COLORS: Readonly<Record<ResolvedTheme, TerminalColors>> = {
  dark: {
    foreground: '#d4d4dc',
    background: '#141417',
    // Cursor neutral in der Hervorhebungsfarbe (`--accent`), wie im Prototyp.
    cursor: '#f4f4f5',
    ansi: [
      '#3a3a43', '#f87171', '#4ade80', '#facc15', '#60a5fa', '#c084fc', '#22d3ee', '#d4d4dc',
      '#6e6e7a', '#f87171', '#4ade80', '#facc15', '#60a5fa', '#c084fc', '#22d3ee', '#f4f4f5',
    ],
  },
  light: {
    foreground: '#24242b',
    background: '#ffffff',
    cursor: '#18181b',
    ansi: [
      '#24242b', '#c62828', '#1a7f37', '#9a6700', '#0550ae', '#8250df', '#0e7490', '#24242b',
      '#8a8a95', '#c62828', '#1a7f37', '#9a6700', '#0550ae', '#8250df', '#0e7490', '#111114',
    ],
  },
};

/**
 * Die Variablen aus tokens.css, aus denen jede Farbe stammt, in der Reihenfolge von `ansi`: Weiss ist der Vordergrund,
 * Hellschwarz die gedämpfte Farbe, die hellen Farben 9 bis 14 sind die normalen.
 */
export const ANSI_TOKENS = [
  '--a-black', '--a-red', '--a-green', '--a-yellow', '--a-blue', '--a-magenta', '--a-cyan', '--term-fg',
  '--a-dim', '--a-red', '--a-green', '--a-yellow', '--a-blue', '--a-magenta', '--a-cyan', '--a-white',
] as const;

/** Farbe als `rgb:rrrr/gggg/bbbb` wie xterm.js (16 Bit je Kanal), so wie die Oberfläche Farbanfragen beantwortet. */
export function rgbString(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const channel = (v: number): string => v.toString(16).padStart(2, '0').repeat(2);
  return `rgb:${channel((n >> 16) & 255)}/${channel((n >> 8) & 255)}/${channel(n & 255)}`;
}

/** Farbe `index` der Palette (0 bis 255) wie xterm.js: 16 Grundfarben, Würfel 6×6×6, dann 24 Grautöne. */
export function paletteColor(colors: TerminalColors, index: number): string {
  if (index < 16) return colors.ansi[index];
  const hex = (v: number): string => v.toString(16).padStart(2, '0');
  if (index < 232) {
    const steps = [0x00, 0x5f, 0x87, 0xaf, 0xd7, 0xff];
    const k = index - 16;
    return `#${hex(steps[Math.floor(k / 36) % 6])}${hex(steps[Math.floor(k / 6) % 6])}${hex(steps[k % 6])}`;
  }
  const grey = hex(8 + (index - 232) * 10);
  return `#${grey}${grey}${grey}`;
}
