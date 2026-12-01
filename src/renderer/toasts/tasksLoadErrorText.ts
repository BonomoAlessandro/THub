// Der Wortlaut des Fehler-Hinweises zur unlesbaren Aufgaben-Datei (Ticket 42), ohne DOM, damit er sich prüfen lässt.

import type { KeepAwakeErrorText } from './keepAwakeErrorText';

/**
 * Titel, wo die Datei jetzt liegt, und was das heisst; aufgebaut wie der Fehler beim Wachhalten. Der Titel bleibt kurz,
 * weil er in einer Zeile steht; der Pfad bricht um.
 */
export function tasksLoadErrorText(backup: string): KeepAwakeErrorText {
  return {
    title: 'Aufgaben nicht lesbar',
    reason: `Die Aufgaben konnten nicht gelesen werden; die Datei liegt unter ${backup}.`,
    consequence: 'THub hat mit leeren Aufgaben begonnen.',
  };
}
