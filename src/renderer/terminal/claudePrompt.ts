// Claudes Eingabefeld und Fusszeile im Bild eines Terminals (Ticket 81), für den Sprach-Knopf: wo das `❯` steht, ob Claude
// gerade aufnimmt und wie viele Leerzeichen von THub noch in der Eingabe stehen. Reine Rechnung ohne DOM wie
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

/**
 * Der Pegelbalken: Während einer Aufnahme zeichnet Claude statt der Schreibmarke eines dieser Zeichen, je nach Lautstärke;
 * bei Stille ist das Feld leer. In der Programmdatei stehen sie als eine Folge, mit einem Leerzeichen am Anfang.
 */
const LEVEL = /[▁-█]/;
const LEVELS = /[▁-█]/g;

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
 * Schwächer als `findClaudePrompt` und deshalb nur für eine Aufnahme, die schon läuft, nie für ihren Beginn. `promptRow`
 * ist dann die oberste Zeile der Eingabe, die noch zu sehen ist.
 */
export function overflowedPrompt(screen: TerminalScreen): ClaudePrompt | null {
  let rule: number | null = null;
  for (let row = screen.rows - 1; row >= 0; row--) {
    const line = blanks(screen.lineAt(row)?.text ?? '');
    if (isFrame(line, screen.cols)) {
      if (rule !== null) return row + 1 < rule ? { promptRow: row + 1, bottomRule: rule } : null;
      rule = row;
    } else if (rule !== null && line !== '' && !line.startsWith(' '.repeat(INPUT_COL))) {
      return null;
    }
  }
  return rule !== null && rule > 0 ? { promptRow: 0, bottomRule: rule } : null;
}

/**
 * Was in Claudes Fusszeile zum Diktat steht: `recording` bei „listening…“, `warming` bei „keep holding…“, `processing` bei
 * „Transcribing…“ nach dem Loslassen, sonst `none`. Verlassen kann man sich nur darauf, dass etwas dasteht, nie darauf,
 * dass es fehlt: Im ersten Versuch mit dem echten Claude war in THub nichts davon zu sehen.
 */
export type FooterState = 'recording' | 'warming' | 'processing' | 'none';

/** Gesucht wird nur unter der Linie der Eingabe, nie in einer Antwort von Claude. */
export function dictationFooter(screen: TerminalScreen, prompt: ClaudePrompt | null): FooterState {
  if (!prompt) return 'none';
  let footer: FooterState = 'none';
  for (let row = prompt.bottomRule + 1; row < screen.rows; row++) {
    const line = blanks(screen.lineAt(row)?.text ?? '');
    if (/\blistening(?:…|\.\.\.)/.test(line)) return 'recording';
    if (/\bkeep holding(?:…|\.\.\.)/.test(line)) footer = 'warming';
    else if (footer === 'none' && /\bTranscribing(?:…|\.\.\.)/.test(line)) footer = 'processing';
  }
  return footer;
}

/** Wie viele Zeichen des Pegelbalkens in der Eingabe stehen; mehr als beim Klick heisst, dass Claude zuhört. */
export function countLevels(screen: TerminalScreen, prompt: ClaudePrompt): number {
  let count = 0;
  for (let row = prompt.promptRow; row < prompt.bottomRule; row++) {
    count += screen.lineAt(row)?.text.match(LEVELS)?.length ?? 0;
  }
  return count;
}

/** Wo der Pegelbalken in der Eingabe steht, also die Schreibmarke während einer Aufnahme; das unterste Zeichen gilt. */
export function findLevel(screen: PromptScreen, prompt: ClaudePrompt): { row: number; col: number } | null {
  for (let row = prompt.bottomRule - 1; row >= prompt.promptRow; row--) {
    if (!LEVEL.test(screen.lineAt(row)?.text ?? '')) continue;
    // Spalten statt Zeichen: Davor können breite Zeichen stehen.
    for (let col = screen.cols - 1; col >= INPUT_COL; col--) {
      if (LEVEL.test(screen.textBefore(row, col + 1).slice(screen.textBefore(row, col).length))) return { row, col };
    }
  }
  return null;
}

/** Der Zeiger auf einer Auswahl: `❯ 1. Yes`, `❯ [ ] Tests`. */
const CHOICE = /^\s{0,4}[❯›>]\s+(?:\d+[.)]|\[[ x✓✔]\]|[◯◉○●☐☑])\s/;
/** Eine andere Auswahl darunter oder darüber. */
const OPTION = /^\s+(?:\d+[.)]|\[[ x✓✔]\]|[◯◉○●☐☑])\s/;
/** Eine Auswahl ohne Nummer, etwa `❯ Default`. */
const POINTER = /^\s{0,4}[❯›]\s+\S/;
/**
 * Wie man in einer Auswahl etwas wählt, mit der Taste davor: „Enter to select · ↑/↓ to navigate“. „esc to cancel“ zählt
 * nicht, denn Esc bricht auch ein Diktat ab, ebenso wenig Kürzel wie „ctrl+o to toggle …“ in der Fusszeile.
 */
const CHOICE_HINT = /(?:\b(?:enter|space|arrows?|arrow keys)|[↑↓])\s+to\s+(?:select|confirm|navigate|toggle|choose)\b/i;
/** So viele Zeilen um den Zeiger herum gehören zur Auswahl. */
const CHOICE_REACH = 8;

/**
 * Eine Auswahlliste unten im Bild (Rückfrage, Menü): ihre Zeile mit dem Zeiger, sonst `null`.
 *
 * Nur daran erkennt THub, dass die Eingabe wirklich weg ist. Dass `findClaudePrompt` sie nicht mehr findet, genügt nicht:
 * Claude kann während einer Aufnahme das Zeichen am Anfang oder die Linien anders zeichnen. Eine Auswahl braucht einen
 * Zeiger und dazu entweder eine zweite nummerierte (oder ankreuzbare) Zeile oder den Hinweis, wie man wählt. Der Aufrufer
 * vergleicht mit dem Klick: Was da schon so aussah, ist der Text des Nutzers oder ein früherer Prompt.
 */
export function choiceList(screen: TerminalScreen): string | null {
  const lines: string[] = [];
  for (let row = screen.rows - 1; row >= 0 && lines.length < 2 * CHOICE_REACH; row--) {
    const line = blanks(screen.lineAt(row)?.text ?? '');
    if (line.trim() !== '') lines.push(line);
  }
  const at = lines.findIndex((line) => POINTER.test(line) || CHOICE.test(line));
  if (at < 0 || at > CHOICE_REACH) return null;
  const around = [...lines.slice(0, at), ...lines.slice(at + 1, at + 1 + CHOICE_REACH)];
  const options = CHOICE.test(lines[at]) && around.some((line) => OPTION.test(line));
  return options || around.some((line) => CHOICE_HINT.test(line)) ? lines[at].trim() : null;
}

/** Wo die Schreibmarke in der Eingabe steht und was links davon steht. */
export interface CaretMark {
  cols: number;
  /** Zeile ab der Zeile mit dem `❯`. */
  row: number;
  col: number;
  /** Alle sichtbaren Zeichen der Eingabe links der Schreibmarke, ohne Leerraum und Pegelbalken: der Text des Nutzers. */
  text: string;
  /** Leerzeichen direkt links der Schreibmarke, in ihrer Zeile. */
  blanks: number;
  /** Links dieser Leerzeichen steht in der Zeile noch ein Zeichen; sonst reichen sie bis an ihren Anfang. */
  bounded: boolean;
}

/** @param at wo die Schreibmarke steht; ohne Angabe beim Cursor des Terminals */
export function markCaret(
  screen: PromptScreen,
  prompt: ClaudePrompt,
  at: { row: number; col: number } = { row: screen.cursorRow, col: screen.cursorCol },
): CaretMark {
  const { cols } = screen;
  let text = '';
  for (let row = prompt.promptRow; row < at.row; row++) text += inputText(screen.textBefore(row, cols));
  const before = inputText(screen.textBefore(at.row, at.col));
  const visible = before.trimEnd();
  return {
    cols,
    row: at.row - prompt.promptRow,
    col: at.col,
    text: (text + before).replace(/[\s▁-█]/g, ''),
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
