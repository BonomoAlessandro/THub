// Wortlaut zu Verbrauch und Tageslimit bei Cloudflare (Ticket 71, Spezifikation „Übertragung und Limit“): die Zeile im
// Bereich „Fernsteuerung“ und die Meldung zum Limit am Umschalter, im Bereich und über einem angezeigten entfernten
// Rechner. Reine Funktionen ohne DOM.

import { DAILY_MESSAGE_LIMIT, type UsageView } from '../../shared/remoteUsage';

/** Eine Zahl mit Tausendertrennzeichen wie in der Schweiz: 72'000. */
export function swissNumber(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "'");
}

/**
 * Die Zeile im Bereich „Fernsteuerung“: „Heute rund 72'000 von 100'000 Nachrichten“, in der Sparstufe dazu „; THub
 * überträgt sparsamer“. Ohne Zählung (noch keine Nachricht heute) keine Zeile.
 */
export function usageLine(usage: UsageView | undefined): string | null {
  if (!usage || usage.approx <= 0) return null;
  const line = `Heute rund ${swissNumber(usage.approx)} von ${swissNumber(DAILY_MESSAGE_LIMIT)} Nachrichten`;
  return usage.sparing ? `${line}; THub überträgt sparsamer` : line;
}

/**
 * Die Uhrzeit, ab der es nach dem Tageslimit weitergeht: 00:00 UTC in der Zeitzone dieses Rechners, im Winter in der
 * Schweiz 01:00, im Sommer 02:00.
 * @param timeZone für Tests; ohne Angabe die des Rechners
 */
export function resumeTime(resumeAt: number, timeZone?: string): string {
  return new Intl.DateTimeFormat('de-CH', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone }).format(resumeAt);
}

/** „Tageslimit bei Cloudflare erreicht, weiter ab 01:00“. */
export function limitText(resumeAt: number, timeZone?: string): string {
  return `Tageslimit bei Cloudflare erreicht, weiter ab ${resumeTime(resumeAt, timeZone)}`;
}

/** Was im Bereich „Fernsteuerung“ unter der Meldung zum Limit steht. */
export const LIMIT_DETAIL = `Im Gratis-Angebot von Cloudflare sind ${swissNumber(DAILY_MESSAGE_LIMIT)} Anfragen pro Tag enthalten. THub versucht es erst dann wieder; mehr erlaubt das Bezahlangebot von Cloudflare.`;

/** Der Knopf, der vor 00:00 UTC einmal einen neuen Versuch macht. */
export const RETRY_LABEL = 'Erneut versuchen';
