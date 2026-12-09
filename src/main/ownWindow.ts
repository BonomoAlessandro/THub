// Fenster nach vorne für den eigenen Rechner (Ticket 47, seit Ticket 65 mit Fernsteuerung): Holt der Kern das Fenster
// nach vorne, dann immer für etwas des eigenen Rechners, etwa nach einem Klick auf eine Windows-Benachrichtigung. Zeigt
// das Fenster gerade einen entfernten Rechner, schaltet die Oberfläche deshalb zuerst zum eigenen zurück; sonst käme ein
// Fenster nach vorne, das die Aufgabe nicht zeigt. Lädt Electron nicht selbst; main.ts reicht beides herein.

import type { AppWindow } from './workspace/ports';

/**
 * Der Port Fenster des Kerns: erst die Meldung an die Oberfläche, den eigenen Rechner zu zeigen, dann das Fenster nach
 * vorne.
 * @param bringToFront holt das Fenster nach vorne, auch aus dem minimierten Zustand
 * @param showOwn meldet der Oberfläche, wieder den eigenen Rechner zu zeigen
 */
export function frontForOwn(bringToFront: () => void, showOwn: () => void): AppWindow {
  return {
    bringToFront() {
      showOwn();
      bringToFront();
    },
  };
}
