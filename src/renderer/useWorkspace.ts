import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type {
  AccountLogin,
  BusyTab,
  Computer,
  ComputerSnapshot,
  Controller,
  GroupSnapshot,
  KeepAwakeState,
  Settings,
  ShellOption,
  TabSnapshot,
  TaskCapture,
  TasksSnapshot,
  TasksView,
  ToastSnapshot,
  UsageSnapshot,
} from '../shared/types';
import { ownApi, ownComputer, type OwnComputer } from './ownComputer';
import { deliverToTerminals } from './terminal/terminalViews';

/** Was die Oberfläche vom Zustand des Kerns anzeigt. */
export interface WorkspaceView {
  /** Alle Tabs in der Reihenfolge der Leiste; die Tabs einer Gruppe stehen zusammen. */
  tabs: TabSnapshot[];
  /** Die Gruppen (Ticket 36), in der Reihenfolge der Leiste. */
  groups: GroupSnapshot[];
  activeTabId: string | null;
  settings: Settings;
  /** Die erkannten Shells, in der Reihenfolge des Pfeil-Menüs. */
  shells: ShellOption[];
  /** Die Standard-Shell, so wie der Kern sie aus der Einstellung ableitet. */
  defaultShellId: string;
  /** Benutzerordner, zur Anzeige eines leeren Standardordners. */
  homeDir: string;
  /** Die Hinweise unten rechts, ältester zuerst. */
  toasts: ToastSnapshot[];
  /** Modell, Kosten und Limits für den Fuss der Seitenleiste (Tickets 38 und 77). */
  usage: UsageSnapshot;
  /** Listen, Aufgaben und die Ansicht des Aufgaben-Tabs (Ticket 44). */
  tasks: TasksSnapshot;
  /** Der Anmeldestand der Claude-Konten (Ticket 53), nach Kennung. */
  accountLogins: Record<string, AccountLogin>;
  /** Wer die Tabs dieses Rechners steuert (Ticket 67): der Rechner selbst oder ein Gast. */
  controller: Controller;
  /** Wachhalten aus beiden Gründen (Ticket 70), für den Tooltip des Schalters in der Titelleiste. */
  keepAwake: KeepAwakeState;
}

/** Eine offene Rückfrage des Kerns vor dem Schliessen: diese Tabs schliessen, in `busy` läuft noch etwas. */
export interface CloseQuestion {
  tabIds: string[];
  busy: BusyTab[];
}

/**
 * Hält die Anzeige mit dem Kern eines Rechners im Gleichstand (Ticket 60): zuerst der Schnappschuss, danach die
 * Änderungsereignisse. Ausgabe, Ende, Hinweise und Verlauf gehen direkt an die Terminal-Ansichten dieses Rechners;
 * fordert der Kern den Verlauf an, antworten sie mit ihrem serialisierten Inhalt. Befehle gehen an denselben Rechner.
 * Liefert `null`, solange der Schnappschuss noch nicht da ist. Seit Ticket 65 für den eigenen Rechner, der auch
 * Einstellungen, Aufgaben und Hinweise liefert; einem entfernten folgt `useComputerView`.
 * @param computer der Rechner, dessen Kern die Anzeige folgt
 * @param onGroupCreated über „Neue Gruppe“ ist diese Gruppe entstanden (Ticket 36); sie geht ins Umbenennen
 * @param onShowTask „Aufgabe zeigen“ (Ticket 47): Die Übersicht klappt diese Aufgabe auf und zeigt sie
 * @param onTaskCaptured Claude hat eine Aufgabe neu erfasst (Ticket 50): oben rechts kommt die Kurzmeldung
 */
export function useWorkspace(
  computer: OwnComputer,
  onGroupCreated: (groupId: string) => void,
  onShowTask: (taskId: string) => void,
  onTaskCaptured: (capture: TaskCapture) => void,
): {
  view: WorkspaceView | null;
  /** Benennt einen Tab um und zeigt den neuen Namen sofort; der Kern bestätigt mit dem nächsten Ereignis. */
  renameTab(tabId: string, name: string): void;
  /** Benennt eine Gruppe um und zeigt den neuen Namen sofort; der Kern bestätigt mit dem nächsten Ereignis. */
  renameGroup(groupId: string, name: string): void;
  /**
   * Ändert die Ansicht des Aufgaben-Tabs (Ticket 44) und zeigt sie sofort, etwa die Breite nach dem Ziehen der
   * Trennlinie; der Kern bestätigt mit dem nächsten Ereignis `tasks`.
   */
  changeTasksView(patch: Partial<TasksView>): void;
  /** Die offene Rückfrage vor dem Schliessen; eine neue ersetzt sie. */
  closeQuestion: CloseQuestion | null;
  /** Antwort auf die Rückfrage: Bestätigt schliesst der Kern ihre Tabs, sonst bleiben alle offen. */
  answerCloseQuestion(question: CloseQuestion, confirmed: boolean): void;
} {
  const [view, setView] = useState<WorkspaceView | null>(null);
  const [closeQuestion, setCloseQuestion] = useState<CloseQuestion | null>(null);
  // Wechselt der Rechner, gehört der bisherige Stand nicht zu ihm: noch während des Zeichnens verwerfen, damit kein Bild
  // die Tabs des alten Rechners unter dem neuen zeigt. Ihre Ansichten entstünden sonst dort neu und meldeten ihm
  // „Ansicht bereit“. Bis der Schnappschuss des neuen da ist, liefert der Hook `null`.
  const [viewOf, setViewOf] = useState(computer.id);
  if (viewOf !== computer.id) {
    setViewOf(computer.id);
    setView(null);
    setCloseQuestion(null);
  }
  const groupCreated = useRef(onGroupCreated);
  groupCreated.current = onGroupCreated;
  const showTask = useRef(onShowTask);
  showTask.current = onShowTask;
  const taskCaptured = useRef(onTaskCaptured);
  taskCaptured.current = onTaskCaptured;

  useEffect(() => {
    /** Erst nach dem Schnappschuss werden Ereignisse angewendet; frühere stecken schon darin. */
    let loaded = false;
    let disposed = false;
    /** Die Tabs des zuletzt angewendeten Stands, um zu erkennen, ob ein Ereignis Tabs wegnimmt. */
    let shownTabIds = new Set<string>();

    // Zuerst abonnieren, dann den Schnappschuss holen: So geht kein Ereignis verloren.
    const unsubscribe = computer.onEvent((event) => {
      if (!loaded) return;
      if (deliverToTerminals(computer, event)) return;
      switch (event.type) {
        case 'tabs': {
          const update = () =>
            setView(
              (current) =>
                current && { ...current, tabs: event.tabs, groups: event.groups, activeTabId: event.activeTabId },
            );
          const ids = new Set(event.tabs.map((t) => t.id));
          const removes = [...shownTabIds].some((id) => !ids.has(id));
          shownTabIds = ids;
          // Nimmt das Ereignis Tabs weg, zeichnet die Oberfläche sofort. Sonst kann React es mit dem nächsten Ereignis
          // zusammen zeichnen: Öffnet `Ctrl+Shift+Z` einen eben geschlossenen Tab gleich wieder (etwa nach „Gruppe
          // schliessen“ Tab für Tab), bliebe seine alte Ansicht stehen, er bekäme keine neue und meldete nie „Ansicht
          // bereit“; seine Shell startete nie.
          if (removes) flushSync(update);
          else update();
          return;
        }
        case 'groupCreated':
          groupCreated.current(event.groupId);
          return;
        case 'showTask':
          showTask.current(event.taskId);
          return;
        case 'taskCaptured':
          taskCaptured.current(event.capture);
          return;
        case 'toasts':
          setView((current) => current && { ...current, toasts: event.toasts });
          return;
        case 'usage':
          setView((current) => current && { ...current, usage: event.usage });
          return;
        case 'tasks':
          setView((current) => current && { ...current, tasks: event.tasks });
          return;
        case 'accountLogins':
          setView((current) => current && { ...current, accountLogins: event.logins });
          return;
        case 'settings':
          setView(
            (current) => current && { ...current, settings: event.settings, defaultShellId: event.defaultShellId },
          );
          return;
        case 'askClose':
          setCloseQuestion({ tabIds: event.tabIds, busy: event.busy });
          return;
        case 'control':
          setView((current) => current && { ...current, controller: event.controller });
          return;
        case 'keepAwake':
          setView((current) => current && { ...current, keepAwake: event.state });
          return;
      }
    });

    void computer.loadSnapshot().then((snapshot) => {
      if (disposed) return;
      loaded = true;
      shownTabIds = new Set(snapshot.tabs.map((t) => t.id));
      // Die gespeicherten Tabs zeigen; ihre Shells startet der Kern, sobald die Ansichten bereit sind.
      setView({
        tabs: snapshot.tabs,
        groups: snapshot.groups,
        activeTabId: snapshot.activeTabId,
        settings: snapshot.settings,
        shells: snapshot.shells,
        defaultShellId: snapshot.defaultShellId,
        homeDir: snapshot.homeDir,
        toasts: snapshot.toasts,
        usage: snapshot.usage,
        tasks: snapshot.tasks,
        accountLogins: snapshot.accountLogins,
        controller: snapshot.controller,
        keepAwake: snapshot.keepAwake,
      });
    });

    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [computer]);

  const renameTab = useCallback((tabId: string, name: string) => {
    const trimmed = name.trim();
    setView((current) => {
      if (!current || !trimmed) return current;
      return { ...current, tabs: current.tabs.map((t) => (t.id === tabId ? { ...t, name: trimmed } : t)) };
    });
    if (trimmed) computer.send({ type: 'renameTab', tabId, name: trimmed });
  }, [computer]);

  const renameGroup = useCallback((groupId: string, name: string) => {
    const trimmed = name.trim();
    setView((current) => {
      if (!current || !trimmed) return current;
      return { ...current, groups: current.groups.map((g) => (g.id === groupId ? { ...g, name: trimmed } : g)) };
    });
    if (trimmed) computer.send({ type: 'renameGroup', groupId, name: trimmed });
  }, [computer]);

  // Die Aufgaben gehören immer zum eigenen Rechner.
  const changeTasksView = useCallback((patch: Partial<TasksView>) => {
    setView((current) => current && { ...current, tasks: { ...current.tasks, view: { ...current.tasks.view, ...patch } } });
    ownComputer.send({ type: 'tasksViewChange', patch });
  }, []);

  const answerCloseQuestion = useCallback((question: CloseQuestion, confirmed: boolean) => {
    setCloseQuestion((current) => (current === question ? null : current));
    if (confirmed) computer.send({ type: 'closeTabs', tabIds: question.tabIds });
  }, [computer]);

  return { view, renameTab, renameGroup, changeTasksView, closeQuestion, answerCloseQuestion };
}

/** Was ein entfernter Rechner nur dem Gast meldet, der den Befehl gab (Ticket 67). */
export interface ComputerViewEvents {
  /** Über „Neue Gruppe“ ist diese Gruppe entstanden; sie geht ins Umbenennen. */
  onGroupCreated?(groupId: string): void;
  /** Rückfrage vor dem Schliessen: In diesen Tabs läuft noch etwas. */
  onAskClose?(question: CloseQuestion): void;
}

/**
 * Hält die Anzeige mit einem entfernten Rechner im Gleichstand (Ticket 65): zuerst der Schnappschuss, danach jeder neue
 * Stand, der den bisherigen ganz ersetzt. Ereignisse zum Terminal eines Tabs gehen wie beim eigenen Rechner an die
 * Ansichten dieses Rechners. Ohne Rechner und solange der Schnappschuss nicht da ist `null`; wechselt der Rechner,
 * verwirft der Hook den alten Stand noch während des Zeichnens. Seit Ticket 67 kommen die Rückfrage vor dem Schliessen
 * und eine neue Gruppe über `events`.
 */
export function useComputerView(computer: Computer | null, events: ComputerViewEvents = {}): ComputerSnapshot | null {
  const [view, setView] = useState<ComputerSnapshot | null>(null);
  const eventsRef = useRef(events);
  eventsRef.current = events;
  const id = computer?.id ?? null;
  const [viewOf, setViewOf] = useState(id);
  if (viewOf !== id) {
    setViewOf(id);
    setView(null);
  }

  useEffect(() => {
    if (!computer) return;
    let loaded = false;
    let disposed = false;
    // Zuerst abonnieren, dann den Schnappschuss holen: So geht kein Stand verloren.
    const unsubscribe = computer.onEvent((event) => {
      if (!loaded) return;
      if (deliverToTerminals(computer, event)) return;
      if (event.type === 'snapshot') setView(event.snapshot);
      else if (event.type === 'groupCreated') eventsRef.current.onGroupCreated?.(event.groupId);
      else if (event.type === 'askClose') eventsRef.current.onAskClose?.({ tabIds: event.tabIds, busy: event.busy });
    });
    void computer.loadSnapshot().then((snapshot) => {
      if (disposed) return;
      loaded = true;
      setView(snapshot);
    });
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [computer]);

  return view;
}

/**
 * Meldet einem Rechner, ob das Fenster im Vordergrund und ob es sichtbar ist. Heute bekommt das der eigene Rechner; die
 * Stelle nimmt den Rechner entgegen, damit später auch ein entfernter die Meldungen bekommen kann (Ticket 60).
 * @param shown ob das Fenster gerade diesen Rechner zeigt (Ticket 65); sonst gilt es für ihn nie als im Vordergrund, und
 *   keiner seiner Tabs gilt als angeschaut
 */
export function useWindowReports(computer: Computer, shown = true): void {
  // Der Kern muss wissen, ob das Fenster im Vordergrund ist: Nur dann gilt der aktive Tab als angeschaut
  // („fertig“ verschwindet, Hinweise braucht es keine). Gemeldet beim Laden und bei jedem Wechsel.
  useEffect(() => {
    const report = (foreground: boolean) => computer.send({ type: 'windowForeground', foreground: foreground && shown });
    const onFocus = () => report(true);
    const onBlur = () => report(false);
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    report(document.hasFocus());
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
    };
  }, [computer, shown]);

  // Der Countdown der „fertig“-Hinweise läuft, solange das Fenster sichtbar ist, auch ohne Fokus (Ticket 33). Chromium
  // setzt die Seite auf „hidden“, wenn das Fenster minimiert, versteckt oder ganz verdeckt ist und wenn der Bildschirm
  // gesperrt oder aus ist. Gemeldet beim Laden und bei jedem Wechsel.
  // Solange der Hauptprozess die Bremse für den Stand des Spiegels gelöst hat (Ticket 66), meldet sich die Seite immer als
  // sichtbar; danach bittet er um eine neue Meldung.
  useEffect(() => {
    const report = () => computer.send({ type: 'windowVisible', visible: document.visibilityState === 'visible' });
    document.addEventListener('visibilitychange', report);
    const stopNudge = ownApi.onReportVisible(report);
    report();
    return () => {
      document.removeEventListener('visibilitychange', report);
      stopNudge();
    };
  }, [computer]);
}

/**
 * Ob die Seite sichtbar ist (`document.visibilityState`): nicht minimiert, nicht verdeckt, Bildschirm an (Ticket 66). Nach
 * einer gelösten Bremse fragt sie neu.
 */
export function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() => document.visibilityState === 'visible');
  useEffect(() => {
    const update = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', update);
    const stopNudge = ownApi.onReportVisible(update);
    update();
    return () => {
      document.removeEventListener('visibilitychange', update);
      stopNudge();
    };
  }, []);
  return visible;
}

/** Ob das Fenster im Vordergrund ist (den Fokus hat), für einen entfernten Rechner (Ticket 67). */
export function useWindowFocus(): boolean {
  const [focused, setFocused] = useState(() => document.hasFocus());
  useEffect(() => {
    const onFocus = () => setFocused(true);
    const onBlur = () => setFocused(false);
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    setFocused(document.hasFocus());
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
    };
  }, []);
  return focused;
}
