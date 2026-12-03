// API-Fehler von Claude (Ticket 49): aus `StopFailure` die Art des Fehlers und Claudes Text, als reine Regel.
//
// Gemessen mit Claude Code 2.1.335 gegen einen nachgemachten API-Server (docs/spikes/claude-hooks.md, „API-Fehler
// (Ticket 49)“): Endet ein Turn mit einem API-Fehler, kommt statt `Stop` das Ereignis `StopFailure` mit `error` (einem
// festen Wert) und `last_assistant_message` (Claudes Text, wie er im Terminal steht). `error` allein reicht nicht: Ein
// Verbindungsabbruch, ein Fehler 500 und eine Überlastung (529) melden alle `server_error`; erst der Text trennt sie.

import type { ClaudeError, ClaudeErrorKind } from '../../shared/types';

/** Werte von `error`, die die Art schon sagen (Liste aus dem installierten Claude Code 2.1.335). */
const KIND_BY_ERROR = new Map<string, ClaudeErrorKind>([
  ['rate_limit', 'rateLimit'],
  ['overloaded', 'overloaded'],
  ['authentication_failed', 'auth'],
  ['oauth_org_not_allowed', 'auth'],
]);

/**
 * Claudes Texte zu einem Verbindungsabbruch: „Connection lost mid-response“, „Connection lost before a response was
 * produced“, „Connection dropped (ECONNRESET)“, „Connection to the API was lost (ECONNRESET)“, „The response stopped
 * arriving“, „Part of the response never arrived“, „Your computer went to sleep mid-response“ und Fehler des Netzes wie
 * `ECONNREFUSED` oder `ETIMEDOUT`.
 */
const CONNECTION =
  /\bconnection\b[^.]{0,40}?\b(?:lost|dropped|closed|reset|refused)\b|\bE(?:CONNRESET|CONNREFUSED|TIMEDOUT|PIPE|NOTFOUND|AI_AGAIN)\b|socket hang up|response stopped arriving|never arrived|went to sleep/i;
const OVERLOADED = /\b529\b|\boverloaded\b/i;
const RATE_LIMIT = /\b429\b|rate.?limit|usage limit|hit your limit|limit reached/i;
const AUTH = /\b401\b|invalid api key|\/login\b|oauth token|authenticat|not logged in|log ?in again/i;

/**
 * Der API-Fehler eines `StopFailure`.
 * @param error der Wert `error` (etwa `server_error`, `rate_limit`, `authentication_failed`)
 * @param message `last_assistant_message`: Claudes Text, etwa „API Error: Connection lost mid-response. …“
 * @param details `error_details`, falls Claude es mitschickt (in der Messung nie); gilt, wenn der Text fehlt
 */
export function claudeError(error: string | undefined, message: string | undefined, details?: string): ClaudeError {
  const text = (message ?? '').trim() || (details ?? '').trim();
  return { kind: errorKind(error, text), message: text };
}

function errorKind(error: string | undefined, text: string): ClaudeErrorKind {
  const known = error !== undefined ? KIND_BY_ERROR.get(error) : undefined;
  if (known) return known;
  if (CONNECTION.test(text)) return 'connection';
  if (OVERLOADED.test(text)) return 'overloaded';
  if (RATE_LIMIT.test(text)) return 'rateLimit';
  if (AUTH.test(text)) return 'auth';
  return 'other';
}
