// Antworten an Programme (Ticket 66, Vorprüfung in docs/spikes/fernsteuerung.md, „Anfragen an das Terminal“): Programme
// fragen das Terminal nach Merkmalen (DA1, DA2), Cursor (DSR, CPR), Modi (DECRQM), Einstellungen (DECRQSS) und Farben
// (OSC 4, 10, 11, 12). Antworten darf nur eine Stelle; eine doppelte Antwort landet als Text im Programm. Solange ein Tab
// einen Spiegel hat, antwortet der Spiegel, und jede Ansicht unterdrückt ihre Antworten mit den Handlern hier. Echte
// Eingaben (Tasten, Einfügen, Mausmeldungen, Fokus) laufen in xterm.js nicht über den Parser; die Handler treffen sie nie.
// Gilt für das Browser-Paket und für `@xterm/headless` gleich, ohne DOM.

import type { IDisposable, IParser } from '@xterm/xterm';
import { paletteColor, rgbString, type TerminalColors } from './terminalColors';

/** Was die Handler hier von einem Terminal brauchen: die Parser-Schnittstelle und das Schreiben. */
export interface ParsingTerminal {
  readonly parser: IParser;
  write(data: string): void;
}

/** Die Berichte von XTWINOPS (`CSI n t`), die ein Terminal beantworten könnte; die anderen Nummern ändern das Fenster. */
const WINDOW_REPORTS: ReadonlySet<number> = new Set([11, 13, 14, 15, 16, 18, 19, 20, 21]);

/** Eine Farbe aus einer Farbsequenz: eine Anfrage (`?`) oder ein gesetzter Wert. */
interface ColorPart {
  /** 4 (Palette) oder 10, 11, 12 (Vorder-, Hintergrund, Cursor). */
  id: number;
  /** Nummer in der Palette bei OSC 4. */
  index?: number;
  value: string;
}

/**
 * Teilt den Inhalt einer Farbsequenz in Anfragen und gesetzte Farben. OSC 4 hat Paare „Nummer;Farbe“; OSC 10, 11 und 12
 * haben Werte für die Farbe ihrer Nummer und die folgenden (OSC 10;a;b setzt 10 und 11).
 */
export function splitColorSequence(id: number, data: string): { queries: ColorPart[]; sets: ColorPart[] } {
  const parts = data.split(';');
  const queries: ColorPart[] = [];
  const sets: ColorPart[] = [];
  if (id === 4) {
    for (let i = 0; i + 1 < parts.length; i += 2) {
      (parts[i + 1] === '?' ? queries : sets).push({ id: 4, index: Number(parts[i]), value: parts[i + 1] });
    }
  } else {
    parts.forEach((value, i) => (value === '?' ? queries : sets).push({ id: id + i, value }));
  }
  return { queries, sets };
}

/** Die gesetzten Farben einer gemischten Sequenz als eigene Sequenzen, ohne die Anfragen. */
function setsOnly(sets: ColorPart[]): string {
  return sets.map((s) => (s.id === 4 ? `\x1b]4;${s.index};${s.value}\x1b\\` : `\x1b]${s.id};${s.value}\x1b\\`)).join('');
}

/**
 * Nimmt Anfragen in OSC 4, 10, 11 und 12, solange `active()` gilt: `onQuery` für jede Anfrage. Ohne Anfrage oder ohne
 * `active()` übernimmt xterm.js die Sequenz wie gewohnt. Mit Anfrage schluckt der Handler sie und schreibt die gesetzten
 * Farben derselben Sequenz noch einmal ohne die Anfragen; sie gelten damit kurz nach dem, was im selben Stück folgt.
 */
function handleColorQueries(term: ParsingTerminal, active: () => boolean, onQuery: (query: ColorPart) => void): IDisposable[] {
  return [4, 10, 11, 12].map((id) =>
    term.parser.registerOscHandler(id, (data) => {
      if (!active()) return false;
      const { queries, sets } = splitColorSequence(id, data);
      if (queries.length === 0) return false;
      queries.forEach(onQuery);
      if (sets.length > 0) term.write(setsOnly(sets));
      return true;
    }),
  );
}

/**
 * Unterdrückt die Antworten einer Ansicht auf Anfragen von Programmen, solange `suppress()` gilt (Tabelle der Anfragen in
 * docs/spikes/fernsteuerung.md). Gilt es nicht, antwortet xterm.js wie gewohnt. Liefert, wie man die Handler wieder
 * entfernt.
 */
export function suppressAnswers(term: ParsingTerminal, suppress: () => boolean): IDisposable {
  const p = term.parser;
  const swallow = (): boolean => suppress();
  const handlers: IDisposable[] = [
    p.registerCsiHandler({ final: 'c' }, swallow), // DA1
    p.registerCsiHandler({ prefix: '>', final: 'c' }, swallow), // DA2
    p.registerCsiHandler({ prefix: '=', final: 'c' }, swallow), // DA3, vorsorglich
    p.registerCsiHandler({ final: 'n' }, swallow), // DSR, CPR
    p.registerCsiHandler({ prefix: '?', final: 'n' }, swallow), // DECXCPR und weitere
    p.registerCsiHandler({ intermediates: '$', final: 'p' }, swallow), // DECRQM (ANSI)
    p.registerCsiHandler({ prefix: '?', intermediates: '$', final: 'p' }, swallow), // DECRQM (DEC)
    // XTWINOPS: nur die Berichte; die übrigen Nummern ändern das Fenster und gehen weiter.
    p.registerCsiHandler({ final: 't' }, (params) => suppress() && WINDOW_REPORTS.has(Number(params[0] ?? 0))),
    p.registerDcsHandler({ intermediates: '$', final: 'q' }, swallow), // DECRQSS
    ...handleColorQueries(term, suppress, () => undefined),
  ];
  return { dispose: () => handlers.forEach((h) => h.dispose()) };
}

/**
 * Der Spiegel beantwortet Farbanfragen (OSC 4, 10, 11, 12 mit `?`) selbst, im Format des Browser-Pakets und mit den
 * Farben des geltenden Designs (`colors()`); `@xterm/headless` kennt kein Farbschema. DA1 und die übrigen Anfragen
 * beantwortet `@xterm/headless` selbst.
 */
export function answerColors(
  term: ParsingTerminal,
  colors: () => TerminalColors,
  send: (data: string) => void,
  active: () => boolean = () => true,
): IDisposable {
  const report = (id: string, hex: string): void => send(`\x1b]${id};${rgbString(hex)}\x1b\\`);
  const handlers = handleColorQueries(term, active, (query) => {
    const current = colors();
    if (query.id === 4) {
      const index = query.index ?? -1;
      if (Number.isInteger(index) && index >= 0 && index < 256) report(`4;${index}`, paletteColor(current, index));
      return;
    }
    const special: Record<number, string> = { 10: current.foreground, 11: current.background, 12: current.cursor };
    if (special[query.id]) report(String(query.id), special[query.id]);
  });
  return { dispose: () => handlers.forEach((h) => h.dispose()) };
}
