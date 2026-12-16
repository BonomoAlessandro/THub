import { useEffect } from 'react';
import type { AccountLogin, Computer } from '../../shared/types';

/**
 * Konten, deren Anmeldestand das Fenster schon einmal geholt hat (Ticket 54): Seit dem Start von THub ist er unbekannt,
 * bis jemand die Einstellungen oder die Auswahl öffnet. Der Fuss der Seitenleiste holt ihn einmal von selbst, damit
 * „· nicht angemeldet“ von Anfang an stimmt; bleibt er unbekannt (etwa ohne `claude`), fragt er nicht immer wieder.
 * Gemerkt je Rechner und Konto (Ticket 60), mit `refreshedLogin`.
 */
const refreshedLogins = new Set<string>();

/** Eintrag in `refreshedLogins`: das Konto mit dieser Kennung bei diesem Rechner. */
function refreshedLogin(computer: Computer, accountId: string): string {
  return `${computer.id}\n${accountId}`;
}

/**
 * Den Anmeldestand des Kontos einmal holen, solange er seit dem Start unbekannt ist (Ticket 54), damit „· nicht
 * angemeldet“ von Anfang an stimmt; bleibt er unbekannt, fragt niemand immer wieder. Für den Fuss der Seitenleiste
 * (Ticket 77). `enabled` aus heisst: Der Name ist gar nicht zu sehen.
 */
export function useLoginRefreshOnce(
  computer: Computer,
  accountId: string,
  logins: Readonly<Record<string, AccountLogin>>,
  enabled: boolean,
): void {
  const unknown = logins[accountId] === undefined || (logins[accountId].state === 'unknown' && !logins[accountId].checking);
  useEffect(() => {
    if (!enabled || !unknown || refreshedLogins.has(refreshedLogin(computer, accountId))) return;
    for (const id of Object.keys(logins)) refreshedLogins.add(refreshedLogin(computer, id));
    refreshedLogins.add(refreshedLogin(computer, accountId));
    computer.send({ type: 'accountsRefresh' });
  }, [computer, enabled, unknown, accountId, logins]);
}
