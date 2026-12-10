// Fälle für Bild und Spiegel (Ticket 66), gemeinsam für die Tests des Serialisierers und die mit zwei Rechnern: je
// Eigenschaft der Tabelle der Vorprüfung (docs/spikes/fernsteuerung.md) ein Fall und die Aufnahmen aus
// spikes/fernsteuerung/samples.

import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

export const ESC = '\x1b';
export const ST = `${ESC}\\`;
/** Grösse der Terminals in den Fällen. */
export const CASE_COLS = 40;
export const CASE_ROWS = 10;
/** Je Eigenschaft der Tabelle der Vorprüfung ein Fall: Zustand setzen, Bild, ein Rest, der den Zustand sichtbar macht. */
export const PROPERTIES: [string, string, string][] = [
  ['Zellen, Farben, Attribute', `${ESC}[1;31mrot fett${ESC}[0m ${ESC}[3;4;38;5;208mkursiv${ESC}[0m ${ESC}[48;2;10;20;30;7mRGB invers${ESC}[0m`, ' weiter'],
  ['weitere Attribute', `${ESC}[2mgedämpft${ESC}[0m ${ESC}[5mblinkt${ESC}[0m ${ESC}[8munsichtbar${ESC}[0m ${ESC}[9mdurch${ESC}[0m ${ESC}[53mOverline${ESC}[0m`, '!'],
  ['16 und 256 Farben', `${ESC}[33mgelb ${ESC}[93mhell ${ESC}[38;5;3mpalette ${ESC}[48;5;100mhinten${ESC}[0m`, '.'],
  ['breite Zeichen und Emoji', 'ä日本語 🎉 ✅ 👍🏽 é', ' weiter'],
  ['aktuelle Farbe (SGR offen)', `${ESC}[32mgrün`, ' noch grün'],
  ['Scrollback', Array.from({ length: 40 }, (_, i) => `Zeile ${i}`).join('\r\n'), '\r\nneu'],
  ['mehr als 1000 Zeilen Scrollback', Array.from({ length: 1300 }, (_, i) => `${ESC}[3${i % 8}mZeile ${i}${ESC}[0m`).join('\r\n'), '\r\nneu'],
  ['umbrochene Zeile', 'x'.repeat(CASE_COLS + 10), ' weiter'],
  ['Hintergrund bis zum Zeilenende', `${ESC}[44m${ESC}[K blau${ESC}[0m\r\nnormal`, '\r\nX'],
  ['Vollbild-Puffer aktiv', `normal\r\n${ESC}[?1049h${ESC}[HVollbild${ESC}[5;5Hmitte`, 'X'],
  ['Rückkehr aus Vollbild (Cursor von ?1049)', `a\r\nbc${ESC}[?1049h${ESC}[HVollbild`, `${ESC}[?1049lX`],
  ['Farbe nach dem Ende eines Vollbildprogramms', `a\r\n${ESC}[?1049h${ESC}[H${ESC}[35mVoll`, `${ESC}[?1049lnach`],
  ['gespeicherte Farbe beim Wechsel ins Vollbild', `${ESC}[36ma\r\n${ESC}[?1049h${ESC}[H${ESC}[0mVoll${ESC}[31m`, `${ESC}[?1049lnach`],
  ['Vollbild-Puffer, Grundfarbe vor offener Farbe', `a\r\n${ESC}[?1049h${ESC}[Hplain${ESC}[35m`, 'x'],
  ['versteckter Cursor ?25l', `${ESC}[?25ltext`, 'mehr'],
  ['Cursorform DECSCUSR', `${ESC}[5 qtext`, 'mehr'],
  ['Cursorform DECSCUSR ohne Blinken', `${ESC}[4 qtext`, 'mehr'],
  ['Cursor blinkt nicht ?12l', `${ESC}[?12ltext`, 'mehr'],
  ['Scrollbereich DECSTBM', `${Array.from({ length: CASE_ROWS }, (_, i) => `L${i}`).join('\r\n')}${ESC}[3;8r${ESC}[8;1H`, '\n\n\nX'],
  ['gespeicherter Cursor ESC 7', `${ESC}[3;7H${ESC}[33m${ESC}7${ESC}[0m${ESC}[1;1Htext`, `${ESC}8gelb?`],
  ['gespeicherter Cursor CSI s', `${ESC}[4;9H${ESC}[s${ESC}[1;1Htext`, `${ESC}[uX`],
  ['offener OSC-8-Link', `vor ${ESC}]8;;https://example.com/a${ST}Link`, `text${ESC}]8;;${ST} nach`],
  ['offener OSC-8-Link mit echtem Unterstreichen', `${ESC}[4mvor ${ESC}]8;id=k;https://example.com/u${ST}Link`, `text${ESC}]8;;${ST} nach`],
  ['OSC-8-Links in Zellen', `vor ${ESC}]8;;https://example.com/b${ST}Link${ESC}]8;;${ST} nach ${ESC}]8;id=z;https://example.com/c${ST}zwei${ESC}]8;;${ST}`, ' weiter'],
  ['OSC-8-Link über einen Umbruch', `${'.'.repeat(CASE_COLS - 3)}${ESC}]8;;https://example.com/lang${ST}langer Link${ESC}]8;;${ST}`, ' weiter'],
  ['Unterstreichung Art und Farbe', `${ESC}[4:3m${ESC}[58:2::255:0:0mgewellt${ESC}[0m ${ESC}[4:2;58:5:9mdoppelt${ESC}[0m ${ESC}[21mauch${ESC}[0m`, ' weiter'],
  ['Unterstreichungsfarbe ohne Unterstreichen', `${ESC}[58:5:200mfarbe${ESC}[4mjetzt`, ' weiter'],
  ['Mausprotokoll ?1003', `${ESC}[?1003h`, 'x'],
  ['Mausprotokoll ?9 und ?1002', `${ESC}[?9h${ESC}[?1002h`, 'x'],
  ['Mauskodierung ?1006', `${ESC}[?1000h${ESC}[?1006h`, 'x'],
  ['Mauskodierung ?1016', `${ESC}[?1000h${ESC}[?1016h`, 'x'],
  ['Bracketed Paste ?2004', `${ESC}[?2004h`, 'x'],
  ['Fokusmeldungen ?1004', `${ESC}[?1004h`, 'x'],
  ['synchronisierte Ausgabe ?2026', `${ESC}[?2026hteil`, 'x'],
  ['Anwendungs-Cursortasten ?1', `${ESC}[?1h`, 'x'],
  ['Anwendungs-Ziffernblock ESC =', `${ESC}=`, 'x'],
  ['Einfügemodus IRM 4h', `abc${ESC}[1G${ESC}[4h`, 'X'],
  ['Rückwärts-Umbruch ?45', `${ESC}[?45h`, 'x'],
  ['Zeilenumbruch aus ?7l', `${ESC}[?7l`, 'y'.repeat(CASE_COLS + 5)],
  ['Origin-Modus ?6h', `${ESC}[3;8r${ESC}[?6h${ESC}[2;2H`, 'X'],
  ['Zeichensatz G0 ESC ( 0', `${ESC}(0lqk`, 'lqk'],
  ['Zeichensatz G1 mit SO', `${ESC})0\x0elqk`, 'lqk'],
  ['Zeichensatz zurück (ESC ( B, SI)', `${ESC}(0lq${ESC}(B\x0f`, 'lq'],
  ['Tabstopps HTS/TBC', `${ESC}[3g${ESC}[1;6H${ESC}H${ESC}[1;1H`, '\tX'],
  ['Fenstertitel OSC 2', `${ESC}]2;Titel${ST}text`, 'x'],
  ['angefangener Umbruch (letzte Spalte)', 'z'.repeat(CASE_COLS), 'Y'],
  ['angefangener Umbruch, Inhalt darunter', `oben\r\nmitte\r\nunten${ESC}[2;1H${'z'.repeat(CASE_COLS)}`, 'Y'],
  ['angefangener Umbruch mit breitem Zeichen', `${'z'.repeat(CASE_COLS - 2)}日`, 'Y'],
  ['Tastatur kitty CSI >1u', `${ESC}[>1u`, 'x'],
  ['win32-input-mode ?9001h', `${ESC}[?9001h`, 'x'],
  ['Kombinationszeichen geteilt', 'e', '́x'],
  ['Bild mitten in CSI', `abc${ESC}[3`, '1mrot'],
  ['Bild mitten in CSI mit C0 darin', `a${ESC}[1\n`, '2mX'],
  ['Bild mitten in OSC 8', `${ESC}]8;;https://exa`, `mple.com${ST}Link${ESC}]8;;${ST}`],
  ['Bild mitten in OSC (ESC des ST)', `${ESC}]2;Titel${ESC}`, '\\x'],
  ['Bild mitten in DCS (DECRQSS)', `x${ESC}P$q`, `m${ST}y`],
  ['Bild mitten in ESC ( 0', `${ESC}(`, '0lqk'],
  ['Bild mitten in UTF-16 (Surrogat)', 'a\ud83c', '\udf89b'],
];

/** Die Aufnahmen aus spikes/fernsteuerung/samples: Stücke von Claude mit und ohne Vollbild, 200×50. */
export function recording(name: string): { cols: number; rows: number; chunks: string[] } {
  const raw = gunzipSync(readFileSync(new URL(`../../spikes/fernsteuerung/samples/${name}.jsonl.gz`, import.meta.url))).toString('utf8');
  const lines = raw.split('\n').filter(Boolean).map((l) => JSON.parse(l) as { kopf?: boolean; cols?: number; rows?: number; d?: string; n?: number });
  const head = lines[0];
  return { cols: head.cols ?? 200, rows: head.rows ?? 50, chunks: lines.filter((l) => typeof l.n === 'number' && typeof l.d === 'string').map((l) => l.d as string) };
}

export const SAMPLES = ['claude-zeichnet-vollbild', 'claude-zeichnet-normal', 'claude-bedienen-vollbild', 'claude-bedienen-normal'];
