// Menü der Entwicklungsversion (npm start): wie Electrons Standardmenü, mit Neu laden und
// Entwicklerwerkzeugen, aber ohne Zoom (Ticket 18). Ctrl+Plus, Ctrl+Minus, Ctrl+0 und Ctrl + Mausrad
// ändern in THub die Schriftgrösse der Terminals, nicht die Grösse der ganzen Oberfläche.
// Die installierte App hat kein Menü.
//
// Mit Fernsteuerung (Ticket 65) gehört Ctrl+Shift+R dem Umschalter; Electron gäbe es sonst „Neu laden erzwingen“.

import type { MenuItemConstructorOptions } from 'electron';

/** Das Kürzel für „Neu laden erzwingen“, solange Ctrl+Shift+R den Rechner wechselt. */
export const FORCE_RELOAD_WITH_REMOTE = 'Ctrl+Shift+F5';

/**
 * Das Menü der Entwicklungsversion; mit Fernsteuerung (`remote`) bekommt „Neu laden erzwingen“ statt Ctrl+Shift+R
 * {@link FORCE_RELOAD_WITH_REMOTE}.
 */
export function devMenu(remote: boolean): MenuItemConstructorOptions[] {
  const forceReload: MenuItemConstructorOptions = remote
    ? { role: 'forceReload', accelerator: FORCE_RELOAD_WITH_REMOTE }
    : { role: 'forceReload' };
  return [
    { role: 'fileMenu' },
    { role: 'editMenu' },
    // Statt der Rolle „viewMenu“, die Zoom-Befehle samt Tastenkürzeln mitbringt.
    {
      label: 'Ansicht',
      submenu: [{ role: 'reload' }, forceReload, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'togglefullscreen' }],
    },
    { role: 'windowMenu' },
  ];
}

/** Das Menü ohne Fernsteuerung. */
export const DEV_MENU: MenuItemConstructorOptions[] = devMenu(false);
