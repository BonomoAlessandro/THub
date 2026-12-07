// Workspace-Kern: besitzt die gesamte Tab-Logik und hängt nur über die Ports von der Aussenwelt ab.
// Der Renderer holt einen Schnappschuss, bekommt danach Änderungsereignisse und schickt Befehle.
// Startaufträge erteilt nur der Kern, und zwar erst, wenn die Ansicht des Tabs bereit ist.

import { randomUUID } from 'node:crypto';
import {
  accountName,
  accountNameProblem,
  accountWithName,
  accountEntries,
  hasAccount,
  hasSeveralAccounts,
  launchAccount,
  sameFolder,
  STANDARD_ACCOUNT_ID,
  type AccountNameProblem,
  type ClaudeAccountSettings,
} from '../../shared/accounts';
import { barEntries, entryTabs, type BarEntry } from '../../shared/barEntries';
import type { LaterChoice } from '../../shared/reminders';
import { isTaskDate } from '../../shared/taskDates';
import { isOpen, LIST_COLORS, tooManyTermine, type ListColor } from '../../shared/tasks';
import type {
  AccountLimits,
  AccountLogin,
  BusyReason,
  BusyTab,
  ClaudeError,
  ClosedTabInfo,
  GroupSnapshot,
  RecentDir,
  ReminderAction,
  Settings,
  TabProcessState,
  TabSnapshot,
  TabStatus,
  TabUsage,
  TaskCapture,
  TaskEdit,
  TasksSnapshot,
  TasksView,
  ToastKind,
  UsageSnapshot,
  WorkspaceEvent,
  WorkspaceSnapshot,
} from '../../shared/types';
import { loginCommand, loginTabName } from './accountLogin';
import { AutostartSync } from './autostart';
import {
  linkAfterHook,
  linkAfterLaunch,
  normalizeDirectory,
  readHook,
  sameLink,
  startsSession,
  type ClaudeAccountRequest,
  type ClaudeAccountResponse,
  type ClaudeLaunchRequest,
  type ClaudeLaunchResponse,
  type ClaudeReceiver,
  type LocalApiInfo,
} from './claude';
import { CwdReportScanner } from './cwdReport';
import { folderName, rememberDir, uniqueName, type NamingContext } from './folders';
import { entryBoundary, groupDisplay } from './groups';
import { findOpenPoints, openPointsContext } from './openPoints';
import {
  KeepAwakeError,
  type AccountStatus,
  type CancelTimer,
  type LogoutResult,
  type KeepAwakeLevel,
  type ProcessInfo,
  type ShellInfo,
  type StartOrder,
  type WorkspacePorts,
} from './ports';
import {
  claudeProcesses,
  ProcessTracker,
  shellProcesses,
  type ProcessTab,
  type ShellRoot,
  type ShellTree,
} from './processRules';
import { projectFolder } from './projectFolder';
import { newSessionCommand, resumeCommand, sessionToResume } from './resume';
import { shellLabel, wslDistribution } from './shellIds';
import {
  applyTasksViewPatch,
  MAX_CLOSED_TABS,
  normalizeSettings,
  normalizeWindow,
  readPersistedState,
  TASKS_TAB_NAME,
  usableSettingsPatch,
  type ClosedTab,
  type PersistedClaudeLink,
  type PersistedGroup,
  type PersistedState,
  type PersistedTab,
  type TasksClaudeSession,
  type WindowState,
} from './schema';
import {
  awaitsAgentReports,
  classifyInput,
  displayedStatus,
  IDLE_CLAUDE,
  shownActivity,
  statusAfterAgentReportsDue,
  statusAfterHook,
  type ClaudeStatus,
} from './tabStatus';
import { TaskReminders } from './taskReminders';
import { TaskCore, type PlacedTask, type TaskChange } from './tasks';
import { callTaskTool, type ToolResult } from './taskTools';
import { STATUS_TOASTS, ToastBoard } from './toasts';
import { mergeLimits, nextTabUsage, readStatusLine } from './usage';
import { placeWindow } from './windowPlacement';

/** So lange wartet das Beenden höchstens auf die Shells. */
const SHUTDOWN_TIMEOUT_MS = 3000;
/** Fensterangaben werden gespeichert, sobald das Fenster so lange nicht mehr verändert wurde. */
const WINDOW_SAVE_DELAY_MS = 500;
/** In diesem Abstand wird der Verlauf von Tabs gesichert, deren Inhalt sich geändert hat. */
const HISTORY_SAVE_INTERVAL_MS = 30_000;
/** So lange wartet das Beenden höchstens auf den Verlauf aus dem Renderer. */
const HISTORY_QUIT_TIMEOUT_MS = 2000;
/** In diesem Abstand fragt der Kern die Prozess-Sonde ab, für alle Tabs zusammen. */
const PROBE_INTERVAL_MS = 1500;
/**
 * So lange wartet das Beenden einer Shell höchstens auf die Prozess-Sonde. Antwortet sie nicht, endet die Shell trotzdem,
 * nur ohne ihre Nachfahren mit eigener Konsole.
 */
const KILL_PROBE_TIMEOUT_MS = 1000;
/**
 * Kommt nach Esc in einem arbeitenden oder wartenden Claude-Tab so lange kein Hook-Ereignis, ruht Claude: Nach
 * einer Unterbrechung oder einer abgelehnten Rückfrage meldet Claude nichts.
 */
const ESC_QUIET_MS = 1500;
/**
 * Nach einer Antwort (Enter oder Ziffer) in einem wartenden Claude-Tab: Kommt so lange weder ein Hook-Ereignis noch
 * ein neuer Nachfahre des Claude-Prozesses, ruht Claude. So endet eine Ablehnung mit „No“ und Enter, nach der Claude
 * nichts meldet; ein bestätigter langer Befehl hält „arbeitet“, weil sein Prozess läuft.
 */
const ANSWER_QUIET_MS = 3000;
/**
 * Frist nach dem Ende der Agenten (Ticket 37): Ruht Claude und steht noch eine Meldung über einen beendeten Agenten im
 * Hintergrund aus (`<task-notification>`), zeigt der Tab so lange noch „arbeitet“. Kommt die Meldung, arbeitet Claude
 * weiter, und das nächste `Stop` entscheidet; sonst ruht der Tab danach bzw. wird grün. Gemessen kamen wartende
 * Meldungen 0,3 bis 0,6 Sekunden nach `Stop` (docs/spikes/claude-hooks.md, „Agenten (Ticket 37)“).
 */
const AGENT_REPORT_QUIET_MS = 3000;
/**
 * So lange wartet der Kern nach einem von THub abgesetzten Fortsetzen auf die Start-Meldung des Starters (Ticket 23).
 * Kommt keine, läuft Claude ohne Erfassung: THUB_STARTER fehlt (Gruppenrichtlinie), `starter.ps1` fehlt oder die lokale
 * Schnittstelle ist nicht erreichbar. Grosszügig bemessen, weil ein langsames Profil den Startbefehl verzögert.
 */
const RESUME_LAUNCH_GRACE_MS = 30_000;
/**
 * So viele Nummern überspringt das Anlegen eines Claude-Kontos höchstens, deren Ordner es schon gibt (Ticket 53). Danach
 * scheitert der Port am vorhandenen Ordner, statt ihn zu übernehmen.
 */
const MAX_SKIPPED_ACCOUNT_FOLDERS = 1000;
/**
 * Frist eines Wechsels des Claude-Kontos (Ticket 54): So lange wartet er höchstens darauf, Claude beenden zu können
 * (Prozess-ID aus `/claude/started`, Claude in einer Abfrage der Sonde), und danach, ab dem Auftrag zum Beenden noch
 * einmal so lange, auf die Ende-Meldung des Starters. Läuft eine Frist ab, gilt der Wechsel als gescheitert, und das
 * Konto des Tabs bleibt.
 */
const ACCOUNT_SWITCH_EXIT_MS = 5000;
/**
 * Fand eine Abfrage der Sonde den Claude-Prozess nicht (etwa eine Abfrage, die schon vor `/claude/started` lief), fragt
 * der Wechsel nach dieser Pause erneut, bis die Frist abläuft.
 */
const ACCOUNT_SWITCH_RETRY_MS = 250;

export interface WorkspaceOptions {
  /** Die erkannten Shells (Shell-Erkennung), in der Reihenfolge des Pfeil-Menüs; mindestens eine. */
  shells: ShellInfo[];
  /**
   * Die laufende lokale Schnittstelle (Ticket 10). Fehlt sie, weil sie sich nicht starten liess, bekommen die
   * Terminals nur THUB_TAB_ID; der Starter erreicht THub nicht und startet claude unverändert.
   */
  localApi?: LocalApiInfo;
  /** Frist für die Start-Meldung nach einem Fortsetzen, in Millisekunden; Standard 30 s. Nur Tests verkürzen sie. */
  resumeLaunchGraceMs?: number;
  /**
   * Der Aufgaben-Ordner `<Datenordner>\aufgaben` (Ticket 42), Ordner der Liste „Allgemein“. Der Hauptprozess legt ihn
   * beim Start an; der Kern legt keine Ordner an.
   */
  tasksFolder: string;
  /**
   * Wo eine verwaltete MCP-Konfiguration von Claude Code läge (`%ProgramFiles%\ClaudeCode\managed-mcp.json`, Ticket 42).
   * Gibt es sie bei einem Start von Claude, nennt `/claude/launch` keine MCP-Konfiguration. Ohne Angabe gibt es keine.
   */
  managedMcpConfig?: string;
}

/** Wie ein neuer Tab angelegt wird. */
export interface NewTabOptions {
  /** Startordner; fehlt er oder gibt es ihn nicht, gilt der Standardordner, sonst der Benutzerordner. */
  cwd?: string;
  /** Kennung der Shell; fehlt sie oder ist sie nicht erkannt, gilt die Standard-Shell. */
  shellId?: string;
}

/**
 * Der Kern. Die Eingänge von Starter und Claude Code (`claudeLaunch`, `claudeStarted`, `claudeExit`,
 * `claudeHook`) beschreibt `ClaudeReceiver`.
 */
export interface Workspace extends ClaudeReceiver {
  /** Vollständiger Zustand für den Renderer. */
  snapshot(): WorkspaceSnapshot;
  /** Änderungsereignisse abonnieren; liefert die Abmeldung. */
  subscribe(listener: (event: WorkspaceEvent) => void): () => void;

  /**
   * Legt einen einzelnen Tab am Ende der Leiste an, nie in einer Gruppe, macht ihn aktiv und liefert seine Kennung
   * (leer, wenn der Kern beendet wird). Der Tab heisst wie sein Startordner, bei Gleichstand mit „ 2“,
   * „ 3“ usw.; der Name ändert sich danach nicht mehr von selbst. Der Startordner kommt an die Spitze
   * der zuletzt benutzten Ordner. Der Tab behält seine Shell, auch über einen Neustart.
   */
  createTab(options?: NewTabOptions): string;
  /**
   * Dupliziert einen Tab (Rechtsklick-Menü): ein neuer Tab rechts neben ihm, auch wenn er nicht aktiv ist, im aktuellen
   * Ordner des Tabs (gibt es ihn nicht mehr, wie beim Start der Shell: Startordner → Standardordner → Benutzerordner),
   * mit derselben Shell und einem automatischen Namen nach dem Ordner. Der neue Tab wird aktiv und startet eine eigene
   * Shell, ohne Verlauf; bei einem Claude-Tab nur das Terminal, ohne Claude-Session. Das Duplikat eines Tabs in einer
   * Gruppe bleibt in der Gruppe, direkt nach dem Original. Liefert seine Kennung, leer für unbekannte Tabs.
   */
  duplicateTab(tabId: string): string;
  /** Leere Namen werden ignoriert. Ein so vergebener Name wird nie automatisch überschrieben. */
  renameTab(tabId: string, name: string): void;
  /**
   * Verschiebt den einzelnen Tab an Position `index` der Leiste (ab 0); gezählt werden die Einträge der Leiste,
   * einzelne Tabs und Gruppen. Die anderen behalten ihre Reihenfolge, der aktive Tab bleibt aktiv. Eine Position
   * ausserhalb der Leiste gilt als das nächste Ende. Die Reihenfolge übersteht einen Neustart, und Ctrl+1 … Ctrl+9
   * (`activateTabAt`) folgen ihr. Ein Tab in einer Gruppe wandert nur mit ihr (`moveGroup`).
   */
  moveTab(tabId: string, index: number): void;
  /**
   * Der aktuelle Ordner des Tabs, wie ihn der Tooltip zeigt: der zuletzt gemeldete, sonst der Startordner. Ihn öffnet
   * „Ordner im Explorer öffnen“; `undefined` für unbekannte Tabs.
   */
  tabFolder(tabId: string): string | undefined;
  /**
   * Zeigt den Tab an; ein pausierter Claude-Tab setzt dabei seine Session fort. Ein Tab in einer Gruppe wird dabei ihr
   * gewählter Tab, wie auf jedem anderen Weg, auf dem er angezeigt wird.
   */
  activateTab(tabId: string): void;
  /**
   * Aktiviert den Eintrag der Leiste `offset` Plätze weiter, über die Enden hinweg im Kreis. Eine Gruppe zählt als ihr
   * gewählter Tab; die anderen Tabs einer Gruppe erreicht man über ihre Liste und die Befehlspalette.
   */
  activateRelativeTab(offset: number): void;
  /**
   * Aktiviert den Eintrag an Position `index` der Leiste (ab 0), eine Gruppe als ihren gewählten Tab; gibt es dort
   * keinen, bleibt alles, wie es ist.
   */
  activateTabAt(index: number): void;

  /**
   * „Aufgaben öffnen“ (Knopf, Ctrl+Shift+A, Befehlspalette; Ticket 44): zeigt den Aufgaben-Tab an, oder er entsteht als
   * einzelner Tab am Ende der Leiste und wird aktiv. Es gibt ihn höchstens einmal. Er heisst fest „Aufgaben“, läuft mit
   * der Standard-Shell im Aufgaben-Ordner und startet dort Claude über den Starter: Er setzt die gemerkte Session des
   * Aufgaben-Tabs fort, wenn sie sich nach den bestehenden Regeln fortsetzen lässt (`sessionToResume`), sonst beginnt er
   * eine neue. Liefert seine Kennung, leer, wenn der Kern beendet wird.
   *
   * Der Aufgaben-Tab lässt sich verschieben, aber nicht umbenennen, nicht gruppieren und nicht duplizieren. Er schliesst
   * ohne Rückfrage und kommt nicht in „Zuletzt geschlossen“. Seine Claude-Session merkt sich der Kern auch über das
   * Schliessen und das Ende von Claude hinaus; nach einem Neustart ist er pausiert wie jeder andere Claude-Tab.
   */
  openTasks(): string;
  /**
   * Ändert die Ansicht des Aufgaben-Tabs (Ticket 44): Breite des Claude-Fensters (Anteil, zwischen 0,15 und 0,85) und ob
   * es eingeklappt ist, dazu Ansicht, Filter und „Erledigte“ der Übersicht. Unbrauchbare Werte ändern nichts. Die Ansicht
   * übersteht einen Neustart; jede Änderung meldet der Kern mit `tasks`.
   */
  tasksViewChange(patch: Partial<TasksView>): void;
  /**
   * Abhaken in der Übersicht (Ticket 45): hakt die Aufgabe ab (`done`) oder öffnet sie wieder. Eine schon erledigte
   * behält ihren Zeitpunkt der Erledigung. Gespeichert wird entprellt wie jede Änderung der Oberfläche; jede Änderung
   * meldet der Kern mit `tasks`. Unbekannte Kennungen und unbrauchbare Werte ändern nichts.
   */
  taskSetDone(taskId: string, done: boolean): void;
  /**
   * Bearbeiten von Hand in der Übersicht (Ticket 46): Titel, Notiz, Termin, Frist und Liste. Der Titel darf nicht leer
   * sein, Termin und Frist sind gültige Angaben oder `null` (entfernt), die Liste ist eine bestehende; ist ein Wert
   * unbrauchbar, ändert sich gar nichts. `acknowledged` bleibt, damit ein neuer Termin die Erinnerung wieder scharf
   * macht (Ticket 47). Gespeichert wird entprellt; jede Änderung meldet der Kern mit `tasks`.
   */
  taskUpdate(taskId: string, change: TaskEdit): void;
  /**
   * Löscht eine Aufgabe ohne Rückfrage (Ticket 46) und zeigt den Hinweis `taskDeleted` mit „Rückgängig“, ohne Tab und
   * unabhängig von „Hinweise im Fenster“. Solange er steht (8 Sekunden mit sichtbarem Fenster), holt `taskRestore` die
   * Aufgabe zurück; danach ist sie endgültig weg.
   */
  taskDelete(taskId: string): void;
  /**
   * „Rückgängig“ (Ticket 46): stellt die gelöschte Aufgabe mit derselben Kennung und demselben Stand wieder her, auch
   * `acknowledged`, und nimmt den Hinweis weg. Ist ihre Liste inzwischen gelöscht, kommt sie nach „Allgemein“. Ohne den
   * Hinweis (abgelaufen, geschlossen) ändert sich nichts.
   */
  taskRestore(taskId: string): void;
  /**
   * Benennt eine Liste von Hand um (Ticket 46). Ein leerer Name oder einer, den eine andere Liste schon trägt (ohne
   * Gross/Klein), ändert nichts; ähnliche Namen sind erlaubt. Der Ordner bleibt, Aufgaben aus dem Projekt landen also
   * weiter in dieser Liste.
   */
  listRename(listId: string, name: string): void;
  /** Gibt einer Liste eine der acht Listenfarben (Ticket 46). */
  listRecolor(listId: string, color: ListColor): void;
  /**
   * Löscht eine Liste samt allen Aufgaben (Ticket 46), ohne Rückgängig; die Rückfrage stellt die Oberfläche. Ein Filter
   * auf diese Liste fällt auf „alle“ zurück. Eine Projekt-Liste oder „Allgemein“ entsteht beim nächsten Erfassen neu.
   */
  listDelete(listId: string): void;
  /**
   * Reaktion auf den Hinweis einer Erinnerung (Ticket 47). „Erledigt“ hakt die Aufgabe ab, „Später“ setzt ihren Termin
   * mit Uhrzeit auf die gewählte Zeit (die Frist bleibt), „Öffnen“ zeigt den Aufgaben-Tab und darin die Aufgabe
   * (Ereignis `showTask`; beim Sammelhinweis nur die Übersicht), `dismiss` schliesst nur. Jede Reaktion quittiert: Danach
   * hält `acknowledged` die Werte, zu denen die Erinnerung gehörte, es ist sofort gespeichert, und Hinweis und
   * Windows-Benachrichtigung sind weg. Ein Hinweis, der nicht mehr steht, und unbrauchbare Werte ändern nichts.
   */
  reminderAction(toastId: string, action: ReminderAction, later?: LaterChoice): void;
  /**
   * Klick auf die Kurzmeldung „Aufgabe erfasst“ (Ticket 50): zeigt die Aufgabe wie „Öffnen“ an einer Erinnerung. Öffnet
   * den Aufgaben-Tab oder springt zu ihm, hebt einen Filter auf, der sie verbirgt (eine erledigte blendet „Erledigte“
   * ein), und meldet `showTask`. Für eine Aufgabe, die es nicht mehr gibt, nur den Aufgaben-Tab.
   */
  showTask(taskId: string): void;

  /**
   * Legt ein weiteres Claude-Konto an (Ticket 53) und liefert seine Kennung (`k1`, `k2` …, nie wiederverwendet), leer bei
   * einem leeren oder vergebenen Namen (ohne Gross/Klein, auch gegenüber dem heutigen Konto); dann zeigt der Kern den
   * Hinweis `accountNotice`. Der Port legt den Ordner im Datenordner an und übernimmt mit `copySettings` settings.json und
   * die persönliche CLAUDE.md vom Standard-Konto. Danach holt der Kern den Anmeldestand des Kontos.
   */
  accountCreate(name: string, copySettings: boolean): string;
  /** Benennt ein Konto um, auch das heutige; ein leerer oder vergebener Name ändert nichts und ergibt einen Hinweis. */
  accountRename(accountId: string, name: string): void;
  /** Macht ein Konto zum Standard-Konto: Neue Sessions ohne passende Regel und der Aufgaben-Tab starten damit. */
  accountSetDefault(accountId: string): void;
  /**
   * Entfernt ein weiteres Konto samt seinen Regeln; war es das Standard-Konto, ist es danach wieder das heutige. Der
   * Ordner bleibt liegen. Nutzt ein offener Tab das Konto (laufende oder fortzusetzende Session), entfernt der Kern nichts
   * und nennt die Tabs im Hinweis `accountNotice`. Das heutige Konto lässt sich nicht entfernen.
   */
  accountRemove(accountId: string): void;
  /**
   * „Anmelden“: öffnet einen neuen Tab „Anmeldung · <Name>“ im Standardordner, der `claude auth login` mit dem
   * Konfigurationsordner des Kontos ausführt, und liefert seine Kennung. Läuft schon eine Anmeldung für das Konto, zeigt
   * er deren Tab. Endet sie, holt der Kern den Anmeldestand neu; der Tab bleibt ein normales Terminal.
   */
  accountLogin(accountId: string): string;
  /**
   * „Abmelden“ über `claude auth logout`, ohne Tab. Eine Warnung von Claude (Widerruf nicht bestätigt) oder ein Fehler
   * kommt als Hinweis `accountNotice`; danach holt der Kern den Anmeldestand neu.
   */
  accountLogout(accountId: string): void;
  /** Holt den Anmeldestand aller Konten neu (beim Öffnen der Einstellungen). */
  accountsRefresh(): void;
  /**
   * Legt eine Regel „Ordner → Konto“ an. Den Ordner gibt es nur einmal (ohne Gross/Klein und abschliessenden Trenner);
   * sonst ändert sich nichts, und der Kern zeigt einen Hinweis. Die Regel gilt für neue Sessions.
   */
  accountRuleAdd(folder: string, accountId: string): void;
  /** Ändert das Konto der Regel für diesen Ordner. */
  accountRuleChange(folder: string, accountId: string): void;
  /** Entfernt die Regel für diesen Ordner. */
  accountRuleRemove(folder: string): void;
  /**
   * Wechselt das Konto eines Claude-Tabs (Ticket 54, Auswahl in der Leiste; die Rückfrage stellt die Oberfläche). Läuft
   * Claude im Tab, beendet der Kern den Claude-Prozess samt Nachfahren (die Shell bleibt), merkt sich nach der
   * Ende-Meldung des Starters das Konto als von Hand gewählt und schreibt den Startbefehl für eine neue Session in die
   * Shell. Endet Claude nicht innert 5 Sekunden, bleibt das Konto, und der Kern zeigt den Hinweis `accountNotice`. Läuft
   * im Tab noch kein Claude (pausiert), gilt das Konto sofort, und der nächste Start beginnt eine neue Session statt die
   * bisherige fortzusetzen. Das alte Gespräch setzt THub nicht mehr fort. Für das Konto, mit dem der Tab schon läuft,
   * für einen unbekannten Tab oder ein unbekanntes Konto und während eines Wechsels ändert sich nichts.
   */
  accountSwitch(tabId: string, accountId: string): void;

  /**
   * „Neue Gruppe“ (Ticket 36): Eine Gruppe mit diesem einzelnen Tab entsteht an seiner Stelle. Sie heisst wie der
   * aktuelle Ordner des Tabs, nach den Regeln der Tab-Namen, bei Gleichstand mit einer anderen Gruppe mit „ 2“ usw.
   * Danach meldet der Kern `groupCreated`, damit der Gruppen-Tab ins Umbenennen geht. Liefert die Kennung der Gruppe,
   * leer für unbekannte Tabs und für Tabs, die schon in einer Gruppe stehen (Gruppen in Gruppen gibt es nicht).
   */
  createGroup(tabId: string): string;
  /**
   * Der Tab kommt ans Ende der Gruppe („In Gruppe „…““, Ziehen auf den Gruppen-Tab), auch aus einer anderen Gruppe.
   * Wird er gerade angezeigt, ist er danach der gewählte Tab seiner neuen Gruppe.
   */
  moveTabToGroup(tabId: string, groupId: string): void;
  /**
   * „Aus Gruppe nehmen“: Der Tab steht danach als einzelner Tab rechts neben der Gruppe. War er ihr letzter Tab,
   * verschwindet die Gruppe, und er bleibt an ihrer Stelle.
   */
  removeTabFromGroup(tabId: string): void;
  /** Leere Namen werden ignoriert. */
  renameGroup(groupId: string, name: string): void;
  /** Verschiebt die Gruppe als Ganzes an Position `index` der Leiste (ab 0), gezählt wie bei `moveTab`. */
  moveGroup(groupId: string, index: number): void;
  /** „Gruppe auflösen“: Die Tabs bleiben offen und stehen in ihrer Reihenfolge einzeln an der Stelle der Gruppe. */
  dissolveGroup(groupId: string): void;
  /** „Gruppe schliessen“: wie `requestClose` für alle Tabs der Gruppe, mit höchstens einer gemeinsamen Rückfrage. */
  closeGroup(groupId: string): void;
  /**
   * „Neues Terminal“ in der Gruppe: ein Tab am Ende der Gruppe, im aktuellen Ordner ihres gewählten Tabs (wie beim
   * Duplizieren: gibt es ihn nicht mehr, Startordner → Standardordner → Benutzerordner), mit der Standard-Shell und einem
   * Namen nach dem Ordner. Er wird angezeigt und damit der gewählte Tab. Liefert seine Kennung, leer für unbekannte
   * Gruppen.
   */
  newTabInGroup(groupId: string): string;
  /**
   * Der Nutzer will diese Tabs schliessen (×, Ctrl+Shift+W, „Andere Tabs schliessen“). Ruhen alle, schliessen sie
   * sofort (`closeTabs`), auch ruhende Claude-Tabs. Wartet Claude in einem davon, arbeitet Claude oder laufen darin
   * Prozesse, schliesst nichts: Der Kern meldet eine einzige Rückfrage (`askClose`) mit den betroffenen Tabs. Massgeblich
   * sind diese Merkmale, nicht das angezeigte Symbol: Ein grüner Tab mit laufendem Dev-Server fragt nach.
   */
  requestClose(tabIds: string[]): void;
  /**
   * „Andere Tabs schliessen“, wie `requestClose`: bei einem einzelnen Tab alle anderen Einträge der Leiste samt Gruppen,
   * bei einem Tab in einer Gruppe die anderen Tabs dieser Gruppe.
   */
  closeOtherTabs(tabId: string): void;
  /**
   * Schliesst die Tabs ohne Rückfrage, in dieser Reihenfolge. Jeder wird eingefroren und kommt mit Name, Shell, Ordnern,
   * Claude-Zuordnung und seiner Gruppe (Kennung, Name, Stelle in der Gruppe) an die Spitze der zuletzt geschlossenen
   * Tabs (höchstens zehn, sie überstehen einen Neustart); ein normaler Tab bekommt dazu seinen aktuellen Verlauf
   * (`requestHistory`). Fällt ein Tab aus der Liste, wird sein Verlauf gelöscht. Die Shell endet samt allen Nachfahren,
   * auch denen mit eigener Konsole. Der zuletzt aktive Ordner jedes Tabs kommt an die Spitze der zuletzt benutzten
   * Ordner.
   *
   * Schliesst sich der gewählte Tab einer Gruppe, wird der nächste Tab der Gruppe gewählt (sonst der vorherige); war die
   * Gruppe aktiv, wird dieser Tab angezeigt. Schliesst sich der letzte Tab einer Gruppe, verschwindet die Gruppe. War
   * ein geschlossener Tab aktiv und bleibt in seiner Gruppe keiner, wird der Nachbar in der Leiste aktiv (eine Gruppe
   * mit ihrem gewählten Tab).
   */
  closeTabs(tabIds: string[]): void;
  /** Wie `closeTabs` für einen Tab. */
  closeTab(tabId: string): void;
  /**
   * Öffnet den zuletzt geschlossenen Tab wieder, mit `tabId` genau diesen. Er kommt an seiner alten Position zurück und
   * wird aktiv, wie nach einem Neustart: ein normaler Tab mit seinem Verlauf im zuletzt aktiven Ordner, ein
   * fortzusetzender Claude-Tab setzt seine Session sofort fort. Liefert seine Kennung, leer, wenn es keinen gibt.
   *
   * Stand er in einer Gruppe, kommt er in sie zurück, an seine alte Stelle in der Gruppe, und wird ihr gewählter Tab.
   * Gibt es die Gruppe nicht mehr, entsteht sie neu mit Namen und Stelle; weitere wieder geöffnete Tabs derselben
   * Gruppe kommen dazu. So holt Ctrl+Shift+Z nach „Gruppe schliessen“ die Gruppe Tab für Tab zurück.
   */
  reopenClosedTab(tabId?: string): string;
  /** Die zuletzt geschlossenen Tabs, neueste zuerst, höchstens zehn. */
  closedTabs(): ClosedTabInfo[];

  /**
   * Die zuletzt benutzten Ordner, neueste zuerst, höchstens acht; nur die, die es noch gibt. Gespeichert
   * bleiben auch die anderen, etwa ein gerade nicht verbundenes Netzlaufwerk.
   */
  recentDirs(): RecentDir[];

  /**
   * Die Ansicht des Tabs ist bereit; erst jetzt startet seine Shell, in dieser Grösse. Ein Tab aus dem
   * gespeicherten Zustand bekommt vorher einmal seinen Verlauf (`restoreHistory`). Fehlt seine Shell auf
   * diesem Rechner, startet er mit der Standard-Shell und zeigt davor einen Hinweis im Terminal; seine
   * Shell-Kennung behält er, damit er wieder mit ihr startet, sobald es sie wieder gibt.
   *
   * Ein fortzusetzender Claude-Tab bekommt keinen Verlauf: Seine Shell startet im Ordner der Session mit dem
   * Startbefehl „Starter mit `--resume <Kennung>`“. Ist er pausiert (`TabSnapshot.paused`), startet er erst, wenn er
   * angezeigt wird; die Grösse merkt sich der Kern bis dahin. Meldet der Starter danach innerhalb von 30 Sekunden
   * keinen Start, läuft Claude ohne Erfassung: Die Claude-Zuordnung fällt weg, die Session läuft in der Shell weiter.
   */
  viewReady(tabId: string, cols: number, rows: number): void;
  resizeTab(tabId: string, cols: number, rows: number): void;
  writeToTab(tabId: string, data: string): void;
  /** Startet eine beendete Shell neu. */
  restartTab(tabId: string): void;

  /**
   * Der Renderer liefert den Verlauf eines Tabs, meist als Antwort auf `requestHistory`. Der Kern
   * sichert ihn sofort. Für geschlossene Tabs wird nichts mehr gesichert.
   */
  saveHistory(tabId: string, content: string): void;

  updateSettings(patch: Partial<Settings>): void;
  /**
   * Schriftgrösse um `step` Schritte (ganze Zahl) grösser oder kleiner, vom aktuellen Stand aus;
   * sie bleibt zwischen 8 und 32.
   */
  stepFontSize(step: number): void;

  /**
   * Wie das Fenster öffnen soll: gespeicherte Grösse, Position und Maximiert-Zustand, geprüft gegen die
   * angeschlossenen Bildschirme. Ohne gespeicherte Angaben maximiert auf dem Hauptbildschirm.
   */
  windowState(): WindowState;
  /**
   * Das Fenster wurde verschoben, in der Grösse geändert, maximiert oder wiederhergestellt.
   * `bounds` ist die normale Grösse und Position, auch im maximierten Zustand.
   * Gespeichert wird entprellt und spätestens beim Beenden.
   */
  windowChanged(state: WindowState): void;
  /**
   * Das Fenster ist im Vordergrund bzw. nicht mehr (der Renderer meldet es beim Laden und bei jedem Wechsel).
   * Bis zur ersten Meldung gilt es als im Hintergrund. Nur im Vordergrund gilt der aktive Tab als angeschaut:
   * Kommt das Fenster mit einem fertigen Claude-Tab nach vorne, verschwinden dessen „fertig“ und sein Hinweis.
   * Auf die Countdowns der Hinweise wirkt der Vordergrund nicht (Ticket 33, siehe `windowVisible`).
   */
  windowForeground(foreground: boolean): void;
  /**
   * Das Fenster ist sichtbar bzw. nicht mehr (der Renderer meldet es beim Laden und bei jedem Wechsel). Nicht sichtbar
   * heisst minimiert, versteckt, von anderen Fenstern ganz verdeckt oder hinter dem Sperrbildschirm. Bis zur ersten
   * Meldung gilt es als nicht sichtbar. Davon hängt nur der Countdown der „fertig“-Hinweise ab (Ticket 33): Er läuft,
   * solange das Fenster sichtbar ist, auch ohne Fokus. Was als angeschaut gilt, entscheidet weiter der Vordergrund.
   */
  windowVisible(visible: boolean): void;

  /**
   * Klick auf einen Hinweis: zeigt seinen Tab an wie `activateTab`. Ein Hinweis mit offenen Punkten verschwindet dabei,
   * auch aus dem gespeicherten Zustand; „wartet“ und „fertig“ verschwinden wie bei jedem Anzeigen des Tabs. Bei einer
   * Erinnerung wie „Öffnen“ (`reminderAction`). Ein Hinweis, der nicht mehr steht, ändert nichts.
   */
  openToast(toastId: string): void;
  /**
   * Nimmt einen Hinweis weg (× am Hinweis), ohne den Tab anzuzeigen; offene Punkte sind damit auch im gespeicherten
   * Zustand weg, eine Erinnerung ist quittiert.
   */
  dismissToast(toastId: string): void;
  /** Die Maus steht auf dem Hinweis bzw. nicht mehr: Solange hält sein Countdown an. */
  holdToast(toastId: string, hold: boolean): void;

  /**
   * THub beendet sich selbst (etwa bei einer Windows-Abmeldung): Die Claude-Zuordnungen werden eingefroren
   * und der Zustand sofort geschrieben. Danach ändern weder Meldungen von Starter und Claude noch das Ende
   * einer Shell die Zuordnungen; sonst käme nach dem Beenden jeder Claude-Tab als normales Terminal zurück.
   */
  freeze(): void;
  /**
   * Friert die Claude-Zuordnungen ein, fordert den Verlauf geänderter Tabs an und wartet darauf höchstens
   * 2 Sekunden, sichert den Zustand und beendet alle Shells samt ihren Nachfahren. Fragt nie nach, auch nicht, wenn
   * Claude gerade arbeitet: Alles kommt beim nächsten Start zurück. Danach nimmt der Kern keine Befehle mehr an.
   */
  shutdown(): Promise<void>;

  /**
   * Windows meldet sich ab oder startet neu: Der Zustand wird sofort und synchron geschrieben. Als
   * Verlauf gilt der zuletzt gesicherte; der Renderer wird nicht gefragt, weil er womöglich nicht mehr
   * antwortet. Wirft, wenn das Schreiben scheitert.
   */
  sessionEnding(): void;
}

export function createWorkspace(ports: WorkspacePorts, options: WorkspaceOptions): Workspace {
  return new WorkspaceCore(
    ports,
    options.shells,
    options.localApi,
    options.resumeLaunchGraceMs ?? RESUME_LAUNCH_GRACE_MS,
    options.tasksFolder,
    options.managedMcpConfig,
  );
}

/** Laufzeit-Angaben eines Tabs; werden nicht gespeichert. */
interface TabRuntime {
  process: TabProcessState;
  /** Grösse der Ansicht; fehlt, solange die Ansicht nicht bereit ist. */
  view?: { cols: number; rows: number };
  /** Kennzeichen des laufenden Prozesses, damit Meldungen früherer Prozesse ins Leere gehen. */
  run?: object;
  pid?: number;
  /** Wann der laufende Prozess gestartet wurde (Uhr des Kerns); für die Prozess-Regeln. */
  startedAt?: number;
  /** Wie der Prozessbaum der laufenden Shell aussieht; für die Prozess-Regeln. */
  tree?: ShellTree;
  /** Prozess-ID von Claude, vom Starter gemeldet; für die Prozess-Regeln. */
  claudePid?: number;
  /**
   * Wann der Starter die Prozess-ID gemeldet hat (Uhr des Kerns). Beim Wechsel des Kontos (Ticket 54) zählt nur ein
   * Prozess mit dieser ID, der nicht später gestartet ist; sonst gehört die ID inzwischen einem anderen.
   */
  claudeStartedAt?: number;
  /** Was Claude tut; bei normalen Tabs „ruht“. */
  claude: ClaudeStatus;
  /** „Fertig, noch nicht angeschaut“: Claude wurde fertig, während der Tab nicht sichtbar war. */
  finished: boolean;
  /**
   * Die Antwort endete mit diesem API-Fehler, während der Tab nicht sichtbar war, und er wurde seither nicht angeschaut
   * (Ticket 49): roter Punkt statt grün. Entfällt beim Anzeigen und sobald Claude wieder arbeitet.
   */
  failed?: ClaudeError;
  /** Im Terminal laufen Prozesse, nach den Prozess-Regeln und der letzten Abfrage der Sonde. */
  processes: boolean;
  /** Läuft nach Esc: Kommt bis dahin kein Hook-Ereignis, ruht Claude. */
  cancelEsc?: CancelTimer;
  /** Frist nach dem Ende der Agenten, solange eine Meldung über sie aussteht (`AGENT_REPORT_QUIET_MS`). */
  cancelAgentReports?: CancelTimer;
  /** Offene Antwort auf eine Rückfrage: Arbeitet Claude danach weiter? Entschieden über Hooks und die Prozess-Sonde. */
  answer?: AnswerCheck;
  /** Der Tab kommt aus dem gespeicherten Zustand: Vor dem ersten Start bekommt die Ansicht seinen Verlauf. */
  restorePending: boolean;
  /**
   * Pausierter Claude-Tab nach einem Neustart: noch kein Prozess. Er startet erst, wenn er angezeigt wird, und setzt
   * dann seine Session fort (`resume`).
   */
  paused: boolean;
  /** Der nächste Start setzt diese Claude-Session fort (Startbefehl „Starter mit `--resume <Kennung>`“). */
  resume?: string;
  /** Der nächste Start beginnt eine neue Claude-Session (Aufgaben-Tab, Ticket 44: Startbefehl „Starter ohne Argumente“). */
  newSession?: boolean;
  /** Der nächste Start meldet dieses Claude-Konto an (Anmelde-Tab, Ticket 53: `claude auth login`). */
  loginNext?: string;
  /**
   * Im Tab läuft die Anmeldung dieses Kontos (Ticket 53). Endet sie (`/claude/login-exit`), die Shell oder der Tab, holt
   * der Kern den Anmeldestand des Kontos neu.
   */
  loginRunning?: string;
  /**
   * Das Konto der Claude-Session, deren Zuordnung eben weggefallen ist (Ticket 53), bis sein Anmeldestand neu geholt ist:
   * Bei `/exit` und zweimal Ctrl+C fällt die Zuordnung schon mit `SessionEnd` weg, vor der Ende-Meldung des Starters.
   */
  endedAccount?: string;
  /**
   * Von THub gestartetes Fortsetzen dieser Session, von dem Claude sich noch nicht gemeldet hat (kein Hook-Ereignis
   * ausser `SessionEnd`). Solange entscheidet erst die Ende-Meldung des Starters, ob der Tab normal wird.
   */
  resuming?: string;
  /**
   * Frist nach einem von THub abgesetzten Fortsetzen, bis der Starter den Start meldet (Ticket 23). Läuft sie ab, läuft
   * Claude ohne Erfassung, und die Claude-Zuordnung fällt weg.
   */
  cancelLaunchWait?: CancelTimer;
  /**
   * Die Claude-Zuordnung, die mit dieser Frist weggefallen ist, solange dieselbe Shell läuft. Meldet der Starter das
   * Fortsetzen doch noch (sehr langsames Profil), gilt sie wieder.
   */
  uncaptured?: PersistedClaudeLink;
  /**
   * Die Session, die mit `SessionEnd` (`clear`, `resume`) endete, während dasselbe Claude mit einer neuen weiterläuft.
   * Bis SessionStart deren Kennung bringt, steht in der Zuordnung noch diese; eine Meldung der Statuszeile mit einer
   * anderen Kennung kommt so lange aus der neuen Session desselben Claude (`fromTabSession`).
   */
  continuedFrom?: string;
  /** Zählt die Ausgabestücke der Shell; daran erkennt die Sicherung, ob sich der Inhalt geändert hat. */
  output: number;
  /** Stand von `output`, als der Verlauf zuletzt angefordert wurde. */
  requested: number;
  /** Stand von `output`, den der gesicherte Verlauf enthält. */
  saved: number;
  /**
   * Modell, Effort-Level und Kosten aus der letzten Statuszeile von Claude (Tickets 38 und 57); nur bei Claude-Tabs,
   * fällt mit der Claude-Zuordnung weg und wird nicht gespeichert.
   */
  usage?: TabUsage;
  /** Die laufende Shell, so wie sie gestartet ist (für den Startbefehl nach einem Wechsel des Kontos, Ticket 54). */
  shell?: ShellInfo;
  /** Ein Wechsel des Claude-Kontos, der gerade läuft (Ticket 54). */
  accountSwitch?: AccountSwitch;
}

/**
 * Ein laufender Wechsel des Claude-Kontos in einem Tab (Ticket 54): Erst wird Claude beendet (`ending`, mit der Frist
 * `ACCOUNT_SWITCH_EXIT_MS`), dann steht der Startbefehl in der Shell, bis der Starter den neuen Start meldet
 * (`starting`, höchstens so lange wie die Frist nach einem Fortsetzen).
 */
interface AccountSwitch {
  accountId: string;
  phase: 'ending' | 'starting';
  /**
   * Eine Abfrage zum Beenden läuft oder der Auftrag ist erteilt; ohne bekannte Prozess-ID von Claude wartet der Wechsel
   * auf `/claude/started`, ohne Claude in der Abfrage auf den nächsten Versuch.
   */
  terminated: boolean;
  /** Die Frist der Phase (siehe `ACCOUNT_SWITCH_EXIT_MS` bzw. die Frist nach einem Fortsetzen). */
  cancel: CancelTimer;
  /** Der nächste Versuch, Claude zu finden und zu beenden (`ACCOUNT_SWITCH_RETRY_MS`). */
  retry?: CancelTimer;
}

/** Die Shell eines geschlossenen Tabs, solange sie noch auf die Prozess-Sonde wartet (siehe `endShells`). */
interface ClosingShell {
  tabId: string;
  root: ShellRoot;
  /** `kill` ist erteilt. */
  killed: boolean;
}

/** Eine offene Antwort auf eine Rückfrage (siehe `ANSWER_QUIET_MS`). */
interface AnswerCheck {
  /** Zeitpunkt der Antwort (Uhr des Kerns). */
  at: number;
  cancel: CancelTimer;
  /** Eine Abfrage nach der Antwort hat den Claude-Prozess gesehen, ohne neuen Nachfahren. */
  seen: boolean;
  /** Die Wartezeit ist um; entschieden wird mit der laufenden Abfrage. */
  due: boolean;
}

function newRuntime(restorePending: boolean): TabRuntime {
  return {
    process: 'pending',
    restorePending,
    paused: false,
    output: 0,
    requested: 0,
    saved: 0,
    claude: IDLE_CLAUDE,
    finished: false,
    processes: false,
  };
}

class WorkspaceCore implements Workspace {
  private readonly state: PersistedState;
  private readonly runtimes = new Map<string, TabRuntime>();
  private readonly listeners = new Set<(event: WorkspaceEvent) => void>();
  private stopping: Promise<void> | null = null;
  /** Claude-Zuordnungen eingefroren, weil THub sich selbst beendet. */
  private frozen = false;
  /** Vorgemerktes Speichern geänderter Fensterangaben; `null`, wenn nichts aussteht. */
  private cancelWindowSave: CancelTimer | null = null;
  /** Nächste periodische Sicherung des Verlaufs; `null` nach dem Beenden. */
  private cancelHistoryTimer: CancelTimer | null = null;
  /** Beim Beenden: Tabs, deren Verlauf noch aussteht, und wie es danach weitergeht. */
  private quitHistory: { pending: Set<string>; finish: () => void } | null = null;
  /** Das Fenster ist im Vordergrund; bis zur ersten Meldung des Renderers nicht. */
  private foreground = false;
  /** Wertet die Abfragen der Prozess-Sonde aus. */
  private readonly processTracker = new ProcessTracker();
  /** Nächste Abfrage der Prozess-Sonde; `null` nach dem Beenden. */
  private cancelProbeTimer: CancelTimer | null = null;
  /** Eine Abfrage der Sonde läuft; solange fällt der Takt aus. */
  private probing = false;
  /** Ein Fehler der Sonde wurde schon gemeldet; danach nicht bei jedem Takt wieder. */
  private probeErrorLogged = false;
  /** Geschlossene Tabs, deren Verlauf beim Schliessen angefordert wurde und noch aussteht. */
  private readonly closedHistory = new Set<string>();
  /** Shells geschlossener Tabs, die noch auf die Prozess-Sonde warten, nach Tab. */
  private readonly closingShells = new Map<string, ClosingShell>();
  /** Die Hinweise unten rechts im Fenster. */
  private readonly toasts: ToastBoard;
  /** Die zuletzt an den Port Wachhalten gemeldete Stufe; `null` vor der ersten Meldung beim Start. */
  private keepAwakeLevel: KeepAwakeLevel | null = null;
  /** Der Aufgaben-Kern (Ticket 42): Listen und Aufgaben, eigene Datei `aufgaben.json`. */
  private readonly tasks: TaskCore;
  /** Seine Erinnerungen (Ticket 47): Uhr, Hinweise und Windows-Benachrichtigungen. */
  private readonly reminders: TaskReminders;
  /** „Mit Windows starten“ (Ticket 48): hält den Eintrag bei der Einstellung. */
  private readonly autostart: AutostartSync;
  /** Der zuletzt geholte Anmeldestand je Claude-Konto (Ticket 53); fehlt ein Konto, ist er unbekannt. */
  private readonly logins = new Map<string, AccountStatus | null>();
  /** Je Konto die laufende Abfrage des Anmeldestands; nur ihr Ergebnis zählt. */
  private readonly loginChecks = new Map<string, number>();
  /** Zählt die Abfragen des Anmeldestands, damit eine ältere eine neuere nicht überschreibt. */
  private loginCheckCount = 0;
  /** Konten, die gerade abgemeldet werden. */
  private readonly loggingOut = new Set<string>();
  /**
   * Die Limits der weiteren Claude-Konten (Ticket 54), nach Kennung, nur im Arbeitsspeicher; die des heutigen Kontos
   * stehen gespeichert in `state.usageLimits`.
   */
  private readonly extraLimits = new Map<string, AccountLimits>();

  constructor(
    private readonly ports: WorkspacePorts,
    private readonly shells: ShellInfo[],
    private readonly localApi: LocalApiInfo | undefined,
    /** Frist für die Start-Meldung nach einem Fortsetzen (`RESUME_LAUNCH_GRACE_MS`). */
    private readonly resumeLaunchGraceMs: number,
    /**
     * Der Aufgaben-Ordner, Ordner der Liste „Allgemein“ und Arbeitsordner des Aufgaben-Tabs (Ticket 44); legt der
     * Hauptprozess beim Start an.
     */
    private readonly tasksFolder: string,
    /** Pfad einer verwalteten `managed-mcp.json` (`WorkspaceOptions.managedMcpConfig`). */
    private readonly managedMcpConfig: string | undefined,
  ) {
    if (shells.length === 0) throw new Error('Der Workspace-Kern braucht mindestens eine Shell.');
    this.toasts = new ToastBoard(ports.clock, () => this.emit({ type: 'toasts', toasts: this.toasts.snapshot() }));
    // Eine unlesbare Aufgaben-Datei liegt beiseite; THub beginnt mit leeren Aufgaben und sagt, wo sie liegt. Jede
    // Änderung, auch durch Claude, geht als ganzer Stand an die Oberfläche (Ticket 44).
    this.tasks = new TaskCore(ports.tasks, ports.clock, tasksFolder, () => this.tasksChanged());
    if (this.tasks.loadError) this.toasts.showTasksLoadError(this.tasks.loadError);
    this.reminders = new TaskReminders(this.tasks, this.toasts, ports, {
      reminderTime: () => this.state.settings.reminderTime,
      reveal: (taskId) => this.revealTask(taskId),
    });

    const loaded = readPersistedState(ports.storage.loadState(), {
      homeDir: ports.system.homeDir(),
      defaultShellId: this.automaticShell().id,
    });
    this.state = loaded.state;
    // Ein eingeschaltetes Wachhalten läuft nach einem Neustart von selbst wieder, mit derselben Stufe.
    this.reportKeepAwake();
    // „Mit Windows starten“: Die Einstellung gilt; geschrieben wird nur, wenn der Eintrag abweicht (Ticket 48).
    this.autostart = new AutostartSync(ports.autostart);
    this.autostart.start(this.state.settings.openAtLogin);
    let restoredChanged = false;
    for (const tab of this.state.tabs) {
      restoredChanged = this.restoreTab(tab, tab.id === this.state.activeTabId) || restoredChanged;
    }

    restoredChanged = this.restoreOpenPoints() || restoredChanged;
    restoredChanged = this.dropStaleTasksFilter() || restoredChanged;

    // Wie bisher: Ohne gespeicherte Tabs startet THub mit einem neuen Terminal.
    if (this.state.tabs.length === 0) this.createTab();
    else if (loaded.migrated || restoredChanged) this.save();

    // Was schon fällig ist, hat THub verpasst; danach läuft die Uhr der Erinnerungen (Ticket 47).
    this.reminders.start();

    this.scheduleHistorySave();
    this.scheduleProbe();
  }

  // ---------- Abfragen und Ereignisse ----------

  snapshot(): WorkspaceSnapshot {
    return {
      tabs: this.tabSnapshots(),
      groups: this.groupSnapshots(),
      activeTabId: this.state.activeTabId,
      settings: structuredClone(this.state.settings),
      shells: this.shells.map((s) => ({ id: s.id, name: s.name })),
      defaultShellId: this.defaultShell().id,
      homeDir: this.ports.system.homeDir(),
      toasts: this.toasts.snapshot(),
      usage: this.usageSnapshot(),
      tasks: this.tasksSnapshot(),
      accountLogins: this.loginsSnapshot(),
    };
  }

  subscribe(listener: (event: WorkspaceEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // ---------- Tabs ----------

  createTab(options: NewTabOptions = {}): string {
    if (this.stopping) return '';
    // Am Ende der Leiste, egal welcher Tab aktiv ist (Ticket 26, Wunsch aus der Abnahme). Nur Duplizieren und
    // Wiederöffnen legen den Tab an eine bestimmte Stelle.
    const shellId = (this.findShell(options.shellId) ?? this.defaultShell()).id;
    return this.insertNewTab(this.state.tabs.length, this.newTabDir(options.cwd), shellId);
  }

  duplicateTab(tabId: string): string {
    const source = this.findTab(tabId);
    // Den Aufgaben-Tab gibt es höchstens einmal (Ticket 44).
    if (this.stopping || !source || source.special) return '';
    // Dieselbe Shell-Kennung, auch wenn die Shell auf diesem Rechner fehlt: Dann startet das Duplikat wie die Quelle
    // mit der Standard-Shell und kommt mit seiner Shell zurück, sobald es sie wieder gibt. Direkt nach der Quelle, in
    // ihrer Gruppe, falls sie in einer steht.
    const index = this.state.tabs.indexOf(source) + 1;
    return this.insertNewTab(index, this.resolveCwd(source), source.shellId, source.groupId);
  }

  /**
   * Legt einen neuen Tab an Position `index` an und macht ihn aktiv: automatischer Name nach dem Startordner, keine
   * Claude-Zuordnung, kein Verlauf. Der Startordner kommt an die Spitze der zuletzt benutzten Ordner.
   * @param groupId die Gruppe, in die der Tab kommt; `index` liegt dann in oder direkt hinter ihren Tabs
   */
  private insertNewTab(index: number, startCwd: string, shellId: string, groupId?: string): string {
    const tab: PersistedTab = {
      id: randomUUID(),
      name: this.autoTabName(startCwd),
      nameIsManual: false,
      shellId,
      startCwd,
    };
    if (groupId !== undefined) tab.groupId = groupId;
    this.state.tabs.splice(index, 0, tab);
    this.runtimes.set(tab.id, newRuntime(false));
    this.state.activeTabId = tab.id;
    this.rememberRecentDir(startCwd);
    this.tabsChanged();
    return tab.id;
  }

  renameTab(tabId: string, name: string): void {
    const tab = this.findTab(tabId);
    const trimmed = name.trim();
    // Der Aufgaben-Tab heisst fest „Aufgaben“ (Ticket 44).
    if (this.stopping || !tab || tab.special || !trimmed || trimmed === tab.name) return;
    tab.name = trimmed;
    tab.nameIsManual = true;
    this.tabsChanged();
  }

  moveTab(tabId: string, index: number): void {
    const tab = this.findTab(tabId);
    // Ein Tab in einer Gruppe steht nicht selbst in der Leiste; er wandert mit seiner Gruppe (`moveGroup`).
    if (!tab || tab.groupId !== undefined) return;
    this.moveEntry((entry) => entry.kind === 'tab' && entry.tab === tab, index);
  }

  moveGroup(groupId: string, index: number): void {
    this.moveEntry((entry) => entry.kind === 'group' && entry.groupId === groupId, index);
  }

  /**
   * Verschiebt einen Eintrag der Leiste an Position `index` (ab 0, ausserhalb gilt das nächste Ende). Eine Gruppe wandert
   * als Ganzes; ihre Tabs bleiben zusammen und in ihrer Reihenfolge.
   */
  private moveEntry(match: (entry: BarEntry<PersistedTab>) => boolean, index: number): void {
    if (this.stopping || !Number.isInteger(index)) return;
    const entries = barEntries(this.state.tabs);
    const from = entries.findIndex(match);
    if (from < 0) return;
    const to = Math.max(0, Math.min(index, entries.length - 1));
    if (to === from) return;
    const [entry] = entries.splice(from, 1);
    entries.splice(to, 0, entry);
    this.state.tabs.splice(0, this.state.tabs.length, ...entries.flatMap(entryTabs));
    this.tabsChanged();
  }

  tabFolder(tabId: string): string | undefined {
    const tab = this.findTab(tabId);
    return tab && (tab.lastCwd ?? tab.startCwd);
  }

  activateTab(tabId: string): void {
    if (this.stopping || !this.findTab(tabId) || this.state.activeTabId === tabId) return;
    this.state.activeTabId = tabId;
    this.showTab(tabId);
    this.markShownTabSeen();
    this.tabsChanged();
  }

  activateRelativeTab(offset: number): void {
    const entries = barEntries(this.state.tabs);
    if (entries.length === 0 || !Number.isInteger(offset)) return;
    const current = entries.findIndex((entry) => entryTabs(entry).some((t) => t.id === this.state.activeTabId));
    const next = (((current + offset) % entries.length) + entries.length) % entries.length;
    this.activateTab(this.entryShownTab(entries[next]).id);
  }

  activateTabAt(index: number): void {
    const entry = Number.isInteger(index) ? barEntries(this.state.tabs)[index] : undefined;
    if (entry) this.activateTab(this.entryShownTab(entry).id);
  }

  // ---------- Aufgaben-Tab (Ticket 44) ----------

  openTasks(): string {
    if (this.stopping) return '';
    const existing = this.state.tabs.find((t) => t.special === 'tasks');
    if (existing) {
      this.activateTab(existing.id);
      return existing.id;
    }
    // Am Ende der Leiste, einzeln, mit festem Namen; der Aufgaben-Ordner kommt nicht unter die zuletzt benutzten Ordner.
    const tab: PersistedTab = {
      id: randomUUID(),
      name: TASKS_TAB_NAME,
      nameIsManual: true,
      shellId: this.defaultShell().id,
      startCwd: this.tasksFolder,
      special: 'tasks',
    };
    this.state.tabs.push(tab);
    const runtime = newRuntime(false);
    this.runtimes.set(tab.id, runtime);
    this.prepareTasksClaude(tab, runtime);
    this.state.activeTabId = tab.id;
    this.tabsChanged();
    return tab.id;
  }

  tasksViewChange(patch: Partial<TasksView>): void {
    if (this.stopping) return;
    const next = applyTasksViewPatch(this.state.tasksView, patch);
    // Ein Filter gilt nur für eine Liste, die es gibt (Ticket 46).
    if (next.filter !== null && !this.tasks.list(next.filter)) next.filter = this.state.tasksView.filter;
    if (JSON.stringify(next) === JSON.stringify(this.state.tasksView)) return;
    this.state.tasksView = next;
    this.save();
    this.emitTasks();
  }

  // Der Aufgaben-Kern speichert nur bei einer Änderung und meldet sie dann über seinen Rückruf mit `tasks`; das gilt
  // für alle Befehle der Übersicht. Gespeichert wird entprellt, anders als bei Claude.
  taskSetDone(taskId: string, done: boolean): void {
    if (this.stopping || typeof taskId !== 'string' || typeof done !== 'boolean') return;
    this.tasks.setDone(taskId, done);
  }

  taskUpdate(taskId: string, change: TaskEdit): void {
    const task = this.stopping || typeof taskId !== 'string' ? undefined : this.tasks.task(taskId);
    if (!task) return;
    const checked = this.checkTaskEdit(change, task.termine);
    if (checked) this.tasks.update(taskId, checked);
  }

  taskDelete(taskId: string): void {
    if (this.stopping || typeof taskId !== 'string') return;
    // Löschen quittiert ihre Erinnerungen; `acknowledged` steht damit im gelöschten Stand, den „Rückgängig“ zurückholt.
    this.reminders.taskDeleting(taskId);
    const deleted = this.tasks.delete(taskId);
    if (deleted) this.toasts.showTaskDeleted(deleted);
  }

  taskRestore(taskId: string): void {
    if (this.stopping || typeof taskId !== 'string') return;
    const deleted = this.toasts.takeDeletedTask(taskId);
    if (deleted) this.tasks.restore(deleted);
  }

  listRename(listId: string, name: string): void {
    if (this.stopping || typeof listId !== 'string' || typeof name !== 'string') return;
    this.tasks.renameList(listId, name);
  }

  listRecolor(listId: string, color: ListColor): void {
    if (this.stopping || typeof listId !== 'string' || !LIST_COLORS.includes(color)) return;
    this.tasks.recolorList(listId, color);
  }

  listDelete(listId: string): void {
    if (this.stopping || typeof listId !== 'string' || !this.tasks.list(listId)) return;
    // Erst den Filter, damit das Ereignis `tasks` des Aufgaben-Kerns schon „alle“ meldet.
    if (this.state.tasksView.filter === listId) {
      this.state.tasksView.filter = null;
      this.save();
    }
    this.tasks.deleteList(listId);
  }

  reminderAction(toastId: string, action: ReminderAction, later?: LaterChoice): void {
    if (this.stopping || typeof toastId !== 'string' || typeof action !== 'string') return;
    this.reminders.act(toastId, action, later);
  }

  showTask(taskId: string): void {
    if (this.stopping || typeof taskId !== 'string') return;
    this.revealTask(taskId);
  }

  /**
   * „Aufgabe zeigen“ (Ticket 47): öffnet den Aufgaben-Tab oder springt zu ihm. Mit einer Aufgabe hebt es einen Filter auf,
   * der sie verbirgt, blendet eine erledigte mit „Erledigte“ ein und meldet `showTask`; die Übersicht klappt sie auf.
   */
  private revealTask(taskId: string | null): void {
    this.openTasks();
    const task = taskId === null ? undefined : this.tasks.task(taskId);
    if (!task) return;
    const { filter, showDone } = this.state.tasksView;
    const patch: Partial<TasksView> = {};
    if (filter !== null && filter !== task.listId) patch.filter = null;
    if (!isOpen(task) && !showDone) patch.showDone = true;
    if (Object.keys(patch).length > 0) this.tasksViewChange(patch);
    this.emit({ type: 'showTask', taskId: task.id });
  }

  /**
   * Die Änderung aus der Übersicht, geprüft (Ticket 46): nur bekannte Felder mit brauchbaren Werten. `null`, wenn ein
   * Wert unbrauchbar ist oder nichts zu ändern bleibt; dann ändert sich gar nichts. Die Termine (Ticket 51) sind eine
   * Liste gültiger Daten, höchstens `MAX_TERMINE`, ausser es werden nicht mehr als bisher (`termine`).
   */
  private checkTaskEdit(raw: unknown, termine: readonly string[]): TaskChange | null {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
    const edit = raw as Record<string, unknown>;
    const change: TaskChange = {};
    if (edit.title !== undefined) {
      if (typeof edit.title !== 'string' || edit.title.trim() === '') return null;
      change.title = edit.title;
    }
    if (edit.note !== undefined) {
      if (typeof edit.note !== 'string') return null;
      change.note = edit.note;
    }
    if (edit.termine !== undefined) {
      const next = edit.termine;
      if (!Array.isArray(next) || !next.every(isTaskDate) || tooManyTermine(next, termine)) return null;
      change.termine = next;
    }
    if (edit.frist !== undefined) {
      if (edit.frist !== null && !isTaskDate(edit.frist)) return null;
      change.frist = edit.frist;
    }
    if (edit.listId !== undefined) {
      if (typeof edit.listId !== 'string' || !this.tasks.list(edit.listId)) return null;
      change.listId = edit.listId;
    }
    return Object.keys(change).length > 0 ? change : null;
  }

  /**
   * Ein Filter auf eine Liste, die es nicht (mehr) gibt, fällt auf „alle“ zurück (Ticket 46), etwa nach einem Neustart
   * mit einer von Hand geänderten Aufgaben-Datei. Liefert, ob sich die Ansicht geändert hat.
   */
  private dropStaleTasksFilter(): boolean {
    const { filter } = this.state.tasksView;
    if (filter === null || this.tasks.list(filter)) return false;
    this.state.tasksView.filter = null;
    return true;
  }

  /**
   * Der nächste Start des Aufgaben-Tabs startet Claude: Lässt sich die gemerkte Session nach den bestehenden Regeln
   * fortsetzen (`sessionToResume`), setzt er sie fort, und der Tab ist bis dahin ein Claude-Tab wie jeder fortgesetzte;
   * sonst, auch beim allerersten Mal, beginnt er eine neue Session (Startbefehl „Starter ohne Argumente“).
   */
  private prepareTasksClaude(tab: PersistedTab, runtime: TabRuntime): void {
    const remembered = this.state.tasksView.claude;
    const link: PersistedClaudeLink | undefined = remembered && { ...remembered, cwd: this.tasksFolder };
    const sessionId = link && sessionToResume(link);
    // Gehörte die Session zu einem Konto, das es nicht mehr gibt, beginnt eine neue mit dem Standard-Konto (Ticket 53).
    if (link && sessionId && this.accountKnown(link)) {
      tab.claude = link;
      runtime.resume = sessionId;
    } else {
      delete tab.claude;
      runtime.newSession = true;
    }
  }

  /**
   * Merkt sich die Claude-Session des Aufgaben-Tabs (Ticket 44), sobald seine Zuordnung eine Kennung hat. Endet Claude
   * oder schliesst der Tab, bleibt sie; eine neue Session im Tab ersetzt sie.
   */
  private rememberTasksSession(tab: PersistedTab, link: PersistedClaudeLink | undefined): void {
    if (tab.special !== 'tasks' || !link?.sessionId) return;
    const session: TasksClaudeSession = { sessionId: link.sessionId, hadPrompt: link.hadPrompt, confirmed: link.confirmed };
    // Mit ihrem Konto (Ticket 53): Fortsetzen geht nur im Ordner, in dem die Session entstand.
    if (link.accountId !== undefined) session.accountId = link.accountId;
    this.state.tasksView.claude = session;
  }

  /**
   * Listen, Aufgaben, „Allgemein“, Uhrzeit für Termine ohne Uhrzeit und Ansicht des Aufgaben-Tabs, ohne seine gemerkte
   * Session und ohne sein von Hand gewähltes Konto (Ticket 54; das steht im Schnappschuss des Tabs).
   */
  private tasksSnapshot(): TasksSnapshot {
    const { claude: _session, chosenAccountId: _chosen, ...view } = this.state.tasksView;
    return {
      lists: this.tasks.lists(),
      tasks: this.tasks.tasks(),
      generalListId: this.tasks.generalListId(),
      reminderTime: this.state.settings.reminderTime,
      view: structuredClone(view),
    };
  }

  private emitTasks(): void {
    this.emit({ type: 'tasks', tasks: this.tasksSnapshot() });
  }

  /**
   * Der Aufgaben-Kern hat gespeichert (auch für Claude): Erinnerungen zu erledigten, gelöschten oder geänderten Aufgaben
   * gelten als quittiert, neue Werte können fällig sein (Ticket 47). Danach geht der ganze Stand an die Oberfläche.
   */
  private tasksChanged(): void {
    this.reminders.tasksChanged();
    this.emitTasks();
  }

  // ---------- Claude-Konten (Ticket 53) ----------

  accountCreate(name: string, copySettings: boolean): string {
    if (this.stopping || typeof name !== 'string') return '';
    const accounts = this.accounts();
    if (!this.acceptsName(accounts, null, name)) return '';
    const next = structuredClone(accounts);
    // Die Nummer ist vergeben, auch wenn das Anlegen des Ordners scheitert: Ein halb angelegter Ordner kommt nie wieder.
    // Ein Ordner, den es schon gibt, gehört einem früheren Konto (etwa nach einer beiseitegelegten state.json) und wird
    // nie übernommen: Seine Nummer wird übersprungen.
    next.lastNumber = accounts.lastNumber + 1;
    for (let tries = 0; tries < MAX_SKIPPED_ACCOUNT_FOLDERS && this.ports.accounts.exists(`k${next.lastNumber}`); tries++) {
      next.lastNumber++;
    }
    const id = `k${next.lastNumber}`;
    try {
      this.ports.accounts.create(id, copySettings === true ? accounts.defaultId : undefined);
    } catch (err) {
      console.error(`Der Ordner des Claude-Kontos ${id} konnte nicht angelegt werden:`, err);
      this.setAccounts(next);
      this.toasts.showAccountNotice({
        kind: 'folderFailed',
        account: name.trim(),
        message: err instanceof Error ? err.message : String(err),
      });
      return '';
    }
    next.extra.push({ id, name: name.trim(), createdAt: this.ports.clock.now() });
    this.setAccounts(next);
    this.refreshLogin(id);
    return id;
  }

  accountRename(accountId: string, name: string): void {
    const accounts = this.accounts();
    if (this.stopping || typeof name !== 'string' || !hasAccount(accounts, accountId)) return;
    if (!this.acceptsName(accounts, accountId, name)) return;
    const trimmed = name.trim();
    if (trimmed === accountName(accounts, accountId)) return;
    const next = structuredClone(accounts);
    if (accountId === STANDARD_ACCOUNT_ID) next.standardName = trimmed;
    else for (const account of next.extra) if (account.id === accountId) account.name = trimmed;
    this.setAccounts(next);
  }

  accountSetDefault(accountId: string): void {
    const accounts = this.accounts();
    if (this.stopping || !hasAccount(accounts, accountId) || accounts.defaultId === accountId) return;
    this.setAccounts({ ...structuredClone(accounts), defaultId: accountId });
  }

  accountRemove(accountId: string): void {
    const accounts = this.accounts();
    if (this.stopping || accountId === STANDARD_ACCOUNT_ID || !hasAccount(accounts, accountId)) return;
    // Eine laufende oder fortzusetzende Session verlöre sonst ihr Konto (der Ordner bliebe, aber THub fände ihn nicht),
    // ebenso ein Tab, der es von Hand gewählt hat oder gerade darauf wechselt (Ticket 54).
    const users = this.state.tabs.filter((tab) => this.usesAccount(tab, accountId));
    if (users.length > 0) {
      this.toasts.showAccountNotice({
        kind: 'inUse',
        account: accountName(accounts, accountId),
        tabs: users.map((tab) => tab.name),
      });
      return;
    }
    const next = structuredClone(accounts);
    next.extra = next.extra.filter((a) => a.id !== accountId);
    next.rules = next.rules.filter((r) => r.accountId !== accountId);
    if (next.defaultId === accountId) next.defaultId = STANDARD_ACCOUNT_ID;
    this.logins.delete(accountId);
    this.loginChecks.delete(accountId);
    this.loggingOut.delete(accountId);
    const hadLimits = this.extraLimits.delete(accountId);
    this.setAccounts(next);
    this.emitLogins();
    if (hadLimits) this.emitUsage();
  }

  accountSwitch(tabId: string, accountId: string): void {
    const tab = typeof tabId === 'string' ? this.findTab(tabId) : undefined;
    const runtime = tab && this.runtimes.get(tab.id);
    if (this.stopping || this.frozen || !tab?.claude || !runtime || !hasAccount(this.accounts(), accountId)) return;
    // Ein zweiter Wechsel wartet nicht in einer Schlange; das Konto, mit dem der Tab läuft, ist schon gewählt.
    if (runtime.accountSwitch || this.linkAccount(tab.claude) === accountId) return;
    if (runtime.process !== 'running') {
      this.switchWithoutClaude(tab, runtime, accountId);
      return;
    }
    // Ein von THub gestartetes Fortsetzen, das Claude noch nicht bestätigt hat, endet jetzt gewollt, nicht mit Fehler.
    runtime.resuming = undefined;
    const pending: AccountSwitch = { accountId, phase: 'ending', terminated: false, cancel: () => {} };
    this.armSwitchDeadline(tab, runtime, pending);
    runtime.accountSwitch = pending;
    this.emitTabs();
    this.endClaude(tab, runtime);
  }

  accountLogin(accountId: string): string {
    const accounts = this.accounts();
    if (this.stopping || !hasAccount(accounts, accountId)) return '';
    // Läuft die Anmeldung dieses Kontos schon in einem Tab, geht es dorthin statt in einen zweiten.
    const running = this.state.tabs.find((tab) => {
      const runtime = this.runtimes.get(tab.id);
      return runtime?.loginNext === accountId || runtime?.loginRunning === accountId;
    });
    if (running) {
      this.activateTab(running.id);
      return running.id;
    }
    const tab: PersistedTab = {
      id: randomUUID(),
      name: loginTabName(accountName(accounts, accountId)),
      nameIsManual: true,
      shellId: this.loginShell().id,
      startCwd: this.newTabDir(undefined),
    };
    this.state.tabs.push(tab);
    const runtime = newRuntime(false);
    runtime.loginNext = accountId;
    this.runtimes.set(tab.id, runtime);
    this.state.activeTabId = tab.id;
    this.tabsChanged();
    return tab.id;
  }

  accountLogout(accountId: string): void {
    if (this.stopping || !hasAccount(this.accounts(), accountId) || this.loggingOut.has(accountId)) return;
    this.loggingOut.add(accountId);
    this.emitLogins();
    let done: Promise<LogoutResult>;
    try {
      done = this.ports.accounts.logout(accountId);
    } catch (err) {
      done = Promise.reject(err);
    }
    done
      .catch((err: unknown): LogoutResult => ({ ok: false, message: err instanceof Error ? err.message : String(err) }))
      .then((result) => {
        this.loggingOut.delete(accountId);
        const accounts = this.accounts();
        if (this.stopping || !hasAccount(accounts, accountId)) return;
        const account = accountName(accounts, accountId);
        if (!result.ok) this.toasts.showAccountNotice({ kind: 'logoutFailed', account, message: result.message });
        else if (result.warning) this.toasts.showAccountNotice({ kind: 'logoutUnconfirmed', account, message: result.warning });
        this.refreshLogin(accountId);
      });
  }

  accountsRefresh(): void {
    if (this.stopping) return;
    for (const { id } of accountEntries(this.accounts())) this.refreshLogin(id);
  }

  accountRuleAdd(folder: string, accountId: string): void {
    const accounts = this.accounts();
    if (this.stopping || typeof folder !== 'string' || !hasAccount(accounts, accountId)) return;
    const dir = this.normalizeDir(folder);
    if (!dir) return;
    const existing = accounts.rules.find((r) => sameFolder(r.folder, dir));
    if (existing) {
      this.toasts.showAccountNotice({ kind: 'ruleExists', folder: existing.folder });
      return;
    }
    this.setAccounts({ ...structuredClone(accounts), rules: [...accounts.rules, { folder: dir, accountId }] });
  }

  accountRuleChange(folder: string, accountId: string): void {
    const accounts = this.accounts();
    if (this.stopping || typeof folder !== 'string' || !hasAccount(accounts, accountId)) return;
    const rule = accounts.rules.find((r) => sameFolder(r.folder, folder));
    if (!rule || rule.accountId === accountId) return;
    const rules = accounts.rules.map((r) => (r === rule ? { ...r, accountId } : { ...r }));
    this.setAccounts({ ...structuredClone(accounts), rules });
  }

  accountRuleRemove(folder: string): void {
    const accounts = this.accounts();
    if (this.stopping || typeof folder !== 'string') return;
    const rules = accounts.rules.filter((r) => !sameFolder(r.folder, folder));
    if (rules.length === accounts.rules.length) return;
    this.setAccounts({ ...structuredClone(accounts), rules: structuredClone(rules) });
  }

  claudeLoginExit(tabId: string, exitCode: number): void {
    const runtime = this.runtimes.get(tabId);
    if (this.stopping || !runtime?.loginRunning || !Number.isInteger(exitCode)) return;
    this.loginEnded(runtime);
  }

  /** Die Claude-Konten aus den Einstellungen. */
  private accounts(): ClaudeAccountSettings {
    return this.state.settings.claudeAccounts;
  }

  /** Übernimmt geänderte Konten: speichert sie und meldet die Einstellungen. */
  private setAccounts(next: ClaudeAccountSettings): void {
    this.state.settings = { ...this.state.settings, claudeAccounts: next };
    this.save();
    this.emit({ type: 'settings', settings: structuredClone(this.state.settings), defaultShellId: this.defaultShell().id });
  }

  /**
   * Ob ein Name für ein Konto geht; sonst zeigt der Kern den Hinweis dazu.
   * @param accountId das Konto, das umbenannt wird; `null` beim Anlegen
   */
  private acceptsName(accounts: ClaudeAccountSettings, accountId: string | null, name: string): boolean {
    const problem: AccountNameProblem | null = accountNameProblem(accounts, accountId, name);
    const action = accountId === null ? 'create' : 'rename';
    if (problem === 'empty') this.toasts.showAccountNotice({ kind: 'nameEmpty', action });
    if (problem === 'taken') {
      const taken = accountWithName(accounts, accountId, name)?.name ?? name.trim();
      this.toasts.showAccountNotice({ kind: 'nameTaken', action, name: taken });
    }
    return problem === null;
  }

  /**
   * Das Konto einer Claude-Zuordnung, wie Tooltip und Entfernen es sehen: ohne Angabe (Zuordnung von vor Ticket 53) das
   * heutige, ein Konto, das es nicht mehr gibt, das Standard-Konto.
   */
  private linkAccount(link: PersistedClaudeLink | TasksClaudeSession): string {
    const id = link.accountId ?? STANDARD_ACCOUNT_ID;
    return hasAccount(this.accounts(), id) ? id : this.accounts().defaultId;
  }

  /** Ob sich eine Session mit ihrem Konto fortsetzen lässt: Es gibt das Konto noch (ohne Angabe das heutige). */
  private accountKnown(link: { accountId?: string }): boolean {
    return hasAccount(this.accounts(), link.accountId ?? STANDARD_ACCOUNT_ID);
  }

  /**
   * Das Konto für einen Start von Claude (Ticket 53): Setzt er eine Session fort, die THub kennt (Claude-Zuordnung eines
   * offenen oder geschlossenen Tabs, die gemerkte Session des Aufgaben-Tabs), deren Konto; sonst das von Hand gewählte
   * Konto des Tabs (Ticket 54); sonst die genaueste Regel für den Ordner beim Start, im Aufgaben-Tab keine; sonst das
   * Standard-Konto.
   * @param resumed die angegebene Kennung bei `--resume <Kennung>` und `--session-id`
   * @param previous die bisherige Zuordnung des Tabs (auch eine eben nach der Frist weggefallene)
   */
  private launchAccountFor(
    tab: PersistedTab,
    resumed: string | undefined,
    cwd: string,
    previous: PersistedClaudeLink | undefined,
  ): string {
    return launchAccount(this.accounts(), {
      sessionAccount: resumed === undefined ? undefined : this.knownSessionAccount(resumed, previous),
      chosenAccount: this.chosenAccount(tab),
      cwd,
      ignoreRules: tab.special === 'tasks',
    });
  }

  /**
   * Das von Hand gewählte Konto eines Tabs (Ticket 54), nur ein bekanntes; ein entferntes gilt als nicht gewählt. Der
   * Aufgaben-Tab führt seines in `tasksView`, damit es das Schliessen des Tabs übersteht.
   */
  private chosenAccount(tab: PersistedTab): string | undefined {
    const id = tab.special === 'tasks' ? this.state.tasksView.chosenAccountId : tab.chosenAccountId;
    return id !== undefined && hasAccount(this.accounts(), id) ? id : undefined;
  }

  /** Merkt sich das von Hand gewählte Konto eines Tabs (Ticket 54) und speichert. */
  private setChosenAccount(tab: PersistedTab, accountId: string): void {
    if (tab.special === 'tasks') this.state.tasksView.chosenAccountId = accountId;
    else tab.chosenAccountId = accountId;
    this.save();
  }

  /**
   * Ob ein offener Tab ein Konto nutzt, sodass es sich nicht entfernen lässt: mit seiner laufenden oder fortzusetzenden
   * Session (Ticket 53), als von Hand gewähltes Konto oder als Ziel eines laufenden Wechsels (Ticket 54).
   */
  private usesAccount(tab: PersistedTab, accountId: string): boolean {
    if (tab.claude && this.linkAccount(tab.claude) === accountId) return true;
    if (this.chosenAccount(tab) === accountId) return true;
    return this.runtimes.get(tab.id)?.accountSwitch?.accountId === accountId;
  }

  /**
   * Wechsel des Kontos ohne laufendes Claude (Ticket 54): Der Tab ist pausiert, oder seine Shell läuft noch nicht. Das
   * Konto gilt sofort; statt die bisherige Session fortzusetzen, beginnt der nächste Start im Ordner der Session eine
   * neue, wie bei einer Session eines entfernten Kontos. Der Aufgaben-Tab vergisst seine gemerkte Session.
   */
  private switchWithoutClaude(tab: PersistedTab, runtime: TabRuntime, accountId: string): void {
    const link = tab.claude;
    this.setChosenAccount(tab, accountId);
    if (tab.special === 'tasks') delete this.state.tasksView.claude;
    // Der Tab wird dabei ein Terminal (die Zuordnung fällt weg); das meldet `updateTab` samt dem gewählten Konto.
    this.updateTab(tab, () => {
      if (link?.cwd && !tab.special) tab.lastCwd = link.cwd;
      runtime.resume = undefined;
      runtime.newSession = true;
      this.setClaudeLink(tab, undefined);
    });
  }

  /**
   * Beendet beim Wechsel des Kontos den Claude-Prozess des Tabs samt Nachfahren (Ticket 54), nur mit der Prozess-ID aus
   * `/claude/started`; fehlt sie noch, holt `claudeStarted` das nach. Wie beim Schliessen eines Tabs mit einer frischen
   * Abfrage der Sonde; Shell und Starter bleiben, und nur ein Nachfahre der Shell des Tabs zählt, der nicht nach der
   * Meldung gestartet ist. Fehlt Claude in der Abfrage (etwa in einer, die schon vor `/claude/started` lief), versucht es
   * der Kern nach `ACCOUNT_SWITCH_RETRY_MS` erneut, bis die Frist abläuft. Mit dem Auftrag zum Beenden beginnt die Frist
   * für die Ende-Meldung neu.
   */
  private endClaude(tab: PersistedTab, runtime: TabRuntime): void {
    const pending = runtime.accountSwitch;
    const pid = runtime.claudePid;
    const startedAt = runtime.claudeStartedAt;
    const root = shellRoot(runtime);
    if (pending?.phase !== 'ending' || pending.terminated || pid === undefined || !root) return;
    pending.terminated = true;
    pending.retry?.();
    pending.retry = undefined;
    void this.snapshotForKill().then((snapshot) => {
      if (this.stopping || runtime.accountSwitch !== pending) return;
      const doomed = claudeProcesses(snapshot, root, pid, startedAt);
      if (doomed.length === 0) {
        pending.terminated = false;
        pending.retry = this.ports.clock.schedule(ACCOUNT_SWITCH_RETRY_MS, () => {
          pending.retry = undefined;
          if (runtime.accountSwitch === pending) this.endClaude(tab, runtime);
        });
        return;
      }
      this.ports.processes.terminate(doomed);
      this.armSwitchDeadline(tab, runtime, pending);
    });
  }

  /**
   * (Neu) gesetzte Frist der Phase `ending`: beim Befehl und noch einmal mit dem Auftrag zum Beenden, damit ein Claude,
   * das erst spät gefunden wird, die volle Frist bis zu seiner Ende-Meldung hat.
   */
  private armSwitchDeadline(tab: PersistedTab, runtime: TabRuntime, pending: AccountSwitch): void {
    pending.cancel();
    pending.cancel = this.ports.clock.schedule(ACCOUNT_SWITCH_EXIT_MS, () => this.accountSwitchFailed(tab, runtime, pending));
  }

  /**
   * Claude ist beim Wechsel des Kontos zu Ende (Ende-Meldung des Starters, Ticket 54): Das Konto gilt jetzt als von Hand
   * gewählt, das alte Gespräch setzt THub nicht mehr fort (der Aufgaben-Tab vergisst seine gemerkte Session), und der
   * Startbefehl für eine neue Session steht in der Shell, wie beim ersten Öffnen des Aufgaben-Tabs. Bis der Starter den
   * Start meldet, bleibt der Wechsel stehen (und mit ihm der Balken), höchstens so lange wie die Frist nach einem
   * Fortsetzen.
   */
  private accountSwitchEnded(tab: PersistedTab, runtime: TabRuntime, pending: AccountSwitch): void {
    pending.cancel();
    pending.retry?.();
    runtime.accountSwitch = undefined;
    this.setChosenAccount(tab, pending.accountId);
    if (tab.special === 'tasks') delete this.state.tasksView.claude;
    const shell = runtime.shell;
    if (runtime.process === 'running' && shell?.integration && shell.capturesClaude) {
      this.ports.terminal.write(tab.id, `${newSessionCommand(shell.integration)}\r`);
      const starting: AccountSwitch = { accountId: pending.accountId, phase: 'starting', terminated: true, cancel: () => {} };
      starting.cancel = this.ports.clock.schedule(this.resumeLaunchGraceMs, () => {
        if (runtime.accountSwitch !== starting) return;
        runtime.accountSwitch = undefined;
        this.emitTabs();
      });
      runtime.accountSwitch = starting;
    }
    this.save();
    this.emitTabs();
  }

  /** Claude endete beim Wechsel nicht innert der Frist (Ticket 54): Das Konto bleibt, der Kern zeigt einen Hinweis. */
  private accountSwitchFailed(tab: PersistedTab, runtime: TabRuntime, pending: AccountSwitch): void {
    if (this.stopping || this.frozen || runtime.accountSwitch !== pending) return;
    pending.retry?.();
    runtime.accountSwitch = undefined;
    const accounts = this.accounts();
    const current = tab.claude ? this.linkAccount(tab.claude) : (this.chosenAccount(tab) ?? accounts.defaultId);
    this.toasts.showAccountNotice({
      kind: 'switchFailed',
      account: accountName(accounts, pending.accountId),
      current: accountName(accounts, current),
      tab: tab.name,
    });
    this.emitTabs();
  }

  /** Bricht einen laufenden Wechsel ohne Wirkung ab (Ende der Shell, Schliessen, Beenden). */
  private cancelAccountSwitch(runtime: TabRuntime): void {
    runtime.accountSwitch?.cancel();
    runtime.accountSwitch?.retry?.();
    runtime.accountSwitch = undefined;
  }

  /** Das Konto einer Session, die THub kennt; ohne Angabe das heutige. `undefined`, wenn THub sie nicht kennt. */
  private knownSessionAccount(sessionId: string, previous: PersistedClaudeLink | undefined): string | undefined {
    const links: ({ sessionId?: string; accountId?: string } | undefined)[] = [
      previous,
      ...this.state.tabs.map((t) => t.claude),
      ...this.state.closedTabs.map((c) => c.tab.claude),
      this.state.tasksView.claude,
    ];
    const known = links.find((link) => link?.sessionId === sessionId);
    return known && (known.accountId ?? STANDARD_ACCOUNT_ID);
  }

  /**
   * Die Shell des Anmelde-Tabs: die Standard-Shell, wenn sie einen Startbefehl ausführen kann, sonst die erste, die es
   * kann (etwa statt einer WSL-Distribution).
   */
  private loginShell(): ShellInfo {
    const fallback = this.shells.find((s) => s.integration !== undefined) ?? this.defaultShell();
    const shell = this.defaultShell();
    return shell.integration ? shell : fallback;
  }

  /** Der Startbefehl des Anmelde-Tabs, wenn dieser Start die Anmeldung ausführt; ohne Integration keiner. */
  private loginStart(runtime: TabRuntime, shell: ShellInfo): string | undefined {
    const accountId = runtime.loginNext;
    runtime.loginNext = undefined;
    const accounts = this.accounts();
    if (accountId === undefined || !shell.integration || !hasAccount(accounts, accountId)) return undefined;
    runtime.loginRunning = accountId;
    const configDir = this.ports.accounts.authDir(accountId);
    return loginCommand(shell.integration, accountName(accounts, accountId), configDir);
  }

  /**
   * Eine Claude-Session ist zu Ende (SessionEnd oder Ende-Meldung des Starters): In ihr kann sich die Anmeldung geändert
   * haben (`/login`, `/logout`), also holt der Kern den Stand ihres Kontos neu, einmal. Gezeigt wird er erst ab zwei Konten
   * (Leiste) und in den Einstellungen, die ihn beim Öffnen ohnehin holen; mit einem Konto fragt der Kern deshalb nicht.
   */
  private refreshEndedAccount(runtime: TabRuntime): void {
    const accountId = runtime.endedAccount;
    runtime.endedAccount = undefined;
    if (accountId !== undefined && hasSeveralAccounts(this.accounts())) this.refreshLogin(accountId);
  }

  /** Die Anmeldung im Tab ist zu Ende (Meldung, Ende der Shell oder Schliessen): Der Stand des Kontos wird neu geholt. */
  private loginEnded(runtime: TabRuntime): void {
    const accountId = runtime.loginRunning;
    runtime.loginRunning = undefined;
    if (accountId !== undefined) this.refreshLogin(accountId);
  }

  /**
   * Holt den Anmeldestand eines Kontos neu. Bis das Ergebnis da ist, meldet der Kern `checking`; ein neuerer Aufruf
   * ersetzt ein älteres Ergebnis.
   */
  private refreshLogin(accountId: string): void {
    if (this.stopping || !hasAccount(this.accounts(), accountId)) return;
    const check = ++this.loginCheckCount;
    this.loginChecks.set(accountId, check);
    this.emitLogins();
    let status: Promise<AccountStatus | null>;
    try {
      status = this.ports.accounts.status(accountId);
    } catch (err) {
      status = Promise.reject(err);
    }
    status
      .catch((err: unknown) => {
        console.error(`Anmeldestand des Claude-Kontos ${accountId} unbekannt:`, err);
        return null;
      })
      .then((result) => {
        if (this.stopping || this.loginChecks.get(accountId) !== check || !hasAccount(this.accounts(), accountId)) return;
        this.loginChecks.delete(accountId);
        this.logins.set(accountId, result && { ...result });
        this.emitLogins();
      });
  }

  /** Der Anmeldestand aller Konten für die Oberfläche. */
  private loginsSnapshot(): Record<string, AccountLogin> {
    const result: Record<string, AccountLogin> = {};
    for (const { id } of accountEntries(this.accounts())) {
      const status = this.logins.get(id) ?? null;
      const login: AccountLogin = {
        state: status === null ? 'unknown' : status.loggedIn ? 'loggedIn' : 'loggedOut',
        checking: this.loginChecks.has(id) || this.loggingOut.has(id),
      };
      if (status?.loggedIn && status.email) login.email = status.email;
      if (status?.loggedIn && status.orgName) login.orgName = status.orgName;
      result[id] = login;
    }
    return result;
  }

  private emitLogins(): void {
    this.emit({ type: 'accountLogins', logins: this.loginsSnapshot() });
  }

  // ---------- Gruppen ----------

  createGroup(tabId: string): string {
    const tab = this.findTab(tabId);
    // Der Aufgaben-Tab kommt in keine Gruppe (Ticket 44).
    if (this.stopping || !tab || tab.groupId !== undefined || tab.special) return '';
    const group: PersistedGroup = { id: randomUUID(), name: this.autoGroupName(tab), selectedTabId: tab.id };
    this.state.groups.push(group);
    tab.groupId = group.id;
    this.tabsChanged();
    this.emit({ type: 'groupCreated', groupId: group.id });
    return group.id;
  }

  moveTabToGroup(tabId: string, groupId: string): void {
    const tab = this.findTab(tabId);
    const group = this.findGroup(groupId);
    if (this.stopping || !tab || !group || tab.groupId === group.id || tab.special) return;
    this.leaveGroup(tab);
    const { tabs } = this.state;
    tabs.splice(tabs.indexOf(tab), 1);
    // Die Zielgruppe hat noch ihre Tabs: Verschwinden kann nur die bisherige Gruppe des Tabs.
    const last = this.members(group).at(-1);
    tabs.splice(last ? tabs.indexOf(last) + 1 : tabs.length, 0, tab);
    tab.groupId = group.id;
    this.tabsChanged();
  }

  removeTabFromGroup(tabId: string): void {
    const tab = this.findTab(tabId);
    const group = tab && this.groupOf(tab);
    if (this.stopping || !tab || !group) return;
    const last = this.members(group)
      .filter((t) => t !== tab)
      .at(-1);
    this.leaveGroup(tab);
    if (last) {
      const { tabs } = this.state;
      tabs.splice(tabs.indexOf(tab), 1);
      tabs.splice(tabs.indexOf(last) + 1, 0, tab);
    }
    this.tabsChanged();
  }

  renameGroup(groupId: string, name: string): void {
    const group = this.findGroup(groupId);
    const trimmed = typeof name === 'string' ? name.trim() : '';
    if (this.stopping || !group || !trimmed || trimmed === group.name) return;
    group.name = trimmed;
    this.tabsChanged();
  }

  dissolveGroup(groupId: string): void {
    const group = this.findGroup(groupId);
    if (this.stopping || !group) return;
    for (const tab of this.members(group)) delete tab.groupId;
    this.removeGroup(group);
    this.tabsChanged();
  }

  closeGroup(groupId: string): void {
    const group = this.findGroup(groupId);
    if (group) this.requestClose(this.members(group).map((t) => t.id));
  }

  newTabInGroup(groupId: string): string {
    const group = this.findGroup(groupId);
    if (this.stopping || !group) return '';
    const members = this.members(group);
    const selected = this.findTab(group.selectedTabId) ?? members[0];
    const index = this.state.tabs.indexOf(members[members.length - 1]) + 1;
    return this.insertNewTab(index, this.resolveCwd(selected), this.defaultShell().id, group.id);
  }

  private findGroup(groupId: string): PersistedGroup | undefined {
    return this.state.groups.find((g) => g.id === groupId);
  }

  private groupOf(tab: PersistedTab): PersistedGroup | undefined {
    return tab.groupId === undefined ? undefined : this.findGroup(tab.groupId);
  }

  /** Die Tabs der Gruppe in ihrer Reihenfolge. */
  private members(group: PersistedGroup): PersistedTab[] {
    return this.state.tabs.filter((t) => t.groupId === group.id);
  }

  private removeGroup(group: PersistedGroup): void {
    const at = this.state.groups.indexOf(group);
    if (at >= 0) this.state.groups.splice(at, 1);
  }

  /**
   * Nimmt den Tab aus seiner Gruppe; seine Stelle in der Liste bleibt. War er ihr gewählter Tab, wird der nächste Tab der
   * Gruppe gewählt, sonst der vorherige. War er ihr letzter Tab, verschwindet die Gruppe. Liefert den Tab, den die
   * Gruppe danach wählt (`undefined`, wenn sie verschwunden ist oder er in keiner stand).
   */
  private leaveGroup(tab: PersistedTab): PersistedTab | undefined {
    const group = this.groupOf(tab);
    delete tab.groupId;
    if (!group) return undefined;
    const members = this.members(group);
    if (members.length === 0) {
      this.removeGroup(group);
      return undefined;
    }
    if (group.selectedTabId !== tab.id) return this.findTab(group.selectedTabId);
    // `members` ohne den Tab: Der nächste steht jetzt an seiner bisherigen Stelle in der Gruppe.
    const before = this.state.tabs.indexOf(tab);
    const successor = members.find((t) => this.state.tabs.indexOf(t) > before) ?? members[members.length - 1];
    group.selectedTabId = successor.id;
    return successor;
  }

  /** Der Tab, den ein Eintrag der Leiste zeigt: der einzelne Tab bzw. der gewählte Tab der Gruppe. */
  private entryShownTab(entry: BarEntry<PersistedTab>): PersistedTab {
    return this.shownTab(entryTabs(entry)[0]);
  }

  /** Der Tab, den der Eintrag dieses Tabs zeigt: er selbst, oder der gewählte Tab seiner Gruppe. */
  private shownTab(tab: PersistedTab): PersistedTab {
    const group = this.groupOf(tab);
    return (group && this.findTab(group.selectedTabId)) ?? tab;
  }

  /** Name einer neuen Gruppe nach dem aktuellen Ordner ihres Tabs, eindeutig unter den Gruppen. */
  private autoGroupName(tab: PersistedTab): string {
    const base = folderName(tab.lastCwd ?? tab.startCwd, this.namingContext()) || 'Gruppe';
    return uniqueName(base, this.state.groups.map((g) => g.name));
  }

  /**
   * Der angezeigte Tab ist immer der gewählte Tab seiner Gruppe, auf welchem Weg er auch angezeigt wurde (Klick, Liste,
   * Hinweis, Befehlspalette, Tastenkürzel, Wiederöffnen, Schliessen des Nachbarn).
   */
  private selectShownTab(): void {
    const active = this.state.activeTabId === null ? undefined : this.findTab(this.state.activeTabId);
    const group = active && this.groupOf(active);
    if (active && group) group.selectedTabId = active.id;
  }

  // ---------- Schliessen und wieder öffnen ----------

  requestClose(tabIds: string[]): void {
    if (this.stopping) return;
    const tabs = this.openTabs(tabIds);
    if (tabs.length === 0) return;
    const busy: BusyTab[] = [];
    for (const tab of tabs) {
      // Der Aufgaben-Tab schliesst ohne Rückfrage, auch wenn Claude darin arbeitet (Ticket 44).
      const reason = tab.special ? undefined : this.busyReason(tab);
      if (!reason) continue;
      const resumes = tab.claude !== undefined && sessionToResume(tab.claude) !== undefined;
      busy.push({ id: tab.id, name: tab.name, reason, resumes });
    }
    const ids = tabs.map((t) => t.id);
    if (busy.length === 0) this.closeTabs(ids);
    else this.emit({ type: 'askClose', tabIds: ids, busy });
  }

  closeOtherTabs(tabId: string): void {
    const tab = this.findTab(tabId);
    if (!tab) return;
    // In einer Gruppe nur die anderen Tabs dieser Gruppe; ein einzelner Tab räumt die ganze Leiste ab, samt Gruppen.
    const group = this.groupOf(tab);
    const scope = group ? this.members(group) : this.state.tabs;
    this.requestClose(scope.filter((t) => t !== tab).map((t) => t.id));
  }

  closeTab(tabId: string): void {
    this.closeTabs([tabId]);
  }

  closeTabs(tabIds: string[]): void {
    if (this.stopping) return;
    const tabs = this.openTabs(tabIds);
    if (tabs.length === 0) return;
    const shells: { tabId: string; root?: ShellRoot }[] = [];
    const changed: string[] = [];
    const activeBefore = this.state.activeTabId;
    let usageDropped = false;
    for (const tab of tabs) {
      const index = this.state.tabs.indexOf(tab);
      // Zuerst austragen und so einfrieren: Das Ende der Shell und Meldungen von Starter und Claude gehören dann zu
      // keinem Tab mehr, ein später eintreffender Verlauf ebenfalls nicht.
      const runtime = this.runtimes.get(tab.id);
      if (runtime) this.cancelClaudeTimers(runtime);
      if (runtime) this.cancelAccountSwitch(runtime);
      if (runtime?.usage) usageDropped = true;
      // Mit dem Tab endet auch eine Anmeldung darin (Ticket 53).
      if (runtime) this.loginEnded(runtime);
      this.runtimes.delete(tab.id);
      this.toasts.dismissTab(tab.id);
      shells.push({ tabId: tab.id, root: runtime && shellRoot(runtime) });
      // Claude-Tabs haben keinen Verlauf; sonst nur, wenn es seit der letzten Sicherung Neues gibt. Der Aufgaben-Tab hat
      // nie einen (Ticket 44).
      if (!tab.claude && !tab.special && runtime && runtime.output !== runtime.saved) changed.push(tab.id);
      // Seine Gruppe merkt sich der geschlossene Tab für das Wiederöffnen; die Gruppe wählt einen anderen Tab.
      const group = this.groupOf(tab);
      const place = group && { id: group.id, name: group.name, position: this.members(group).indexOf(tab) };
      const successor = this.leaveGroup(tab);
      this.state.tabs.splice(index, 1);
      // Ein geschlossener Tab nimmt seine offenen Punkte mit, auch in die Liste der geschlossenen Tabs.
      delete tab.openPoints;
      if (tab.special) {
        // Der Aufgaben-Tab kommt nicht in „Zuletzt geschlossen“ (Ticket 44): Knopf und Kürzel öffnen ihn wieder, und
        // seine Claude-Session steht in `tasksView`.
        this.deleteHistory(tab.id);
      } else {
        const closed: ClosedTab = { tab: structuredClone(tab), index, closedAt: this.ports.clock.now() };
        if (place) closed.group = place;
        this.state.closedTabs.unshift(closed);
        this.rememberRecentDir(tab.lastCwd ?? tab.startCwd);
      }
      if (this.state.activeTabId === tab.id) {
        // In der Gruppe der nächste (sonst der vorherige) Tab; ohne ihn der Nachbar in der Leiste.
        const neighbour = successor ?? this.neighbourAt(index);
        this.state.activeTabId = neighbour?.id ?? null;
      }
    }
    this.trimClosedTabs();
    // Noch vor dem Ereignis ohne die Tabs: Bis dahin zeigt der Renderer ihren Inhalt.
    const awaited = changed.filter((id) => this.isClosedTab(id));
    if (awaited.length > 0) {
      for (const id of awaited) this.closedHistory.add(id);
      this.emit({ type: 'requestHistory', tabIds: awaited });
    }
    this.endShells(shells);
    if (this.state.activeTabId !== activeBefore) {
      this.showTab(this.state.activeTabId);
      this.markShownTabSeen();
    }
    this.tabsChanged();
    if (usageDropped) this.emitUsage();
  }

  reopenClosedTab(tabId?: string): string {
    if (this.stopping) return '';
    const { closedTabs } = this.state;
    const at = tabId === undefined ? 0 : closedTabs.findIndex((entry) => entry.tab.id === tabId);
    const entry = closedTabs[at];
    if (!entry) return '';
    closedTabs.splice(at, 1);
    const { tab } = entry;
    // Ein später eintreffender Verlauf gehört jetzt wieder dem offenen Tab.
    this.closedHistory.delete(tab.id);
    // Wartet die alte Shell noch auf die Sonde, endet sie jetzt; die neue startet erst nach „Ansicht bereit“.
    const closing = this.closingShells.get(tab.id);
    if (closing) this.killClosingShell(closing);
    if (this.findTab(tab.id)) {
      // Beschädigter Zustand: Der Tab ist schon offen.
      this.save();
      return '';
    }
    this.state.tabs.splice(this.reopenIndex(entry), 0, tab);
    // Wie nach einem Neustart, als angezeigter Tab: Verlauf bzw. sofortiges Fortsetzen der Claude-Session.
    this.restoreTab(tab, true);
    this.state.activeTabId = tab.id;
    this.showTab(tab.id);
    this.markShownTabSeen();
    this.tabsChanged();
    return tab.id;
  }

  /**
   * Wohin ein wieder geöffneter Tab kommt, und in welche Gruppe. Stand er in einer Gruppe, die es noch gibt: an seine
   * alte Stelle in ihr. Gibt es sie nicht mehr, entsteht sie neu mit ihrem Namen an seiner alten Stelle in der Leiste.
   * Ein einzelner Tab kommt an seine alte Stelle, aber nie mitten in eine Gruppe.
   */
  private reopenIndex(entry: ClosedTab): number {
    const { tab, group: place } = entry;
    const { tabs } = this.state;
    const group = place && this.findGroup(place.id);
    if (group) {
      const members = this.members(group);
      tab.groupId = group.id;
      const after = members[Math.min(place.position, members.length)];
      return after ? tabs.indexOf(after) : tabs.indexOf(members[members.length - 1]) + 1;
    }
    if (place) {
      this.state.groups.push({ id: place.id, name: place.name, selectedTabId: tab.id });
      tab.groupId = place.id;
    }
    return entryBoundary(tabs, entry.index);
  }

  closedTabs(): ClosedTabInfo[] {
    return this.state.closedTabs.map(({ tab, closedAt, group }) => {
      const info: ClosedTabInfo = {
        id: tab.id,
        name: tab.name,
        kind: tab.claude ? 'claude' : 'terminal',
        shellName: this.shellFor(tab).name,
        cwd: tab.claude?.cwd || (tab.lastCwd ?? tab.startCwd),
        closedAt,
      };
      // Der Name, unter dem die Gruppe jetzt steht; gibt es sie nicht mehr, der gemerkte.
      if (group) info.groupName = this.findGroup(group.id)?.name ?? group.name;
      return info;
    });
  }

  /** Die offenen Tabs zu diesen Kennungen, in dieser Reihenfolge, ohne Doppelte und Unbekannte. */
  private openTabs(tabIds: string[]): PersistedTab[] {
    if (!Array.isArray(tabIds)) return [];
    const tabs: PersistedTab[] = [];
    for (const id of tabIds) {
      const tab = typeof id === 'string' ? this.findTab(id) : undefined;
      if (tab && !tabs.includes(tab)) tabs.push(tab);
    }
    return tabs;
  }

  /**
   * Warum der Tab vor dem Schliessen nachfragt, nach den eigentlichen Merkmalen: Claude wartet oder arbeitet, oder es
   * laufen Prozesse. „Fertig, noch nicht angeschaut“ zählt nicht, ein pausierter Tab hat keinen Prozess.
   */
  private busyReason(tab: PersistedTab): BusyReason | undefined {
    const runtime = this.runtimes.get(tab.id);
    if (!runtime) return undefined;
    // Wie am Tab: Auch ein Agent, der noch rechnet, heisst „arbeitet“.
    const activity = tab.claude ? shownActivity(runtime.claude) : 'idle';
    if (activity !== 'idle') return activity;
    return runtime.processes ? 'processes' : undefined;
  }

  private isClosedTab(tabId: string): boolean {
    return this.state.closedTabs.some((entry) => entry.tab.id === tabId);
  }

  /**
   * Der Nachbar in der Leiste, nachdem an Position `index` der Liste ein Eintrag verschwunden ist: der nächste Eintrag,
   * sonst der vorherige; eine Gruppe mit ihrem gewählten Tab.
   */
  private neighbourAt(index: number): PersistedTab | undefined {
    const tab = this.state.tabs[index] ?? this.state.tabs[index - 1];
    return tab && this.shownTab(tab);
  }

  /** Höchstens zehn geschlossene Tabs: Wer aus der Liste fällt, verliert seinen Verlauf. */
  private trimClosedTabs(): void {
    for (const { tab } of this.state.closedTabs.splice(MAX_CLOSED_TABS)) {
      this.closedHistory.delete(tab.id);
      this.deleteHistory(tab.id);
    }
  }

  /**
   * Beendet die Shells geschlossener Tabs samt allen Nachfahren. `kill` erreicht Prozesse mit eigener Konsole nicht (etwa
   * per `Start-Process` gestartet); die beendet die Sonde gezielt. Dafür wird vor dem Beenden noch einmal abgefragt:
   * Nach dem Ende der Shell sind ihre Nachfahren nicht mehr sicher über die Eltern zu finden.
   */
  private endShells(shells: { tabId: string; root?: ShellRoot }[]): void {
    const closing: ClosingShell[] = [];
    for (const { tabId, root } of shells) {
      if (!root) {
        this.ports.terminal.kill(tabId);
        continue;
      }
      const shell: ClosingShell = { tabId, root, killed: false };
      this.closingShells.set(tabId, shell);
      closing.push(shell);
    }
    if (closing.length === 0) return;
    void this.snapshotForKill().then((snapshot) => {
      const doomed = closing.flatMap((shell) => shellProcesses(snapshot, shell.root));
      for (const shell of closing) this.killClosingShell(shell);
      if (doomed.length > 0) this.ports.processes.terminate(doomed);
    });
  }

  private killClosingShell(shell: ClosingShell): void {
    if (this.closingShells.get(shell.tabId) === shell) this.closingShells.delete(shell.tabId);
    if (shell.killed) return;
    shell.killed = true;
    this.ports.terminal.kill(shell.tabId);
  }

  /** Eine Abfrage der Sonde zum Beenden; scheitert sie oder dauert sie zu lange, eine leere. */
  private snapshotForKill(): Promise<ProcessInfo[]> {
    return new Promise((resolve) => {
      let done = false;
      const finish = (snapshot: ProcessInfo[]): void => {
        if (done) return;
        done = true;
        cancel();
        resolve(snapshot);
      };
      const cancel = this.ports.clock.schedule(KILL_PROBE_TIMEOUT_MS, () => finish([]));
      this.ports.processes.snapshot().then(finish, (err: unknown) => {
        console.error('Prozess-Sonde: Abfrage zum Beenden fehlgeschlagen:', err);
        finish([]);
      });
    });
  }

  // ---------- Ordner und Namen ----------

  recentDirs(): RecentDir[] {
    const ctx = this.namingContext();
    // Ein älterer Stand kann denselben Ordner als Kurz- und Langform enthalten; angeboten wird er nur einmal.
    return this.state.recentDirs
      .map((dir) => this.ports.system.longPath(dir))
      .reduceRight<string[]>(rememberDir, [])
      .filter((dir) => this.ports.system.directoryExists(dir))
      .map((dir) => ({ path: dir, name: folderName(dir, ctx) }));
  }

  /** Setzt einen Ordner an die Spitze der zuletzt benutzten, mit aufgelösten 8.3-Kurznamen (sonst stünde er doppelt da). */
  private rememberRecentDir(dir: string): void {
    this.state.recentDirs = rememberDir(this.state.recentDirs, this.ports.system.longPath(dir));
  }

  /** Startordner eines neuen Tabs: gewünschter Ordner → Standardordner → Benutzerordner, der erste, den es gibt. */
  private newTabDir(requested: string | undefined): string {
    const candidates = [requested?.trim(), this.state.settings.defaultCwd];
    const existing = candidates.find((dir) => dir && this.ports.system.directoryExists(dir));
    return existing ?? this.ports.system.homeDir();
  }

  /** Name nach dem Ordner, eindeutig unter allen offenen Tabs, auch den von Hand benannten. */
  private autoTabName(dir: string): string {
    const base = folderName(dir, this.namingContext()) || 'Terminal';
    return uniqueName(base, this.state.tabs.map((t) => t.name));
  }

  private namingContext(): NamingContext {
    return { homeDir: this.ports.system.homeDir(), userName: this.ports.system.userName() };
  }

  // ---------- Ansichten und Shells ----------

  viewReady(tabId: string, cols: number, rows: number): void {
    const tab = this.findTab(tabId);
    const runtime = this.runtimes.get(tabId);
    if (this.stopping || !tab || !runtime || !isValidSize(cols, rows)) return;
    runtime.view = { cols, rows };
    // Ein pausierter Claude-Tab startet erst, wenn er angezeigt wird (`showTab`).
    if (runtime.paused) return;
    if (runtime.process === 'pending') {
      // Erst der Verlauf, dann der Startauftrag: So steht er vor der ersten Ausgabe der Shell.
      this.restoreHistory(tabId, runtime);
      this.startShell(tab, runtime, true);
    } else if (runtime.process === 'running') this.ports.terminal.resize(tabId, cols, rows);
  }

  resizeTab(tabId: string, cols: number, rows: number): void {
    const runtime = this.runtimes.get(tabId);
    // Vor „Ansicht bereit“ zählt nur die dort gemeldete Grösse.
    if (this.stopping || !runtime?.view || !isValidSize(cols, rows)) return;
    runtime.view = { cols, rows };
    if (runtime.process === 'running') this.ports.terminal.resize(tabId, cols, rows);
  }

  writeToTab(tabId: string, data: string): void {
    const runtime = this.runtimes.get(tabId);
    if (this.stopping || runtime?.process !== 'running') return;
    this.ports.terminal.write(tabId, data);
    this.takeInput(tabId, runtime, data);
  }

  restartTab(tabId: string): void {
    const tab = this.findTab(tabId);
    const runtime = this.runtimes.get(tabId);
    if (this.stopping || !tab || runtime?.process !== 'exited' || !runtime.view) return;
    this.startShell(tab, runtime, false);
  }

  /** @param firstStart erster Start in der noch leeren Ansicht; nur dann kommt der Hinweis auf eine fehlende Shell */
  private startShell(tab: PersistedTab, runtime: TabRuntime, firstStart: boolean): void {
    const view = runtime.view;
    if (!view) return;
    const shell = this.shellFor(tab);
    if (firstStart && shell.id !== tab.shellId) {
      this.emit({
        type: 'notice',
        tabId: tab.id,
        level: 'info',
        text: `${shellLabel(tab.shellId)} wurde auf diesem Rechner nicht gefunden. Der Tab startet mit der Standard-Shell ${shell.name}.`,
        beforeStart: true,
      });
    }
    const resume = this.resumeStart(tab, runtime, shell);
    const fresh = resume ? undefined : this.newSessionStart(runtime, shell);
    // Der Anmelde-Tab (Ticket 53) führt beim ersten Start `claude auth login` aus.
    const login = resume || fresh ? undefined : this.loginStart(runtime, shell);
    const cwd = this.startDir(tab, resume !== undefined);
    const order: StartOrder = {
      file: shell.file,
      args: shellArgs(shell, cwd),
      cwd,
      env: this.terminalEnv(tab),
      cols: view.cols,
      rows: view.rows,
    };
    if (shell.integration) order.integration = shell.integration;
    if (resume) order.startCommand = resume.command;
    else if (fresh) order.startCommand = fresh;
    else if (login) order.startCommand = login;

    const run = {};
    // Pro Prozess neu: Eine angefangene Sequenz eines früheren Prozesses gehört nicht dazu.
    const cwdReports = new CwdReportScanner();
    const isCurrent = () => !this.stopping && this.runtimes.get(tab.id) === runtime && runtime.run === run;
    runtime.run = run;
    runtime.process = 'running';
    runtime.startedAt = this.ports.clock.now();
    runtime.tree = shellTree(shell);
    runtime.shell = shell;
    try {
      const pid = this.ports.terminal.start(tab.id, order, {
        data: (chunk) => {
          if (!isCurrent()) return;
          runtime.output++;
          // Die Ordner-Meldungen bleiben im Strom; xterm.js ignoriert sie.
          this.emit({ type: 'output', tabId: tab.id, data: chunk });
          this.takeReportedCwd(tab, cwdReports.feed(chunk));
        },
        exit: (exitCode) => {
          if (!isCurrent()) return;
          runtime.process = 'exited';
          runtime.run = undefined;
          runtime.pid = undefined;
          runtime.processes = false;
          runtime.resuming = undefined;
          this.cancelLaunchWait(runtime);
          runtime.uncaptured = undefined;
          // Mit der Shell endet auch eine Anmeldung darin (Ticket 53) und ein Wechsel des Kontos (Ticket 54).
          this.loginEnded(runtime);
          this.cancelAccountSwitch(runtime);
          // Mit der Shell endet auch ein Claude darin: Der Tab wird ein normales Terminal.
          if (!this.frozen) this.setClaudeLink(tab, undefined);
          this.emit({ type: 'exit', tabId: tab.id, exitCode });
          this.emitTabs();
        },
      });
      if (resume) runtime.resume = undefined;
      runtime.newSession = undefined;
      if (isCurrent()) {
        runtime.pid = pid;
        // Von THub gestartetes Fortsetzen: Bis Claude sich meldet, entscheidet erst die Ende-Meldung des Starters. Die
        // Frist für die Start-Meldung beginnt erst jetzt, mit dem Startbefehl.
        if (resume) {
          runtime.resuming = resume.sessionId;
          this.awaitResumeLaunch(tab, runtime, cwd);
        }
      }
    } catch (err) {
      if (runtime.run === run) {
        runtime.process = 'exited';
        runtime.run = undefined;
      }
      this.emit({
        type: 'notice',
        tabId: tab.id,
        level: 'error',
        text: `Shell konnte nicht gestartet werden: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
    this.emitTabs();
  }

  /** Umgebung jedes Terminals: Tab-Kennung, dazu Adresse und Token der lokalen Schnittstelle. */
  private terminalEnv(tab: PersistedTab): Record<string, string> {
    const env: Record<string, string> = { THUB_TAB_ID: tab.id };
    if (this.localApi) {
      env.THUB_API = this.localApi.url;
      env.THUB_TOKEN = this.localApi.token;
    }
    return env;
  }

  /**
   * Übernimmt den zuletzt gemeldeten Ordner als zuletzt aktiven Ordner des Tabs. Meldungen von Orten, die
   * es im Dateisystem nicht (mehr) gibt, zählen nicht.
   */
  private takeReportedCwd(tab: PersistedTab, reported: string[]): void {
    let next = tab.lastCwd;
    for (const raw of reported) {
      const dir = this.normalizeDir(raw);
      // Die Shell meldet bei jedem Prompt; geprüft wird nur ein neuer Ordner.
      if (dir && dir !== next && this.ports.system.directoryExists(dir)) next = dir;
    }
    if (next === tab.lastCwd) return;
    tab.lastCwd = next;
    this.tabsChanged();
  }

  /**
   * Wo die Shell eines Tabs startet: beim Fortsetzen im Ordner der Session, sonst im zuletzt aktiven Ordner (Rückfallkette
   * siehe `resolveCwd`). Der Aufgaben-Tab startet immer im Aufgaben-Ordner, nie im Standardordner (Ticket 44).
   */
  private startDir(tab: PersistedTab, resume: boolean): string {
    if (tab.special) return this.firstExistingDir([this.tasksFolder]);
    return resume ? this.sessionCwd(tab) : this.resolveCwd(tab);
  }

  /** Startordner: zuletzt aktiver Ordner → Startordner → Standardordner → Benutzerordner. */
  private resolveCwd(tab: PersistedTab): string {
    return this.firstExistingDir([tab.lastCwd, tab.startCwd, this.state.settings.defaultCwd]);
  }

  /**
   * Startordner beim Fortsetzen einer Claude-Session: der Ordner der Session, weil Claude nach `--resume <Kennung>` im
   * aktuellen Ordner läuft; fehlt er, Startordner → Standardordner → Benutzerordner.
   */
  private sessionCwd(tab: PersistedTab): string {
    return this.firstExistingDir([tab.claude?.cwd, tab.startCwd, this.state.settings.defaultCwd]);
  }

  /** Der erste dieser Ordner, den es gibt, sonst der Benutzerordner. */
  private firstExistingDir(candidates: (string | undefined)[]): string {
    const existing = candidates.find((dir) => dir && this.ports.system.directoryExists(dir));
    return existing ?? this.ports.system.homeDir();
  }

  // ---------- Claude-Sessions fortsetzen ----------

  /**
   * Bereitet einen Tab aus dem gespeicherten Zustand auf seinen ersten Start vor. Ein normaler Tab bekommt davor seinen
   * Verlauf. Ein fortzusetzender Claude-Tab (`sessionToResume`) setzt seine Session fort: sofort, wenn er angezeigt
   * wird (`shown`), sonst ist er pausiert, bis er angezeigt wird. Ein anderer Claude-Tab kommt als normales Terminal im
   * Ordner der Session zurück. Claude-Tabs bekommen keinen Verlauf.
   * @returns ob sich der gespeicherte Tab dabei geändert hat
   */
  private restoreTab(tab: PersistedTab, shown: boolean): boolean {
    if (tab.special) return this.restoreTasksTab(tab, shown);
    const link = tab.claude;
    if (!link) {
      this.runtimes.set(tab.id, newRuntime(true));
      return false;
    }
    const runtime = newRuntime(false);
    this.runtimes.set(tab.id, runtime);
    this.deleteHistory(tab.id);
    const sessionId = sessionToResume(link);
    if (sessionId && !this.accountKnown(link)) {
      // Die Session gehörte zu einem Konto, das es nicht mehr gibt (Ticket 53): Fortsetzen fände sie nicht. Im Ordner der
      // Session beginnt eine neue, mit dem Konto nach Regeln und Standard-Konto.
      delete tab.claude;
      if (link.cwd) tab.lastCwd = link.cwd;
      runtime.newSession = true;
      runtime.paused = !shown;
      return true;
    }
    if (sessionId) {
      runtime.resume = sessionId;
      runtime.paused = !shown;
      return false;
    }
    delete tab.claude;
    if (link.cwd) tab.lastCwd = link.cwd;
    return true;
  }

  /**
   * Der Aufgaben-Tab nach einem Neustart (Ticket 44): ohne Verlauf, mit Claude wie beim Öffnen (`prepareTasksClaude`),
   * ob die gemerkte Session nun fortgesetzt wird oder eine neue beginnt. Nicht angezeigt ist er pausiert wie jeder
   * fortzusetzende Claude-Tab. Liefert, ob sich der gespeicherte Tab dabei geändert hat.
   */
  private restoreTasksTab(tab: PersistedTab, shown: boolean): boolean {
    const runtime = newRuntime(false);
    this.runtimes.set(tab.id, runtime);
    this.deleteHistory(tab.id);
    const before = JSON.stringify(tab.claude);
    this.prepareTasksClaude(tab, runtime);
    runtime.paused = !shown;
    return JSON.stringify(tab.claude) !== before;
  }

  /** Der Tab wird angezeigt: Ein pausierter Claude-Tab setzt jetzt seine Session fort. */
  private showTab(tabId: string | null): void {
    const tab = tabId ? this.findTab(tabId) : undefined;
    const runtime = tabId ? this.runtimes.get(tabId) : undefined;
    if (!tab || !runtime?.paused) return;
    runtime.paused = false;
    // Hat der Renderer die Ansicht schon gemeldet, startet die Shell sofort, sonst mit „Ansicht bereit“.
    if (runtime.view && runtime.process === 'pending') this.startShell(tab, runtime, true);
  }

  /**
   * Ob dieser Start eine Claude-Session fortsetzt: Kennung und Startbefehl in der Sprache der Shell. Ohne Integration
   * (etwa wenn statt der fehlenden Shell eine WSL-Distribution einspringt) kann die Shell keinen Startbefehl ausführen;
   * dann kommt der Tab wie jeder nicht fortgesetzte Claude-Tab als normales Terminal im Ordner der Session zurück.
   */
  private resumeStart(
    tab: PersistedTab,
    runtime: TabRuntime,
    shell: ShellInfo,
  ): { sessionId: string; command: string } | undefined {
    const sessionId = runtime.resume;
    if (sessionId === undefined) return undefined;
    const link = tab.claude;
    if (!link || !shell.integration || !shell.capturesClaude) {
      runtime.resume = undefined;
      if (link?.cwd) tab.lastCwd = link.cwd;
      this.setClaudeLink(tab, undefined);
      return undefined;
    }
    return { sessionId, command: resumeCommand(shell.integration, sessionId) };
  }

  /**
   * Ob dieser Start eine neue Claude-Session beginnt (Aufgaben-Tab, Ticket 44): der Startbefehl „Starter ohne Argumente“
   * in der Sprache der Shell. Ohne Integration kann die Shell keinen Startbefehl ausführen; der Tab bleibt dann ein
   * normales Terminal.
   */
  private newSessionStart(runtime: TabRuntime, shell: ShellInfo): string | undefined {
    if (!runtime.newSession || !shell.integration || !shell.capturesClaude) return undefined;
    return newSessionCommand(shell.integration);
  }

  /**
   * Der Startbefehl zum Fortsetzen ist abgesetzt (Ticket 23). Meldet der Starter innerhalb der Frist keinen Start,
   * läuft Claude ohne Erfassung, etwa ohne THUB_STARTER: Ohne Hooks und ohne Ende-Meldung bliebe der Tab sonst ein
   * Claude-Tab, bis die Shell endet, und jeder weitere Neustart setzte die Session wieder fort. Die Claude-Zuordnung
   * fällt deshalb weg, wie bei einem `claude`, das ohne Starter getippt wurde; die Session läuft in der Shell ungestört
   * weiter. Der Tab steht danach im Ordner, in dem seine Shell gestartet ist, ausser die Shell hat inzwischen selbst
   * einen gemeldet. Start-Meldung, Hook-Ereignis, Ende von Claude oder Shell, Schliessen, Einfrieren und Beenden
   * beenden die Frist ohne Wirkung.
   * @param cwd der Ordner, in dem die Shell gestartet ist
   */
  private awaitResumeLaunch(tab: PersistedTab, runtime: TabRuntime, cwd: string): void {
    this.cancelLaunchWait(runtime);
    const run = runtime.run;
    const cwdBefore = tab.lastCwd;
    runtime.cancelLaunchWait = this.ports.clock.schedule(this.resumeLaunchGraceMs, () => {
      runtime.cancelLaunchWait = undefined;
      const link = tab.claude;
      if (this.frozen || this.stopping || this.runtimes.get(tab.id) !== runtime || runtime.run !== run || !link) return;
      this.updateTab(tab, () => {
        if (tab.lastCwd === cwdBefore) tab.lastCwd = cwd;
        this.setClaudeLink(tab, undefined);
      });
      runtime.uncaptured = link;
    });
  }

  // ---------- Verlauf ----------

  saveHistory(tabId: string, content: string): void {
    const runtime = this.runtimes.get(tabId);
    const quit = this.quitHistory;
    const awaited = quit?.pending.has(tabId) ?? false;
    // Ein geschlossener Tab bekommt nur noch den Verlauf, der beim Schliessen angefordert wurde.
    const closed = !runtime && this.closedHistory.delete(tabId);
    // Beim Beenden zählen nur noch die Antworten, auf die das Beenden wartet.
    if ((!runtime && !closed) || typeof content !== 'string' || (this.stopping && !awaited)) return;
    // Claude-Tabs bekommen keinen Verlauf, auch nicht aus einer Antwort, die erst nach dem Start von Claude eintrifft.
    if (closed || !this.findTab(tabId)?.claude) {
      this.withHistoryStorage('Verlauf konnte nicht gesichert werden', () => {
        this.ports.storage.saveHistory(tabId, { content, savedAt: this.ports.clock.now() });
        if (runtime) runtime.saved = runtime.requested;
      });
    }
    if (quit && awaited) {
      quit.pending.delete(tabId);
      if (quit.pending.size === 0) quit.finish();
    }
  }

  /** Gibt der Ansicht eines wiederhergestellten Tabs seinen Verlauf, einmal und vor dem ersten Start. */
  private restoreHistory(tabId: string, runtime: TabRuntime): void {
    if (!runtime.restorePending) return;
    runtime.restorePending = false;
    const history = this.withHistoryStorage('Verlauf konnte nicht gelesen werden', () =>
      this.ports.storage.loadHistory(tabId),
    );
    if (history?.content) {
      this.emit({ type: 'restoreHistory', tabId, content: history.content, savedAt: history.savedAt });
    }
  }

  /** Sichert alle 30 Sekunden den Verlauf der Tabs, deren Inhalt sich geändert hat. */
  private scheduleHistorySave(): void {
    this.cancelHistoryTimer = this.ports.clock.schedule(HISTORY_SAVE_INTERVAL_MS, () => {
      this.requestHistory(this.changedTabIds());
      this.scheduleHistorySave();
    });
  }

  /** Normale Tabs mit Ausgabe seit der letzten Sicherung, in der Reihenfolge der Leiste; Claude-Tabs haben keinen Verlauf. */
  private changedTabIds(): string[] {
    return this.state.tabs
      .filter((tab) => !tab.claude && !tab.special)
      .map((tab) => tab.id)
      .filter((id) => {
        const runtime = this.runtimes.get(id);
        return runtime !== undefined && runtime.output !== runtime.saved;
      });
  }

  /** Fordert den Verlauf dieser Tabs beim Renderer an; er antwortet je Tab mit `saveHistory`. */
  private requestHistory(tabIds: string[]): void {
    if (tabIds.length === 0) return;
    for (const id of tabIds) {
      const runtime = this.runtimes.get(id);
      if (runtime) runtime.requested = runtime.output;
    }
    this.emit({ type: 'requestHistory', tabIds });
  }

  /**
   * Beim Beenden: fordert den Verlauf geänderter Tabs an und wartet auf alle Antworten, höchstens 2 s; ebenso auf den
   * Verlauf eben geschlossener Tabs, der noch aussteht.
   */
  private collectHistory(): Promise<void> {
    const tabIds = this.changedTabIds();
    const pending = new Set([...tabIds, ...this.closedHistory]);
    if (pending.size === 0) return Promise.resolve();
    return new Promise((resolve) => {
      const finish = (): void => {
        cancelTimeout();
        this.quitHistory = null;
        resolve();
      };
      // Antwortet der Renderer nicht (mehr), geht das Beenden nach dem Zeitlimit trotzdem weiter.
      const cancelTimeout = this.ports.clock.schedule(HISTORY_QUIT_TIMEOUT_MS, finish);
      this.quitHistory = { pending, finish };
      this.requestHistory(tabIds);
    });
  }

  private deleteHistory(tabId: string): void {
    this.withHistoryStorage('Verlauf konnte nicht gelöscht werden', () => this.ports.storage.deleteHistory(tabId));
  }

  /**
   * Der Verlauf ist eine Zugabe: Scheitert der Speicher daran, laufen Tabs und Beenden trotzdem weiter.
   * Liefert das Ergebnis von `action`, bei einem Fehler `undefined`.
   */
  private withHistoryStorage<T>(failure: string, action: () => T): T | undefined {
    try {
      return action();
    } catch (err) {
      console.error(`${failure}:`, err);
      return undefined;
    }
  }

  // ---------- Shells ----------

  /** Die Standard-Shell: die eingestellte, falls sie erkannt ist, sonst die automatisch gewählte. */
  private defaultShell(): ShellInfo {
    return this.findShell(this.state.settings.defaultShellId) ?? this.automaticShell();
  }

  /** Ohne (erkannte) Einstellung: PowerShell 7, sonst Windows PowerShell, sonst die erste erkannte Shell. */
  private automaticShell(): ShellInfo {
    return this.findShell('pwsh') ?? this.findShell('powershell') ?? this.shells[0];
  }

  /** Die Shell eines Tabs; fehlt sie auf diesem Rechner, gilt die Standard-Shell. */
  private shellFor(tab: PersistedTab): ShellInfo {
    return this.findShell(tab.shellId) ?? this.defaultShell();
  }

  private findShell(shellId: string | undefined): ShellInfo | undefined {
    return shellId ? this.shells.find((s) => s.id === shellId) : undefined;
  }

  // ---------- Einstellungen ----------

  updateSettings(patch: Partial<Settings>): void {
    if (this.stopping) return;
    // Eine ungültige Uhrzeit oder ein unbrauchbares „Mit Windows starten“ ändert nichts (Ticket 48).
    const next = normalizeSettings({ ...this.state.settings, ...usableSettingsPatch(patch) });
    if (JSON.stringify(next) === JSON.stringify(this.state.settings)) return;
    const reminderTimeChanged = next.reminderTime !== this.state.settings.reminderTime;
    const openAtLoginChanged = next.openAtLogin !== this.state.settings.openAtLogin;
    this.state.settings = next;
    // Offene Punkte ausgeschaltet: Auch die gespeicherten verschwinden; wieder eingeschaltet kommen nur neue.
    if (!next.openPoints) for (const tab of this.state.tabs) delete tab.openPoints;
    this.save();
    this.emit({ type: 'settings', settings: structuredClone(next), defaultShellId: this.defaultShell().id });
    // Ausgeschaltet: Auch die Hinweise, die gerade stehen, verschwinden; jede Einstellung für ihre Arten.
    if (!next.notifications) this.toasts.clear(STATUS_TOASTS);
    if (!next.openPoints) this.toasts.clear(['openPoints']);
    this.reportKeepAwake();
    // Die Uhrzeit für Termine ohne Uhrzeit gehört zum Stand der Aufgaben (Ticket 44); mit ihr ändern sich die Zeitpunkte
    // der Erinnerungen (Ticket 47).
    if (reminderTimeChanged) {
      this.reminders.reminderTimeChanged();
      this.emitTasks();
    }
    if (openAtLoginChanged) this.autostart.changed(next.openAtLogin);
  }

  /**
   * Meldet dem Port Wachhalten die Stufe, die nach den Einstellungen gilt, aber nur, wenn sie sich geändert hat: beim
   * Start einmal, danach bei jeder Änderung von an/aus oder (eingeschaltet) der Stufe. Beenden und Einfrieren melden
   * nichts; Windows gibt die Anforderung mit dem Prozess frei, und die Einstellung bleibt für den nächsten Start.
   */
  private reportKeepAwake(): void {
    const { keepAwake, keepAwakeMode } = this.state.settings;
    const level: KeepAwakeLevel = keepAwake ? keepAwakeMode : 'off';
    if (level === this.keepAwakeLevel) return;
    this.keepAwakeLevel = level;
    let done: Promise<void>;
    try {
      done = this.ports.keepAwake.set(level);
    } catch (err) {
      done = Promise.reject(err);
    }
    done.catch((err: unknown) => this.keepAwakeFailed(level, err));
  }

  /**
   * Die Stufe liess sich nicht setzen (Ticket 31). Scheiterte das Setzen, hält der Port nichts mehr wach: Das Wachhalten
   * wird ausgeschaltet und gespeichert, die Stufe bleibt. Scheiterte nur das Aufheben, bleibt die Einstellung, wie
   * gewählt. In beiden Fällen erscheint der Fehler-Hinweis, unabhängig von „Hinweise im Fenster“. Ein Fehler für eine
   * Stufe, die inzwischen nicht mehr gewünscht ist, ändert nichts.
   */
  private keepAwakeFailed(level: KeepAwakeLevel, err: unknown): void {
    console.error(`Rechner wach halten (${level}):`, err);
    if (this.stopping || level !== this.keepAwakeLevel) return;
    const known = err instanceof KeepAwakeError ? err : undefined;
    const phase = known?.phase ?? (level === 'off' ? 'clear' : 'set');
    if (phase === 'set') {
      this.keepAwakeLevel = 'off';
      if (this.state.settings.keepAwake) {
        this.state.settings = { ...this.state.settings, keepAwake: false };
        this.save();
        this.emit({ type: 'settings', settings: structuredClone(this.state.settings), defaultShellId: this.defaultShell().id });
      }
    }
    this.toasts.showKeepAwakeError({
      action: phase === 'set' ? 'on' : 'off',
      reason: known?.reason ?? 'other',
      ...(known?.code !== undefined ? { code: known.code } : {}),
    });
  }

  stepFontSize(step: number): void {
    if (!Number.isInteger(step)) return;
    this.updateSettings({ fontSize: this.state.settings.fontSize + step });
  }

  // ---------- Fenster ----------

  windowState(): WindowState {
    return placeWindow(this.state.window, this.ports.system.displays());
  }

  windowChanged(state: WindowState): void {
    const next = normalizeWindow(state);
    if (this.stopping || !next || JSON.stringify(next) === JSON.stringify(this.state.window)) return;
    this.state.window = next;
    // Beim Ziehen kommen viele Meldungen kurz nacheinander; gespeichert wird erst, wenn das Fenster ruht.
    this.cancelWindowSave?.();
    this.cancelWindowSave = this.ports.clock.schedule(WINDOW_SAVE_DELAY_MS, () => {
      this.cancelWindowSave = null;
      this.save();
    });
  }

  windowForeground(foreground: boolean): void {
    if (this.stopping || typeof foreground !== 'boolean' || foreground === this.foreground) return;
    this.foreground = foreground;
    if (this.markShownTabSeen()) this.emitTabs();
  }

  windowVisible(visible: boolean): void {
    if (this.stopping || typeof visible !== 'boolean') return;
    this.toasts.setWindowVisible(visible);
  }

  // ---------- Hinweise ----------

  openToast(toastId: string): void {
    if (this.stopping || typeof toastId !== 'string') return;
    const toast = this.toasts.find(toastId);
    if (!toast) return;
    // Eine Erinnerung öffnet die Aufgabe, ein Sammelhinweis die Übersicht (Ticket 47).
    if (this.reminders.owns(toastId)) {
      this.reminders.act(toastId, 'open');
      return;
    }
    // Der Fehler beim Wachhalten gehört zu keinem Tab: Ein Klick schliesst ihn nur (Ticket 31).
    if (toast.tabId === undefined) {
      this.dismissToast(toastId);
      return;
    }
    // Offene Punkte sind mit dem Klick angeschaut (Ticket 27); das blosse Anzeigen des Tabs lässt sie stehen.
    if (toast.kind === 'openPoints') this.dismissToast(toastId);
    this.activateTab(toast.tabId);
  }

  dismissToast(toastId: string): void {
    if (this.stopping || typeof toastId !== 'string') return;
    // Schliessen quittiert eine Erinnerung (Ticket 47).
    if (this.reminders.owns(toastId)) {
      this.reminders.act(toastId, 'dismiss');
      return;
    }
    const dismissed = this.toasts.dismiss(toastId);
    const tab = dismissed?.kind === 'openPoints' && dismissed.tabId ? this.findTab(dismissed.tabId) : undefined;
    if (tab?.openPoints) {
      delete tab.openPoints;
      this.save();
    }
  }

  holdToast(toastId: string, hold: boolean): void {
    if (this.stopping || typeof toastId !== 'string' || typeof hold !== 'boolean') return;
    this.toasts.hold(toastId, hold);
  }

  /**
   * Hinweis für einen Tab, der gerade nicht sichtbar ist: Claude wartet dort auf dich bzw. ist fertig. Ein „wartet“-
   * oder „fertig“-Hinweis, den der Tab schon hat, verschwindet dafür. Ausgeschaltet in den Einstellungen gibt es keine;
   * die Status-Symbole bleiben.
   */
  private notify(tabId: string, kind: Extract<ToastKind, 'waiting' | 'finished'>): void {
    if (this.state.settings.notifications && !this.isVisible(tabId)) this.toasts.show(tabId, kind);
  }

  /**
   * Hinweis zum Ende einer Antwort in einem nicht sichtbaren Tab: „fertig“, oder, wenn sie mit einem API-Fehler endete,
   * der Fehler-Hinweis an seiner Stelle (Ticket 49), unter denselben Bedingungen.
   */
  private notifyEnd(tabId: string, failure: ClaudeError | undefined): void {
    if (!failure) {
      this.notify(tabId, 'finished');
      return;
    }
    if (this.state.settings.notifications && !this.isVisible(tabId)) this.toasts.show(tabId, 'claudeError', failure);
  }

  /**
   * Die Antwort endete, während der Tab nicht sichtbar war: grün („fertig, noch nicht angeschaut“), oder rot mit dem
   * API-Fehler (Ticket 49). Die neuere Antwort ersetzt, was die vorige hinterlassen hat.
   */
  private markUnseenEnd(runtime: TabRuntime, failure: ClaudeError | undefined): void {
    runtime.finished = failure === undefined;
    runtime.failed = failure && { ...failure };
  }

  /** Claude arbeitet wieder: Der API-Fehler der vorigen Antwort ist überholt, samt rotem Punkt und Hinweis (Ticket 49). */
  private dropFailure(tab: PersistedTab, runtime: TabRuntime): void {
    runtime.failed = undefined;
    this.toasts.dismissTab(tab.id, ['claudeError']);
  }

  /** Ein „wartet“-Hinweis gilt nur, solange Claude (oder einer seiner Agenten) im Tab auf dich wartet. */
  private dropStaleWaitingToast(tab: PersistedTab): void {
    const runtime = this.runtimes.get(tab.id);
    if (tab.claude && runtime && shownActivity(runtime.claude) === 'waiting') return;
    this.toasts.dismissTab(tab.id, ['waiting']);
  }

  /**
   * Hinweis mit den offenen Punkten aus Claudes Antwort (Ticket 22): auch für den sichtbaren Tab, bis er mit × oder einem
   * Klick darauf geschlossen wird (`openToast`), und gespeichert, damit er einen Neustart übersteht. Er ersetzt den
   * bisherigen des Tabs und einen „fertig“-Hinweis.
   */
  private showOpenPoints(tab: PersistedTab, points: string[]): void {
    tab.openPoints = points;
    this.save();
    this.toasts.show(tab.id, 'openPoints', points);
  }

  /**
   * Nach einem Neustart: Die gespeicherten offenen Punkte erscheinen wieder. Bei ausgeschalteter Einstellung fallen sie
   * weg. Liefert, ob sich der gespeicherte Zustand dabei geändert hat.
   */
  private restoreOpenPoints(): boolean {
    let changed = false;
    for (const tab of this.state.tabs) {
      if (!tab.openPoints) continue;
      if (this.state.settings.openPoints) this.toasts.show(tab.id, 'openPoints', tab.openPoints);
      else {
        delete tab.openPoints;
        changed = true;
      }
    }
    return changed;
  }

  // ---------- Claude ----------

  claudeLaunch(request: ClaudeLaunchRequest): ClaudeLaunchResponse | null {
    const tab = this.claudeTab(request.tabId);
    if (!tab || !this.localApi) return null;
    // Im Fall „neu“ vergibt THub die Kennung selbst; so ist sie auch ohne ein einziges Hook-Ereignis
    // bekannt (Sicherheitsnetz).
    const newId = request.case === 'new' ? randomUUID() : undefined;
    const sessionId = newId ?? (request.case === 'withId' ? request.sessionId : undefined);
    // Ein anderer Start als das von THub gestartete Fortsetzen selbst: Dieses ist dann vorbei.
    const runtime = this.runtimes.get(tab.id);
    if (runtime?.resuming !== undefined && sessionId !== runtime.resuming) runtime.resuming = undefined;
    // Kommt die Meldung zum Fortsetzen erst nach der Frist (sehr langsames Profil), gilt die weggefallene Zuordnung
    // wieder, samt „hatte Prompt“ und dem laufenden Fortsetzen.
    const uncaptured = runtime?.uncaptured;
    if (runtime) runtime.uncaptured = undefined;
    const late =
      !tab.claude && uncaptured !== undefined && sessionId !== undefined && uncaptured.sessionId === sessionId;
    const previous = late ? uncaptured : tab.claude;
    const reported = request.cwd ? this.normalizeDir(request.cwd) : '';
    const cwd = reported || (tab.lastCwd ?? tab.startCwd);
    // Das Konto für diesen Start (Ticket 53); es gilt für die ganze Session und steht in der Zuordnung.
    const accountId = this.launchAccountFor(tab, request.case === 'withId' ? sessionId : undefined, cwd, previous);
    if (runtime) runtime.endedAccount = undefined;
    // Nach einem Wechsel des Kontos (Ticket 54) ist das der neue Start: Der Wechsel ist fertig.
    if (runtime?.accountSwitch?.phase === 'starting') this.cancelAccountSwitch(runtime);
    this.updateTab(tab, () => {
      this.setClaudeLink(tab, linkAfterLaunch(previous, sessionId, cwd, accountId));
      // Ein neu gestartetes Claude ruht, auch wenn das vorige ohne Ende-Meldung verschwunden ist. Die Start-Meldung
      // beendet auch die Frist nach einem Fortsetzen.
      if (runtime) {
        this.cancelClaudeTimers(runtime);
        runtime.claude = IDLE_CLAUDE;
        if (late) runtime.resuming = sessionId;
      }
    });

    // Die Hook-Datei mit `statusLine` für den Verbrauchsbalken (Ticket 38), seit Ticket 54 bei jedem Start: Den Schalter
    // gibt es nicht mehr, Claude zeigt in THub nie seine eigene Statuszeile.
    const { hookFile } = this.localApi;
    const response: ClaudeLaunchResponse = newId ? { tabName: tab.name, sessionId: newId, hookFile } : { tabName: tab.name, hookFile };
    // Die Aufgaben-Werkzeuge (Ticket 42), ausser neben einer verwalteten managed-mcp.json: Mit `--mcp-config` bräche
    // Claude dann beim Start ab. Bei jedem Start geprüft, damit eine später verteilte Datei sofort gilt.
    const managed = this.managedMcpConfig !== undefined && this.ports.system.fileExists(this.managedMcpConfig);
    if (!managed) response.mcpConfig = this.localApi.mcpConfig;
    // Ein weiteres Konto bekommt seinen Ordner; beim heutigen bleibt die Umgebung von Claude unverändert (Ticket 53).
    if (accountId !== STANDARD_ACCOUNT_ID) response.configDir = this.ports.accounts.folder(accountId);
    return response;
  }

  claudeAccount(request: ClaudeAccountRequest): ClaudeAccountResponse | null {
    const tab = this.claudeTab(request.tabId);
    if (!tab || !this.localApi) return null;
    // Wie bei einem Start: bekannte Session, von Hand gewähltes Konto des Tabs (Ticket 54), Regel für den Ordner,
    // Standard-Konto; der Tab bleibt, was er ist.
    const reported = request.cwd ? this.normalizeDir(request.cwd) : '';
    const cwd = reported || (tab.lastCwd ?? tab.startCwd);
    const accountId = this.launchAccountFor(tab, request.sessionId, cwd, tab.claude);
    return accountId === STANDARD_ACCOUNT_ID ? {} : { configDir: this.ports.accounts.folder(accountId) };
  }

  claudeStarted(tabId: string, pid: number): void {
    const tab = this.claudeTab(tabId);
    const runtime = this.runtimes.get(tabId);
    if (!tab?.claude || !runtime) return;
    runtime.claudePid = pid;
    runtime.claudeStartedAt = this.ports.clock.now();
    // Ein Wechsel des Kontos wartete auf die Prozess-ID (Ticket 54).
    this.endClaude(tab, runtime);
  }

  claudeExit(tabId: string, sessionId: string | undefined, exitCode: number): void {
    const tab = this.claudeTab(tabId);
    if (!tab) return;
    const runtime = this.runtimes.get(tabId);
    const resuming = runtime?.resuming;
    if (runtime) runtime.resuming = undefined;
    // Claude hat sich beendet, auch ohne SessionEnd (etwa nach einem Absturz): normales Terminal.
    this.updateTab(tab, () => this.setClaudeLink(tab, undefined));
    // In der Session kann sich die Anmeldung geändert haben (Ticket 53); kam SessionEnd vorher, ist das schon geschehen.
    if (runtime) this.refreshEndedAccount(runtime);
    // Beim Wechsel des Kontos (Ticket 54) ist das das Ende des beendeten Claude: Jetzt startet das neue.
    const pending = runtime?.accountSwitch;
    if (runtime && pending?.phase === 'ending') this.accountSwitchEnded(tab, runtime, pending);
    // Ein von THub gestartetes Fortsetzen, von dem Claude sich nie gemeldet hat, endet mit einem Fehler: unbekannte
    // Kennung oder abgelehnter Vertrauensdialog. `/exit` und zweimal Ctrl+C enden mit 0. Der Tab bleibt offen.
    if (resuming !== undefined && exitCode !== 0 && (sessionId === undefined || sessionId === resuming)) {
      this.emit({ type: 'notice', tabId, level: 'error', text: 'Claude-Session konnte nicht fortgesetzt werden' });
      // Der Aufgaben-Tab vergisst diese Session (Ticket 44), etwa nachdem Claude alte Sessions aufgeräumt hat: Das nächste
      // Öffnen beginnt eine neue, statt wieder daran zu scheitern.
      if (tab.special && this.state.tasksView.claude?.sessionId === resuming) {
        delete this.state.tasksView.claude;
        this.save();
      }
    }
  }

  claudeHook(tabId: string, event: string, payload: unknown): void {
    const tab = this.claudeTab(tabId);
    if (!tab) return;
    const hook = readHook(event, payload);
    const runtime = this.runtimes.get(tabId);
    if (runtime?.resuming !== undefined) {
      // Nach einem von THub gestarteten Fortsetzen entscheidet erst die Ende-Meldung des Starters, bis Claude sich
      // meldet: Ein fehlgeschlagenes Fortsetzen schickt SessionEnd (other) etwa 1,5 s vor seinem Ende.
      if (hook.event === 'SessionEnd') return;
      runtime.resuming = undefined;
    }
    this.updateTab(tab, () => {
      const previous = tab.claude;
      const link = linkAfterHook(previous, hook, (raw) => this.normalizeDir(raw));
      this.setClaudeLink(tab, link);
      // `/exit` und zweimal Ctrl+C enden mit SessionEnd vor der Ende-Meldung des Starters (Ticket 53).
      if (!link && runtime) this.refreshEndedAccount(runtime);
      if (!link || !runtime) return;
      // `/clear` und `/resume`: Dasselbe Claude läuft mit einer neuen Session weiter (für die Statuszeile, Ticket 54).
      if (hook.event === 'SessionEnd' && hook.agentId === undefined) runtime.continuedFrom = link.sessionId;
      // Jedes Hook-Ereignis zeigt, dass Claude nach Esc oder einer Antwort weitermacht. Ausgenommen sind
      // Benachrichtigungen: Sie kommen verzögert (Rückfrage nach etwa 6 s, idle_prompt nach etwa 60 s) und sagen darüber
      // nichts. Ereignisse aus Agenten sagen nichts über Claude selbst (Ticket 37); sie zeigen nur, dass Claude läuft.
      if (hook.event !== 'Notification') {
        this.cancelLaunchWait(runtime);
        if (hook.agentId === undefined) this.cancelInputTimers(runtime);
      }
      const wasWaiting = shownActivity(runtime.claude) === 'waiting';
      const step = statusAfterHook(runtime.claude, hook, startsSession(previous, hook), this.ports.clock.now());
      runtime.claude = step.status;
      // Claude arbeitet wieder: Ein API-Fehler der vorigen Antwort ist überholt, samt rotem Punkt und Hinweis (Ticket 49).
      if (hook.event === 'UserPromptSubmit' && hook.agentId === undefined) this.dropFailure(tab, runtime);
      this.syncAgentReportWait(tab, runtime);
      const unseen = step.stopped && !this.isVisible(tab.id);
      if (unseen) this.markUnseenEnd(runtime, step.failure);
      // Eine Antwort mit offenen Punkten zeigt sie an, auch im sichtbaren Tab, statt „fertig“; eine ohne lässt den
      // bisherigen Hinweis mit offenen Punkten stehen. Offene Punkte kommen sofort, auch wenn noch Agenten laufen. Nach
      // einem API-Fehler (`StopFailure`, Ticket 49) gibt es keine offenen Punkte, sondern den Fehler-Hinweis.
      const points = hook.event === 'Stop' ? this.openPointsIn(hook.lastAssistantMessage) : [];
      if (points.length > 0) this.showOpenPoints(tab, points);
      else if (unseen) this.notifyEnd(tab.id, step.failure);
      else if (!wasWaiting && shownActivity(step.status) === 'waiting') this.notify(tab.id, 'waiting');
    });
  }

  /**
   * Hält die Frist nach dem Ende der Agenten (`AGENT_REPORT_QUIET_MS`) in Gang, solange Claude ruht und nur noch eine
   * Meldung über einen Agenten aussteht. Läuft sie ab, ruht der Tab; kam vorher `Stop`, wird er wie nach `Stop` fertig.
   */
  private syncAgentReportWait(tab: PersistedTab, runtime: TabRuntime): void {
    if (!awaitsAgentReports(runtime.claude)) {
      this.cancelAgentReportWait(runtime);
      return;
    }
    if (runtime.cancelAgentReports) return;
    runtime.cancelAgentReports = this.ports.clock.schedule(AGENT_REPORT_QUIET_MS, () => {
      runtime.cancelAgentReports = undefined;
      if (this.frozen || this.runtimes.get(tab.id) !== runtime || !tab.claude) return;
      const step = statusAfterAgentReportsDue(runtime.claude);
      this.updateTab(tab, () => {
        runtime.claude = step.status;
        if (step.stopped && !this.isVisible(tab.id)) {
          this.markUnseenEnd(runtime, step.failure);
          this.notifyEnd(tab.id, step.failure);
        }
      });
    });
  }

  private cancelAgentReportWait(runtime: TabRuntime): void {
    runtime.cancelAgentReports?.();
    runtime.cancelAgentReports = undefined;
  }

  claudeHookReply(tabId: string, event: string): object | undefined {
    // Die Anweisung gilt in jeder Session: SessionStart kommt auch bei Fortsetzen, /clear und Kompaktieren. Auch
    // eingefroren beim Beenden: Sie ändert nur, wie Claude schreibt, nicht den Zustand von THub.
    if (event !== 'SessionStart' || !this.state.settings.openPoints || !this.findTab(tabId)) return undefined;
    return openPointsContext();
  }

  /**
   * JSON der Statuszeile von Claude (Ticket 38). Es zählt nur, was aus der Claude-Session des Tabs kommt
   * (`fromTabSession`, Ticket 54). Modell, Effort-Level und Kosten gelten für den Tab; die Limits für das Konto der
   * Session, egal aus welchem Tab, und pro Konto und Limit bleibt der neuere Stand (`mergeLimits`). Den Stand des heutigen
   * Kontos speichert der Kern, den weiterer Konten nicht. Unbrauchbares ändert nichts. Eingefroren beim Beenden zählt nichts mehr.
   */
  claudeStatusLine(tabId: string, payload: unknown): void {
    const tab = this.claudeTab(tabId);
    const link = tab?.claude;
    if (!tab || !link) return;
    const report = readStatusLine(payload);
    const runtime = this.runtimes.get(tabId);
    if (!this.fromTabSession(link, runtime, report.sessionId)) return;
    let changed = false;
    if (runtime) {
      const usage = nextTabUsage(runtime.usage, report);
      if (usage !== runtime.usage) {
        runtime.usage = usage;
        changed = true;
      }
    }
    if (report.limits) {
      const accountId = this.linkAccount(link);
      const source = { at: this.ports.clock.now(), tabId: tab.id, tabName: tab.name };
      const stored = this.storedLimits(accountId);
      const limits = mergeLimits(stored, report.limits, source);
      if (limits && JSON.stringify(limits) !== JSON.stringify(stored)) {
        this.setLimits(accountId, limits);
        changed = true;
      }
    }
    if (changed) this.emitUsage();
  }

  /**
   * Ob eine Meldung der Statuszeile aus der Claude-Session des Tabs kommt (Ticket 54): Die Kennungen stimmen überein,
   * oder eine fehlt; nach `/clear` und `/resume` auch eine neue, bis SessionStart deren Kennung bringt. Ein beendetes
   * Claude meldet sich manchmal noch einmal, wenn der Tab schon keine Zuordnung mehr hat oder darin schon das nächste
   * Claude läuft, nach einem Wechsel mit einem anderen Konto. Die Statuszeile nennt kein Konto; zählte die Meldung, stünde
   * beim neuen Konto der Stand eines fremden, und wird dessen Woche später zurückgesetzt, hielte `mergeLimits` ihn bis zum
   * Reset für den neueren. Dazu zeigte der Balken Modell, Effort-Level und Kosten des beendeten Claude.
   */
  private fromTabSession(link: PersistedClaudeLink, runtime: TabRuntime | undefined, sessionId: string | undefined): boolean {
    if (sessionId === undefined || link.sessionId === undefined || sessionId === link.sessionId) return true;
    return runtime?.continuedFrom !== undefined && runtime.continuedFrom === link.sessionId;
  }

  /** Der Stand der Limits eines Kontos (Ticket 54): des heutigen aus dem gespeicherten Zustand, sonst aus dem Speicher. */
  private storedLimits(accountId: string): AccountLimits | undefined {
    return accountId === STANDARD_ACCOUNT_ID ? this.state.usageLimits : this.extraLimits.get(accountId);
  }

  /** Übernimmt einen neuen Stand der Limits eines Kontos; nur der des heutigen Kontos wird gespeichert. */
  private setLimits(accountId: string, limits: AccountLimits): void {
    if (accountId !== STANDARD_ACCOUNT_ID) {
      this.extraLimits.set(accountId, limits);
      return;
    }
    this.state.usageLimits = limits;
    this.save();
  }

  /**
   * Aufgaben-Werkzeug aus einer Claude-Session (Ticket 42). Ohne genannte Liste kommt eine Aufgabe in die Liste des
   * Projekts, in dem der Tab arbeitet, sonst nach „Allgemein“ (Ticket 43). Eine Änderung steht auf der Platte, bevor die
   * Antwort an Claude geht; scheitert das Schreiben, erfährt Claude es. Eine neu erfasste Aufgabe meldet der Kern
   * zusätzlich mit `taskCaptured` für die Kurzmeldung (Ticket 50), nach dem Ereignis `tasks` mit ihr.
   */
  claudeToolCall(tabId: string | undefined, name: string, args: unknown): ToolResult {
    const { captured, ...result } = callTaskTool(this.tasks, name, args, {
      now: this.ports.clock.now(),
      reminderTime: this.state.settings.reminderTime,
      project: this.taskProject(tabId),
    });
    // Die Aufgabe steht in der Übersicht, auch wenn das Schreiben gleich scheitert; die Kurzmeldung sagt es.
    if (captured) this.emit({ type: 'taskCaptured', capture: taskCapture(captured) });
    try {
      this.tasks.flush();
    } catch (err) {
      console.error('Aufgaben konnten nicht gespeichert werden:', err);
      const firstLine = result.text.split('\n')[0];
      return { text: `${firstLine}\nDie Aufgaben konnten nicht gespeichert werden. Versuche es noch einmal.`, isError: true };
    }
    return result;
  }

  /** Der Projektordner des Tabs, aus dem ein Aufgaben-Werkzeug kommt (Ticket 43); `null` heisst „Allgemein“. */
  private taskProject(tabId: string | undefined): string | null {
    return projectFolder(tabId === undefined ? undefined : this.findTab(tabId), {
      homeDir: this.ports.system.homeDir(),
      tasksFolder: this.tasksFolder,
      hasDotGit: (dir) => this.ports.system.hasDotGit(dir),
    });
  }

  /**
   * Die Angaben für den Verbrauchsbalken: Modell, Effort-Level und Kosten der Claude-Tabs, die schon gemeldet haben, und
   * die Limits je Konto, das einen Stand hat (Ticket 54).
   */
  private usageSnapshot(): UsageSnapshot {
    const tabs: Record<string, TabUsage> = {};
    for (const tab of this.state.tabs) {
      const usage = this.runtimes.get(tab.id)?.usage;
      if (tab.claude && usage) tabs[tab.id] = { ...usage };
    }
    const limits: Record<string, AccountLimits> = {};
    if (this.state.usageLimits) limits[STANDARD_ACCOUNT_ID] = structuredClone(this.state.usageLimits);
    for (const [accountId, stored] of this.extraLimits) limits[accountId] = structuredClone(stored);
    return { tabs, limits };
  }

  private emitUsage(): void {
    this.emit({ type: 'usage', usage: this.usageSnapshot() });
  }

  /** Die offenen Punkte einer fertigen Antwort; bei ausgeschalteter Einstellung keine. */
  private openPointsIn(message: string | undefined): string[] {
    return this.state.settings.openPoints ? findOpenPoints(message) : [];
  }

  /**
   * Eingabe des Nutzers in einem Claude-Tab: Esc während „arbeitet“ oder „wartet“ startet die Wartezeit, nach der
   * Claude ruht. Enter oder eine Ziffer in einem wartenden Tab ist die Antwort auf die Rückfrage und heisst
   * „arbeitet“, weil nach einer Bestätigung bis `PostToolUse` kein Ereignis kommt; ob Claude wirklich weiterarbeitet,
   * entscheiden danach Hooks und Prozess-Sonde (`startAnswerCheck`). Pfeil- und andere Navigationstasten, Text und
   * Antworten des Terminals (Fokus, Maus usw.) ändern nichts.
   *
   * Agenten (Ticket 37): Esc betrifft nur Claude selbst und eine Rückfrage eines Agenten; laufende Agenten halten den Tab
   * auf „arbeitet“. Die Antwort auf die Rückfrage eines Agenten beendet nur das Warten, ohne Wartezeit: Ob der Agent
   * weiterrechnet, melden seine eigenen Ereignisse.
   */
  private takeInput(tabId: string, runtime: TabRuntime, data: string): void {
    const tab = this.findTab(tabId);
    const { activity, askingAgent } = runtime.claude;
    if (this.frozen || !tab?.claude || (activity === 'idle' && askingAgent === undefined)) return;
    const kind = classifyInput(data);
    if (kind === 'escape') {
      this.cancelEscTimer(runtime);
      runtime.cancelEsc = this.ports.clock.schedule(ESC_QUIET_MS, () => {
        runtime.cancelEsc = undefined;
        const now = runtime.claude;
        if (this.runtimes.get(tabId) !== runtime || (now.activity === 'idle' && now.askingAgent === undefined)) return;
        // Ohne „fertig“: Der Nutzer hat selbst unterbrochen, auch wenn danach noch Agenten zu Ende rechnen.
        this.updateTab(tab, () => {
          runtime.claude = {
            ...now,
            activity: 'idle',
            toolUnanswered: false,
            askingAgent: undefined,
            finishPending: false,
            failure: undefined,
          };
          this.syncAgentReportWait(tab, runtime);
        });
      });
    } else if (kind === 'answer' && activity === 'waiting') {
      this.updateTab(tab, () => {
        runtime.claude = { ...runtime.claude, activity: 'working' };
      });
      this.startAnswerCheck(tabId, runtime);
    } else if (kind === 'answer' && askingAgent !== undefined) {
      this.updateTab(tab, () => {
        runtime.claude = { ...runtime.claude, askingAgent: undefined };
        this.syncAgentReportWait(tab, runtime);
      });
    }
  }

  /**
   * Nach einer Antwort auf eine Rückfrage: Kommt innerhalb von `ANSWER_QUIET_MS` weder ein Hook-Ereignis noch ein
   * Nachfahre des Claude-Prozesses, der nach der Antwort gestartet ist, ruht Claude (ohne „fertig“). Ohne brauchbare
   * Abfrage der Sonde (Sonde fehlt, Claude-Prozess nicht zu finden) bleibt es bei „arbeitet“, bis ein Hook kommt.
   */
  private startAnswerCheck(tabId: string, runtime: TabRuntime): void {
    this.cancelAnswerCheck(runtime);
    const check: AnswerCheck = {
      at: this.ports.clock.now(),
      seen: false,
      due: false,
      cancel: () => {},
    };
    check.cancel = this.ports.clock.schedule(ANSWER_QUIET_MS, () => {
      if (runtime.answer !== check) return;
      check.due = true;
      // Eine laufende Abfrage entscheidet mit; ihr Ergebnis kommt gleich.
      if (!this.probing) this.settleAnswer(tabId, runtime);
    });
    runtime.answer = check;
  }

  /** Die Wartezeit nach einer Antwort ist um: Sah die Sonde Claude ohne neuen Prozess, ruht Claude. */
  private settleAnswer(tabId: string, runtime: TabRuntime): void {
    const check = runtime.answer;
    const tab = this.findTab(tabId);
    this.cancelAnswerCheck(runtime);
    if (!check?.seen || !tab?.claude || runtime.claude.activity !== 'working') return;
    this.updateTab(tab, () => {
      runtime.claude = { ...runtime.claude, activity: 'idle', toolUnanswered: false };
      this.syncAgentReportWait(tab, runtime);
    });
  }

  private cancelAnswerCheck(runtime: TabRuntime): void {
    runtime.answer?.cancel();
    runtime.answer = undefined;
  }

  private cancelEscTimer(runtime: TabRuntime): void {
    runtime.cancelEsc?.();
    runtime.cancelEsc = undefined;
  }

  private cancelLaunchWait(runtime: TabRuntime): void {
    runtime.cancelLaunchWait?.();
    runtime.cancelLaunchWait = undefined;
  }

  /** Beendet die Wartezeiten nach Esc und nach einer Antwort. */
  private cancelInputTimers(runtime: TabRuntime): void {
    this.cancelEscTimer(runtime);
    this.cancelAnswerCheck(runtime);
  }

  /**
   * Beendet alle Zeitgeber zu Claude: die Wartezeiten nach Esc und nach einer Antwort, die Frist für die Start-Meldung
   * (Ticket 23) und die Frist nach dem Ende der Agenten (Ticket 37).
   */
  private cancelClaudeTimers(runtime: TabRuntime): void {
    this.cancelInputTimers(runtime);
    this.cancelLaunchWait(runtime);
    this.cancelAgentReportWait(runtime);
  }

  /** Der Tab, für den eine Meldung von Starter oder Claude gilt; keiner, wenn unbekannt oder eingefroren. */
  private claudeTab(tabId: string): PersistedTab | undefined {
    return this.frozen || this.stopping ? undefined : this.findTab(tabId);
  }

  /**
   * Setzt die Claude-Zuordnung eines Tabs; `undefined` macht ihn zum normalen Terminal. Mit der Zuordnung
   * entfallen auch Prozess-ID und Status von Claude.
   */
  private setClaudeLink(tab: PersistedTab, link: PersistedClaudeLink | undefined): void {
    if (sameLink(tab.claude, link)) return;
    const runtime = this.runtimes.get(tab.id);
    // Eine neue Session (SessionStart, Start durch den Starter) oder keine mehr: Das Warten nach `/clear` ist vorbei.
    if (runtime) runtime.continuedFrom = undefined;
    if (link) {
      // Claude-Tabs bekommen keinen Verlauf. Wird der Tab wieder normal, sichert ihn die nächste Sicherung neu.
      if (!tab.claude) this.deleteHistory(tab.id);
      tab.claude = link;
      this.rememberTasksSession(tab, link);
    } else {
      // Das Konto der beendeten Session, damit SessionEnd bzw. die Ende-Meldung seinen Anmeldestand neu holt (Ticket 53).
      if (runtime && tab.claude) runtime.endedAccount = this.linkAccount(tab.claude);
      delete tab.claude;
      const hadUsage = runtime?.usage !== undefined;
      if (runtime) {
        runtime.claudePid = undefined;
        runtime.claudeStartedAt = undefined;
        runtime.resuming = undefined;
        runtime.claude = IDLE_CLAUDE;
        runtime.finished = false;
        runtime.failed = undefined;
        // Modell, Effort-Level und Kosten gehören zur Claude-Zuordnung (Tickets 38 und 57).
        runtime.usage = undefined;
        this.cancelClaudeTimers(runtime);
      }
      // Mit Claude endet auch das Warten.
      this.dropStaleWaitingToast(tab);
      if (hadUsage) this.emitUsage();
    }
    this.save();
  }

  private normalizeDir(raw: string): string {
    return normalizeDirectory(raw, (dir) => this.ports.system.longPath(dir));
  }

  // ---------- Status am Tab ----------

  /**
   * Der Tab ist sichtbar im Sinne von „angeschaut“: aktiv, und das Fenster ist im Vordergrund. Ob das Fenster auf dem
   * Bildschirm sichtbar ist, zählt hier nicht; das wirkt nur auf den Countdown der Hinweise (Ticket 33).
   */
  private isVisible(tabId: string): boolean {
    return this.foreground && this.state.activeTabId === tabId;
  }

  /**
   * Der aktive Tab wird gerade angezeigt (Tab gewechselt, auf welchem Weg auch immer, oder Fenster nach vorne
   * gekommen): Sein „fertig, noch nicht angeschaut“ und sein API-Fehler (Ticket 49) entfallen, und seine Hinweise
   * „wartet“, „fertig“ und der Fehler-Hinweis verschwinden; offene Punkte bleiben, bis sie mit × geschlossen werden, die
   * Hinweise der anderen Tabs ohnehin. Liefert, ob sich dabei der Status des Tabs geändert hat (die Hinweise meldet der
   * Kern selbst).
   */
  private markShownTabSeen(): boolean {
    const id = this.state.activeTabId;
    if (!id || !this.isVisible(id)) return false;
    this.toasts.dismissTab(id, STATUS_TOASTS);
    const runtime = this.runtimes.get(id);
    if (!runtime || (!runtime.finished && !runtime.failed)) return false;
    runtime.finished = false;
    runtime.failed = undefined;
    return true;
  }

  private tabStatus(tab: PersistedTab): TabStatus {
    const runtime = this.runtimes.get(tab.id);
    if (!runtime) return 'idle';
    return displayedStatus({
      // Pausiert: Claude-Tab nach einem Neustart, noch nicht angezeigt; er hat keinen Prozess.
      paused: runtime.paused,
      // Mit den Agenten, die noch rechnen oder fragen (Ticket 37).
      activity: tab.claude ? shownActivity(runtime.claude) : 'idle',
      finished: runtime.finished,
      failed: runtime.failed !== undefined,
      processes: runtime.processes,
    });
  }

  /**
   * Führt `change` aus und meldet die Tabs, wenn sich dabei Art oder angezeigter Status des Tabs geändert haben, beim
   * Status „Fehler“ auch der Fehler selbst (Ticket 49, für den Tooltip). Wartet Claude danach nicht mehr, verschwindet
   * ein „wartet“-Hinweis des Tabs.
   */
  private updateTab(tab: PersistedTab, change: () => void): void {
    const badge = () => {
      const failed = this.runtimes.get(tab.id)?.failed;
      const kind = tab.claude ? `claude:${tab.claude.accountId ?? ''}` : 'terminal';
      return `${kind}:${this.tabStatus(tab)}:${failed ? JSON.stringify(failed) : ''}`;
    };
    const before = badge();
    change();
    this.dropStaleWaitingToast(tab);
    if (badge() !== before) this.emitTabs();
  }

  // ---------- Prozess-Sonde ----------

  /** Fragt etwa alle 1,5 Sekunden die Prozess-Sonde ab, für alle Tabs zusammen. */
  private scheduleProbe(): void {
    this.cancelProbeTimer = this.ports.clock.schedule(PROBE_INTERVAL_MS, () => {
      this.probe();
      this.scheduleProbe();
    });
  }

  /** Eine Abfrage; läuft die vorige noch, fällt dieser Takt aus. Ohne laufende Shell wird nicht abgefragt. */
  private probe(): void {
    if (this.probing || this.stopping) return;
    if (this.processTabs().length === 0) {
      this.processTracker.forgetPrevious();
      return;
    }
    this.probing = true;
    const requestedAt = this.ports.clock.now();
    this.ports.processes.snapshot().then(
      (processes) => {
        this.probing = false;
        if (this.stopping) return;
        // Ausgewertet wird mit dem Stand von jetzt: Während der Abfrage kann sich ein Tab geändert haben.
        const tabs = this.processTabs();
        const report = this.processTracker.update(processes, tabs, (pid) => this.ports.processes.consoleHost(pid));
        this.setProcesses(report.running);
        this.takeAnswers(report.answers, requestedAt);
      },
      (err: unknown) => {
        this.probing = false;
        this.takeAnswers(new Map(), requestedAt);
        if (this.probeErrorLogged) return;
        this.probeErrorLogged = true;
        console.error('Prozess-Sonde: Abfrage fehlgeschlagen:', err);
      },
    );
  }

  /**
   * Offene Antworten auf Rückfragen nach einer Abfrage: Hat Claude seit der Antwort einen Prozess gestartet, arbeitet
   * er weiter, und die Prüfung ist erledigt. Zählt nur eine Abfrage, die nach der Antwort angefordert wurde. Ist die
   * Wartezeit schon um, wird jetzt entschieden.
   */
  private takeAnswers(answers: Map<string, boolean>, requestedAt: number): void {
    for (const tab of this.state.tabs) {
      const runtime = this.runtimes.get(tab.id);
      const check = runtime?.answer;
      if (!runtime || !check) continue;
      if (requestedAt > check.at) {
        const spawned = answers.get(tab.id);
        if (spawned === true) {
          this.cancelAnswerCheck(runtime);
          continue;
        }
        if (spawned === false) check.seen = true;
      }
      if (check.due) this.settleAnswer(tab.id, runtime);
    }
  }

  /**
   * Die Tabs mit laufender Shell, so wie die Prozess-Regeln sie brauchen. WSL-Tabs fehlen: Ihre Prozesse sind für
   * Windows unsichtbar, sie zeigen nie „Prozesse laufen“.
   */
  private processTabs(): ProcessTab[] {
    const result: ProcessTab[] = [];
    for (const tab of this.state.tabs) {
      const runtime = this.runtimes.get(tab.id);
      if (runtime?.process !== 'running' || !runtime.pid || runtime.startedAt === undefined) continue;
      if (!runtime.tree || runtime.tree === 'wsl') continue;
      const entry: ProcessTab = { id: tab.id, rootPid: runtime.pid, startedAt: runtime.startedAt, tree: runtime.tree };
      if (tab.claude) {
        entry.claude = {
          pid: runtime.claudePid,
          promptAt: runtime.claude.promptAt,
          idle: runtime.claude.activity === 'idle',
        };
        if (runtime.answer) entry.claude.answeredAt = runtime.answer.at;
      }
      result.push(entry);
    }
    return result;
  }

  /** Übernimmt das Ergebnis einer Abfrage: In diesen Tabs laufen Prozesse, in allen anderen nicht. */
  private setProcesses(running: Set<string>): void {
    let changed = false;
    for (const tab of this.state.tabs) {
      const runtime = this.runtimes.get(tab.id);
      if (!runtime || runtime.processes === running.has(tab.id)) continue;
      const before = this.tabStatus(tab);
      runtime.processes = running.has(tab.id);
      if (this.tabStatus(tab) !== before) changed = true;
    }
    if (changed) this.emitTabs();
  }

  // ---------- Beenden ----------

  freeze(): void {
    this.frozen = true;
    // Eingefroren ändert sich keine Zuordnung mehr: Die Fristen nach einem Fortsetzen enden ohne Wirkung, ebenso ein
    // Wechsel des Kontos (Ticket 54).
    for (const runtime of this.runtimes.values()) {
      this.cancelLaunchWait(runtime);
      this.cancelAccountSwitch(runtime);
    }
    this.saveWindowNow();
    this.ports.storage.flush();
    this.tasks.flush();
  }

  shutdown(): Promise<void> {
    if (!this.stopping) {
      this.cancelHistoryTimer?.();
      this.cancelHistoryTimer = null;
      this.cancelProbeTimer?.();
      this.cancelProbeTimer = null;
      for (const runtime of this.runtimes.values()) {
        this.cancelClaudeTimers(runtime);
        this.cancelAccountSwitch(runtime);
      }
      // Unquittierte Erinnerungen kommen beim nächsten Start wieder; ihre Windows-Benachrichtigungen gehen jetzt.
      this.reminders.stop();
      this.toasts.clear();
      // Sofort einfrieren: Ab jetzt ändern Meldungen von Starter und Claude die Zuordnungen nicht mehr.
      this.frozen = true;
      // Erst den Verlauf, solange die Shells noch laufen und der Renderer ihn zeigt; dann sichern und beenden.
      this.stopping = this.collectHistory().then(() => {
        // Die Shells werden auch dann beendet, wenn das Sichern scheitert; der Fehler kommt danach.
        let saveError: unknown = null;
        try {
          this.freeze();
        } catch (err) {
          saveError = err;
        }
        return this.endAllShells().then(() => {
          if (saveError) throw saveError;
        });
      });
    }
    return this.stopping;
  }

  /**
   * Beim Beenden: alle Shells samt ihren Nachfahren, auch denen mit eigener Konsole und denen geschlossener Tabs, die
   * noch auf die Sonde warten. Wie beim Schliessen eines Tabs wird vorher noch einmal abgefragt.
   */
  private endAllShells(): Promise<void> {
    const roots: ShellRoot[] = [...this.closingShells.values()].map((shell) => shell.root);
    for (const runtime of this.runtimes.values()) {
      const root = shellRoot(runtime);
      if (root) roots.push(root);
    }
    const snapshot = roots.length > 0 ? this.snapshotForKill() : Promise.resolve([]);
    return snapshot.then((processes) => {
      const doomed = roots.flatMap((root) => shellProcesses(processes, root));
      const killed = this.ports.terminal.killAll(SHUTDOWN_TIMEOUT_MS);
      if (doomed.length > 0) this.ports.processes.terminate(doomed);
      return killed;
    });
  }

  sessionEnding(): void {
    // Einfrieren und synchron sichern; der Verlauf liegt von der letzten periodischen Sicherung schon auf der Platte.
    this.freeze();
  }

  // ---------- Intern ----------

  private findTab(tabId: string): PersistedTab | undefined {
    return this.state.tabs.find((t) => t.id === tabId);
  }

  private tabSnapshots(): TabSnapshot[] {
    return this.state.tabs.map((tab) => {
      const snapshot: TabSnapshot = {
        id: tab.id,
        name: tab.name,
        shellId: tab.shellId,
        shellName: this.shellFor(tab).name,
        cwd: tab.lastCwd ?? tab.startCwd,
        process: this.runtimes.get(tab.id)?.process ?? 'pending',
        kind: tab.claude ? 'claude' : 'terminal',
        status: this.tabStatus(tab),
        paused: this.runtimes.get(tab.id)?.paused ?? false,
      };
      if (tab.groupId !== undefined) snapshot.groupId = tab.groupId;
      if (tab.special) snapshot.special = tab.special;
      const failed = this.runtimes.get(tab.id)?.failed;
      if (snapshot.status === 'error' && failed) snapshot.error = { ...failed };
      if (tab.claude) snapshot.accountId = this.linkAccount(tab.claude);
      const chosen = this.chosenAccount(tab);
      if (chosen !== undefined) snapshot.chosenAccountId = chosen;
      const switching = this.runtimes.get(tab.id)?.accountSwitch;
      if (switching) snapshot.switchingTo = switching.accountId;
      return snapshot;
    });
  }

  /**
   * Die Gruppen in der Reihenfolge der Leiste, mit dem Status ihres gewählten Tabs und dem Punkt für die anderen Tabs
   * (Ticket 40).
   */
  private groupSnapshots(): GroupSnapshot[] {
    const result: GroupSnapshot[] = [];
    for (const entry of barEntries(this.state.tabs)) {
      if (entry.kind !== 'group') continue;
      const group = this.findGroup(entry.groupId);
      if (!group) continue;
      // Der gewählte Tab steht immer in der Gruppe (normalizeGroups, leaveGroup); sonst gilt wie beim Laden der erste.
      const selected = entry.tabs.find((t) => t.id === group.selectedTabId) ?? entry.tabs[0];
      const others = entry.tabs.filter((t) => t !== selected).map((t) => this.tabStatus(t));
      result.push({
        id: group.id,
        name: group.name,
        tabIds: entry.tabs.map((t) => t.id),
        selectedTabId: group.selectedTabId,
        ...groupDisplay(this.tabStatus(selected), others),
      });
    }
    return result;
  }

  private tabsChanged(): void {
    this.selectShownTab();
    this.save();
    this.emitTabs();
  }

  private save(): void {
    this.ports.storage.saveState(structuredClone(this.state));
  }

  /** Merkt noch nicht gespeicherte Fensterangaben sofort zum Speichern vor. */
  private saveWindowNow(): void {
    if (!this.cancelWindowSave) return;
    this.cancelWindowSave();
    this.cancelWindowSave = null;
    this.save();
  }

  private emitTabs(): void {
    this.emit({
      type: 'tabs',
      tabs: this.tabSnapshots(),
      groups: this.groupSnapshots(),
      activeTabId: this.state.activeTabId,
    });
  }

  private emit(event: WorkspaceEvent): void {
    for (const listener of this.listeners) listener(event);
  }
}

/**
 * Startargumente einer Shell im Ordner `cwd`. Eine WSL-Distribution bekommt den Ordner als Windows-Pfad
 * dazu (`wsl.exe -d <Distribution> --cd <Ordner>`); wsl.exe übersetzt ihn selbst.
 */
function shellArgs(shell: ShellInfo, cwd: string): string[] {
  return wslDistribution(shell.id) ? [...shell.args, '--cd', cwd] : [...shell.args];
}

/** Die Wurzel des Prozessbaums einer laufenden Shell, zum Beenden; keine, solange keine Shell läuft. */
function shellRoot(runtime: TabRuntime): ShellRoot | undefined {
  if (runtime.process !== 'running' || !runtime.pid || runtime.startedAt === undefined) return undefined;
  return { pid: runtime.pid, startedAt: runtime.startedAt };
}

/** Wie der Prozessbaum einer Shell aussieht: Git Bash startet über einen Starter, WSL bleibt unsichtbar. */
function shellTree(shell: ShellInfo): ShellTree {
  if (wslDistribution(shell.id)) return 'wsl';
  return shell.id === 'gitbash' ? 'gitbash' : 'direct';
}

/** Was die Kurzmeldung „Aufgabe erfasst“ von einer eben erfassten Aufgabe zeigt (Ticket 50). */
function taskCapture({ task, list, listCreated }: PlacedTask): TaskCapture {
  return {
    taskId: task.id,
    title: task.title,
    list: { name: list.name, color: list.color },
    listCreated,
    termine: [...task.termine],
    frist: task.frist,
  };
}

function isValidSize(cols: number, rows: number): boolean {
  return Number.isInteger(cols) && Number.isInteger(rows) && cols > 0 && rows > 0;
}
