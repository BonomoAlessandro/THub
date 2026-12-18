// Was der Sprach-Knopf aus einem Terminal liest (Ticket 81), alles über die öffentliche Schnittstelle von xterm.js.

import type { Terminal } from '@xterm/xterm';
import { findClaudePrompt, type PromptScreen } from './claudePrompt';

/**
 * Der Bildschirm des Programms: die letzten Zeilen des Puffers, unabhängig davon, wie weit die Ansicht gescrollt ist.
 * Claudes Fusszeile steht auch dann dort, wenn der Nutzer gerade im Verlauf liest.
 */
export function bottomScreen(term: Terminal): PromptScreen {
  return screenAt(term, term.buffer.active.baseY);
}

/**
 * Die Zeile mit dem `❯` im sichtbaren Ausschnitt und ihre Lage im Fenster, für den Platz des Knopfs. `promptRow` ist
 * `null`, wenn dort keine Eingabe steht (Rückfrage, Menü, nach oben gescrollt); alles `null` ohne Grösse.
 */
export function promptGeometry(term: Terminal): { top: number; rowHeight: number; promptRow: number | null } | null {
  const { element, rows } = term;
  if (!element || rows <= 0) return null;
  const { top, height } = element.getBoundingClientRect();
  if (height <= 0) return null;
  const prompt = findClaudePrompt(screenAt(term, term.buffer.active.viewportY));
  return { top, rowHeight: height / rows, promptRow: prompt?.promptRow ?? null };
}

function screenAt(term: Terminal, firstRow: number): PromptScreen {
  const buffer = term.buffer.active;
  return {
    rows: term.rows,
    cols: term.cols,
    cursorRow: buffer.baseY + buffer.cursorY - firstRow,
    cursorCol: buffer.cursorX,
    lineAt: (row) => {
      const line = buffer.getLine(firstRow + row);
      return line && { text: line.translateToString(true), isWrapped: line.isWrapped };
    },
    textBefore: (row, col) => buffer.getLine(firstRow + row)?.translateToString(false, 0, col) ?? '',
  };
}
