// Was eine Eingabe aus dem Terminal bedeutet (Ticket 13), seit Ticket 81 auch für die Oberfläche: Ein vorgemerkter Klick auf
// den Sprach-Knopf verfällt mit einer Taste, nicht aber mit einer Antwort, die xterm.js von selbst schickt.

/**
 * Was eine Eingabe aus dem Terminal für den Status bedeutet:
 * - `escape`: die Taste Esc allein (Unterbrechung oder abgelehnte Rückfrage);
 * - `answer`: Enter oder eine Zifferntaste, also die eigentliche Antwort auf eine Rückfrage („1“, „2“, „3“);
 * - `report`: nur Antworten des Terminals, die xterm.js von selbst schickt (Fokus, Maus, Cursor-Position,
 *   Geräteattribute, OSC- und DCS-Antworten); keine Eingabe des Nutzers;
 * - `other`: alles andere: Pfeil- und andere Navigationstasten (Home, End, Bild auf/ab, Tab), Text, Einfügen.
 */
export type InputKind = 'escape' | 'answer' | 'report' | 'other';

/** Antworten des Terminals; sie kommen über denselben Weg wie Tasten, sind aber keine Eingabe des Nutzers. */
const TERMINAL_REPORTS = new RegExp(
  [
    '\\x1b\\[[IO]', // Fokus gewonnen/verloren (Modus 1004)
    '\\x1b\\[<\\d+;\\d+;\\d+[Mm]', // Maus, SGR-Format
    '\\x1b\\[M[\\s\\S]{3}', // Maus, X10-Format
    '\\x1b\\[\\??\\d+;\\d+(?:;\\d+)?R', // Cursor-Position (DSR 6)
    '\\x1b\\[\\d*n', // Gerätestatus (DSR 5)
    '\\x1b\\[[?>=][\\d;]*c', // Geräteattribute (DA1, DA2)
    '\\x1b\\[\\??[\\d;]+\\$y', // Modus-Abfrage (DECRQM)
    '\\x1b\\[\\?\\d*u', // Abfrage des Tastaturprotokolls
    '\\x1b\\[\\d+(?:;\\d+)*t', // Fenster-Angaben (XTWINOPS)
    '\\x1b\\][^\\x07\\x1b]*(?:\\x07|\\x1b\\\\)', // OSC-Antworten, z.B. Farben
    '\\x1bP[\\s\\S]*?\\x1b\\\\', // DCS-Antworten, z.B. XTVERSION, DECRQSS
  ].join('|'),
  'g',
);

export function classifyInput(data: string): InputKind {
  if (/^\x1b+$/.test(data)) return 'escape';
  if (/^(?:\r\n?|\n|[0-9])$/.test(data)) return 'answer';
  return data.replace(TERMINAL_REPORTS, '') === '' ? 'report' : 'other';
}
