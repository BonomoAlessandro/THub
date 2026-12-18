import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { defaultAccountSettings } from '../shared/accounts';
import { tabCounts } from '../shared/remoteComputers';
import { DEFAULT_REMINDER_TIME } from '../shared/taskDates';
import type { ImportOutcome } from '../shared/dataTransfer';
import { timeline } from '../shared/timeline';
import type { Computer, ComputerSnapshot } from '../shared/types';
import { openTasks, runShortcut, takesSharedKey, taskActions } from './commands';
import { WheelSteps } from './fontSize';
import { ownApi, ownComputer } from './ownComputer';
import { Palette } from './palette/Palette';
import type { SwitcherProps } from './remote/ComputerSwitcher';
import { ownControlBar, remoteControlBar } from './remote/controlText';
import { FolderFieldDialog } from './remote/FolderField';
import { onFolderFieldRequest } from './remote/remoteFolder';
import { RemoteArea } from './remote/RemoteArea';
import { QuitQuestionHost, SleepDialog } from './remote/KeepAwakeDialogs';
import { remoteComputer } from './remote/remoteComputer';
import { sharingIndicator } from './remote/SharingButton';
import {
  ownEntry,
  remoteShown,
  showsOwnTab,
  showsSwitcher,
  switcherDot,
  switcherEntries,
  switchKeyAction,
  switchKeyEnabled,
  switchTargets,
} from './remote/switcher';
import { limitText } from './remote/usageText';
import { useComputers } from './remote/useComputers';
import { useRemote } from './remote/useRemote';
import type { PaletteContext } from './palette/paletteEntries';
import { isPopupOpen } from './popup/popups';
import { useDataTransfer } from './settings/DataTransfer';
import { importOutcomeNotice } from './settings/dataTransferText';
import { SettingsDialog } from './settings/SettingsDialog';
import { FIRST_SETTINGS_SECTION, type SettingsSectionId } from './settings/settingsSections';
import { resolveShortcut, resolveWheel, type ShortcutAction } from './shortcuts';
import { CloseDialog } from './tabs/CloseDialog';
import type { CloseQuestion } from './useWorkspace';
import type { RenameTarget } from './tabs/RenameInput';
import { SideFooter } from './tabs/sidebar/SideFooter';
import { SideTitleBar } from './tabs/sidebar/SideTitleBar';
import { Sidebar } from './tabs/sidebar/Sidebar';
import { closedGroupsOf, sidebarTransfer, useSidebarPrefs } from './tabs/sidebar/sidebarPrefs';
import { TabBar } from './tabs/TabBar';
import { tasksDue } from './tasks/tasksOverview';
import { useTasksOverview } from './tasks/useTasksOverview';
import { TerminalArea } from './terminal/TerminalArea';
import { useTaskCaptured } from './toasts/TaskCapturedNotes';
import { Toasts, type RemoteToastSource } from './toasts/Toasts';
import { TopColumn } from './toasts/TopColumn';
import { useStackPlacement } from './toasts/useStackPlacement';
import { UsageBar } from './usage/UsageBar';
import { usageTab } from './usage/usageAccount';
import { focusTerminal } from './terminal/terminalViews';
import { useMinuteClock } from './useMinuteClock';
import { useComputerView, usePageVisible, useWindowFocus, useWindowReports, useWorkspace } from './useWorkspace';
import { WindowLayout } from './WindowLayout';

/** Was die Tab-Oberfläche vom angezeigten Rechner braucht; der eigene liefert dazu Einstellungen, Aufgaben und Hinweise. */
type ShownView = Pick<
  ComputerSnapshot,
  'tabs' | 'groups' | 'activeTabId' | 'shells' | 'defaultShellId' | 'usage' | 'accountLogins' | 'settings'
>;

/** Ein entfernter Rechner, dessen Stand noch nicht da ist: keine Tabs. */
const NO_TABS: ShownView = {
  tabs: [],
  groups: [],
  activeTabId: null,
  shells: [],
  defaultShellId: '',
  usage: { tabs: {}, limits: {} },
  accountLogins: {},
  settings: { claudeAccounts: defaultAccountSettings() },
};

/**
 * Das Fenster zeigt die Tabs auf eine von zwei Arten, gewählt in den Einstellungen (Ticket 80, `Settings.tabLayout` des
 * eigenen Rechners, Standard die Tab-Leiste):
 * - **Tab-Leiste oben** (`TabBar`, wie bis Version 0.10.0): die Tabs in der Titelleiste, darunter die Terminal-Fläche,
 *   in Claude-Tabs ganz unten der Verbrauchsbalken (`UsageBar`);
 * - **Seitenleiste links** (Ticket 77): oben die Titelleiste mit dem Knopf zum Zuklappen der Seitenleiste
 *   (`SideTitleBar`), darunter links die Seitenleiste bis zum unteren Rand, in Claude-Tabs mit dem Fuss (Konto, Modell,
 *   Limits, Kosten), rechts davon die Terminal-Fläche.
 *
 * In beiden: im Aufgaben-Tab die Übersicht links in der Terminal-Fläche, unten rechts die Hinweise, oben rechts die
 * Kurzmeldungen „Aufgabe erfasst“; darüber bei Bedarf die Befehlspalette, die Einstellungen, die Übersicht der
 * Tastenkürzel oder die Rückfrage vor dem Schliessen. Rechts in der Titelleiste Freigabe, Wachhalten, Aufgaben und
 * Zahnrad (`TitleButtons`), links der Umschalter; der Rest ist freie Fläche zum Verschieben. Ein Wechsel der
 * Darstellung baut die Terminal-Fläche nicht neu auf (`WindowLayout`), und Breite und Zustand der Seitenleiste
 * (`useSidebarPrefs`) bleiben erhalten, auch während die Tab-Leiste gezeigt wird. Was Tabs zeigt oder bedient, bekommt
 * den Rechner hineingereicht, dessen Tabs das Fenster zeigt (Ticket 60).
 *
 * Fernsteuerung (Ticket 65): Ganz links in der Titelleiste wählt der Umschalter, welchen Rechner das Fenster zeigt; THub
 * startet immer mit dem eigenen. Die Terminal-Fläche des eigenen Rechners bleibt beim Umschalten bestehen und wird nur
 * verdeckt; ein entfernter hat eine eigene Fläche. Rechts in der Titelleiste, Einstellungen, Aufgaben, Hinweise, Design
 * und Schriftgrösse gehören immer zum eigenen Rechner, ebenso die Wahl der Darstellung (der Verbrauch in Balken bzw.
 * Fuss ist dagegen der des angezeigten Rechners); Aufgaben-Knopf, `Ctrl+Shift+A`, „Öffnen“ an einer Erinnerung und ein
 * Klick auf einen eigenen Hinweis schalten zu ihm zurück.
 *
 * Steuern (Ticket 67): Umschalten auf einen entfernten Rechner übernimmt die Steuerung; zurück zum eigenen behält sie.
 * Wer nicht steuert, schaut zu: Ein Balken über dem Terminal nennt, wer steuert, mit „Steuerung zurückholen“ bzw.
 * „Steuerung übernehmen“, und was Tabs ändert, geht nicht. Aufgaben, Einstellungen und Wachhalten des eigenen Rechners
 * bleiben bedienbar, auch der Aufgaben-Tab samt seinem Claude.
 *
 * Export und Import (Ticket 82) gehören dem eigenen Rechner: aus den Einstellungen und der Befehlspalette, mit der
 * Rückfrage beim Import über allem. Nach dem Neustart eines Imports nennt eine Kurzmeldung die Sicherung
 * (`importOutcome`, vor dem ersten Zeichnen geholt; die Seitenleiste ist dann schon gesetzt).
 */
export function App({ importOutcome = null }: { importOutcome?: ImportOutcome | null }) {
  /** Was gerade umbenannt wird: ein Tab oder eine Gruppe (Ticket 36). */
  const [renaming, setRenaming] = useState<RenameTarget | null>(null);
  // Aufgeklappte Aufgabe und Scroll-Lage der Übersicht überstehen einen Tab-Wechsel (Ticket 46).
  const tasksOverview = useTasksOverview();
  // Die Kurzmeldungen „Aufgabe erfasst“ oben rechts (Ticket 50).
  const captured = useTaskCaptured();
  /** Zum eigenen Rechner zurückschalten; gesetzt, sobald es `showOwn` gibt (unten). */
  const showOwnRef = useRef<() => void>(() => undefined);
  // Eine über „Neue Gruppe“ entstandene Gruppe geht sofort ins Umbenennen. „Aufgabe zeigen“ aus einer Erinnerung (Ticket
  // 47), ihrer Windows-Benachrichtigung oder einer Kurzmeldung klappt die Aufgabe in der Übersicht auf, sobald der
  // Aufgaben-Tab sie zeigt; zeigt das Fenster einen entfernten Rechner, schaltet es dafür zum eigenen zurück (Ticket 65).
  const { view: ownView, renameTab, renameGroup, changeTasksView, closeQuestion, answerCloseQuestion } = useWorkspace(
    ownComputer,
    (groupId) => setRenaming({ kind: 'group', id: groupId }),
    (taskId) => {
      showOwnRef.current();
      tasksOverview.show(taskId);
    },
    captured.add,
  );
  // Fernsteuerung (Ticket 62): `null`, wenn es sie nicht gibt; dann fehlt ihr Bereich in den Einstellungen.
  const remote = useRemote();
  // Breite und Zustand der Seitenleiste (Ticket 77), gespeichert von der Oberfläche.
  const sidebar = useSidebarPrefs();
  // Die Rechner, die dieser steuern kann (Ticket 65); `null` ohne Fernsteuerung.
  const computers = useComputers();

  // ---------- Der angezeigte Rechner (Ticket 65) ----------

  /** Kennung des angezeigten Rechners; THub startet immer mit dem eigenen, damit niemandem die Steuerung entgeht. */
  const [shownId, setShownId] = useState(ownComputer.id);
  /** Das Menü des Umschalters ist offen; `viaKeyboard` über `Ctrl+Shift+R` oder Enter. */
  const [switcherMenu, setSwitcherMenu] = useState<{ viaKeyboard: boolean } | null>(null);
  const shownRemote = shownId === ownComputer.id ? null : shownId;
  // Den Namen eines Rechners, der aus der Liste verschwindet (Kopplung entfernt), kennt das Fenster weiter.
  const names = useRef(new Map<string, string>());
  for (const entry of computers?.computers ?? []) names.current.set(entry.id, entry.name);
  const shownEntry = shownRemote ? computers?.computers.find((c) => c.id === shownRemote) : undefined;
  const remoteName = shownRemote ? (shownEntry?.name ?? names.current.get(shownRemote) ?? '') : '';
  const remoteComputerShown = useMemo(
    () => (shownRemote ? remoteComputer(shownRemote, names.current.get(shownRemote) ?? '') : null),
    [shownRemote],
  );
  // Ticket 70: Rückfrage vor dem Aussetzen des Wachhaltens eines entfernten Rechners.
  const [sleepAsk, setSleepAsk] = useState<{ id: string; name: string } | null>(null);
  // Die Rückfrage vor dem Schliessen beim entfernten Rechner bekommt nur, wer steuert (Ticket 67).
  const [remoteQuestion, setRemoteQuestion] = useState<CloseQuestion | null>(null);
  // „Ordner wählen …“ beim entfernten Rechner (Ticket 68): das Feld „Ordner auf Zuhause“ für diesen Rechner.
  const [folderFieldFor, setFolderFieldFor] = useState<string | null>(null);
  useEffect(() => onFolderFieldRequest((requested) => setFolderFieldFor(requested.id)), []);
  const remoteView = useComputerView(remoteComputerShown, {
    onGroupCreated: (groupId) => setRenaming({ kind: 'group', id: groupId }),
    onAskClose: setRemoteQuestion,
  });
  /** Der Rechner, dessen Tabs das Fenster zeigt. */
  const computer: Computer = remoteComputerShown ?? ownComputer;
  // Wer steuert (Ticket 67): Dieser Rechner den angezeigten entfernten, bzw. ein Gast diesen.
  const controlling = shownEntry?.controlling === true;
  // Verliert dieser Rechner die Steuerung, schliesst sich das Feld „Ordner auf …“ und kommt beim Übernehmen nicht von
  // selbst wieder (Nacharbeit nach dem Review).
  useEffect(() => {
    if (!controlling) setFolderFieldFor(null);
  }, [controlling]);
  const ownController = ownView?.controller ?? { side: 'local' as const };
  const ownWatched = ownController.side === 'guest';
  const ownTasksShown = ownView?.tabs.find((t) => t.id === ownView.activeTabId)?.special === 'tasks';
  // Beim Zuschauen lassen sich die Tabs nur ansehen: einen entfernten Rechner, den dieser nicht steuert, und den eigenen,
  // während ein Gast steuert.
  const viewOnly = computer.remote ? !controlling : ownWatched;
  const shown: ShownView | null = remoteComputerShown ? (remoteView ?? NO_TABS) : ownView;
  // Ticket 71: Beim Tageslimit steht über der Fläche, ab wann es weitergeht.
  const remoteState = shownRemote ? remoteShown(shownEntry, remoteName, computers?.limit) : null;

  const shownRef = useRef({ computer, view: shown, viewOnly });
  shownRef.current = { computer, view: shown, viewOnly };
  const computersRef = useRef(computers);
  computersRef.current = computers;

  /**
   * Zeigt diesen Rechner; schliesst dabei das Menü des Umschalters, ein offenes Umbenennen und eine offene Rückfrage. Ein
   * entfernter Rechner wird dabei übernommen (Ticket 67); zurück zum eigenen behält die Steuerung.
   */
  const switchTo = useCallback((id: string) => {
    setSwitcherMenu(null);
    if (shownRef.current.computer.id === id) return;
    setRenaming(null);
    setRemoteQuestion(null);
    setFolderFieldFor(null);
    setShownId(id);
    if (id !== ownComputer.id) ownApi.sendComputer(id, { type: 'takeControl' });
  }, []);
  const showOwn = useCallback(() => switchTo(ownComputer.id), [switchTo]);
  showOwnRef.current = showOwn;

  /** `Ctrl+Shift+R`: bei genau einem erreichbaren Rechner hin und her, sonst das Menü. */
  const switchComputer = useCallback(() => {
    const action = switchKeyAction(ownComputer.id, computersRef.current, shownRef.current.computer.id);
    if (action?.kind === 'switch') switchTo(action.to);
    else if (action?.kind === 'menu') setSwitcherMenu({ viaKeyboard: true });
  }, [switchTo]);

  // Die Fensterknöpfe von Windows tragen bei einem entfernten Rechner die Farbe seiner Titelleiste.
  useEffect(() => ownApi.showsRemote(shownRemote !== null), [shownRemote]);
  // Holt der Hauptprozess das Fenster für etwas des eigenen Rechners nach vorne (Klick auf eine Windows-Benachrichtigung),
  // zeigt es wieder den eigenen.
  useEffect(() => ownApi.onShowOwn(showOwn), [showOwn]);
  // Vordergrund und Sichtbarkeit meldet die Oberfläche dem eigenen Rechner; zeigt sie einen anderen, gilt für den eigenen
  // Kern kein Tab als angeschaut.
  useWindowReports(ownComputer, shownRemote === null);
  // Welchen entfernten Rechner das Fenster sichtbar zeigt (Ticket 66): Nur dessen aktiver Tab bekommt Bild und Ausgabe,
  // minimiert, verdeckt oder beim eigenen Rechner keiner.
  // Seit Ticket 67 dazu, ob das Fenster im Vordergrund ist: Daraus folgt beim Gastgeber „angeschaut“.
  const pageVisible = usePageVisible();
  const focused = useWindowFocus();
  useEffect(() => ownApi.watchRemote(shownRemote, pageVisible, focused), [shownRemote, pageVisible, focused]);
  // Nach einer gelösten Bremse (Stand für den Spiegel) galten die Meldungen nicht; jetzt noch einmal, auch ohne Wechsel.
  useEffect(
    () =>
      ownApi.onReportVisible(() =>
        ownApi.watchRemote(shownRemote, document.visibilityState === 'visible', document.hasFocus()),
      ),
    [shownRemote],
  );

  // ---------- Bedienung ----------

  // Der Aufgaben-Tab heisst fest „Aufgaben“ (Ticket 44): F2, Doppelklick, Menü und Palette benennen ihn nicht um.
  const startRename = useCallback((target: RenameTarget) => {
    const { view, viewOnly: watching } = shownRef.current;
    if (watching) return;
    if (target.kind === 'tab' && view?.tabs.find((t) => t.id === target.id)?.special) return;
    setRenaming(target);
  }, []);
  const startRenameTab = useCallback((tabId: string) => startRename({ kind: 'tab', id: tabId }), [startRename]);
  const startRenameGroup = useCallback((groupId: string) => startRename({ kind: 'group', id: groupId }), [startRename]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  /**
   * Die offenen Einstellungen und der Bereich, bei dem sie öffnen (Ticket 56); `null` heisst geschlossen. Zahnrad und
   * Befehl „Einstellungen“ öffnen bei „Allgemein“, „Konten verwalten …“ im Fuss (Ticket 54) bei „Claude-Konten“,
   * „Tastenkürzel anzeigen“ bei „Tastenkürzel“.
   */
  const [settingsAt, setSettingsAt] = useState<SettingsSectionId | null>(null);
  const openSettings = useCallback(() => setSettingsAt(FIRST_SETTINGS_SECTION), []);

  /** Gibt dem Terminal des angezeigten Tabs den Fokus. */
  const focusShown = useCallback(() => {
    const { computer: current, view } = shownRef.current;
    focusTerminal(current, view?.activeTabId ?? null);
  }, []);

  const finishRename = useCallback(
    (target: RenameTarget, name: string | null) => {
      setRenaming(null);
      const current = shownRef.current.computer;
      const trimmed = name?.trim() ?? '';
      if (current.remote) {
        // Beim entfernten Rechner (Ticket 67) zeigt der nächste Stand den neuen Namen.
        if (trimmed && target.kind === 'tab') current.send({ type: 'renameTab', tabId: target.id, name: trimmed });
        if (trimmed && target.kind === 'group') current.send({ type: 'renameGroup', groupId: target.id, name: trimmed });
      } else {
        if (name !== null && target.kind === 'tab') renameTab(target.id, name);
        if (name !== null && target.kind === 'group') renameGroup(target.id, name);
      }
      // Danach geht der Fokus zurück ins Terminal.
      focusShown();
    },
    [renameTab, renameGroup, focusShown],
  );

  const closeSettings = useCallback(() => {
    setSettingsAt(null);
    focusShown();
  }, [focusShown]);

  // Export und Import (Ticket 82): mit der Seitenleiste des eigenen Rechners, Kurzmeldungen oben rechts.
  const sidebarPrefsRef = useRef(sidebar.prefs);
  sidebarPrefsRef.current = sidebar.prefs;
  const transfer = useDataTransfer({
    notify: (notice) => captured.addNotice?.(notice),
    sidebar: () => sidebarTransfer(sidebarPrefsRef.current, ownComputer.id),
    onDone: focusShown,
  });
  // Nach dem Neustart eines Imports einmal die Kurzmeldung mit der Sicherung.
  const addNotice = captured.addNotice;
  const outcomeShown = useRef(false);
  useEffect(() => {
    if (!importOutcome || outcomeShown.current || !addNotice) return;
    outcomeShown.current = true;
    addNotice(importOutcomeNotice(importOutcome));
  }, [importOutcome, addNotice]);

  const manageAccounts = useCallback(() => setSettingsAt('accounts'), []);
  // Symbol der Freigabe (Ticket 64): „Einstellungen …“ öffnet beim Bereich „Fernsteuerung“.
  const openRemoteSettings = useCallback(() => setSettingsAt('remote'), []);
  const turnOffSharing = useCallback(() => ownApi.sendRemote({ type: 'setSharing', on: false }), []);
  // Der Aufgaben-Knopf gehört dem eigenen Rechner und schaltet zu ihm zurück (Ticket 65).
  const openOwnTasks = useCallback(() => {
    showOwn();
    openTasks();
  }, [showOwn]);

  // Die Palette übergibt den Fokus ans Terminal, bevor ein gewählter Befehl läuft; der kann ihn weitergeben (etwa an
  // einen Dialog oder das Umbenennen).
  const closePalette = useCallback(() => {
    setPaletteOpen(false);
    focusShown();
  }, [focusShown]);

  // Nach der Rückfrage geht der Fokus ins Terminal: beim Abbrechen in das des aktiven Tabs, beim Schliessen in das des
  // Nachbarn, sobald der Kern ihn aktiv meldet. Die Rückfrage eines entfernten Rechners beantwortet er (Ticket 67).
  const shownQuestion = computer.remote ? remoteQuestion : closeQuestion;
  const answerClose = useCallback(
    (confirmed: boolean) => {
      const current = shownRef.current.computer;
      if (current.remote) {
        if (remoteQuestion && confirmed) current.send({ type: 'closeTabs', tabIds: remoteQuestion.tabIds });
        setRemoteQuestion(null);
      } else {
        if (!closeQuestion) return;
        answerCloseQuestion(closeQuestion, confirmed);
      }
      focusShown();
    },
    [closeQuestion, remoteQuestion, answerCloseQuestion, focusShown],
  );

  // Führt ein Tastenkürzel aus; was die Oberfläche selbst zeigt (Umbenennen, Palette, Umschalter), regelt sie hier.
  const runAppShortcut = useCallback(
    (action: ShortcutAction) => {
      const { computer: current, view } = shownRef.current;
      runShortcut(action, {
        computer: current,
        activeTabId: view?.activeTabId ?? null,
        // F2 benennt den aktiven Tab um, auch in einer Gruppe.
        startRename: startRenameTab,
        openPalette: () => setPaletteOpen(true),
        viewOnly: shownRef.current.viewOnly,
        // Zuschauend erreicht und verlässt der eigene Rechner seinen Aufgaben-Tab auch mit den Kürzeln (Ticket 61).
        navigates: !current.remote,
        showOwn,
        switchComputer,
      });
    },
    [startRenameTab, showOwn, switchComputer],
  );

  // Tastenkürzel in der Capture-Phase, also bevor xterm.js die Taste sieht. Solange ein Menü oder
  // Dialog offen ist, gehören die Tasten ihm, in Eingabefeldern dem Feld (auch Ctrl+C und Ctrl+V).
  // Ctrl+C und Ctrl+V nimmt THub nur, wenn es kopiert bzw. einfügt; sonst fängt es sie gar nicht erst ab, und xterm.js
  // schickt `^C` bzw. `^V` ans Programm (Ticket 34). `Ctrl+Shift+R` gibt es nur mit einem Rechner, den dieser steuern
  // kann (Ticket 65); sonst geht es ans Terminal.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextField(e.target) || isPopupOpen()) return;
      const { computer: current, view } = shownRef.current;
      const options = { remote: switchKeyEnabled(computersRef.current) };
      const action = view ? resolveShortcut(e, (shared) => takesSharedKey(current, shared, view), options) : null;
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

  // Ein Hinweis, der einen eigenen Tab zeigt, schaltet zum eigenen Rechner zurück (Ticket 65); er schickt seine Befehle
  // weiter an den eigenen.
  const toastComputer = useMemo<Computer>(
    () => ({
      ...ownComputer,
      send: (command) => {
        if (showsOwnTab(command)) showOwn();
        ownComputer.send(command);
      },
    }),
    [showOwn],
  );

  // ---------- Hinweise anderer Rechner (Ticket 69) ----------

  /** Ein Rechner war beim Klick auf seinen Hinweis nicht mehr erreichbar: sein Name, bis die Meldung geschlossen ist. */
  const [unreachable, setUnreachable] = useState<string | null>(null);
  /**
   * Klick auf einen Hinweis eines entfernten Rechners: umschalten, übernehmen, den Tab zeigen. Ist er inzwischen nicht
   * mehr erreichbar, sagt THub das, statt umzuschalten.
   */
  const openRemoteToast = useCallback(
    (computerId: string, toastId: string) => {
      const entry = computersRef.current?.computers.find((c) => c.id === computerId);
      if (!entry?.live) {
        setUnreachable(entry?.name ?? names.current.get(computerId) ?? '');
        return;
      }
      setUnreachable(null);
      // Umschalten übernimmt; zeigt das Fenster ihn schon, ohne zu steuern, übernimmt der Klick selbst.
      const shownAlready = shownRef.current.computer.id === computerId;
      switchTo(computerId);
      if (shownAlready && !entry.controlling) ownApi.sendComputer(computerId, { type: 'takeControl' });
      ownApi.sendComputer(computerId, { type: 'openToast', toastId });
    },
    [switchTo],
  );
  // Die Hinweise jedes entfernten Rechners mit dem Rechner, an den ihre Befehle gehen; ein Klick geht über oben.
  const remoteToasts = useMemo<RemoteToastSource[]>(
    () =>
      (computers?.computers ?? []).flatMap((entry) =>
        entry.toasts?.length
          ? [
              {
                computerId: entry.id,
                computerName: entry.name,
                toasts: entry.toasts,
                computer: {
                  ...remoteComputer(entry.id, entry.name),
                  send: (command) => {
                    if (command.type === 'openToast') openRemoteToast(entry.id, command.toastId);
                    else ownApi.sendComputer(entry.id, command);
                  },
                },
              },
            ]
          : [],
      ),
    [computers, openRemoteToast],
  );
  // Die Kurzmeldung „Aufgabe erfasst auf Zuhause“, wenn dieser Rechner dort steuert.
  const addRemoteCapture = captured.addRemote;
  useEffect(
    () =>
      ownApi.onComputerEvent((computerId, event) => {
        if (event.type === 'guestTaskCaptured') addRemoteCapture?.(names.current.get(computerId) ?? '', event.title);
      }),
    [addRemoteCapture],
  );

  // Was die Befehle der Palette brauchen; neu nur, wenn sich Tabs, Gruppen, Rechner oder das Wachhalten ändern.
  const tabs = shown?.tabs;
  const groups = shown?.groups;
  const activeTabId = shown?.activeTabId ?? null;
  // Lage der Hinweise unten rechts (weicht der Eingabe im sichtbaren Tab aus, Tickets 32 und 35) und der Spalte oben
  // rechts mit Erinnerungen und Kurzmeldungen; beide teilen sich die Höhe (Ticket 73).
  const notePlacement = useStackPlacement(computer, activeTabId);
  const keepAwakeOn = ownView?.settings.keepAwake ?? false;
  const keepAwakeMode = ownView?.settings.keepAwakeMode ?? 'system';
  // Tab-Leiste oben oder Seitenleiste links (Ticket 80), wie der eigene Rechner es eingestellt hat.
  const tabLayout = ownView?.settings.tabLayout ?? 'tabbar';
  const targets = useMemo(() => switchTargets(ownComputer.id, computers, shownId), [computers, shownId]);
  const paletteContext = useMemo<PaletteContext>(
    () => ({
      computer,
      tabs: tabs ?? [],
      groups: groups ?? [],
      activeTabId,
      startRename: startRenameTab,
      startRenameGroup,
      openSettings,
      openShortcuts: () => setSettingsAt('shortcuts'),
      keepAwake: { on: keepAwakeOn, mode: keepAwakeMode },
      tabLayout,
      exportData: transfer.exportData,
      importData: transfer.importData,
      viewOnly,
      showOwn,
      switchTargets: targets,
      switchTo,
    }),
    [
      computer,
      tabs,
      groups,
      activeTabId,
      keepAwakeOn,
      keepAwakeMode,
      tabLayout,
      transfer.exportData,
      transfer.importData,
      startRenameTab,
      startRenameGroup,
      openSettings,
      viewOnly,
      showOwn,
      targets,
      switchTo,
    ],
  );

  // Zeitleiste und Zahl am Knopf „Aufgaben“ (Ticket 45): neu mit jedem Ereignis `tasks` und zu Beginn jeder Minute, ohne
  // Meldungen des Kerns. So rutscht eine Aufgabe um Mitternacht nach „Heute“, und eine Frist wird pünktlich überfällig.
  // Die Uhr gibt nur den Takt; gerechnet wird mit der Zeit beim Rechnen, damit ein Ereignis `tasks` nie mit einer bis zu
  // einer Minute alten Zeit zeichnet.
  const minute = useMinuteClock();
  const taskItems = ownView?.tasks.tasks;
  const reminderTime = ownView?.tasks.reminderTime ?? DEFAULT_REMINDER_TIME;
  const { tasksTimeline, tasksNow } = useMemo(
    () => {
      const now = Date.now();
      return { tasksTimeline: timeline(taskItems ?? [], reminderTime, now), tasksNow: now };
    },
    // `minute` löst nur das Neurechnen aus.
    [taskItems, reminderTime, minute],
  );
  // Zählung des eigenen Rechners für Menü und Punkt des Umschalters.
  const ownTabs = ownView?.tabs;
  const ownCounts = useMemo(() => tabCounts(ownTabs ?? []), [ownTabs]);
  // Die zugeklappten Gruppen des angezeigten Rechners in der Seitenleiste (Ticket 77).
  const sidebarPrefs = sidebar.prefs;
  const closedGroups = useMemo(() => closedGroupsOf(sidebarPrefs, computer.id), [sidebarPrefs, computer.id]);
  if (!ownView || !shown) return null;

  // Ein inzwischen geschlossener Tab, eine verschwundene Gruppe wird nicht mehr umbenannt.
  const renamingNow =
    renaming &&
    (renaming.kind === 'tab'
      ? shown.tabs.some((t) => t.id === renaming.id)
      : shown.groups.some((g) => g.id === renaming.id))
      ? renaming
      : null;

  // Mit der Tab-Leiste steht der Verbrauchsbalken (Ticket 38) unter jedem Claude-Tab, auch einem pausierten und dem
  // Aufgaben-Tab, und seit Ticket 54 ohne Schalter; in normalen Terminals reicht das Terminal bis unten. Kommt oder
  // geht er, passt das Terminal seine Grösse an (TerminalArea). Mit der Seitenleiste stehen dieselben Angaben in ihrem
  // Fuss, und das Terminal reicht immer bis unten (`WindowLayout`).
  const barTab = usageTab(shown.tabs, shown.activeTabId);
  // Im Aufgaben-Tab (Ticket 44) steht links die Übersicht, rechts das Terminal mit Claude; nur beim eigenen Rechner.
  const tasksActive = ownTasksShown;
  // Zuschauen (Ticket 67): Am eigenen Rechner lassen sich der Aufgaben-Tab und, während er angezeigt ist, jeder andere
  // wählen (zurück zum gemeinsamen Tab); der Aufgaben-Tab bleibt samt seinem Claude bedienbar.
  const ownTasksId = ownView.tabs.find((t) => t.special === 'tasks')?.id;
  const canActivate = computer.remote ? undefined : (tabId: string) => tabId === ownTasksId || tasksActive;
  const ownBar = ownControlBar(ownController);
  const remoteBar = remoteView && remoteState ? remoteControlBar(remoteView.controller, remoteName, controlling) : null;

  const own = ownEntry(ownComputer.id, ownComputer.name, ownCounts);
  const switcher: Omit<SwitcherProps, 'onHover'> | null = showsSwitcher(computers)
    ? {
        shownName: shownRemote ? remoteName : ownComputer.name,
        entries: switcherEntries(own, computers, shownId),
        dot: switcherDot(own, computers, shownId),
        // Ticket 71: das Tageslimit bei Cloudflare, mit der Uhrzeit, ab der es weitergeht.
        notice: computers.limit ? limitText(computers.limit.resumeAt) : null,
        menu: switcherMenu,
        onToggleMenu: (viaKeyboard) => setSwitcherMenu((open) => (open ? null : { viaKeyboard })),
        onCloseMenu: () => {
          setSwitcherMenu(null);
          focusShown();
        },
        onChoose: switchTo,
        // Ticket 70: Einschalten sofort, Ausschalten erst nach der Rückfrage.
        onKeepAwake: (id, keep) => {
          setSwitcherMenu(null);
          if (keep) ownApi.sendComputer(id, { type: 'pauseKeepAwake', pause: false });
          else setSleepAsk({ id, name: names.current.get(id) ?? '' });
        },
      }
    : null;

  // Die Tab-Oberfläche gehört zu ihrem Rechner (Schlüssel mit `computer.id`, je Teil ein eigener, denn Geschwister brauchen
  // verschiedene): Wechselt er, verschwinden Titel-, Tab- bzw. Seitenleiste, Balken bzw. Fuss und Menüs des alten,
  // bevor die des neuen entstehen. Die Terminal-Fläche des eigenen Rechners bleibt bestehen und ist nur verdeckt,
  // solange ein anderer angezeigt wird; sie steht in beiden Darstellungen an derselben Stelle (Ticket 80).
  const titleButtons = {
    onOpenSettings: openSettings,
    tasksActive: tasksActive && !shownRemote,
    tasksDue: tasksDue(tasksTimeline),
    onOpenTasks: openOwnTasks,
    keepAwake: ownView.settings.keepAwake,
    keepAwakeMode: ownView.settings.keepAwakeMode,
    keepAwakeState: ownView.keepAwake,
    sharing: sharingIndicator(remote?.machines),
    onTurnOffSharing: turnOffSharing,
    onOpenRemoteSettings: openRemoteSettings,
  };
  const faded = remoteState !== null && remoteState.kind !== 'live';
  return (
    <>
      <WindowLayout
        layout={tabLayout}
        tabBar={() => (
          <TabBar
            key={`${computer.id}:tabs`}
            computer={computer}
            tabs={shown.tabs}
            groups={shown.groups}
            activeTabId={shown.activeTabId}
            shells={shown.shells}
            defaultShellId={shown.defaultShellId}
            renaming={renamingNow}
            onStartRename={startRename}
            onFinishRename={finishRename}
            accounts={shown.settings.claudeAccounts}
            switcher={switcher}
            viewOnly={viewOnly}
            canActivate={canActivate}
            faded={faded}
            {...titleButtons}
          />
        )}
        sideTitleBar={() => (
          <SideTitleBar
            key={`${computer.id}:titlebar`}
            computer={computer}
            activeTabId={shown.activeTabId}
            collapsed={sidebar.prefs.collapsed}
            onToggleSidebar={sidebar.toggleCollapsed}
            switcher={switcher}
            {...titleButtons}
          />
        )}
        sidebar={() => (
          <Sidebar
            key={`${computer.id}:sidebar`}
            computer={computer}
            tabs={shown.tabs}
            groups={shown.groups}
            activeTabId={shown.activeTabId}
            shells={shown.shells}
            defaultShellId={shown.defaultShellId}
            renaming={renamingNow}
            onStartRename={startRename}
            onFinishRename={finishRename}
            accounts={shown.settings.claudeAccounts}
            viewOnly={viewOnly}
            canActivate={canActivate}
            faded={faded}
            width={sidebar.prefs.width}
            collapsed={sidebar.prefs.collapsed}
            onResize={sidebar.setWidth}
            closedGroups={closedGroups}
            onToggleGroup={(groupId) =>
              sidebar.toggleGroup(
                computer.id,
                groupId,
                shown.groups.map((g) => g.id),
              )
            }
            footer={
              // Der Fuss (Ticket 77): in einem Claude-Tab Konto mit Wechsel, Modell, Limits und Kosten des angezeigten
              // Rechners; er steht statt des Verbrauchsbalkens.
              <SideFooter
                key={`${computer.id}:foot`}
                computer={computer}
                onManageAccounts={manageAccounts}
                viewOnly={viewOnly}
                collapsed={sidebar.prefs.collapsed}
                now={tasksNow}
                usage={shown.usage}
                tabs={shown.tabs}
                activeTabId={shown.activeTabId}
                accounts={shown.settings.claudeAccounts}
                logins={shown.accountLogins}
              />
            }
          />
        )}
        usageBar={
          barTab
            ? () => (
                <UsageBar
                  key={`${computer.id}:usage`}
                  computer={computer}
                  usage={shown.usage}
                  tab={barTab}
                  tabs={shown.tabs}
                  accounts={shown.settings.claudeAccounts}
                  logins={shown.accountLogins}
                  onManageAccounts={manageAccounts}
                  viewOnly={viewOnly && barTab.special === undefined}
                />
              )
            : null
        }
      >
        <TerminalArea
          key={`${ownComputer.id}:terminals`}
          computer={ownComputer}
          tabs={ownView.tabs}
          activeTabId={ownView.activeTabId}
          fontSize={ownView.settings.fontSize}
          hidden={shownRemote !== null}
          voiceButton={ownView.settings.voiceButton}
          watched={ownBar ? { bar: ownBar, onReclaim: () => ownComputer.send({ type: 'takeControl' }) } : null}
          tasks={
            tasksActive
              ? {
                  view: ownView.tasks.view,
                  onChange: changeTasksView,
                  timeline: tasksTimeline,
                  now: tasksNow,
                  reminderTime,
                  lists: ownView.tasks.lists,
                  tasks: ownView.tasks.tasks,
                  generalListId: ownView.tasks.generalListId,
                  actions: taskActions,
                  overview: tasksOverview,
                }
              : null
          }
        />
        {remoteComputerShown && remoteState && (
          <RemoteArea
            key={`${remoteComputerShown.id}:remote`}
            computer={remoteComputerShown}
            fontSize={ownView.settings.fontSize}
            name={remoteName}
            view={remoteView}
            shown={remoteState}
            onBack={showOwn}
            controlling={controlling}
            bar={remoteBar}
            onTake={() => remoteComputerShown.send({ type: 'takeControl' })}
          />
        )}
      </WindowLayout>
      <Toasts
        key={`${toastComputer.id}:toasts`}
        computer={toastComputer}
        toasts={ownView.toasts}
        tabs={ownView.tabs}
        groups={ownView.groups}
        activeTabId={ownView.activeTabId}
        remote={remoteToasts}
        placement={{ computer, activeTabId: shown.activeTabId }}
        stack={notePlacement.stack}
        unreachable={unreachable === null ? null : { name: unreachable, onDismiss: () => setUnreachable(null) }}
      />
      <TopColumn
        computer={toastComputer}
        toasts={ownView.toasts}
        reminderTime={reminderTime}
        captured={captured}
        tasks={ownView.tasks.tasks}
        lists={ownView.tasks.lists}
        now={tasksNow}
        onShowOwn={showOwn}
        column={notePlacement.column}
      />
      {settingsAt && (
        <SettingsDialog
          settings={ownView.settings}
          homeDir={ownView.homeDir}
          shells={ownView.shells}
          defaultShellId={ownView.defaultShellId}
          accountLogins={ownView.accountLogins}
          tabs={ownView.tabs}
          toasts={ownView.toasts}
          initialSection={settingsAt}
          remote={remote}
          onExport={transfer.exportData}
          onImport={transfer.importData}
          onClose={closeSettings}
        />
      )}
      {transfer.dialog}
      {paletteOpen && <Palette context={paletteContext} onClose={closePalette} />}
      {shownQuestion && <CloseDialog question={shownQuestion} onAnswer={answerClose} />}
      {sleepAsk && (
        <SleepDialog
          name={sleepAsk.name}
          onAnswer={(sleep) => {
            if (sleep) ownApi.sendComputer(sleepAsk.id, { type: 'pauseKeepAwake', pause: true });
            setSleepAsk(null);
            focusShown();
          }}
        />
      )}
      {remoteComputerShown && folderFieldFor === remoteComputerShown.id && controlling && (
        <FolderFieldDialog
          computer={remoteComputerShown}
          cwd={shown.tabs.find((t) => t.id === shown.activeTabId)?.cwd ?? ''}
          onClose={() => {
            setFolderFieldFor(null);
            focusShown();
          }}
        />
      )}
      <QuitQuestionHost />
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
