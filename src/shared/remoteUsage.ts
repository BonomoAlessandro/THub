// Verbrauch beim Vermittler (Ticket 71, Spezifikation „Übertragung und Limit“), gemeinsam für Hauptprozess und
// Oberfläche: das Tageslimit des Gratis-Angebots von Cloudflare, ab wann THub sparsamer überträgt, und wie die Zahl im
// Bereich „Fernsteuerung“ gerundet erscheint.
//
// Gezählt wird ohne den Vorteil, dass Cloudflare für die Abrechnung 20 eingehende WebSocket-Nachrichten als eine Anfrage
// zählt: Ob das auch für das Gratis-Limit gilt, sagt die Doku nicht. Zeigt Ticket 72 etwas anderes, genügt es, hier die
// eine Zahl zu ändern.

/** So viele Anfragen pro Tag (UTC) enthält das Gratis-Angebot; jede Nachricht an den Vermittler zählt als eine. */
export const DAILY_MESSAGE_LIMIT = 100_000;

/** Ab so vielen Nachrichten am Tag (70 % des Limits) überträgt THub sparsamer. */
export const SPARING_FROM = Math.round(DAILY_MESSAGE_LIMIT * 0.7);

/** Der Verbrauch des Tages, wie dieser Rechner ihn kennt: eigene Nachrichten plus die zuletzt gemeldeten der anderen. */
export interface RemoteUsage {
  /** Summe der bekannten Nachrichten des Tages (UTC). */
  total: number;
  /** Ab `SPARING_FROM`: Ausgabe höchstens einmal pro Sekunde (ausser dem Echo), Mausbewegungen jede Sekunde. */
  sparing: boolean;
}

/**
 * Was der Bereich „Fernsteuerung“ zeigt: die Zahl des Tages gerundet (`roundedUsage`) und die Sparstufe. Gerundet, damit
 * nicht jede Nachricht eine neue Ansicht an die Oberfläche schickt.
 */
export interface UsageView {
  approx: number;
  sparing: boolean;
}

/** Die Zahl, wie sie erscheint („rund …“): unter 1000 auf Zehner, unter 10'000 auf Hunderter, sonst auf Tausender. */
export function roundedUsage(total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 0;
  const step = total < 1000 ? 10 : total < 10_000 ? 100 : 1000;
  return Math.round(total / step) * step;
}
