// Der eigene Rechner (Ticket 60). Was Tabs zeigt oder bedient, bekommt seinen Rechner hineingereicht; für den eigenen
// ist das die Schnittstelle des Hauptprozesses, `window.thub`, mit fester Kennung und festem Namen. Zwischenablage,
// Links, Ordner-Dialog, Explorer, Version, Design und die Einrichtung der Fernsteuerung gehören immer zum Rechner, an dem
// man sitzt (`ownApi`).
//
// Beide lesen `window.thub` erst beim Aufruf. So lassen sich Module, die ihren Rechner hineingereicht bekommen, ohne
// Fenster laden.

import type { Computer, OwnComputerApi } from '../shared/types';

/** Der eigene Rechner als Quelle der Tabs. */
export const ownComputer: Computer = {
  id: 'own',
  name: 'Dieser Rechner',
  remote: false,
  loadSnapshot: () => window.thub.loadSnapshot(),
  onEvent: (listener) => window.thub.onEvent(listener),
  send: (command) => window.thub.send(command),
  loadRecentDirs: () => window.thub.loadRecentDirs(),
  loadClosedTabs: () => window.thub.loadClosedTabs(),
};

/** Was immer zum eigenen Rechner gehört, auch wenn die Oberfläche die Tabs eines anderen zeigt. */
export const ownApi: OwnComputerApi = {
  pickDirectory: (purpose) => window.thub.pickDirectory(purpose),
  openTabFolder: (tabId) => window.thub.openTabFolder(tabId),
  readClipboard: () => window.thub.readClipboard(),
  writeClipboard: (text) => window.thub.writeClipboard(text),
  openLink: (url) => window.thub.openLink(url),
  loadAppInfo: () => window.thub.loadAppInfo(),
  loadTheme: () => window.thub.loadTheme(),
  onThemeChange: (listener) => window.thub.onThemeChange(listener),
  // Fernsteuerung (Ticket 62): Einrichtung und Zustand gehören immer dem eigenen Rechner.
  loadRemote: () => window.thub.loadRemote(),
  onRemoteChange: (listener) => window.thub.onRemoteChange(listener),
  sendRemote: (command) => window.thub.sendRemote(command),
  // Einrichten bei Cloudflare (Ticket 63), ebenso.
  loadRelaySetup: () => window.thub.loadRelaySetup(),
  onRelaySetupChange: (listener) => window.thub.onRelaySetupChange(listener),
  sendRelaySetup: (command) => window.thub.sendRelaySetup(command),
};
