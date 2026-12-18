// Der eigene Rechner (Ticket 60). Was Tabs zeigt oder bedient, bekommt seinen Rechner hineingereicht; für den eigenen
// ist das die Schnittstelle des Hauptprozesses, `window.thub`, mit fester Kennung und festem Namen. Zwischenablage,
// Links, Ordner-Dialog, Explorer, Version, Design und die Einrichtung der Fernsteuerung gehören immer zum Rechner, an dem
// man sitzt (`ownApi`), seit Ticket 65 auch die Liste der Rechner, die er steuern kann, und deren Stand.
//
// Beide lesen `window.thub` erst beim Aufruf. So lassen sich Module, die ihren Rechner hineingereicht bekommen, ohne
// Fenster laden.

import type { Computer, OwnComputerApi, Unsubscribe, WorkspaceEvent, WorkspaceSnapshot } from '../shared/types';

/** Der eigene Rechner: Er liefert den vollständigen Zustand (mit Einstellungen, Aufgaben, Hinweisen) und nur Ereignisse des Kerns. */
export interface OwnComputer extends Computer {
  loadSnapshot(): Promise<WorkspaceSnapshot>;
  onEvent(listener: (event: WorkspaceEvent) => void): Unsubscribe;
}

/** Der eigene Rechner als Quelle der Tabs. */
export const ownComputer: OwnComputer = {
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
  // Die Rechner, die dieser steuern kann, und ihr Stand (Ticket 65): Die Gast-Seite läuft im eigenen Hauptprozess.
  loadComputers: () => window.thub.loadComputers(),
  onComputersChange: (listener) => window.thub.onComputersChange(listener),
  loadComputerSnapshot: (computerId) => window.thub.loadComputerSnapshot(computerId),
  onComputerEvent: (listener) => window.thub.onComputerEvent(listener),
  // Befehle und Abfragen an einen entfernten Rechner (Ticket 67) gehen über die Gast-Seite im eigenen Hauptprozess.
  sendComputer: (computerId, command) => window.thub.sendComputer(computerId, command),
  loadComputerRecentDirs: (computerId) => window.thub.loadComputerRecentDirs(computerId),
  loadComputerClosedTabs: (computerId) => window.thub.loadComputerClosedTabs(computerId),
  // Einfügen über die Zwischenablage eines entfernten Rechners und Vorschläge für Ordner auf ihm (Ticket 68).
  pasteToComputer: (computerId, tabId, text) => window.thub.pasteToComputer(computerId, tabId, text),
  loadComputerFolders: (computerId, path) => window.thub.loadComputerFolders(computerId, path),
  showsRemote: (remote) => window.thub.showsRemote(remote),
  onShowOwn: (listener) => window.thub.onShowOwn(listener),
  // Bild und Ausgabe eines entfernten Tabs (Ticket 66): Was das Fenster zeigt, entscheidet, was die Gast-Seite holt.
  watchRemote: (computerId, visible, foreground) => window.thub.watchRemote(computerId, visible, foreground),
  onReportVisible: (listener) => window.thub.onReportVisible(listener),
  // Die Taste für die Sprachaufnahme (Ticket 83) gilt für diesen Rechner.
  voiceKeyStatus: () => window.thub.voiceKeyStatus(),
  // Rückfrage beim Schliessen eines freigegebenen Rechners (Ticket 70).
  onAskQuit: (listener) => window.thub.onAskQuit(listener),
  answerQuit: (quit) => window.thub.answerQuit(quit),
  // Export und Import (Ticket 82) gehören immer dem Rechner, an dem man sitzt.
  exportData: (sidebar) => window.thub.exportData(sidebar),
  pickImport: () => window.thub.pickImport(),
  applyImport: (token, areas, sidebar) => window.thub.applyImport(token, areas, sidebar),
  loadImportOutcome: () => window.thub.loadImportOutcome(),
};
