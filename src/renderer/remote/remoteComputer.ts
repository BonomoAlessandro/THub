// Ein entfernter Rechner als Quelle der Tabs (Ticket 65): die Schnittstelle eines Rechners (Ticket 60), erfüllt von der
// Gast-Seite im eigenen Hauptprozess. Sie bringt Schnappschuss und jeden neuen Stand; seit Ticket 67 nimmt sie Befehle an
// und liefert zuletzt benutzte Ordner und geschlossene Tabs, seit Ticket 68 auch Vorschläge für Ordner und Einfügen über
// seine Zwischenablage. Was davon zählt, entscheidet der Gastgeber. Liest `window.thub` erst beim Aufruf (über `ownApi`),
// wie der eigene Rechner.

import type { Computer } from '../../shared/types';
import { ownApi } from '../ownComputer';

/** Ein entfernter Rechner mit seiner Kennung beim Vermittler und dem Namen, unter dem er sich gemeldet hat. */
export function remoteComputer(id: string, name: string): Computer {
  return {
    id,
    name,
    remote: true,
    loadSnapshot: () => ownApi.loadComputerSnapshot(id),
    onEvent: (listener) =>
      ownApi.onComputerEvent((computerId, event) => {
        if (computerId === id) listener(event);
      }),
    send: (command) => ownApi.sendComputer(id, command),
    loadRecentDirs: () => ownApi.loadComputerRecentDirs(id),
    loadClosedTabs: () => ownApi.loadComputerClosedTabs(id),
    suggestFolders: (path) => ownApi.loadComputerFolders(id, path),
    pasteViaClipboard: (tabId, text) => ownApi.pasteToComputer(id, tabId, text),
  };
}
