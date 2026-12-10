// Quittungen und alte Eingaben (Ticket 67, Spezifikation „Verbindung“ → Quittungen, Alte Eingaben), rein und ohne
// Electron: was Gast- und Gastgeber-Seite rechnen, damit eine Eingabe, die zu lange unterwegs war, nie ankommt, und damit
// der Gast eine Verbindung bemerkt, die verstummt, ohne sich zu schliessen.
//
// - Jede Nachricht des Gasts nennt die Zeit, zu der er sie wirklich gesendet hat, seit Beginn der Sitzung (`t`, Uhr des
//   Gasts). Der Gastgeber zieht sie von seiner Uhr beim Empfang ab: Das ist die Laufzeit samt dem Unterschied der beiden
//   Uhren, der sich nur langsam ändert. Die kleinste dieser Zahlen der letzten zehn Minuten (ab dem Aufbau, jede Art von
//   Nachricht zählt, auch die eben angekommene) gilt als „das schnellste Paket“. War eine Eingabe mehr als 5 Sekunden
//   länger unterwegs, beendet der Gastgeber die Sitzung, und alles Weitere aus ihr verfällt: Einzelne alte Tasten zu
//   überspringen wäre gefährlich, aus `echo del x` könnte `del x` werden.
// - Nur die letzten zehn Minuten: Uhren, die um 100 ppm auseinanderlaufen, verschieben die Zahl in zehn Minuten um 60 ms,
//   über drei Tage aber um 26 Sekunden.
// - Kam zehn Minuten lang nichts, gilt die eben angekommene Nachricht selbst als die schnellste; eine Eingabe danach ist
//   nie zu alt. Was danach noch aus derselben Störung kommt, war kürzer unterwegs als sie.
// - Der Gastgeber bestätigt Nachrichten des Gasts mit ihrer Nummer (`n`), mit der nächsten Nachricht an ihn oder nach
//   höchstens 1 Sekunde. Ist beim Gast etwas unbestätigt und kommt 5 Sekunden lang gar keine gültige Nachricht, gilt die
//   Sitzung als unterbrochen (`silenceDeadline`).
// - Grosse Eingaben (etwa eine Einfügung) gehen in Stücken zu höchstens 64 KB (`splitInput`); der Gast schickt das nächste
//   Stück erst, wenn das vorige bestätigt ist. So nennt jedes Stück die Zeit, zu der es wirklich losging, und eine langsame
//   Leitung macht keines davon zu alt.

/** War eine Eingabe so viel länger unterwegs als das schnellste Paket, beendet der Gastgeber die Sitzung. */
export const STALE_INPUT_MS = 5000;
/** Über diese Zeit sucht der Gastgeber das schnellste Paket. */
export const TRANSIT_WINDOW_MS = 10 * 60 * 1000;
/** Spätestens so lange nach einer Nachricht des Gasts bestätigt sie der Gastgeber, auch ohne Ausgabe. */
export const ACK_DELAY_MS = 1000;
/** Ist etwas unbestätigt und kommt so lange keine gültige Nachricht, gilt die Sitzung beim Gast als unterbrochen. */
export const SILENCE_MS = 5000;
/** Höchstens so viele Bytes Inhalt hat ein Stück einer grossen Eingabe, als JSON gezählt. */
export const INPUT_PART_BYTES = 64 * 1024;

/** Eine Laufzeit, gemessen beim Empfang: Uhr des Gastgebers minus gesendet (Uhr des Gasts). */
interface Sample {
  at: number;
  transit: number;
}

/**
 * Die Laufzeiten der Nachrichten eines Gasts in einer Sitzung, beim Gastgeber. Hält nur, was für das Kleinste der letzten
 * zehn Minuten noch zählen kann (aufsteigend nach Laufzeit), also wenige Einträge, auch über Tage.
 */
export class TransitWindow {
  private readonly samples: Sample[] = [];

  constructor(private readonly windowMs = TRANSIT_WINDOW_MS) {}

  /**
   * Eine Nachricht ist angekommen: Sie zählt für das schnellste Paket mit. Liefert, wie viel länger sie unterwegs war als
   * das schnellste der letzten zehn Minuten, sie eingeschlossen (also nie weniger als 0).
   * @param sentAt Sendezeit nach der Uhr des Gasts, seit Beginn der Sitzung
   * @param now Empfangszeit nach der Uhr des Gastgebers
   */
  observe(sentAt: number, now: number): number {
    const transit = now - sentAt;
    // Ein Eintrag, der länger unterwegs war als der neue und älter ist, kann nie mehr das Kleinste sein.
    while (this.samples.length > 0 && this.samples[this.samples.length - 1].transit >= transit) this.samples.pop();
    this.samples.push({ at: now, transit });
    while (this.samples.length > 1 && this.samples[0].at < now - this.windowMs) this.samples.shift();
    return transit - this.samples[0].transit;
  }
}

/** Ob eine Zeitangabe des Gasts brauchbar ist: eine endliche Zahl ab 0, höchstens rund ein Jahr. */
export function validSentAt(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 366 * 24 * 60 * 60 * 1000;
}

/**
 * Wann der Gast die Sitzung als unterbrochen ansieht: 5 Sekunden nach der letzten gültigen Nachricht des Gastgebers, aber
 * nie früher als 5 Sekunden nach der ältesten unbestätigten eigenen. Ohne Unbestätigtes nie (`null`).
 */
export function silenceDeadline(lastReceived: number, oldestUnacked: number | null): number | null {
  if (oldestUnacked === null) return null;
  return Math.max(lastReceived, oldestUnacked) + SILENCE_MS;
}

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
