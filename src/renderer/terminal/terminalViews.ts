import type { Computer, ComputerEvent } from '../../shared/types';
import type { ClipboardKeyAction } from './clipboardKeys';
import type { TerminalInputGeometry, TerminalView } from './TerminalView';

/** Die offenen Terminal-Ansichten je Rechner, nach Tab-Kennung; ein Rechner ohne Ansicht steht nicht darin. */
const viewsByComputer = new Map<string, Map<string, TerminalView>>();

const NO_VIEWS: ReadonlyMap<string, TerminalView> = new Map();

/**
 * Alle offenen Terminal-Ansichten eines Rechners, nach Tab-Kennung. Ausgabe, Ende und Hinweise des Kerns gehen
 * direkt an die Ansicht, ohne Umweg über den React-Zustand. Jeder Rechner hat sein eigenes Verzeichnis (Ticket 60), damit
 * gleiche Tab-Kennungen zweier Rechner sich nie treffen. Lesen legt keines an.
 */
export function terminalViews(computer: Pick<Computer, 'id'>): ReadonlyMap<string, TerminalView> {
  return viewsByComputer.get(computer.id) ?? NO_VIEWS;
}

/** Trägt die Ansicht eines Tabs bei seinem Rechner ein. */
export function addTerminalView(computer: Pick<Computer, 'id'>, tabId: string, view: TerminalView): void {
  let views = viewsByComputer.get(computer.id);
  if (!views) {
    views = new Map();
    viewsByComputer.set(computer.id, views);
  }
  views.set(tabId, view);
}

/** Trägt die Ansicht eines Tabs wieder aus; mit der letzten Ansicht verschwindet das Verzeichnis des Rechners. */
export function removeTerminalView(computer: Pick<Computer, 'id'>, tabId: string): void {
  const views = viewsByComputer.get(computer.id);
  if (!views) return;
  views.delete(tabId);
  if (views.size === 0) viewsByComputer.delete(computer.id);
}

/** Die Kennungen der Rechner, die gerade Terminal-Ansichten haben (für Tests und zur Fehlersuche). */
export function computersWithViews(): string[] {
  return [...viewsByComputer.keys()];
}

/** Die offenen Terminal-Ansichten aller Rechner, etwa für ein neues Design. */
export function allTerminalViews(): TerminalView[] {
  return [...viewsByComputer.values()].flatMap((views) => [...views.values()]);
}

/**
 * Was Tastenkürzel und Menüs vom Terminal eines Tabs brauchen: kopieren, einfügen, entscheiden, wem `Ctrl+C` und
 * `Ctrl+V` gehören, Fokus. Die Ansicht eines eigenen Tabs erfüllt es, ebenso die eines entfernten (Ticket 67).
 */
export interface TerminalHandle {
  copySelection(): unknown;
  paste(): unknown;
  clipboardKey(key: 'copy' | 'paste', shellId: string | undefined): ClipboardKeyAction;
  focus(): void;
}

/**
 * Die Ansicht des angezeigten Tabs eines entfernten Rechners (Ticket 67), seit Ticket 69 mit der Lage ihrer Eingabe für
 * die Hinweise.
 */
interface RemoteTerminalEntry {
  tabId: string | null;
  handle: TerminalHandle;
  geometry?(): TerminalInputGeometry | null;
}

/** Die Ansicht des angezeigten Tabs je entferntem Rechner (Ticket 67); ein entfernter Rechner hat höchstens eine. */
const remoteTerminals = new Map<string, RemoteTerminalEntry>();

/** Trägt die Ansicht eines entfernten Rechners ein; liefert, wie man sie wieder austrägt. */
export function addRemoteTerminal(computer: Pick<Computer, 'id'>, entry: RemoteTerminalEntry): () => void {
  remoteTerminals.set(computer.id, entry);
  return () => {
    if (remoteTerminals.get(computer.id) === entry) remoteTerminals.delete(computer.id);
  };
}

/**
 * Das Terminal eines Tabs dieses Rechners: beim eigenen seine Ansicht, beim entfernten die Ansicht, wenn sie gerade
 * diesen Tab zeigt.
 */
export function terminalHandle(computer: Pick<Computer, 'id'>, tabId: string | null): TerminalHandle | undefined {
  if (!tabId) return undefined;
  const own = terminalViews(computer).get(tabId);
  if (own) return own;
  const remote = remoteTerminals.get(computer.id);
  return remote && remote.tabId === tabId ? remote.handle : undefined;
}

/**
 * Wo die Eingabe im Terminal eines Tabs dieses Rechners steht (Tickets 32 und 69): beim eigenen in seiner Ansicht, beim
 * entfernten in der Ansicht, wenn sie gerade diesen Tab zeigt.
 */
export function terminalGeometry(computer: Pick<Computer, 'id'>, tabId: string | null): TerminalInputGeometry | null {
  if (!tabId) return null;
  const own = terminalViews(computer).get(tabId);
  if (own) return own.inputGeometry();
  const remote = remoteTerminals.get(computer.id);
  return remote && remote.tabId === tabId ? (remote.geometry?.() ?? null) : null;
}

/** Gibt dem Terminal eines Tabs dieses Rechners den Fokus. */
export function focusTerminal(computer: Pick<Computer, 'id'>, tabId: string | null): void {
  terminalHandle(computer, tabId)?.focus();
}

/**
 * Gibt ein Ereignis des Kerns eines Rechners an die Ansicht des Tabs weiter: Ausgabe, Ende, Hinweis im Terminal und
 * Verlauf zum Wiederherstellen. Fordert der Kern den Verlauf an, antworten die Ansichten ihm mit ihrem serialisierten
 * Inhalt. Nur Ansichten dieses Rechners bekommen es. Liefert, ob das Ereignis den Terminals galt.
 */
export function deliverToTerminals(computer: Computer, event: ComputerEvent): boolean {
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
    // Neustart der Shell und wer Anfragen beantwortet (Ticket 66), beides an seiner Stelle in der Ausgabe.
    case 'restart':
      views.get(event.tabId)?.restart();
      return true;
    case 'mirror':
      views.get(event.tabId)?.mirror(event.on, event.seq, event.wantState === true);
      return true;
    // Die Grösse eines steuernden Gasts, an ihrer Stelle in der Ausgabe (Ticket 67).
    case 'resize':
      views.get(event.tabId)?.resizeFromKernel(event.cols, event.rows);
      return true;
    // Wer steuert, gilt für die Ansichten sofort, vor allem, was danach kommt; die Oberfläche bekommt es auch.
    case 'control':
      for (const view of views.values()) view.setFollowing(event.controller.side !== 'local');
      return false;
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

type TerminalInputListener = (computerId: string, tabId: string, data: string) => void;
const inputListeners = new Set<TerminalInputListener>();

/**
 * Meldet eine Eingabe des Nutzers im Terminal eines Tabs, bevor sie an den Kern geht: Tasten und Einfügen, nicht die
 * Antworten, die xterm.js selbst schickt. Der Sprach-Knopf muss sie kennen (Ticket 81).
 */
export function notifyTerminalInput(computer: Pick<Computer, 'id'>, tabId: string, data: string): void {
  for (const listener of inputListeners) listener(computer.id, tabId, data);
}

/** Hört auf Eingaben in allen Terminals aller Rechner; liefert, wie man wieder aufhört. */
export function onTerminalInput(listener: TerminalInputListener): () => void {
  inputListeners.add(listener);
  return () => inputListeners.delete(listener);
}

type TerminalChangeListener = (computerId: string, tabId: string, output: boolean) => void;
const changeListeners = new Set<TerminalChangeListener>();

/**
 * Meldet, dass sich im Terminal eines Tabs etwas geändert hat, das die Lage seiner Eingabe betreffen kann: Ausgabe,
 * Cursor, Scrollen, Grösse oder Schrift. Die Hinweise weichen damit der Eingabe aus (Ticket 32).
 * @param output das Programm hat etwas ausgegeben; nur das belegt, dass es läuft (Ticket 81)
 */
export function notifyTerminalChange(computer: Pick<Computer, 'id'>, tabId: string, output = false): void {
  for (const listener of changeListeners) listener(computer.id, tabId, output);
}

/** Hört auf Änderungen in allen Terminals aller Rechner; liefert, wie man wieder aufhört. */
export function onTerminalChange(listener: TerminalChangeListener): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}
