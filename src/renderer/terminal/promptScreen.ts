// Was der Sprach-Knopf aus einem Terminal liest (Ticket 81), alles über die öffentliche Schnittstelle von xterm.js.

import type { Terminal } from '@xterm/xterm';
import { cursorInPrompt, findClaudePrompt, type PromptScreen } from './claudePrompt';

/**
 * Der Bildschirm des Programms: die letzten Zeilen des Puffers, unabhängig davon, wie weit die Ansicht gescrollt ist.
 * Claudes Eingabe steht auch dann dort, wenn der Nutzer gerade im Verlauf liest.
 */
export function bottomScreen(term: Terminal): PromptScreen {
  return screenAt(term, term.buffer.active.baseY);
}

/**
 * Die Zeile mit dem `❯` im sichtbaren Ausschnitt und ihre Lage im Fenster, für den Platz des Knopfs. `promptRow` ist
 * `null`, wenn dort keine Eingabe steht (Rückfrage, Menü, nach oben gescrollt). Dazu, ob der Cursor in der Eingabe steht,
 * unabhängig davon, wie weit die Ansicht gescrollt ist; `null`, wenn es keine gibt. Alles `null` ohne Grösse.
 */
export function promptGeometry(
  term: Terminal,
): { top: number; rowHeight: number; promptRow: number | null; cursor: boolean | null } | null {
  const { element, rows } = term;
  if (!element || rows <= 0) return null;
  const { top, height } = element.getBoundingClientRect();
  if (height <= 0) return null;
  const { viewportY, baseY } = term.buffer.active;
  const prompt = findClaudePrompt(screenAt(term, viewportY));
  const screen = bottomScreen(term);
  const last = viewportY === baseY ? prompt : findClaudePrompt(screen);
  const cursor = last && cursorInPrompt(screen, last);
  return { top, rowHeight: height / rows, promptRow: prompt?.promptRow ?? null, cursor };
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
      // Nur die Spalten im Bild: Wird das Terminal schmaler, behält xterm.js rechts davon die alten Zellen, etwa den Rest
      // einer Linie.
      return line && { text: line.translateToString(true, 0, term.cols).trimEnd(), isWrapped: line.isWrapped };
    },
    textBefore: (row, col) => buffer.getLine(firstRow + row)?.translateToString(false, 0, col) ?? '',
    dimBetween: (row, from, to) => {
      const line = buffer.getLine(firstRow + row);
      for (let i = from; line && i < to; i++) {
        const cell = line.getCell(i);
        if (cell?.isDim() && cell.getChars().trim() !== '') return true;
      }
      return false;
    },
  };
}
