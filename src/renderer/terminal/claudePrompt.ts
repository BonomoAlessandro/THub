// Claudes Eingabefeld im Bild eines Terminals (Ticket 81), für den Sprach-Knopf: wo das `❯` steht, ob Claude gerade
// aufnimmt und wie viele Leerzeichen von THub noch in der Eingabe stehen. Reine Rechnung ohne DOM wie
// `findInput` (inputArea.ts), dessen Linie aus Rahmenzeichen sie benutzt.

import { isRuleLine, type TerminalScreen } from './inputArea';

/** Der sichtbare Ausschnitt, dazu die Spalte des Cursors und der Text links davon. */
export interface PromptScreen extends TerminalScreen {
  cursorCol: number;
  /**
   * Der Text der Spalten 0 bis `col` (ohne `col`), mit Leerzeichen aufgefüllt. Breite Zeichen belegen zwei Spalten, ein
   * Text lässt sich deshalb nicht nach Spalten zerschneiden.
   */
  textBefore(row: number, col: number): string;
  /** Ob in den Spalten `from` bis `to` (ohne `to`) ein abgedunkeltes Zeichen steht. */
  dimBetween(row: number, from: number, to: number): boolean;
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

/** Der Zeiger einer Auswahl, am Anfang einer Zeile oder eingerückt. */
const POINTER = /^\s*[❯›>]\s/;

/**
 * Claudes Eingabefeld: eine Zeile mit `❯` direkt unter einer Linie, darunter eingerückte Folgezeilen und wieder eine
 * Linie. Das unterste im Bild gilt. `null` ohne ein solches Feld: in Rückfragen und Menüs, in einer Shell, beim Start.
 *
 * Auch während einer Aufnahme sieht sie so aus; nur an der Schreibmarke steht dann der Pegelbalken (Bild vom echten
 * Claude, 2026-12-18).
 *
 * Anders als `findInput` hängt es nicht am Cursor: Claude setzt ihn beim Zeichnen kurz an andere Stellen. Und es ist
 * strenger: Ein Cursor allein macht noch keine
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
 * Claudes Eingabe, wenn ihr Anfang nicht im Bild ist, für eine laufende Aufnahme. Ein langes Diktat wächst, am ehesten im
 * schmalen Claude-Fenster des Aufgaben-Tabs:
 *
 * - Scrollt die Eingabe in ihrem Rahmen, stehen zwischen den beiden Linien nur eingerückte oder leere Zeilen.
 * - Wächst sie über die Höhe des Terminals hinaus, stehen sie über der untersten Linie bis zum Bildrand. So sieht auch
 *   eine Rückfrage unter einer langen Antwort aus; das gilt deshalb nur, wenn die Eingabe schon vorher hoch war (`tall`).
 *
 * Eine Auswahl hat einen Zeiger und ist es in keinem Fall.
 */
export function overflowedPrompt(screen: TerminalScreen, tall: boolean): ClaudePrompt | null {
  let bottomRule: number | null = null;
  for (let row = screen.rows - 1; row >= 0; row--) {
    const line = blanks(screen.lineAt(row)?.text ?? '');
    if (bottomRule === null) {
      if (isFrame(line, screen.cols)) bottomRule = row;
      else if (POINTER.test(line)) return null;
    } else if (isFrame(line, screen.cols)) {
      return row + 1 < bottomRule ? { promptRow: row + 1, bottomRule } : null;
    } else if (row > 0 && POINTER.test(line)) {
      return null;
    } else if (line !== '' && !line.startsWith(' '.repeat(INPUT_COL)) && !(row === 0 && PROMPT_START.test(line))) {
      return null;
    }
  }
  return bottomRule && tall ? { promptRow: 0, bottomRule } : null;
}

/**
 * Was Claude zum Diktat anzeigt: `recording` bei „listening…“, `warming` bei „keep holding…“, `processing` bei
 * „Transcribing…“ nach dem Loslassen, sonst `none`.
 */
export type DictationShown = 'recording' | 'warming' | 'processing' | 'none';

const SHOWN: [RegExp, DictationShown][] = [
  [/listening(?:…|\.\.\.)/, 'recording'],
  [/keep holding(?:…|\.\.\.)/, 'warming'],
  [/Transcribing(?:…|\.\.\.)/, 'processing'],
];

/** So viele Spalten darf die Anzeige vor dem rechten Rand enden. */
const EDGE_SLACK = 4;
/** So viel Abstand trennt sie von etwas anderem, das links in derselben Zeile steht. */
const APART = /\s{3,}/;

/**
 * Was Claude zum Diktat anzeigt. Beim echten Claude steht es rechtsbündig in der Zeile über der oberen Linie (Bild vom
 * 2026-12-18). Es zählt dort nur am rechten Rand und für sich allein oder mit deutlichem Abstand, denn in derselben Zeile
 * kann auch eine Antwort von Claude enden. Andere Versionen zeigen es in der ersten Zeile unter der Eingabe. Weiter unten zählt nichts mehr, dort kann eine Liste
 * laufender Agenten stehen. `null`, wenn die Zeile darüber nicht im Bild ist.
 */
export function dictationShown(screen: TerminalScreen, prompt: ClaudePrompt): DictationShown | null {
  const hidden = prompt.promptRow < 2;
  const above = hidden ? '' : blanks(screen.lineAt(prompt.promptRow - 2)?.text ?? '').trimEnd();
  let below = '';
  for (let row = prompt.bottomRule + 1; row < screen.rows && below === ''; row++) {
    below = blanks(screen.lineAt(row)?.text ?? '').trim();
  }
  const atEdge = above.length >= screen.cols - EDGE_SLACK ? (above.split(APART).at(-1) ?? '') : '';
  for (const [pattern, shown] of SHOWN) {
    if (pattern.test(below) || (pattern.test(atEdge) && atEdge.replace(pattern, '') === '')) return shown;
  }
  return hidden ? null : 'none';
}

/**
 * Ob links der Schreibmarke noch vorläufiger Text steht (Ticket 83): Laut Dokumentation zeigt Claude Gesprochenes
 * abgedunkelt, bis es endgültig ist. Rechts der Schreibmarke steht abgedunkelt auch sein Vorschlag, und das `❯` davor
 * kann abgedunkelt sein, solange Claude noch arbeitet: Beides zählt nicht.
 */
export function provisionalText(screen: PromptScreen, prompt: ClaudePrompt): boolean {
  for (let row = prompt.promptRow; row <= screen.cursorRow && row < prompt.bottomRule; row++) {
    if (screen.dimBetween(row, INPUT_COL, row < screen.cursorRow ? screen.cols : screen.cursorCol)) return true;
  }
  return false;
}

/** Der Text der Eingabe ohne Leerraum: links der Schreibmarke und im Ganzen. */
export interface InputText {
  left: string;
  all: string;
}

/** Der Pegelbalken, der während einer Aufnahme an der Schreibmarke steht. */
const LEVEL_BAR = /[▁-█]/g;

/**
 * Der Text der Eingabe, um zu vergleichen, ob gesprochener dazukam. Der Pegelbalken zählt nicht, und Abgedunkeltes rechts
 * der Schreibmarke auch nicht: Das ist Claudes Vorschlag, und der Nutzer kann genau ihn sprechen.
 */
export function inputTextAt(screen: PromptScreen, prompt: ClaudePrompt): InputText {
  const bare = (text: string): string => text.replace(/\s/g, '').replace(LEVEL_BAR, '');
  const left = bare(markCaret(screen, prompt).text);
  if (screen.dimBetween(screen.cursorRow, screen.cursorCol, screen.cols)) return { left, all: left };
  let all = '';
  for (let row = prompt.promptRow; row < prompt.bottomRule; row++) all += inputText(screen.lineAt(row)?.text ?? '');
  return { left, all: bare(all) };
}

/**
 * Ob links der Schreibmarke seit `before` Text dazugekommen ist. Beides muss sich geändert haben: Beim Zeichnen steht der
 * Cursor manchmal kurz neben dem Text.
 */
export function textAdded(before: InputText, now: InputText): boolean {
  return now.left !== '' && now.left !== before.left && now.all !== before.all;
}

/** Alles, was in der Eingabe steht, Zeile für Zeile; nur um zu sehen, ob sie sich noch ändert. */
export function inputLines(screen: TerminalScreen, prompt: ClaudePrompt): string {
  const lines: string[] = [];
  for (let row = prompt.promptRow; row < prompt.bottomRule; row++) lines.push(screen.lineAt(row)?.text ?? '');
  return lines.join('\n');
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

/** Claude setzt den Cursor des Terminals an die Schreibmarke (Ticket 32). */
export function markCaret(screen: PromptScreen, prompt: ClaudePrompt): CaretMark {
  const { cols, cursorRow, cursorCol } = screen;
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

/** Davor steht derselbe Text in derselben Breite: Dazwischen kamen höchstens Leerzeichen dazu oder weg. */
export function sameText(a: CaretMark, b: CaretMark): boolean {
  return a.cols === b.cols && a.text === b.text;
}

/**
 * So viele Spalten vor dem rechten Rand kann Claude umbrechen; wie breit genau, ist nicht bekannt. Um so viele ist
 * `addedBlanks` je Umbruch höchstens zu gross.
 */
const WRAP_SLACK = 6;
/** So viele nimmt Claude beim Anlaufen nie als Text, auch wenn die Zahl nur geschätzt ist. */
const SURE_BLANKS = 12;

/**
 * Ob seit `before` genau `sent` Leerzeichen dazukamen: Dann hat Claude alle als Text genommen. Über einen Umbruch ist
 * die Zahl nur geschätzt, deshalb zählt sie dort erst ab `SURE_BLANKS`.
 */
export function allArrived(before: CaretMark, now: CaretMark, sent: number): boolean {
  if (!sameText(before, now)) return false;
  if (now.row === before.row) return now.col - before.col === sent && now.blanks >= sent;
  // Das Wort links der Schreibmarke ist in eine andere Zeile gerückt; die Leerzeichen hängen an ihm.
  if (now.bounded && before.bounded) return now.blanks - before.blanks === sent;
  const over = addedBlanks(before, now) - sent;
  return now.row > before.row && sent >= SURE_BLANKS && over >= 0 && over <= WRAP_SLACK * (now.row - before.row);
}

/**
 * Wie viele Leerzeichen seit `before` direkt links der Schreibmarke dazukamen, nur in ihrer Zeile. Im Zweifel 0: Lieber
 * bleibt ein Leerzeichen stehen, als dass ein Zeichen des Nutzers verschwindet.
 */
export function ownBlanks(before: CaretMark, now: CaretMark): number {
  if (!sameText(before, now)) return 0;
  if (now.row === before.row) {
    const own = now.col - before.col;
    return own > 0 && own <= now.blanks ? own : 0;
  }
  if (now.bounded && before.bounded) return Math.max(0, now.blanks - before.blanks);
  return now.row > before.row && !now.bounded ? now.blanks : 0;
}

/** Wie viele Leerzeichen seit `before` etwa dazukamen, über alle Zeilen; nie eine Zahl zum Löschen. */
export function addedBlanks(before: CaretMark, now: CaretMark): number {
  if (!sameText(before, now)) return 0;
  const along = (now.row - before.row) * (now.cols - INPUT_COL) + now.col - before.col;
  const atWord = now.bounded && before.bounded ? now.blanks - before.blanks : 0;
  return Math.max(0, along, atWord);
}

/** Die Schreibmarke steht wieder genau dort, wo sie vorher stand, vor demselben Text. */
export function sameCaret(a: CaretMark, b: CaretMark): boolean {
  return sameText(a, b) && a.row === b.row && a.col === b.col;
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
