// Wo die Eingabe eines Terminals im Fenster steht (Ticket 32), für die Ansicht eines eigenen Tabs und seit Ticket 69 auch
// für die eines entfernten: Die Hinweise weichen der Eingabe im gerade gezeigten Terminal aus, egal, von welchem Rechner.

import type { Terminal } from '@xterm/xterm';
import { findInput } from './inputArea';
import type { TerminalInputGeometry } from './TerminalView';

/**
 * Cursorzeile im sichtbaren Ausschnitt (Cursor im Puffer abzüglich der Scroll-Position), Anfang der Eingabe und die
 * geschützten Zeilen darunter (`findInput`, Ticket 35), Lage der obersten Zeile und Zeilenhöhe. Alles über die öffentliche
 * Schnittstelle von xterm.js; die Zeilenhöhe ist die Höhe des Terminal-Elements geteilt durch die Zahl der Zeilen. Null,
 * solange das Terminal keine Grösse hat.
 */
export function terminalInputGeometry(term: Terminal): TerminalInputGeometry | null {
  const element = term.element;
  const { rows, cols } = term;
  if (!element || rows <= 0) return null;
  const { top, height } = element.getBoundingClientRect();
  if (height <= 0) return null;
  const buffer = term.buffer.active;
  const input = findInput({
    cursorRow: buffer.baseY + buffer.cursorY - buffer.viewportY,
    rows,
    cols,
    lineAt: (row) => {
      const line = buffer.getLine(buffer.viewportY + row);
      return line && { text: line.translateToString(true), isWrapped: line.isWrapped };
    },
  });
  return { top, rowHeight: height / rows, input };
}
