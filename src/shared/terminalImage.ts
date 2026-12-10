// Bild und Ausgabe eines Terminals, wie sie zwischen Spiegel, Gastgeber-Seite, Gast-Seite und Oberfläche gehen
// (Ticket 66, Spezifikation „Spiegel und Bild“): Ein Bild nennt Spalten, Zeilen und die Nummer der letzten enthaltenen
// Ausgabe; danach kommt alles ab der nächsten Nummer. So geht nichts verloren und nichts kommt doppelt.

/** Das Bild eines Terminals: in ein frisches Terminal dieser Grösse geschrieben, zeigt es denselben Inhalt. */
export interface TerminalImage {
  cols: number;
  rows: number;
  /** Die Nummer der letzten Ausgabe, die das Bild enthält. */
  seq: number;
  /** Was ins Terminal geschrieben wird, samt angefangenem Rest. */
  data: string;
}

/**
 * Ein Stück, das nach dem Bild kommt, mit seiner Nummer: Text fürs Terminal oder eine neue Grösse. Die Grösse gilt erst,
 * wenn alles davor verarbeitet ist (`write('', …)`).
 */
export type ScreenItem = { seq: number; data: string } | { seq: number; cols: number; rows: number };

/** Grenzen beim Lesen von aussen: Grösse eines Terminals, Länge eines Bilds, Zahl der Stücke einer Nachricht. */
export const IMAGE_LIMITS = { maxCols: 2000, maxRows: 1000, maxChars: 16 * 1024 * 1024, maxItems: 100_000 } as const;

function isCount(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max;
}

function isSeq(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** Ein Bild aus Daten von aussen (Gastgeber, Oberfläche); `null`, wenn es nicht taugt. */
export function readTerminalImage(value: unknown): TerminalImage | null {
  if (typeof value !== 'object' || value === null) return null;
  const { cols, rows, seq, data } = value as Record<string, unknown>;
  if (!isCount(cols, IMAGE_LIMITS.maxCols) || !isCount(rows, IMAGE_LIMITS.maxRows) || !isSeq(seq)) return null;
  if (typeof data !== 'string' || data.length > IMAGE_LIMITS.maxChars) return null;
  return { cols, rows, seq, data };
}

/** Stücke nach einem Bild aus Daten von aussen; `null`, wenn eines nicht taugt oder die Nummern nicht aufsteigen. */
export function readScreenItems(value: unknown): ScreenItem[] | null {
  if (!Array.isArray(value) || value.length > IMAGE_LIMITS.maxItems) return null;
  const items: ScreenItem[] = [];
  let chars = 0;
  let last = -1;
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) return null;
    const { seq, data, cols, rows } = entry as Record<string, unknown>;
    if (!isSeq(seq) || seq <= last) return null;
    last = seq;
    if (typeof data === 'string') {
      chars += data.length;
      if (chars > IMAGE_LIMITS.maxChars) return null;
      items.push({ seq, data });
    } else if (isCount(cols, IMAGE_LIMITS.maxCols) && isCount(rows, IMAGE_LIMITS.maxRows)) {
      items.push({ seq, cols, rows });
    } else {
      return null;
    }
  }
  return items;
}

/** Ob ein Stück eine neue Grösse ist. */
export function isResize(item: ScreenItem): item is { seq: number; cols: number; rows: number } {
  return 'cols' in item;
}
