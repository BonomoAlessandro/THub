import type { Computer, WorkspaceEvent } from '../../shared/types';
import type { TerminalView } from './TerminalView';

/** Die offenen Terminal-Ansichten eines Rechners, nach Tab-Kennung. */
export type TerminalViews = Map<string, TerminalView>;

const viewsByComputer = new Map<string, TerminalViews>();

/**
 * Alle offenen Terminal-Ansichten eines Rechners, nach Tab-Kennung. Ausgabe, Ende und Hinweise des Kerns gehen
 * direkt an die Ansicht, ohne Umweg über den React-Zustand. Jeder Rechner hat sein eigenes Verzeichnis (Ticket 60), damit
 * gleiche Tab-Kennungen zweier Rechner sich nie treffen.
 */
export function terminalViews(computer: Pick<Computer, 'id'>): TerminalViews {
  let views = viewsByComputer.get(computer.id);
  if (!views) {
    views = new Map();
    viewsByComputer.set(computer.id, views);
  }
  return views;
}

/** Die offenen Terminal-Ansichten aller Rechner, etwa für ein neues Design. */
export function allTerminalViews(): TerminalView[] {
  return [...viewsByComputer.values()].flatMap((views) => [...views.values()]);
}

/** Gibt dem Terminal eines Tabs dieses Rechners den Fokus. */
export function focusTerminal(computer: Pick<Computer, 'id'>, tabId: string | null): void {
  if (tabId) terminalViews(computer).get(tabId)?.focus();
}

/**
 * Gibt ein Ereignis des Kerns eines Rechners an die Ansicht des Tabs weiter: Ausgabe, Ende, Hinweis im Terminal und
 * Verlauf zum Wiederherstellen. Fordert der Kern den Verlauf an, antworten die Ansichten ihm mit ihrem serialisierten
 * Inhalt. Nur Ansichten dieses Rechners bekommen es. Liefert, ob das Ereignis den Terminals galt.
 */
export function deliverToTerminals(computer: Computer, event: WorkspaceEvent): boolean {
  const views = terminalViews(computer);
  switch (event.type) {
    case 'output':
      views.get(event.tabId)?.write(event.data);
      return true;
    case 'exit':
      views.get(event.tabId)?.markExited(event.exitCode);
      return true;
    case 'notice':
      views.get(event.tabId)?.notice(event.level, event.text, event.beforeStart === true);
      return true;
    case 'restoreHistory':
      // Kommt nach „Ansicht bereit“ und vor der ersten Ausgabe der Shell.
      views.get(event.tabId)?.restoreHistory(event.content, event.savedAt);
      return true;
    case 'requestHistory':
      for (const tabId of event.tabIds) {
        void views
          .get(tabId)
          ?.serializeHistory()
          .then((content) => computer.send({ type: 'saveHistory', tabId, content }));
      }
      return true;
    default:
      return false;
  }
}

type TerminalChangeListener = (computerId: string, tabId: string) => void;
const changeListeners = new Set<TerminalChangeListener>();

/**
 * Meldet, dass sich im Terminal eines Tabs etwas geändert hat, das die Lage seiner Eingabe betreffen kann: Ausgabe,
 * Cursor, Scrollen, Grösse oder Schrift. Die Hinweise weichen damit der Eingabe aus (Ticket 32).
 */
export function notifyTerminalChange(computer: Pick<Computer, 'id'>, tabId: string): void {
  for (const listener of changeListeners) listener(computer.id, tabId);
}

/** Hört auf Änderungen in allen Terminals aller Rechner; liefert, wie man wieder aufhört. */
export function onTerminalChange(listener: TerminalChangeListener): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}
