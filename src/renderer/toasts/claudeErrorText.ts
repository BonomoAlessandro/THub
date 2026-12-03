// Der Wortlaut zum API-Fehler von Claude (Ticket 49): Fehler-Hinweis und Tooltip am Tab, ohne DOM, damit er sich prüfen
// lässt. Die Art bestimmt der Kern (`claudeError.ts`); Claudes eigener Text kommt mit.

import type { ClaudeError } from '../../shared/types';

export interface ClaudeErrorText {
  /** Was geschah, in einfachen Worten; bei unbekannter Art Claudes Text. */
  reason: string;
  /** Was das heisst oder was zu tun ist; fehlt bei Claudes Text. */
  consequence?: string;
}

/** Titel des Hinweises vor dem Namen des Tabs: „API-Fehler · api“. */
export const CLAUDE_ERROR_TITLE = 'API-Fehler';

/** So lang wird Claudes Text im Tooltip höchstens. */
const TOOLTIP_MAX = 120;

/**
 * Was der Hinweis unter dem Titel zeigt, je Art. Beim Verbindungsabbruch unterscheidet Claudes Text, ob schon ein Teil
 * der Antwort da ist („… mid-response. The response above may be incomplete.“) oder noch nichts kam.
 */
export function claudeErrorText(error: ClaudeError): ClaudeErrorText {
  switch (error.kind) {
    case 'connection':
      return /mid-response|may be incomplete/i.test(error.message)
        ? { reason: 'Verbindung während der Antwort verloren.', consequence: 'Die Antwort ist eventuell unvollständig.' }
        : { reason: 'Verbindung zur API verloren, bevor eine Antwort kam.', consequence: 'Die Nachricht nochmals senden.' };
    case 'overloaded':
      return { reason: 'Die API ist überlastet.', consequence: 'Die Nachricht später nochmals senden.' };
    case 'rateLimit':
      // Claude macht nicht von selbst weiter, wenn das Limit zurückgesetzt ist.
      return { reason: 'Ein Limit ist erreicht.', consequence: 'Die Nachricht nochmals senden, sobald es zurückgesetzt ist.' };
    case 'auth':
      // Mit Abo meldet Claude eine abgelaufene Anmeldung, mit API-Schlüssel „Invalid API key · Fix external API key“.
      return {
        reason: 'Die Anmeldung ist abgelaufen oder der API-Schlüssel ungültig.',
        consequence: 'Mit /login neu anmelden oder den API-Schlüssel prüfen.',
      };
    case 'other':
      return { reason: claudesText(error.message) || 'Claude hat die Antwort mit einem Fehler beendet.' };
  }
}

/** Tooltip am Tab mit rotem Punkt: „API-Fehler: Verbindung während der Antwort verloren“. */
export function claudeErrorTooltip(error: ClaudeError): string {
  const reason = claudeErrorText(error).reason.replace(/\.$/, '');
  const short = reason.length > TOOLTIP_MAX ? `${reason.slice(0, TOOLTIP_MAX - 1).trimEnd()}…` : reason;
  return `${CLAUDE_ERROR_TITLE}: ${short}`;
}

/** Claudes Text ohne das vorangestellte „API Error:“, das der Titel schon sagt. */
function claudesText(message: string): string {
  return message.replace(/^\s*API Error:\s*/i, '').trim();
}
