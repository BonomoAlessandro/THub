// Ein entfernter Rechner als Quelle der Tabs (Ticket 65): die Schnittstelle eines Rechners (Ticket 60), erfüllt von der
// Gast-Seite im eigenen Hauptprozess. Sie bringt Schnappschuss und jeden neuen Stand; Befehle nimmt sie noch keine an
// (Ticket 67), zuletzt benutzte Ordner und geschlossene Tabs kennt sie noch nicht. Liest `window.thub` erst beim Aufruf
// (über `ownApi`), wie der eigene Rechner.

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
    // Nur ansehen: Ein Befehl zu einem Tab des entfernten Rechners geht nirgends hin.
    send: () => undefined,
    loadRecentDirs: async () => [],
    loadClosedTabs: async () => [],
  };
}
