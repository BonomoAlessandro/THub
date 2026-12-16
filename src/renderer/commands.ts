// Befehle der Oberfläche, die mehrere Wege auslösen: Tastenkürzel, Maus und Befehlspalette. Tab-Befehle gehen an den
// Kern, Kopieren und Einfügen ans Terminal; was die Oberfläche selbst zeigt (Umbenennen, Palette), meldet sie über
// `UiActions`. Befehle zu Tabs gehen an den Rechner, dessen Tabs gezeigt werden, und bekommen ihn hineingereicht
// (Ticket 60); Schriftgrösse, Aufgaben, Wachhalten, Standardordner und Version gehören immer zum eigenen Rechner.
// Beim Zuschauen (Ticket 67: die Tabs eines Rechners, den ein anderer steuert) lassen sich die Tabs nur ansehen
// (`UiActions.viewOnly`); ein Versuch lässt den Balken aufleuchten.

import type { ListColor } from '../shared/tasks';
import {
  FONT_SIZE,
  type Computer,
  type KeepAwakeMode,
  type TabLayout,
  type TaskEdit,
  type WorkspaceSnapshot,
} from '../shared/types';
import { ownApi, ownComputer } from './ownComputer';
import type { ShortcutAction } from './shortcuts';
import { versionLabel } from './version';
import { notifyDenied } from './remote/controlText';
import { requestFolderField } from './remote/remoteFolder';
import { runningShellId } from './terminal/clipboardKeys';
import { focusTerminal, terminalHandle } from './terminal/terminalViews';

/** Was die Oberfläche selbst anzeigt; der Rest geht an den Kern. */
export interface UiActions {
  /** Der Rechner, dessen Tabs gezeigt werden: Befehle zu Tabs gehen an ihn. */
  computer: Computer;
  /** Der aktive Tab, auf den sich Schliessen, Umbenennen, Kopieren und Einfügen beziehen. */
  activeTabId: string | null;
  /** Den Namen dieses Tabs bearbeiten (wie Doppelklick). */
  startRename(tabId: string): void;
  openPalette(): void;
  /**
   * Die Tabs lassen sich nur ansehen (Ticket 65; seit Ticket 67 beim Zuschauen): Kürzel, die Tabs ändern, tun nichts und
   * lassen den Balken aufleuchten; was den eigenen Rechner betrifft, geht.
   */
  viewOnly?: boolean;
  /**
   * Beim Zuschauen am eigenen Rechner (Ticket 67) gehen die Kürzel zum Wechseln des Tabs trotzdem an den Kern: Er lässt
   * damit den Aufgaben-Tab erreichen und verlassen (Ticket 61) und übergeht den Rest.
   */
  navigates?: boolean;
  /** Zum eigenen Rechner zurückschalten, etwa vor „Aufgaben öffnen“ (Ticket 65). */
  showOwn?(): void;
  /** `Ctrl+Shift+R`: Rechner wechseln (Ticket 65). */
  switchComputer?(): void;
}

/** Kürzel, die nur den angezeigten Tab wechseln. */
const NAVIGATES: ReadonlySet<ShortcutAction['type']> = new Set(['nextTab', 'previousTab', 'tabAt']);

/** Was ein Kürzel tut, das Tabs ändert, auch das Einfügen ins Programm; nur ansehen geht ohne sie. */
const CHANGES_TABS: ReadonlySet<ShortcutAction['type']> = new Set([
  'newTab',
  'closeTab',
  'reopenTab',
  'paste',
  'nextTab',
  'previousTab',
  'tabAt',
  'renameTab',
]);

/** Ob ein Kürzel nur Tabs ansieht oder den eigenen Rechner betrifft und deshalb auch beim nur Ansehen geht. */
export function worksViewOnly(action: ShortcutAction): boolean {
  return !CHANGES_TABS.has(action.type);
}

/** Führt ein Tastenkürzel aus. */
export function runShortcut(action: ShortcutAction, ui: UiActions): void {
  const { computer } = ui;
  const activeId = ui.activeTabId;
  if (ui.viewOnly && !worksViewOnly(action) && !(ui.navigates && NAVIGATES.has(action.type))) {
    notifyDenied();
    return;
  }
  switch (action.type) {
    case 'newTab':
      newTab(computer);
      return;
    // Der Kern schliesst sofort oder fragt erst zurück.
    case 'closeTab':
      if (activeId) closeTab(computer, activeId);
      return;
    case 'reopenTab':
      computer.send({ type: 'reopenClosedTab' });
      return;
    case 'copy':
      void terminalHandle(computer, activeId)?.copySelection();
      return;
    case 'paste':
      void terminalHandle(computer, activeId)?.paste();
      return;
    case 'nextTab':
      computer.send({ type: 'activateRelativeTab', offset: 1 });
      return;
    case 'previousTab':
      computer.send({ type: 'activateRelativeTab', offset: -1 });
      return;
    case 'tabAt':
      computer.send({ type: 'activateTabAt', index: action.index });
      return;
    case 'renameTab':
      if (activeId) ui.startRename(activeId);
      return;
    // Die Schriftgrösse aller Terminals speichert der Kern des eigenen Rechners; er meldet sie zurück, dann passen sich
    // die Terminals an.
    case 'fontSize':
      ownComputer.send({ type: 'stepFontSize', step: action.step });
      return;
    case 'resetFontSize':
      ownComputer.send({ type: 'updateSettings', patch: { fontSize: FONT_SIZE.default } });
      return;
    case 'palette':
      ui.openPalette();
      return;
    // Die Aufgaben gehören dem eigenen Rechner: Zeigt das Fenster einen anderen, schaltet es zuerst zurück.
    case 'openTasks':
      ui.showOwn?.();
      openTasks();
      return;
    case 'switchComputer':
      ui.switchComputer?.();
      return;
  }
}

/**
 * Ob THub eine Taste nimmt, die sonst dem Programm im Terminal gehört (`Ctrl+C`, `Ctrl+V`; `shared` in der Tabelle der
 * Kürzel): nur, wenn es im Terminal des aktiven Tabs kopiert bzw. einfügt (`clipboardKeyAction`, Ticket 34). Sonst, und
 * ohne Terminal, geht die Taste unverändert ans Programm. Entschieden wird sofort beim Tastendruck, damit eine
 * durchgelassene Taste ohne Verzögerung und vor den nächsten Tasten ankommt.
 * @param computer der Rechner, dessen Tabs gezeigt werden
 */
export function takesSharedKey(
  computer: Computer,
  action: ShortcutAction,
  workspace: Pick<WorkspaceSnapshot, 'tabs' | 'activeTabId' | 'shells' | 'defaultShellId'>,
): boolean {
  if (action.type !== 'copy' && action.type !== 'paste') return false;
  const tab = workspace.tabs.find((t) => t.id === workspace.activeTabId);
  const terminal = tab && terminalHandle(computer, tab.id);
  if (!terminal) return false;
  const shellId = runningShellId(tab, workspace.shells, workspace.defaultShellId);
  return terminal.clipboardKey(action.type, shellId) !== 'program';
}

/**
 * „Aufgaben öffnen“ (Knopf in der Titelleiste, Ctrl+Shift+A, Befehlspalette; Ticket 44): zum Aufgaben-Tab, oder der Kern
 * legt ihn am Ende der Leiste an.
 */
export function openTasks(): void {
  ownComputer.send({ type: 'openTasks' });
}

/** Eine Aufgabe abhaken (`done`) oder wieder öffnen (Kreis in der Übersicht, Ticket 45). */
export function setTaskDone(taskId: string, done: boolean): void {
  ownComputer.send({ type: 'taskSetDone', taskId, done });
}

/**
 * Was die Übersicht im Aufgaben-Tab an den Kern schickt (Tickets 45 und 46). Der Kern prüft jeden Wert und meldet den
 * neuen Stand mit `tasks`; neue Aufgaben und Listen entstehen nur über Claude.
 */
export interface TaskActions {
  /** Abhaken (`done`) oder wieder öffnen. */
  setDone(taskId: string, done: boolean): void;
  /** Titel, Notiz, Termin, Frist oder Liste von Hand ändern. */
  update(taskId: string, change: TaskEdit): void;
  /** Ohne Rückfrage löschen; der Kern zeigt den Hinweis mit „Rückgängig“. */
  delete(taskId: string): void;
  renameList(listId: string, name: string): void;
  recolorList(listId: string, color: ListColor): void;
  /** Liste samt Aufgaben löschen; die Rückfrage hat die Übersicht schon gestellt. */
  deleteList(listId: string): void;
}

export const taskActions: TaskActions = {
  setDone: setTaskDone,
  update: (taskId, change) => ownComputer.send({ type: 'taskUpdate', taskId, change }),
  delete: (taskId) => ownComputer.send({ type: 'taskDelete', taskId }),
  renameList: (listId, name) => ownComputer.send({ type: 'listRename', listId, name }),
  recolorList: (listId, color) => ownComputer.send({ type: 'listRecolor', listId, color }),
  deleteList: (listId) => ownComputer.send({ type: 'listDelete', listId }),
};

/** Neues Terminal im Standardordner mit der Standard-Shell (`+`, Ctrl+Shift+T). */
export function newTab(computer: Computer): void {
  computer.send({ type: 'createTab' });
}

/**
 * Öffnet den Ordner-Dialog von Windows; der gewählte Ordner bekommt ein neues Terminal („Ordner wählen …“). Beim
 * entfernten Rechner zeigte er die eigenen Ordner; dort öffnet sich das Feld „Ordner auf Zuhause“ (Ticket 68).
 */
export async function pickFolderForNewTab(computer: Computer): Promise<void> {
  if (computer.remote) {
    requestFolderField(computer);
    return;
  }
  const dir = await ownApi.pickDirectory('newTab');
  if (dir) computer.send({ type: 'createTab', cwd: dir });
}

/** Einen Tab schliessen (×, mittlere Maustaste, Ctrl+Shift+W). Läuft darin noch etwas, fragt der Kern erst zurück. */
export function closeTab(computer: Computer, tabId: string): void {
  computer.send({ type: 'requestClose', tabIds: [tabId] });
}

/** Alle Tabs ausser diesem schliessen, mit höchstens einer gemeinsamen Rückfrage des Kerns. */
export function closeOtherTabs(computer: Computer, tabId: string): void {
  computer.send({ type: 'closeOtherTabs', tabId });
}

/**
 * Einen Tab anzeigen (Eintrag der Befehlspalette); ist er schon aktiv, bekommt nur sein Terminal den Fokus. Ein Tab in
 * einer Gruppe wird dabei ihr gewählter Tab; das regelt der Kern.
 */
export function showTab(computer: Computer, tabId: string, activeTabId: string | null): void {
  if (tabId === activeTabId) focusTerminal(computer, tabId);
  else computer.send({ type: 'activateTab', tabId });
}

/**
 * „Neue Gruppe“ (Ticket 36): eine Gruppe mit diesem einzelnen Tab an seiner Stelle. Der Kern meldet sie danach
 * (`groupCreated`), und die Kopfzeile der Gruppe geht ins Umbenennen.
 */
export function createGroup(computer: Computer, tabId: string): void {
  computer.send({ type: 'createGroup', tabId });
}

/** „Aus Gruppe nehmen“: Der Tab steht danach einzeln rechts neben seiner Gruppe. */
export function removeFromGroup(computer: Computer, tabId: string): void {
  computer.send({ type: 'removeTabFromGroup', tabId });
}

/** „Gruppe auflösen“: Die Tabs bleiben offen und stehen einzeln an der Stelle der Gruppe. */
export function dissolveGroup(computer: Computer, groupId: string): void {
  computer.send({ type: 'dissolveGroup', groupId });
}

/** „Neues Terminal“ in der Gruppe: am Ende der Gruppe, im Ordner ihres gewählten Tabs, mit der Standard-Shell. */
export function newTabInGroup(computer: Computer, groupId: string): void {
  computer.send({ type: 'newTabInGroup', groupId });
}

/** Öffnet den Ordner-Dialog von Windows; der gewählte Ordner wird der Standardordner („Ändern …“ in den Einstellungen). */
export async function pickDefaultFolder(): Promise<void> {
  const dir = await ownApi.pickDirectory('defaultCwd');
  if (dir) ownComputer.send({ type: 'updateSettings', patch: { defaultCwd: dir } });
}

/**
 * Rechner wach halten mit dieser Stufe (Pfeil-Menü am Schalter, Befehlspalette): setzt die Stufe und schaltet ein. Ist
 * genau diese Stufe schon an, ändert sich nichts.
 */
export function keepAwake(mode: KeepAwakeMode): void {
  ownComputer.send({ type: 'updateSettings', patch: { keepAwake: true, keepAwakeMode: mode } });
}

/** Schaltet das Wachhalten ein (mit der gewählten Stufe) oder aus (Klick auf den Schalter, „Wachhalten beenden“). */
export function setKeepAwake(on: boolean): void {
  ownComputer.send({ type: 'updateSettings', patch: { keepAwake: on } });
}

/**
 * Zeigt die Tabs oben in der Tab-Leiste oder links in der Seitenleiste (Ticket 80; Befehlspalette, wie „Tabs“ unter
 * „Darstellung“ in den Einstellungen). Die Wahl gehört dem eigenen Rechner, auch wenn das Fenster einen anderen zeigt.
 */
export function setTabLayout(layout: TabLayout): void {
  ownComputer.send({ type: 'updateSettings', patch: { tabLayout: layout } });
}

/**
 * „Version kopieren“ (Klick auf die Versionszeile in den Einstellungen, Befehlspalette): legt die Zeile, etwa
 * „THub 0.2.0“, in die Zwischenablage, zum Einfügen in eine Fehlermeldung. Liefert den kopierten Text.
 */
export async function copyVersion(): Promise<string> {
  const label = versionLabel(await ownApi.loadAppInfo());
  await ownApi.writeClipboard(label);
  return label;
}
