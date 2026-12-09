// Wortlaut zu den gekoppelten Rechnern (Ticket 64): Zustand eines steuerbaren Rechners, „zuletzt verbunden am …“, die
// Gründe, aus denen ein Koppeln scheitert, und die Rückfragen. Reine Funktionen ohne DOM, damit sie sich prüfen lassen.

import type { GuestEntryView, HostState, PairingFailure } from '../../shared/remoteMachines';

/** Zustand eines Rechners aus „Diese Rechner kann ich steuern“, in Worten. */
export function hostStateText(state: HostState, name: string): { label: string; detail: string | null } {
  switch (state.kind) {
    case 'reachable':
      return { label: 'erreichbar', detail: null };
    case 'unreachable':
      return { label: 'nicht erreichbar', detail: null };
    case 'notShared':
      return { label: 'nicht freigegeben', detail: `Auf ${name} ist die Freigabe ausgeschaltet.` };
    case 'updateRequired': {
      const version = state.peerVersion ? ` (THub ${state.peerVersion})` : '';
      return state.who === 'self'
        ? { label: 'Update nötig', detail: `Auf ${name} läuft eine neuere THub${version}; dieser Rechner braucht ein Update.` }
        : { label: 'Update nötig', detail: `${name}${version} braucht ein Update.` };
    }
    case 'notPaired':
      return {
        label: 'nicht mehr gekoppelt',
        detail: `${name} kennt diesen Rechner nicht mehr. Entferne ihn hier, oder kopple die Rechner neu.`,
      };
  }
}

/** Ein Zeitpunkt wie „09.12.2026, 14:32“, in der Zeitzone der Oberfläche. */
export function formatMoment(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Was neben einem Rechner aus „Dürfen diesen Rechner steuern“ steht. */
export function guestStateText(guest: GuestEntryView): string {
  if (guest.connected) return 'verbunden';
  return guest.lastConnectedAt === null ? 'noch nie verbunden' : `zuletzt verbunden am ${formatMoment(guest.lastConnectedAt)}`;
}

/** Warum ein Koppeln scheiterte, in einem Satz. */
export const PAIRING_FAILURE: Record<PairingFailure, string> = {
  notConnected: 'Dieser Rechner ist nicht mit dem Vermittler verbunden. Versuche es wieder, sobald er verbunden ist.',
  notShared: 'Koppeln geht nur, wenn dieser Rechner gesteuert werden darf. Schalte zuerst die Freigabe ein.',
  expired: 'Der Code ist abgelaufen. Beginne auf dem Rechner, der gesteuert werden soll, neu.',
  replaced: 'Ein anderer Rechner hat beim Vermittler ein neues Koppeln begonnen; dieser Code gilt nicht mehr.',
  wrongCodes: 'Nach zwanzig falschen Codes ist dieser Code gesperrt. Beginne neu.',
  cancelled: 'Der andere Rechner hat das Koppeln beendet.',
  rejected: 'Der andere Rechner hat das Koppeln abgelehnt.',
  noRoom: 'Unter dieser Adresse wartet gerade kein Rechner auf eine Kopplung. Ist der Code abgelaufen?',
  wrongCode: 'Der Code stimmt nicht.',
  used: 'Dieser Code wurde schon benutzt. Beginne auf dem anderen Rechner neu.',
  unreachable: 'Der Vermittler unter dieser Adresse ist nicht erreichbar.',
  mismatch:
    'Die Schlüssel des anderen Rechners passen nicht zu dem, was er vorher angekündigt hat. Jemand hat sich womöglich eingemischt; nichts ist gekoppelt.',
  invalidCode: 'Ein Code hat acht Zeichen aus Buchstaben und Ziffern, ohne 0, O, 1 und I.',
  invalidAddress: 'Die Adresse taugt nicht. Sie beginnt mit https:// oder ist nur der Name des Vermittlers.',
  needsSwitch: 'Dieser Rechner ist mit einem anderen Vermittler eingerichtet. Bestätige den Wechsel.',
  protocol: 'Beim Austausch kam etwas Unerwartetes; nichts ist gekoppelt.',
  storage: 'Die Kopplung liess sich nicht speichern.',
};

/** Die Rückfrage beim Einschalten der Freigabe. */
export function shareQuestion(): { title: string; text: string[] } {
  return {
    title: 'Freigabe einschalten?',
    text: [
      'Gekoppelte Rechner haben damit vollen Zugriff auf diesen Rechner: Sie sehen alle Tabs und können darin alles tun, was du hier tun kannst.',
      'Ist das ein Firmengerät, kläre das vorher mit deiner IT.',
      'Nach einem Neustart ist dieser Rechner erst wieder erreichbar, wenn du dich bei Windows angemeldet hast und THub läuft.',
    ],
  };
}

/** Die Rückfrage vor „Entfernen“. */
export function removeQuestion(list: 'guests' | 'hosts', name: string): { title: string; text: string } {
  return {
    title: `„${name}“ entfernen?`,
    text:
      list === 'guests'
        ? `${name} darf diesen Rechner danach nicht mehr steuern; eine bestehende Verbindung endet sofort.`
        : `Du kannst ${name} danach nicht mehr steuern. Um es wieder zu tun, koppelst du die Rechner neu.`,
  };
}

/** Die Rückfrage, wenn „Mit Code koppeln“ eine andere Adresse nennt als die eingerichtete. */
export function switchQuestion(current: string): { title: string; text: string[] } {
  return {
    title: 'Anderer Vermittler?',
    text: [
      `Dieser Rechner ist mit dem Vermittler ${current} eingerichtet.`,
      'Ein Wechsel trennt alle bisherigen Kopplungen dieses Rechners, und die Freigabe geht aus.',
    ],
  };
}

/** Wie lange ein Code noch gilt: „9:41“. */
export function remaining(expiresAt: number, now: number): string {
  const seconds = Math.max(0, Math.ceil((expiresAt - now) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
