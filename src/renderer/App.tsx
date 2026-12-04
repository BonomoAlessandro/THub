import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_REMINDER_TIME } from '../shared/taskDates';
import { timeline } from '../shared/timeline';
import { openTasks, runShortcut, takesSharedKey, taskActions } from './commands';
import { WheelSteps } from './fontSize';
import { Palette } from './palette/Palette';
import type { PaletteContext } from './palette/paletteEntries';
import { isPopupOpen } from './popup/popups';
import { SettingsDialog } from './settings/SettingsDialog';
import { ShortcutsDialog } from './settings/ShortcutsDialog';
import { resolveShortcut, resolveWheel, type ShortcutAction } from './shortcuts';
import { CloseDialog } from './tabs/CloseDialog';
import { TabBar, type RenameTarget } from './tabs/TabBar';
import { tasksDue } from './tasks/tasksOverview';
import { useTasksOverview } from './tasks/useTasksOverview';
import { TerminalArea } from './terminal/TerminalArea';
import { TaskCapturedNotes, useTaskCaptured } from './toasts/TaskCapturedNotes';
import { Toasts } from './toasts/Toasts';
import { UsageBar } from './usage/UsageBar';
import { usageBarTab } from './usage/accountBar';
import { focusTerminal } from './terminal/terminalViews';
import { useMinuteClock } from './useMinuteClock';
import { useWorkspace } from './useWorkspace';

/**
 * Das Fenster: Tab-Leiste oben, darunter die Terminal-Fläche (im Aufgaben-Tab mit der Übersicht links), in Claude-Tabs
 * ganz unten der Verbrauchsbalken, unten rechts die Hinweise, oben rechts die Kurzmeldungen „Aufgabe erfasst“; darüber
 * bei Bedarf die Befehlspalette, die Einstellungen, die Übersicht der Tastenkürzel oder die Rückfrage vor dem Schliessen.
 */
export function App() {
  /** Was gerade umbenannt wird: ein Tab oder eine Gruppe (Ticket 36). */
  const [renaming, setRenaming] = useState<RenameTarget | null>(null);
  // Aufgeklappte Aufgabe und Scroll-Lage der Übersicht überstehen einen Tab-Wechsel (Ticket 46).
  const tasksOverview = useTasksOverview();
  // Die Kurzmeldungen „Aufgabe erfasst“ oben rechts (Ticket 50).
  const captured = useTaskCaptured();
  // Eine über „Neue Gruppe“ entstandene Gruppe geht sofort ins Umbenennen. „Aufgabe zeigen“ aus einer Erinnerung (Ticket
  // 47) oder einer Kurzmeldung klappt die Aufgabe in der Übersicht auf, sobald der Aufgaben-Tab sie zeigt.
  const { view, renameTab, renameGroup, changeTasksView, closeQuestion, answerCloseQuestion } = useWorkspace(
    (groupId) => setRenaming({ kind: 'group', id: groupId }),
    tasksOverview.show,
    captured.add,
  );
  // Für die Handler ausserhalb von React (Tastenkürzel): immer der zuletzt angezeigte Zustand.
  const viewRef = useRef(view);
  viewRef.current = view;
  // Der Aufgaben-Tab heisst fest „Aufgaben“ (Ticket 44): F2, Doppelklick, Menü und Palette benennen ihn nicht um.
  const startRename = useCallback((target: RenameTarget) => {
    if (target.kind === 'tab' && viewRef.current?.tabs.find((t) => t.id === target.id)?.special) return;
    setRenaming(target);
  }, []);
  const startRenameTab = useCallback((tabId: string) => startRename({ kind: 'tab', id: tabId }), [startRename]);
  const startRenameGroup = useCallback((groupId: string) => setRenaming({ kind: 'group', id: groupId }), []);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** „Konten verwalten …“ in der Leiste (Ticket 54) öffnet die Einstellungen beim Abschnitt „Claude-Konten“. */
  const [settingsSection, setSettingsSection] = useState<'accounts' | null>(null);
  /** Die offene Übersicht der Tastenkürzel und woher sie kam: Aus den Einstellungen geht es danach dorthin zurück. */
  const [shortcutsFrom, setShortcutsFrom] = useState<'palette' | 'settings' | null>(null);

  const finishRename = useCallback(
    (target: RenameTarget, name: string | null) => {
      setRenaming(null);
      if (name !== null && target.kind === 'tab') renameTab(target.id, name);
      if (name !== null && target.kind === 'group') renameGroup(target.id, name);
      // Danach geht der Fokus zurück ins Terminal.
      focusTerminal(viewRef.current?.activeTabId ?? null);
    },
    [renameTab, renameGroup],
  );

  const closeSettings = useCallback(() => {
    setSettingsOpen(false);
    setSettingsSection(null);
    focusTerminal(viewRef.current?.activeTabId ?? null);
  }, []);

  const manageAccounts = useCallback(() => {
    setSettingsSection('accounts');
    setSettingsOpen(true);
  }, []);

  // Die Palette übergibt den Fokus ans Terminal, bevor ein gewählter Befehl läuft; der kann ihn weitergeben (etwa an
  // einen Dialog oder das Umbenennen).
  const closePalette = useCallback(() => {
    setPaletteOpen(false);
    focusTerminal(viewRef.current?.activeTabId ?? null);
  }, []);

  const showShortcutsFromSettings = useCallback(() => {
    setSettingsOpen(false);
    setSettingsSection(null);
    setShortcutsFrom('settings');
  }, []);

  const closeShortcuts = useCallback(() => {
    if (shortcutsFrom === 'settings') {
      setSettingsOpen(true);
    } else {
      focusTerminal(viewRef.current?.activeTabId ?? null);
    }
    setShortcutsFrom(null);
  }, [shortcutsFrom]);

  // Nach der Rückfrage geht der Fokus ins Terminal: beim Abbrechen in das des aktiven Tabs, beim Schliessen in das des
  // Nachbarn, sobald der Kern ihn aktiv meldet.
  const answerClose = useCallback(
    (confirmed: boolean) => {
      if (!closeQuestion) return;
      answerCloseQuestion(closeQuestion, confirmed);
      focusTerminal(viewRef.current?.activeTabId ?? null);
    },
    [closeQuestion, answerCloseQuestion],
  );

  // Führt ein Tastenkürzel aus; was die Oberfläche selbst zeigt (Umbenennen, Palette), regelt sie hier.
  const runAppShortcut = useCallback((action: ShortcutAction) => {
    runShortcut(action, {
      activeTabId: viewRef.current?.activeTabId ?? null,
      // F2 benennt den aktiven Tab um, auch in einer Gruppe.
      startRename: startRenameTab,
      openPalette: () => setPaletteOpen(true),
    });
  }, [startRenameTab]);

  // Tastenkürzel in der Capture-Phase, also bevor xterm.js die Taste sieht. Solange ein Menü oder
  // Dialog offen ist, gehören die Tasten ihm, in Eingabefeldern dem Feld (auch Ctrl+C und Ctrl+V).
  // Ctrl+C und Ctrl+V nimmt THub nur, wenn es kopiert bzw. einfügt; sonst fängt es sie gar nicht erst ab, und xterm.js
  // schickt `^C` bzw. `^V` ans Programm (Ticket 34).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextField(e.target) || isPopupOpen()) return;
      const view = viewRef.current;
      const action = view ? resolveShortcut(e, (shared) => takesSharedKey(shared, view)) : null;
      if (!action) return;
      e.preventDefault();
      e.stopPropagation();
      runAppShortcut(action);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [runAppShortcut]);

  // Ctrl + Mausrad ändert die Schriftgrösse aller Terminals. Abgefangen wird es überall und vor xterm.js:
  // Sonst scrollte das Terminal mit, und Chromium zoomte die ganze Oberfläche. Solange ein Menü oder
  // Dialog offen ist, ruht es wie die Tastenkürzel.
  useEffect(() => {
    const wheel = new WheelSteps();
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      e.stopPropagation();
      const step = wheel.add(e.deltaY, e.deltaMode);
      const action = step !== 0 && !isPopupOpen() ? resolveWheel(e, step) : null;
      if (action) runAppShortcut(action);
    };
    window.addEventListener('wheel', onWheel, { capture: true, passive: false });
    return () => window.removeEventListener('wheel', onWheel, { capture: true });
  }, [runAppShortcut]);

  // Was die Befehle der Palette brauchen; neu nur, wenn sich Tabs, Gruppen oder das Wachhalten ändern.
  const tabs = view?.tabs;
  const groups = view?.groups;
  const activeTabId = view?.activeTabId ?? null;
  const keepAwakeOn = view?.settings.keepAwake ?? false;
  const keepAwakeMode = view?.settings.keepAwakeMode ?? 'system';
  const paletteContext = useMemo<PaletteContext>(
    () => ({
      tabs: tabs ?? [],
      groups: groups ?? [],
      activeTabId,
      startRename: startRenameTab,
      startRenameGroup,
      openSettings: () => setSettingsOpen(true),
      openShortcuts: () => setShortcutsFrom('palette'),
      keepAwake: { on: keepAwakeOn, mode: keepAwakeMode },
    }),
    [tabs, groups, activeTabId, keepAwakeOn, keepAwakeMode, startRenameTab, startRenameGroup],
  );

  // Zeitleiste und Zahl am Knopf „Aufgaben“ (Ticket 45): neu mit jedem Ereignis `tasks` und zu Beginn jeder Minute, ohne
  // Meldungen des Kerns. So rutscht eine Aufgabe um Mitternacht nach „Heute“, und eine Frist wird pünktlich überfällig.
  // Die Uhr gibt nur den Takt; gerechnet wird mit der Zeit beim Rechnen, damit ein Ereignis `tasks` nie mit einer bis zu
  // einer Minute alten Zeit zeichnet.
  const minute = useMinuteClock();
  const taskItems = view?.tasks.tasks;
  const reminderTime = view?.tasks.reminderTime ?? DEFAULT_REMINDER_TIME;
  const { tasksTimeline, tasksNow } = useMemo(
    () => {
      const now = Date.now();
      return { tasksTimeline: timeline(taskItems ?? [], reminderTime, now), tasksNow: now };
    },
    // `minute` löst nur das Neurechnen aus.
    [taskItems, reminderTime, minute],
  );
  if (!view) return null;

  // Ein inzwischen geschlossener Tab, eine verschwundene Gruppe wird nicht mehr umbenannt.
  const renamingNow =
    renaming &&
    (renaming.kind === 'tab'
      ? view.tabs.some((t) => t.id === renaming.id)
      : view.groups.some((g) => g.id === renaming.id))
      ? renaming
      : null;

  // Der Verbrauchsbalken (Ticket 38) steht unter jedem Claude-Tab, auch einem pausierten und dem Aufgaben-Tab, und seit
  // Ticket 54 ohne Schalter; in normalen Terminals reicht das Terminal bis unten. Kommt oder geht er, passt das Terminal
  // seine Grösse an (TerminalArea).
  const activeTab = view.tabs.find((t) => t.id === view.activeTabId);
  const barTab = usageBarTab(view.tabs, view.activeTabId);
  // Im Aufgaben-Tab (Ticket 44) steht links die Übersicht, rechts das Terminal mit Claude.
  const tasksActive = activeTab?.special === 'tasks';

  return (
    <>
      <TabBar
        tabs={view.tabs}
        groups={view.groups}
        activeTabId={view.activeTabId}
        shells={view.shells}
        defaultShellId={view.defaultShellId}
        renaming={renamingNow}
        onStartRename={startRename}
        onFinishRename={finishRename}
        onOpenSettings={() => setSettingsOpen(true)}
        tasksActive={tasksActive}
        tasksDue={tasksDue(tasksTimeline)}
        onOpenTasks={openTasks}
        keepAwake={view.settings.keepAwake}
        keepAwakeMode={view.settings.keepAwakeMode}
        accounts={view.settings.claudeAccounts}
      />
      <TerminalArea
        tabs={view.tabs}
        activeTabId={view.activeTabId}
        fontSize={view.settings.fontSize}
        tasks={
          tasksActive
            ? {
                view: view.tasks.view,
                onChange: changeTasksView,
                timeline: tasksTimeline,
                now: tasksNow,
                reminderTime,
                lists: view.tasks.lists,
                tasks: view.tasks.tasks,
                generalListId: view.tasks.generalListId,
                actions: taskActions,
                overview: tasksOverview,
              }
            : null
        }
      />
      {barTab && (
        <UsageBar
          usage={view.usage}
          tab={barTab}
          tabs={view.tabs}
          accounts={view.settings.claudeAccounts}
          logins={view.accountLogins}
          onManageAccounts={manageAccounts}
        />
      )}
      <Toasts
        toasts={view.toasts}
        tabs={view.tabs}
        groups={view.groups}
        activeTabId={view.activeTabId}
        reminderTime={reminderTime}
      />
      <TaskCapturedNotes
        captured={captured}
        tasks={view.tasks.tasks}
        lists={view.tasks.lists}
        now={tasksNow}
        reminderTime={reminderTime}
      />
      {settingsOpen && (
        <SettingsDialog
          settings={view.settings}
          homeDir={view.homeDir}
          shells={view.shells}
          defaultShellId={view.defaultShellId}
          accountLogins={view.accountLogins}
          tabs={view.tabs}
          toasts={view.toasts}
          initialSection={settingsSection}
          onClose={closeSettings}
          onShowShortcuts={showShortcutsFromSettings}
        />
      )}
      {shortcutsFrom && <ShortcutsDialog onClose={closeShortcuts} />}
      {paletteOpen && <Palette context={paletteContext} onClose={closePalette} />}
      {closeQuestion && <CloseDialog question={closeQuestion} onAnswer={answerClose} />}
    </>
  );
}

/**
 * Ein Eingabefeld der Oberfläche (Umbenennen, Suche, die Felder der aufgeklappten Aufgabe; Ticket 46): Seine Tasten
 * gehören ihm, auch Ctrl+C und Ctrl+V. Das Terminal nimmt Tasten über eine versteckte Textarea von xterm.js an; sie
 * zählt nicht, sonst gingen dort keine Tastenkürzel mehr.
 */
function isTextField(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) return true;
  return target instanceof HTMLTextAreaElement && !target.classList.contains('xterm-helper-textarea');
}
