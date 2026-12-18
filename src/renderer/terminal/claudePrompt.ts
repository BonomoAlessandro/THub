// Claudes Eingabefeld und Fusszeile im Bild eines Terminals (Ticket 81), für den Sprach-Knopf: wo das `❯` steht, ob Claude
// gerade aufnimmt und wie viele Leerzeichen von THub noch in der Eingabe stehen. Reine Rechnung ohne DOM wie
// `findInput` (inputArea.ts), dessen Linie aus Rahmenzeichen sie benutzt.

import type { DictationFooter } from '../../shared/types';
import { isRuleLine, type TerminalScreen } from './inputArea';

/** Der sichtbare Ausschnitt, dazu die Spalte des Cursors und der Text links davon. */
export interface PromptScreen extends TerminalScreen {
  cursorCol: number;
  /**
   * Der Text der Spalten 0 bis `col` (ohne `col`), mit Leerzeichen aufgefüllt. Breite Zeichen belegen zwei Spalten, ein
   * Text lässt sich deshalb nicht nach Spalten zerschneiden.
   */
  textBefore(row: number, col: number): string;
}

/** Claudes Eingabefeld im Bild. */
export interface ClaudePrompt {
  /** Die erste Zeile der Eingabe, mit dem `❯` davor. */
  promptRow: number;
  /** Die Linie darunter; nach ihr beginnt die Fusszeile. */
  bottomRule: number;
}

/**
 * Die Zeichen, mit denen Claudes Eingabe in der ersten Spalte beginnt: `❯`, früher `>`, und `!` für einen Befehl der
 * Shell. Folgezeilen sind eingerückt.
 */
const PROMPT_START = /^[❯>!](?:\s|$)/;

/** Text der Eingabe beginnt nach dem Zeichen und einem Leerzeichen, auch in den Folgezeilen. */
const INPUT_COL = 2;

/** Rahmenzeichen („Box Drawing“) am Anfang einer Zeile. */
const STARTS_WITH_RULE = /^[─-╿]/;

/**
 * Claudes Eingabefeld: eine Zeile mit `❯` direkt unter einer Linie, darunter eingerückte Folgezeilen und wieder eine
 * Linie. Das unterste im Bild gilt. `null` ohne ein solches Feld: in Rückfragen und Menüs, in einer Shell, beim Start.
 *
 * Anders als `findInput` hängt es nicht am Cursor: Claude setzt ihn beim Zeichnen kurz an andere Stellen, und ob er
 * während einer Aufnahme in der Eingabe steht, ist nicht belegt. Und es ist strenger: Ein Cursor allein macht noch keine
 * Eingabe, denn auch eine Auswahlliste hat einen.
 */
export function findClaudePrompt(screen: TerminalScreen): ClaudePrompt | null {
  const text = (row: number): string => blanks(screen.lineAt(row)?.text ?? '');
  let bottomRule = -1;
  for (let row = screen.rows - 1; row > 0; row--) {
    const line = text(row);
    if (isFrame(line, screen.cols)) {
      bottomRule = row;
    } else if (bottomRule > row && PROMPT_START.test(line) && isFrame(text(row - 1), screen.cols)) {
      return { promptRow: row, bottomRule };
    } else if (line !== '' && !line.startsWith(' ')) {
      // Text in der ersten Spalte gehört nicht zur Eingabe: Die Linie darunter war nicht ihre.
      bottomRule = -1;
    }
  }
  return null;
}

/**
 * Steht der Cursor in der Eingabe? Nur dann hat sie den Fokus, und getippte Zeichen landen dort. Claude setzt den
 * Cursor des Terminals an die Schreibmarke (Ticket 32), in einem offenen Menü an dessen Auswahl.
 */
export function cursorInPrompt(screen: PromptScreen, prompt: ClaudePrompt): boolean {
  return (
    screen.cursorRow >= prompt.promptRow && screen.cursorRow < prompt.bottomRule && screen.cursorCol >= INPUT_COL
  );
}

/**
 * Die Linie unter Claudes Eingabe, wenn deren Anfang nicht im Bild ist: Ein langes Diktat wächst über die Höhe des
 * Terminals hinaus, am ehesten im schmalen Claude-Fenster des Aufgaben-Tabs. Es ist die unterste Linie im Bild, und
 * darüber stehen bis zum Bildrand oder bis zur nächsten Linie nur eingerückte oder leere Zeilen. Steht dort etwas in der
 * ersten Spalte, gehört die Linie zu einer Antwort oder einer Rückfrage: `null`.
 *
 * Schwächer als `findClaudePrompt` und deshalb nur für eine Aufnahme, die schon läuft, nie für ihren Beginn.
 */
export function overflowRule(screen: TerminalScreen): number | null {
  let rule: number | null = null;
  for (let row = screen.rows - 1; row >= 0; row--) {
    const line = blanks(screen.lineAt(row)?.text ?? '');
    if (isFrame(line, screen.cols)) {
      if (rule !== null) return rule;
      rule = row;
    } else if (rule !== null && line !== '' && !line.startsWith(' '.repeat(INPUT_COL))) {
      return null;
    }
  }
  return rule;
}

/**
 * Was in Claudes Fusszeile zum Diktat steht. Gesucht wird nur unter der Linie der Eingabe, nie in einer Antwort von Claude.
 * @param rule diese Linie (`ClaudePrompt.bottomRule`, während einer Aufnahme auch `overflowRule`)
 */
export function dictationFooter(screen: TerminalScreen, rule: number | null): DictationFooter {
  if (rule === null) return 'gone';
  let footer: DictationFooter = 'gone';
  for (let row = rule + 1; row < screen.rows; row++) {
    const line = blanks(screen.lineAt(row)?.text ?? '');
    if (/\blistening(?:…|\.\.\.)/.test(line)) return 'recording';
    if (/\bkeep holding(?:…|\.\.\.)/.test(line)) footer = 'warming';
  }
  return footer;
}

/** Wo die Schreibmarke in der Eingabe steht und was links davon steht. */
export interface CaretMark {
  cols: number;
  /** Zeile ab der Zeile mit dem `❯`. */
  row: number;
  col: number;
  /** Alle sichtbaren Zeichen der Eingabe links der Schreibmarke, ohne Leerraum: der Text des Nutzers. */
  text: string;
  /** Leerzeichen direkt links der Schreibmarke, in ihrer Zeile. */
  blanks: number;
  /** Links dieser Leerzeichen steht in der Zeile noch ein Zeichen; sonst reichen sie bis an ihren Anfang. */
  bounded: boolean;
}

export function markCaret(screen: PromptScreen, prompt: ClaudePrompt): CaretMark {
  const { cursorRow, cursorCol, cols } = screen;
  let text = '';
  for (let row = prompt.promptRow; row < cursorRow; row++) text += inputText(screen.textBefore(row, cols));
  const before = inputText(screen.textBefore(cursorRow, cursorCol));
  const visible = before.trimEnd();
  return {
    cols,
    row: cursorRow - prompt.promptRow,
    col: cursorCol,
    text: (text + before).replace(/\s/g, ''),
    blanks: before.length - visible.length,
    bounded: visible !== '',
  };
}

/**
 * Wie viele der Leerzeichen direkt links der Schreibmarke sicher von THub sind, also seit `before` dazukamen. Gezählt
 * wird nur, was in der Zeile der Schreibmarke zu sehen ist; bei einem Umbruch braucht es mehrere Schritte, nach jedem
 * wird neu gemessen. Im Zweifel 0: Lieber bleibt ein Leerzeichen stehen, als dass ein Zeichen des Nutzers verschwindet.
 * @param left wie viele Leerzeichen von THub noch in der Eingabe stehen können
 */
export function ownBlanks(before: CaretMark, now: CaretMark, left: number): number {
  // Andere Breite: Die Eingabe ist neu umbrochen. Anderer Text: Der Nutzer oder Claude hat sie geändert.
  if (now.cols !== before.cols || now.text !== before.text) return 0;
  let own: number;
  if (now.row === before.row) {
    own = now.col - before.col;
    if (own > now.blanks) own = 0;
  } else if (now.row > before.row && !now.bounded) {
    // Die Leerzeichen sind in eine neue Zeile umbrochen, und bis an ihren Anfang steht nichts anderes. Steht die
    // Schreibmarke genau am Anfang, ist das Zeichen davor das letzte der Zeile darüber, ebenfalls eines von THub.
    own = now.col > INPUT_COL ? now.blanks : 1;
  } else {
    // Das Wort links der Schreibmarke ist in eine andere Zeile gerückt; die Leerzeichen hängen an ihm.
    own = now.bounded && before.bounded ? now.blanks - before.blanks : 0;
  }
  return Math.max(0, Math.min(own, left));
}

/**
 * Wie viele Leerzeichen seit `before` insgesamt in der Eingabe dazukamen, über alle Zeilen. Nur eine Schätzung, denn wie
 * breit Claude umbricht, ist nicht genau bekannt: ein Beleg, dass Claude sie als Text nimmt, nie eine Zahl zum Löschen.
 */
export function addedBlanks(before: CaretMark, now: CaretMark): number {
  if (now.cols !== before.cols || now.text !== before.text) return 0;
  const along = (now.row - before.row) * (now.cols - INPUT_COL) + now.col - before.col;
  const atWord = now.bounded && before.bounded ? now.blanks - before.blanks : 0;
  return Math.max(0, along, atWord);
}

/** Die Schreibmarke steht wieder genau dort, wo sie vorher stand, vor demselben Text. */
export function sameCaret(a: CaretMark, b: CaretMark): boolean {
  return a.cols === b.cols && a.row === b.row && a.col === b.col && a.text === b.text;
}

/** Der Teil einer Zeile der Eingabe nach dem `❯` bzw. der Einrückung. */
function inputText(line: string): string {
  return blanks(line).slice(INPUT_COL);
}

/** Claude schreibt manche Leerzeichen als geschützte (U+00A0). */
function blanks(text: string): string {
  return text.replace(/\u00a0/g, ' ');
}

/**
 * Eine Linie von Claudes Eingabefeld. Trägt sie eine Beschriftung (etwa den Namen der Session), zählt sie auch, solange
 * Rahmenzeichen mindestens die halbe Breite einnehmen.
 */
function isFrame(text: string, cols: number): boolean {
  if (isRuleLine(text, cols)) return true;
  return STARTS_WITH_RULE.test(text) && (text.match(/[─-╿]/g)?.length ?? 0) >= cols / 2;
}
