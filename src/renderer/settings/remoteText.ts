// Wortlaut des Bereichs „Fernsteuerung“ (Ticket 62): Zustand der Verbindung zum Vermittler und die Rückfrage vor dem
// Vergessen. Reine Funktionen ohne DOM, damit sie sich prüfen lassen.

import type { RemoteInterruption, RemoteStatus } from '../../shared/remote';
import { LIMIT_DETAIL, limitText } from '../remote/usageText';

/** Was der Bereich zum Zustand zeigt: das Wort neben dem Punkt und, wo nötig, eine Erklärung darunter. */
export interface RemoteStateText {
  label: string;
  detail: string | null;
}

/** Warum die Verbindung unterbrochen ist, in einem Satz. */
const INTERRUPTION: Record<RemoteInterruption, string> = {
  offline: 'Der Vermittler ist nicht erreichbar, etwa ohne Netz.',
  proxy: 'Der Proxy dieses Netzes lässt die Verbindung zum Vermittler nicht zu.',
  timeout: 'Der Vermittler antwortet nicht.',
  error: 'Der Vermittler meldet einen Fehler.',
  dailyLimit: 'Das Tageslimit bei Cloudflare ist erreicht.',
  clock: 'Die Uhr dieses Rechners weicht zu weit von der des Vermittlers ab.',
  heartbeat: 'Der Vermittler antwortet nicht mehr.',
  closed: 'Die Verbindung wurde getrennt.',
  replaced:
    'Eine andere THub mit den Schlüsseln dieses Rechners hat sich mit dem Vermittler verbunden. THub versucht es erst nach dem nächsten Aufwachen oder Start wieder.',
  sleep: 'Der Rechner schläft.',
};

/**
 * Zustand in Worten. Beim Tageslimit (Ticket 71) mit der lokalen Uhrzeit von 00:00 UTC.
 * @param timeZone für Tests; ohne Angabe die des Rechners
 */
export function remoteStateText(status: RemoteStatus, timeZone?: string): RemoteStateText {
  switch (status.kind) {
    case 'notConfigured':
      return {
        label: 'noch nicht eingerichtet',
        detail: status.unreadable
          ? 'Die gespeicherten Schlüssel der Fernsteuerung lassen sich mit diesem Windows-Konto nicht lesen, etwa nach einem Wechsel des Kontos. Der Vermittler gilt deshalb als nicht eingerichtet; richte ihn neu ein.'
          : null,
      };
    case 'idle':
      // Ticket 64: Ohne Freigabe und Kopplung bleibt THub getrennt.
      return {
        label: 'bereit, noch kein Rechner gekoppelt',
        detail: 'THub verbindet sich, sobald die Freigabe an ist oder ein Rechner gekoppelt ist.',
      };
    case 'connecting':
      return { label: 'wird verbunden …', detail: null };
    case 'connected':
      return { label: 'verbunden', detail: null };
    case 'interrupted': {
      if (status.reason === 'dailyLimit' && status.retryAt !== null) {
        return { label: limitText(status.retryAt, timeZone), detail: LIMIT_DETAIL };
      }
      const retries = status.retryAt !== null;
      return {
        label: retries ? 'unterbrochen, wird neu aufgebaut' : 'unterbrochen',
        detail: `${INTERRUPTION[status.reason]}${retries ? ' THub verbindet sich von selbst wieder.' : ''}`,
      };
    }
    case 'accessDenied':
      return {
        label: 'Zugang abgelehnt',
        detail:
          'Der Vermittler nimmt den Zugangsschlüssel dieses Rechners nicht an. THub versucht es erst wieder, wenn der Vermittler neu eingerichtet ist.',
      };
    case 'relayTooOld':
      return {
        label: 'Vermittler zu alt',
        detail: `Der Vermittler hat Version ${status.version}, diese THub braucht mindestens Version ${status.required}. Er muss aktualisiert werden.`,
      };
  }
}

/** Die Rückfrage vor „Vermittler vergessen“. */
export function forgetQuestion(): { title: string; text: string[] } {
  return {
    title: 'Vermittler vergessen?',
    text: [
      'Adresse, Name und Zugangsschlüssel des Vermittlers verschwinden von diesem Rechner, und die Verbindung endet.',
      'Alle Kopplungen dieses Rechners verschwinden in beide Richtungen, bestehende Verbindungen zu anderen Rechnern enden, und die Freigabe geht aus.',
      'Der Vermittler selbst bleibt bei Cloudflare, bis du ihn dort löschst.',
    ],
  };
}
