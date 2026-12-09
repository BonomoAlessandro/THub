import type { ClosedTabInfo, Computer, RecentDir, WorkspaceCommand } from '../../src/shared/types';

/** Ein nachgemachter Rechner, mit dem, was die Oberfläche ihm geschickt hat. */
export interface FakeComputer extends Computer {
  /** Was die Oberfläche diesem Rechner geschickt hat, ältestes zuerst. */
  readonly sent: WorkspaceCommand[];
}

/**
 * Ein nachgemachter Rechner für die Oberfläche (Ticket 60), ohne Kern: Er zeichnet die Befehle auf und liefert die
 * angegebenen zuletzt benutzten Ordner und geschlossenen Tabs. Ereignisse meldet er keine, einen Schnappschuss hat er
 * nicht.
 * @param onSend bekommt jeden Befehl zusätzlich, etwa um ihn mit denen von `window.thub` zusammen aufzuzeichnen
 */
export function fakeComputer(
  id: string,
  options: { onSend?(command: WorkspaceCommand): void; recentDirs?: RecentDir[]; closedTabs?: ClosedTabInfo[] } = {},
): FakeComputer {
  const sent: WorkspaceCommand[] = [];
  return {
    id,
    name: id,
    remote: false,
    sent,
    loadSnapshot: () => Promise.reject(new Error('Der nachgemachte Rechner hat keinen Schnappschuss.')),
    onEvent: () => () => undefined,
    send: (command) => {
      sent.push(command);
      options.onSend?.(command);
    },
    loadRecentDirs: async () => options.recentDirs ?? [],
    loadClosedTabs: async () => options.closedTabs ?? [],
  };
}
