// Hell oder dunkel: Welches Design gilt, bestimmt der Hauptprozess (er folgt Windows). Die Oberfläche
// übernimmt es beim Start und zieht bei jedem Wechsel sofort mit, auch in allen offenen Terminals.

import type { ITheme } from '@xterm/xterm';
import { TERMINAL_COLORS } from '../shared/terminalColors';
import type { ResolvedTheme } from '../shared/types';
import { allTerminalViews } from './terminal/terminalViews';

const api = window.thub;

/**
 * Übernimmt das Design des Hauptprozesses und folgt danach jedem Wechsel. Erfüllt sich, sobald das
 * Design gesetzt ist; erst dann soll die Oberfläche zeichnen.
 */
export function followTheme(): Promise<void> {
  // Zuerst abonnieren, dann abfragen: So geht kein Wechsel verloren.
  api.onThemeChange(applyTheme);
  return api.loadTheme().then(applyTheme);
}

/**
 * Setzt das Design als Attribut data-theme, daran hängen die Design-Variablen. Die Terminals lesen
 * ihr Farbschema aus diesen Variablen und bekommen es deshalb danach neu.
 */
function applyTheme(theme: ResolvedTheme): void {
  document.documentElement.dataset.theme = theme;
  for (const view of allTerminalViews()) view.updateTheme();
  for (const listener of themeListeners) listener();
}

/** Wert einer Design-Variablen im aktuellen Design. */
export function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Das geltende Design, wie es `applyTheme` gesetzt hat. */
function currentTheme(): ResolvedTheme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

/**
 * Das Terminal-Farbschema des aktuellen Designs. Die Farben stehen seit Ticket 66 an einer Stelle mit dem Hauptprozess
 * (`TERMINAL_COLORS`), der mit ihnen für den Spiegel Farbanfragen beantwortet; sie entsprechen den Design-Variablen
 * (--term-*, --a-*). Nur die Markierung kommt direkt aus der Design-Variablen.
 */
export function terminalTheme(): ITheme {
  const { foreground, background, cursor, ansi } = TERMINAL_COLORS[currentTheme()];
  return {
    background,
    foreground,
    // Cursor neutral in der Hervorhebungsfarbe, wie im Prototyp.
    cursor,
    cursorAccent: background,
    selectionBackground: cssVar('--term-sel'),
    black: ansi[0],
    red: ansi[1],
    green: ansi[2],
    yellow: ansi[3],
    blue: ansi[4],
    magenta: ansi[5],
    cyan: ansi[6],
    white: ansi[7],
    brightBlack: ansi[8],
    brightRed: ansi[9],
    brightGreen: ansi[10],
    brightYellow: ansi[11],
    brightBlue: ansi[12],
    brightMagenta: ansi[13],
    brightCyan: ansi[14],
    brightWhite: ansi[15],
  };
}

type ThemeListener = () => void;
const themeListeners = new Set<ThemeListener>();

/**
 * Hört auf jeden Wechsel des Designs, nachdem die Terminal-Ansichten ihr Farbschema neu haben; etwa die Ansicht eines
 * entfernten Rechners (Ticket 66), die nicht im Verzeichnis der Ansichten steht. Liefert, wie man wieder aufhört.
 */
export function onTerminalThemeChange(listener: ThemeListener): () => void {
  themeListeners.add(listener);
  return () => themeListeners.delete(listener);
}
