// Grosse Eingaben an einen entfernten Rechner (Ticket 67), gemeinsam für Gast-Seite, Gastgeber-Seite und Oberfläche:
// Eine Eingabe über 64 KB (etwa eine Einfügung) geht in Teilen; der Gast schickt den nächsten erst, wenn der vorige
// bestätigt ist. Wie gross eine Eingabe höchstens sein darf, gilt an allen drei Stellen gleich: Was der Gastgeber
// abwiese, schickt der Gast gar nicht erst, und die Oberfläche sagt es.

/** Höchstens so viele Bytes Inhalt hat ein Teil einer grossen Eingabe, als JSON gezählt. */
export const INPUT_PART_BYTES = 64 * 1024;
/** Höchstens so viele Teile hat eine Eingabe. */
export const MAX_INPUT_PARTS = 1024;
/** Höchstens so viele Zeichen (UTF-16) hat eine Eingabe. */
export const MAX_INPUT_CHARS = 16 * 1024 * 1024;
/**
 * Höchstens so viele Stücke hat eine Nachricht `input` (Ticket 71: ein Bündel aus Tasten und Mausbewegungen). Der
 * Gastgeber nimmt mehr nicht an; der Gast schickt ein Bündel deshalb ab, bevor es grösser würde.
 */
export const MAX_INPUT_PIECES = 1000;

/** Wie viele Bytes ein Zeichen (UTF-16-Einheit bzw. Paar) in einem JSON-Text in UTF-8 braucht. */
function jsonBytes(code: number): number {
  if (code === 0x22 || code === 0x5c) return 2;
  if (code < 0x20) return code === 0x08 || code === 0x09 || code === 0x0a || code === 0x0c || code === 0x0d ? 2 : 6;
  if (code < 0x80) return 1;
  if (code < 0x800) return 2;
  // Ein einzelnes Surrogat schreibt JSON.stringify als \uXXXX.
  if (code >= 0xd800 && code <= 0xdfff) return 6;
  return 3;
}

/**
 * Teilt eine Eingabe in Stücke, die als JSON-Text höchstens `maxBytes` brauchen, ohne ein Surrogat-Paar zu trennen. Eine
 * kleine bleibt ein Stück; eine leere ergibt keines.
 */
export function splitInput(data: string, maxBytes = INPUT_PART_BYTES): string[] {
  const parts: string[] = [];
  let start = 0;
  let bytes = 0;
  let i = 0;
  while (i < data.length) {
    const code = data.charCodeAt(i);
    const next = i + 1 < data.length ? data.charCodeAt(i + 1) : 0;
    const pair = code >= 0xd800 && code <= 0xdbff && next >= 0xdc00 && next <= 0xdfff;
    const width = pair ? 2 : 1;
    const size = pair ? 4 : jsonBytes(code);
    if (bytes + size > maxBytes && i > start) {
      parts.push(data.slice(start, i));
      start = i;
      bytes = 0;
    }
    bytes += size;
    i += width;
  }
  if (i > start) parts.push(data.slice(start, i));
  return parts;
}

/** Ob eine Eingabe klein genug ist: höchstens `MAX_INPUT_CHARS` Zeichen und `MAX_INPUT_PARTS` Teile. */
export function inputFits(data: string): boolean {
  return data.length <= MAX_INPUT_CHARS && splitInput(data).length <= MAX_INPUT_PARTS;
}

// ---------- Zwischenablage (Ticket 68) ----------

/**
 * Höchstens so viele Bytes Text gehen über die Zwischenablage zwischen den Rechnern, als JSON gezählt wie die Teile
 * einer Eingabe: beim Einfügen in PowerShell (der Gastgeber legt den Text in seine Zwischenablage und schickt `^V`) und
 * zurück zum Gast. Gewöhnlicher Text zählt damit wie in UTF-8; ein Steuerzeichen braucht als JSON bis sechs Bytes, so
 * passt die Nachricht immer in ein Paket.
 */
export const MAX_CLIPBOARD_BYTES = 1024 * 1024;

/** Wie viele Bytes ein Text als JSON-Text in UTF-8 braucht, ohne die Anführungszeichen. */
export function jsonTextBytes(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
    if (code >= 0xd800 && code <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
      bytes += 4;
      i++;
    } else {
      bytes += jsonBytes(code);
    }
  }
  return bytes;
}

/** Ob ein Text über die Zwischenablage zwischen den Rechnern gehen darf: nicht leer und höchstens 1 MB. */
export function clipboardFits(text: string): boolean {
  return text.length > 0 && text.length <= MAX_CLIPBOARD_BYTES && jsonTextBytes(text) <= MAX_CLIPBOARD_BYTES;
}

// ---------- Mausbewegungen (Ticket 71) ----------

/** Eine Mausmeldung im SGR-Format, wie xterm.js sie mit `?1006` bzw. `?1016` schickt: `ESC [ < Cb ; x ; y M`. */
const SGR_MOUSE = /\x1b\[<(\d{1,4});\d{1,6};\d{1,6}M/y;

/**
 * Ob eine Eingabe nur aus Mausbewegungen ohne gedrückte Taste besteht (Ticket 71). Claude im Vollbild lässt sich jede
 * Bewegung melden (`?1003h`); davon geht nur die letzte, höchstens alle 250 ms, ohne Quittung, und sie zählt beim Bündeln
 * der Ausgabe nicht als Eingabe. In Cb heisst das: Bit 32 (Bewegung) und „keine Taste“ (3), dazu höchstens die Bits für
 * Umschalt, Alt und Ctrl (4, 8, 16). Klicks, Loslassen (`m`), Ziehen (Bewegung mit Taste) und das Mausrad sind keine.
 */
export function isMouseMove(data: string): boolean {
  if (data === '') return false;
  SGR_MOUSE.lastIndex = 0;
  while (SGR_MOUSE.lastIndex < data.length) {
    const match = SGR_MOUSE.exec(data);
    if (!match) return false;
    if ((Number(match[1]) & ~(4 | 8 | 16)) !== 35) return false;
  }
  return true;
}
