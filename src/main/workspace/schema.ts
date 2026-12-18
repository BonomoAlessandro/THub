// Gespeicherter Zustand (Schema Version 2) und die Übernahme aus Version 1.
// Gelesen wird tolerant: Unbrauchbare Felder fallen auf Standardwerte zurück, statt den Start zu verhindern.

import * as path from 'node:path';
import {
  accountNameProblem,
  defaultAccountSettings,
  extraAccountNumber,
  hasAccount,
  sameFolder,
  type ClaudeAccountSettings,
} from '../../shared/accounts';
import { barEntries } from '../../shared/barEntries';
import { DEFAULT_REMINDER_TIME, isTimeOfDay } from '../../shared/taskDates';
import { parseVoiceKey } from '../../shared/voiceKey';
import {
  FONT_SIZE,
  TASKS_CLAUDE_WIDTH,
  type AccountLimits,
  type KeepAwakeMode,
  type Settings,
  type SpecialTab,
  type TabLayout,
  type TasksView,
  type Theme,
} from '../../shared/types';
import { rememberDir, samePath } from './folders';
import { gatherGroups } from './groups';
import { MAX_OPEN_POINTS } from './openPoints';
import { normalizeProjectColors, type PersistedProjectColor } from './projectColors';
import type { Rect } from './ports';
import { normalizeAccountLimits } from './usage';

/** Claude-Zuordnung eines Tabs, soweit sie gespeichert wird (Ticket 10). */
export interface PersistedClaudeLink {
  /** Session-Kennung; fehlt, solange Claude sie noch nicht gemeldet hat. */
  sessionId?: string;
  /** Ordner der Session. */
  cwd: string;
  /** Per Hook bestätigt, im Gegensatz zu nur vom Starter erwartet. */
  confirmed: boolean;
  hadPrompt: boolean;
  /**
   * Das Claude-Konto der Session (Ticket 53), aufgelöst beim Start über `/claude/launch`. Fehlt es, lief die Session mit
   * dem heutigen Konto (`standard`): Es steht nie darin, auch nicht in Zuordnungen von vor Ticket 53. Ein Konto, das es
   * nicht mehr gibt, bleibt stehen; daran erkennt der Kern, dass sich die Session nicht mehr fortsetzen lässt.
   */
  accountId?: string;
}

export interface PersistedTab {
  id: string;
  name: string;
  /** Name von Hand vergeben; wird nie automatisch überschrieben. */
  nameIsManual: boolean;
  shellId: string;
  /** Ordner, in dem der Tab angelegt wurde. */
  startCwd: string;
  /** Zuletzt aktiver Ordner, von der Shell-Integration gemeldet (Ticket 07). */
  lastCwd?: string;
  /** Nur bei Claude-Tabs. */
  claude?: PersistedClaudeLink;
  /**
   * Offene Punkte aus Claudes Antwort, deren Hinweis noch steht (Ticket 22). Fehlt, sobald er mit × geschlossen ist; mit
   * einem geschlossenen Tab verschwindet er ebenfalls.
   */
  openPoints?: string[];
  /**
   * Die Gruppe, in der der Tab steht (Ticket 36); fehlt bei einem einzelnen Tab. Die Tabs einer Gruppe stehen in der
   * Liste zusammen, die Stelle der Gruppe ist die ihres ersten Tabs. Eine ältere THub kennt das Feld nicht und zeigt
   * alle Tabs einzeln.
   */
  groupId?: string;
  /**
   * Ein besonderer Tab (Ticket 44): `tasks` ist der Aufgaben-Tab, höchstens einmal und nie in einer Gruppe. Eine ältere
   * THub kennt das Feld nicht und zeigt einen gewöhnlichen Claude-Tab im Aufgaben-Ordner.
   */
  special?: SpecialTab;
  /**
   * Das von Hand gewählte Claude-Konto des Tabs (Ticket 54, Wechsel in der Leiste); fehlt ohne Wahl. Neue Sessions im Tab
   * starten damit, auch nach einem Neustart und nach dem Wiederöffnen, bis zum nächsten Wechsel. Ein Konto, das es nicht
   * mehr gibt, bleibt stehen und gilt als nicht gewählt. Der Aufgaben-Tab führt seines in `tasksView`, weil er beim
   * Schliessen nicht unter die geschlossenen Tabs kommt. Eine ältere THub kennt das Feld nicht.
   */
  chosenAccountId?: string;
}

/** Eine Gruppe von Tabs (Ticket 36), ohne neue Schema-Version; fehlt die Liste, gibt es keine Gruppen. */
export interface PersistedGroup {
  id: string;
  name: string;
  /** Der gewählte Tab: der zuletzt angezeigte Tab der Gruppe. */
  selectedTabId: string;
}

/** Wohin ein geschlossener Tab beim Wiederöffnen zurückkehrt (Ticket 36). */
export interface ClosedTabGroup {
  /** Kennung der Gruppe; gibt es sie noch, kommt der Tab in sie zurück. */
  id: string;
  /** Name der Gruppe; gibt es sie nicht mehr, entsteht sie mit diesem Namen neu. */
  name: string;
  /** Stelle des Tabs in der Gruppe beim Schliessen, ab 0. */
  position: number;
}

/** Ein geschlossener Tab, der sich wieder öffnen lässt (Ticket 15). */
export interface ClosedTab {
  tab: PersistedTab;
  /** Position in der Liste der Tabs beim Schliessen. */
  index: number;
  closedAt: number;
  /** Die Gruppe, in der der Tab stand (Ticket 36); fehlt, wenn er einzeln stand. */
  group?: ClosedTabGroup;
}

/**
 * Die gemerkte Claude-Session des Aufgaben-Tabs (Ticket 44). Sie bleibt, wenn Claude im Tab endet und wenn der Tab
 * schliesst; eine neue Session im Tab ersetzt sie. Ob sie sich fortsetzen lässt, entscheiden dieselben Regeln wie bei
 * jedem Claude-Tab (`sessionToResume`).
 */
export interface TasksClaudeSession {
  sessionId: string;
  /** Die Session hatte einen Prompt. */
  hadPrompt: boolean;
  /** Claude hat die Session per Hook bestätigt. */
  confirmed: boolean;
  /** Das Claude-Konto der Session (Ticket 53); fehlt es, das heutige (`standard`). */
  accountId?: string;
}

/** Die Ansicht des Aufgaben-Tabs (Ticket 44), wie sie gespeichert wird: dazu seine gemerkte Claude-Session. */
export interface PersistedTasksView extends TasksView {
  /** Fehlt, solange im Aufgaben-Tab noch nie eine Claude-Session lief. */
  claude?: TasksClaudeSession;
  /**
   * Das von Hand gewählte Claude-Konto des Aufgaben-Tabs (Ticket 54), wie `PersistedTab.chosenAccountId`; hier, damit es
   * auch das Schliessen des Aufgaben-Tabs übersteht.
   */
  chosenAccountId?: string;
}

export interface WindowState {
  /** Grösse und Position im normalen, nicht maximierten Zustand. */
  bounds: Rect;
  maximized: boolean;
}

export interface PersistedState {
  version: 2;
  settings: Settings;
  /** Geordnet wie in der Oberfläche; die Tabs einer Gruppe stehen zusammen. */
  tabs: PersistedTab[];
  /** Die Gruppen (Ticket 36), jede mit mindestens einem Tab; ihre Stelle ergibt sich aus `tabs`. */
  groups: PersistedGroup[];
  /** Der Tab, den der eigene Rechner zeigt: der Aufgaben-Tab oder der gemeinsame aktive Tab (Ticket 61). */
  activeTabId: string | null;
  /**
   * Der gemeinsame aktive Tab (Ticket 61), nur solange der eigene Rechner den Aufgaben-Tab zeigt; sonst ist es
   * `activeTabId`. Nie der Aufgaben-Tab. Ohne neue Schema-Version: Fehlt das Feld oder nennt es keinen anderen offenen
   * Tab, gilt der erste andere Tab. Eine ältere THub kennt es nicht und zeigt den Aufgaben-Tab wie bisher.
   */
  sharedActiveTabId?: string;
  /** Zuletzt benutzte Ordner, neueste zuerst, ohne Doppelte (Ticket 05). */
  recentDirs: string[];
  /** Zuletzt geschlossene Tabs, neueste zuerst (Ticket 15). */
  closedTabs: ClosedTab[];
  /** Fensterangaben (Ticket 09). */
  window?: WindowState;
  /**
   * Der letzte Stand der Limits des heutigen Claude-Kontos (`standard`) für den Verbrauchsbalken (Ticket 38), ohne neue
   * Schema-Version; fehlt, solange es keinen gibt. Die Limits weiterer Konten (Ticket 54) führt der Kern nur im
   * Arbeitsspeicher. Eine ältere THub kennt das Feld nicht und lässt es weg. Modell, Effort-Level und Kosten pro
   * Tab werden nicht gespeichert.
   */
  usageLimits?: AccountLimits;
  /**
   * Die Ansicht des Aufgaben-Tabs und seine gemerkte Claude-Session (Ticket 44), ohne neue Schema-Version; fehlt sie,
   * gelten die Standardwerte. Eine ältere THub kennt das Feld nicht und lässt es weg.
   */
  tasksView: PersistedTasksView;
  /**
   * Die Farbe jedes Projekts (Ticket 75), von THub vergeben oder von Hand gewählt, mit dem Zeitpunkt, zu dem es zuletzt
   * gesehen wurde; höchstens 64. Ohne neue Schema-Version: Fehlt das Feld, beginnt die Zuordnung leer. Eine ältere THub
   * kennt es nicht und lässt es weg.
   */
  projectColors: PersistedProjectColor[];
  /**
   * Der Ordner des letzten Exports bzw. Imports (Ticket 82), dort öffnen die Datei-Dialoge beim nächsten Mal. Ohne neue
   * Schema-Version: Fehlt das Feld, öffnen sie in „Dokumente“. Gehört zu keinem Bereich eines Exports. Eine ältere THub
   * kennt es nicht und lässt es weg.
   */
  transferDir?: string;
}

export const MAX_CLOSED_TABS = 10;
/** Der feste Name des Aufgaben-Tabs (Ticket 44). */
export const TASKS_TAB_NAME = 'Aufgaben';
const THEMES: readonly Theme[] = ['system', 'light', 'dark'];
const KEEP_AWAKE_MODES: readonly KeepAwakeMode[] = ['system', 'display'];
const TAB_LAYOUTS: readonly TabLayout[] = ['tabbar', 'sidebar'];
const TASKS_GROUP_BY: readonly TasksView['groupBy'][] = ['time', 'list'];

/** Was das Lesen des Zustands von der Umgebung braucht. */
export interface SchemaContext {
  homeDir: string;
  /** Kennung der Standard-Shell, für übernommene Tabs ohne abbildbare Shell. */
  defaultShellId: string;
}

export interface LoadedState {
  state: PersistedState;
  /** Der Zustand wurde aus Version 1 übernommen und sollte als Version 2 gespeichert werden. */
  migrated: boolean;
}

export function emptyState(): PersistedState {
  return {
    version: 2,
    settings: normalizeSettings(undefined),
    tabs: [],
    groups: [],
    activeTabId: null,
    recentDirs: [],
    closedTabs: [],
    tasksView: normalizeTasksView(undefined),
    projectColors: [],
  };
}

/** Macht aus dem rohen Inhalt der Zustandsdatei einen gültigen Zustand der Version 2. */
export function readPersistedState(raw: unknown, ctx: SchemaContext): LoadedState {
  if (!isRecord(raw)) return { state: emptyState(), migrated: false };
  if (raw.version === 1 || (raw.version === undefined && Array.isArray(raw.sessions))) {
    return { state: migrateFromV1(raw, ctx), migrated: true };
  }
  return { state: normalizeV2(raw, ctx), migrated: false };
}

/** Prüft Einstellungen feldweise; Unbrauchbares wird durch den Standardwert ersetzt. */
export function normalizeSettings(raw: unknown): Settings {
  const s = isRecord(raw) ? raw : {};
  const settings: Settings = {
    defaultCwd: typeof s.defaultCwd === 'string' ? s.defaultCwd.trim() : '',
    theme: THEMES.includes(s.theme as Theme) ? (s.theme as Theme) : 'system',
    // Fehlt die Angabe (Zustand bis 0.11.0) oder ist sie unbekannt, stehen die Tabs oben (Ticket 80), ohne neue
    // Schema-Version.
    tabLayout: TAB_LAYOUTS.includes(s.tabLayout as TabLayout) ? (s.tabLayout as TabLayout) : 'tabbar',
    fontSize: isFiniteNumber(s.fontSize)
      ? Math.min(FONT_SIZE.max, Math.max(FONT_SIZE.min, Math.round(s.fontSize)))
      : FONT_SIZE.default,
    notifications: typeof s.notifications === 'boolean' ? s.notifications : true,
    openPoints: typeof s.openPoints === 'boolean' ? s.openPoints : true,
    // Fehlen die Angaben (Zustand von vor Ticket 28), gilt aus und „nur Rechner“, ohne neue Schema-Version.
    keepAwake: typeof s.keepAwake === 'boolean' ? s.keepAwake : false,
    keepAwakeMode: KEEP_AWAKE_MODES.includes(s.keepAwakeMode as KeepAwakeMode)
      ? (s.keepAwakeMode as KeepAwakeMode)
      : 'system',
    // Den Schalter „Verbrauchsbalken anzeigen“ (Ticket 38, `usageBar`) gibt es seit Ticket 54 nicht mehr; ein
    // gespeicherter Wert wird übergangen und fällt beim nächsten Speichern weg.
    // Fehlt die Angabe (Zustand von vor Ticket 42), gilt 09:00, ohne neue Schema-Version.
    reminderTime: isTimeOfDay(s.reminderTime) ? s.reminderTime : DEFAULT_REMINDER_TIME,
    // Fehlt die Angabe (Zustand von vor Ticket 48), ist „Mit Windows starten“ aus, ohne neue Schema-Version.
    openAtLogin: typeof s.openAtLogin === 'boolean' ? s.openAtLogin : false,
    // Fehlt die Angabe (Zustand und Export von vor Ticket 81), ist der Sprach-Knopf an, ohne neue Schema-Version.
    voiceButton: typeof s.voiceButton === 'boolean' ? s.voiceButton : true,
    // Fehlen die Angaben (Zustand und Export von vor Ticket 83), ist keine Taste gewählt, ohne neue Schema-Version. Eine,
    // die nicht erlaubt ist, gilt als keine: Sie fehlte sonst womöglich in ganz Windows.
    voiceKey: parseVoiceKey(s.voiceKey) ? (s.voiceKey as string) : '',
    voiceKeyGlobal: typeof s.voiceKeyGlobal === 'boolean' ? s.voiceKeyGlobal : true,
    // Fehlt die Angabe (Zustand von vor Ticket 53), gibt es nur das heutige Konto, ohne neue Schema-Version.
    claudeAccounts: normalizeClaudeAccounts(s.claudeAccounts),
  };
  if (isNonEmptyString(s.defaultShellId)) settings.defaultShellId = s.defaultShellId;
  return settings;
}

/**
 * Eine Änderung der Einstellungen aus der Oberfläche (Ticket 48): Eine ungültige Uhrzeit für „Erinnern ohne Uhrzeit
 * um“, ein „Mit Windows starten“ oder ein Sprach-Knopf (Ticket 81), die weder an noch aus sind, eine unerlaubte Taste für
 * die Aufnahme (Ticket 83) und eine unbekannte Darstellung der Tabs (Ticket 80) fallen weg, statt die Einstellung auf den
 * Standard zu setzen. Die Claude-Konten (Ticket 53) ändern sich nie so, nur über ihre eigenen Befehle.
 */
export function usableSettingsPatch(patch: unknown): Partial<Settings> {
  if (!isRecord(patch)) return {};
  const usable: Record<string, unknown> = { ...patch };
  if ('reminderTime' in usable && !isTimeOfDay(usable.reminderTime)) delete usable.reminderTime;
  if ('openAtLogin' in usable && typeof usable.openAtLogin !== 'boolean') delete usable.openAtLogin;
  if ('voiceButton' in usable && typeof usable.voiceButton !== 'boolean') delete usable.voiceButton;
  if ('voiceKey' in usable && usable.voiceKey !== '' && !parseVoiceKey(usable.voiceKey)) delete usable.voiceKey;
  if ('voiceKeyGlobal' in usable && typeof usable.voiceKeyGlobal !== 'boolean') delete usable.voiceKeyGlobal;
  if ('tabLayout' in usable && !TAB_LAYOUTS.includes(usable.tabLayout as TabLayout)) delete usable.tabLayout;
  delete usable.claudeAccounts;
  return usable as Partial<Settings>;
}

/**
 * Die Claude-Konten in den Einstellungen (Ticket 53), tolerant gelesen wie die Gruppen. Ein Konto braucht eine Kennung
 * `k<Nummer>` und einen Namen; Doppelte (Kennung) fallen weg, ein doppelter Name bekommt seine Kennung dazu. Eine Regel
 * mit unbekanntem Konto oder einem Ordner, den es schon gibt, fällt weg. Ein unbekanntes Standard-Konto ist das heutige.
 * Der Zähler ist mindestens die höchste Nummer im Bestand.
 */
export function normalizeClaudeAccounts(raw: unknown): ClaudeAccountSettings {
  const r = isRecord(raw) ? raw : {};
  const accounts = defaultAccountSettings();
  if (isNonEmptyString(r.standardName)) accounts.standardName = r.standardName.trim();
  let highest = 0;
  for (const item of Array.isArray(r.extra) ? r.extra : []) {
    if (!isRecord(item) || typeof item.id !== 'string' || !isNonEmptyString(item.name)) continue;
    const number = extraAccountNumber(item.id);
    if (number === null || accounts.extra.some((a) => a.id === item.id)) continue;
    highest = Math.max(highest, number);
    let name = item.name.trim();
    if (accountNameProblem(accounts, null, name) !== null) name = `${name} (${item.id})`;
    accounts.extra.push({ id: item.id, name, createdAt: isFiniteNumber(item.createdAt) ? item.createdAt : 0 });
  }
  if (typeof r.defaultId === 'string' && hasAccount(accounts, r.defaultId)) accounts.defaultId = r.defaultId;
  for (const item of Array.isArray(r.rules) ? r.rules : []) {
    if (!isRecord(item) || !isNonEmptyString(item.folder) || typeof item.accountId !== 'string') continue;
    if (!hasAccount(accounts, item.accountId)) continue;
    const folder = item.folder.trim();
    if (accounts.rules.some((rule) => sameFolder(rule.folder, folder))) continue;
    accounts.rules.push({ folder, accountId: item.accountId });
  }
  const counted = isFiniteNumber(r.lastNumber) ? Math.max(0, Math.floor(r.lastNumber)) : 0;
  accounts.lastNumber = Math.max(counted, highest);
  return accounts;
}

// ---------- Übernahme aus Version 1 ----------

/** Shell-Abbildung aus Version 1: `settings.shell` → Shell-Kennung. */
const V1_SHELLS: Record<string, string> = {
  'pwsh.exe': 'pwsh',
  'powershell.exe': 'powershell',
  'cmd.exe': 'cmd',
};

function migrateFromV1(raw: Record<string, unknown>, ctx: SchemaContext): PersistedState {
  const v1Settings = isRecord(raw.settings) ? raw.settings : {};
  const v1Shell = typeof v1Settings.shell === 'string' ? v1Settings.shell.trim() : '';
  // Volle Pfade wie "C:\…\pwsh.exe" zählen wie der Programmname.
  const mappedShell = V1_SHELLS[path.win32.basename(v1Shell).toLowerCase()];
  const defaultCwd = typeof v1Settings.defaultCwd === 'string' ? v1Settings.defaultCwd.trim() : '';

  const settings = normalizeSettings({
    // Ein Standardordner gleich dem Benutzerordner wird zu „leer“ (= Benutzerordner).
    defaultCwd: defaultCwd && samePath(defaultCwd, ctx.homeDir) ? '' : defaultCwd,
    // Nicht abbildbare Shells: keine eigene Einstellung, es gilt die Standard-Shell.
    defaultShellId: mappedShell,
  });

  const tabs: PersistedTab[] = [];
  const seen = new Set<string>();
  for (const session of Array.isArray(raw.sessions) ? raw.sessions : []) {
    if (!isRecord(session) || !isNonEmptyString(session.id) || seen.has(session.id)) continue;
    seen.add(session.id);
    tabs.push({
      id: session.id,
      name: isNonEmptyString(session.name) ? session.name : `Terminal ${tabs.length + 1}`,
      // Namen aus Version 1 bleiben unverändert, auch wenn sich die Namensregeln ändern.
      nameIsManual: true,
      shellId: mappedShell ?? ctx.defaultShellId,
      startCwd: typeof session.cwd === 'string' ? session.cwd : '',
    });
  }

  return {
    ...emptyState(),
    settings,
    tabs,
    activeTabId: validActiveTabId(raw.activeSessionId, tabs),
  };
}

// ---------- Version 2 ----------

function normalizeV2(raw: Record<string, unknown>, ctx: SchemaContext): PersistedState {
  const tabs: PersistedTab[] = [];
  const seen = new Set<string>();
  for (const item of Array.isArray(raw.tabs) ? raw.tabs : []) {
    const tab = normalizeTab(item, ctx);
    if (!tab || seen.has(tab.id)) continue;
    seen.add(tab.id);
    tabs.push(tab);
  }
  normalizeSpecialTabs(tabs);
  const activeTabId = validActiveTabId(raw.activeTabId, tabs);
  const grouped = normalizeGroups(raw.groups, tabs, activeTabId);

  const state: PersistedState = {
    version: 2,
    settings: normalizeSettings(raw.settings),
    tabs: grouped.tabs,
    groups: grouped.groups,
    activeTabId,
    // Von hinten eingereiht, damit die Reihenfolge bleibt; Doppelte und alles über acht fallen weg.
    recentDirs: (Array.isArray(raw.recentDirs) ? raw.recentDirs : [])
      .filter(isNonEmptyString)
      .reduceRight<string[]>(rememberDir, []),
    closedTabs: normalizeClosedTabs(raw.closedTabs, seen, ctx),
    tasksView: normalizeTasksView(raw.tasksView),
    projectColors: normalizeProjectColors(raw.projectColors),
  };
  const shared = sharedActiveTabId(raw.sharedActiveTabId, grouped.tabs, activeTabId);
  if (shared) state.sharedActiveTabId = shared;
  const window = normalizeWindow(raw.window);
  if (window) state.window = window;
  const usageLimits = normalizeAccountLimits(raw.usageLimits);
  if (usageLimits) state.usageLimits = usageLimits;
  if (isNonEmptyString(raw.transferDir)) state.transferDir = raw.transferDir.trim();
  return state;
}

function normalizeTab(raw: unknown, ctx: SchemaContext): PersistedTab | null {
  if (!isRecord(raw) || !isNonEmptyString(raw.id)) return null;
  const tab: PersistedTab = {
    id: raw.id,
    name: isNonEmptyString(raw.name) ? raw.name : 'Terminal',
    nameIsManual: raw.nameIsManual === true,
    shellId: isNonEmptyString(raw.shellId) ? raw.shellId : ctx.defaultShellId,
    startCwd: typeof raw.startCwd === 'string' ? raw.startCwd : '',
  };
  if (isNonEmptyString(raw.lastCwd)) tab.lastCwd = raw.lastCwd;
  const claude = normalizeClaudeLink(raw.claude);
  if (claude) tab.claude = claude;
  const openPoints = normalizeOpenPoints(raw.openPoints);
  if (openPoints) tab.openPoints = openPoints;
  if (isNonEmptyString(raw.groupId)) tab.groupId = raw.groupId;
  if (raw.special === 'tasks') tab.special = 'tasks';
  // Auch ein Konto, das es nicht mehr gibt: Es gilt dann als nicht gewählt (Ticket 54).
  if (isNonEmptyString(raw.chosenAccountId)) tab.chosenAccountId = raw.chosenAccountId;
  return tab;
}

/**
 * Der Aufgaben-Tab (Ticket 44) höchstens einmal, mit festem Namen und nie in einer Gruppe; ein weiterer mit dem Merkmal
 * wird ein gewöhnlicher Tab.
 */
function normalizeSpecialTabs(tabs: PersistedTab[]): void {
  let seen = false;
  for (const tab of tabs) {
    if (tab.special !== 'tasks') continue;
    if (seen) {
      delete tab.special;
      continue;
    }
    seen = true;
    tab.name = TASKS_TAB_NAME;
    tab.nameIsManual = true;
    delete tab.groupId;
  }
}

/** Die Ansicht des Aufgaben-Tabs (Ticket 44), feldweise geprüft; Unbrauchbares wird durch den Standardwert ersetzt. */
export function normalizeTasksView(raw: unknown): PersistedTasksView {
  const v = isRecord(raw) ? raw : {};
  const view: PersistedTasksView = {
    groupBy: TASKS_GROUP_BY.includes(v.groupBy as TasksView['groupBy']) ? (v.groupBy as TasksView['groupBy']) : 'time',
    filter: isNonEmptyString(v.filter) ? v.filter : null,
    showDone: v.showDone === true,
    claudeWidth: isFiniteNumber(v.claudeWidth) ? clampClaudeWidth(v.claudeWidth) : TASKS_CLAUDE_WIDTH.default,
    claudeCollapsed: v.claudeCollapsed === true,
  };
  const claude = normalizeTasksClaude(v.claude);
  if (claude) view.claude = claude;
  if (isNonEmptyString(v.chosenAccountId)) view.chosenAccountId = v.chosenAccountId;
  return view;
}

/**
 * Die Ansicht des Aufgaben-Tabs nach einer Änderung aus der Oberfläche (`tasksViewChange`): Nur brauchbare Werte gelten,
 * alles andere bleibt, wie es ist. Die Breite wird auf `TASKS_CLAUDE_WIDTH` begrenzt.
 */
export function applyTasksViewPatch(current: PersistedTasksView, patch: unknown): PersistedTasksView {
  const next: PersistedTasksView = structuredClone(current);
  if (!isRecord(patch)) return next;
  if (TASKS_GROUP_BY.includes(patch.groupBy as TasksView['groupBy'])) next.groupBy = patch.groupBy as TasksView['groupBy'];
  if (patch.filter === null || isNonEmptyString(patch.filter)) next.filter = patch.filter;
  if (typeof patch.showDone === 'boolean') next.showDone = patch.showDone;
  if (isFiniteNumber(patch.claudeWidth)) next.claudeWidth = clampClaudeWidth(patch.claudeWidth);
  if (typeof patch.claudeCollapsed === 'boolean') next.claudeCollapsed = patch.claudeCollapsed;
  return next;
}

/** Der Anteil des Claude-Fensters, zwischen `TASKS_CLAUDE_WIDTH.min` und `.max`. */
export function clampClaudeWidth(width: number): number {
  return Math.min(TASKS_CLAUDE_WIDTH.max, Math.max(TASKS_CLAUDE_WIDTH.min, width));
}

function normalizeTasksClaude(raw: unknown): TasksClaudeSession | null {
  if (!isRecord(raw) || !isNonEmptyString(raw.sessionId)) return null;
  const session: TasksClaudeSession = {
    sessionId: raw.sessionId,
    hadPrompt: raw.hadPrompt === true,
    confirmed: raw.confirmed === true,
  };
  if (isNonEmptyString(raw.accountId)) session.accountId = raw.accountId;
  return session;
}

/**
 * Die Gruppen (Ticket 36), tolerant gelesen; fehlt die Liste (Zustand einer älteren THub), gibt es keine. Ein Tab mit
 * unbekannter Gruppe wird ein einzelner Tab. Verstreute Tabs einer Gruppe rücken an die Stelle des ersten. Eine Gruppe
 * ohne Tabs entfällt. Ein ungültiger gewählter Tab wird der erste der Gruppe; steht der aktive Tab in einer Gruppe, ist
 * er ihr gewählter Tab. Die Gruppen stehen danach in der Reihenfolge der Leiste.
 */
function normalizeGroups(
  raw: unknown,
  tabs: PersistedTab[],
  activeTabId: string | null,
): { tabs: PersistedTab[]; groups: PersistedGroup[] } {
  const known = new Map<string, PersistedGroup>();
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!isRecord(item) || !isNonEmptyString(item.id) || known.has(item.id)) continue;
    known.set(item.id, {
      id: item.id,
      name: isNonEmptyString(item.name) ? item.name : 'Gruppe',
      selectedTabId: typeof item.selectedTabId === 'string' ? item.selectedTabId : '',
    });
  }
  for (const tab of tabs) {
    if (tab.groupId !== undefined && !known.has(tab.groupId)) delete tab.groupId;
  }
  const ordered = gatherGroups(tabs);
  const groups: PersistedGroup[] = [];
  for (const entry of barEntries(ordered)) {
    if (entry.kind !== 'group') continue;
    const group = known.get(entry.groupId);
    if (!group) continue;
    const ids = entry.tabs.map((t) => t.id);
    if (activeTabId !== null && ids.includes(activeTabId)) group.selectedTabId = activeTabId;
    else if (!ids.includes(group.selectedTabId)) group.selectedTabId = ids[0];
    groups.push(group);
  }
  return { tabs: ordered, groups };
}

/** Offene Punkte eines Tabs: nur Texte, höchstens so viele, wie die Erkennung liefert; ohne Punkte keine. */
function normalizeOpenPoints(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const points = raw.filter(isNonEmptyString).slice(0, MAX_OPEN_POINTS);
  return points.length > 0 ? points : null;
}

function normalizeClaudeLink(raw: unknown): PersistedClaudeLink | null {
  if (!isRecord(raw)) return null;
  const link: PersistedClaudeLink = {
    cwd: typeof raw.cwd === 'string' ? raw.cwd : '',
    confirmed: raw.confirmed === true,
    hadPrompt: raw.hadPrompt === true,
  };
  if (isNonEmptyString(raw.sessionId)) link.sessionId = raw.sessionId;
  // Auch ein Konto, das es nicht mehr gibt: Der Kern setzt die Session dann nicht fort (Ticket 53).
  if (isNonEmptyString(raw.accountId)) link.accountId = raw.accountId;
  return link;
}

/**
 * Die zuletzt geschlossenen Tabs, höchstens zehn. Ein Tab ist entweder offen oder geschlossen, und das nur einmal:
 * Einträge mit der Kennung eines offenen Tabs (`openIds`) oder eines früheren Eintrags fallen weg.
 */
function normalizeClosedTabs(raw: unknown, openIds: Set<string>, ctx: SchemaContext): ClosedTab[] {
  const seen = new Set(openIds);
  const result: ClosedTab[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    const entry = normalizeClosedTab(item, ctx);
    if (!entry || seen.has(entry.tab.id)) continue;
    seen.add(entry.tab.id);
    result.push(entry);
  }
  return result.slice(0, MAX_CLOSED_TABS);
}

function normalizeClosedTab(raw: unknown, ctx: SchemaContext): ClosedTab | null {
  if (!isRecord(raw)) return null;
  const tab = normalizeTab(raw.tab, ctx);
  // Der Aufgaben-Tab kommt nie in „Zuletzt geschlossen“ (Ticket 44); Knopf und Kürzel öffnen ihn wieder.
  if (!tab || tab.special !== undefined) return null;
  // Seine Gruppe merkt sich ein geschlossener Tab in `group`, nicht am Tab.
  delete tab.groupId;
  const entry: ClosedTab = {
    tab,
    index: isFiniteNumber(raw.index) ? Math.max(0, Math.round(raw.index)) : 0,
    closedAt: isFiniteNumber(raw.closedAt) ? raw.closedAt : 0,
  };
  const group = normalizeClosedTabGroup(raw.group);
  if (group) entry.group = group;
  return entry;
}

/** Die Gruppe eines geschlossenen Tabs (Ticket 36); ohne brauchbare Kennung und Namen keine: Er kommt einzeln zurück. */
function normalizeClosedTabGroup(raw: unknown): ClosedTabGroup | null {
  if (!isRecord(raw) || !isNonEmptyString(raw.id) || !isNonEmptyString(raw.name)) return null;
  return {
    id: raw.id,
    name: raw.name,
    position: isFiniteNumber(raw.position) ? Math.max(0, Math.round(raw.position)) : 0,
  };
}

/** Prüft Fensterangaben; ohne brauchbare Grösse und Position gibt es keine (`null`). */
export function normalizeWindow(raw: unknown): WindowState | null {
  if (!isRecord(raw) || !isRecord(raw.bounds)) return null;
  const { x, y, width, height } = raw.bounds;
  if (![x, y, width, height].every(isFiniteNumber)) return null;
  const bounds = {
    x: Math.round(x as number),
    y: Math.round(y as number),
    width: Math.round(width as number),
    height: Math.round(height as number),
  };
  if (bounds.width < 1 || bounds.height < 1) return null;
  return { bounds, maximized: raw.maximized === true };
}

// ---------- Hilfen ----------

function validActiveTabId(raw: unknown, tabs: PersistedTab[]): string | null {
  if (typeof raw === 'string' && tabs.some((t) => t.id === raw)) return raw;
  return tabs[0]?.id ?? null;
}

/**
 * Der gemeinsame aktive Tab (Ticket 61), nur wenn der eigene Rechner den Aufgaben-Tab zeigt: der gespeicherte, wenn er
 * ein anderer offener Tab ist, sonst der erste andere Tab; ohne einen keiner.
 */
function sharedActiveTabId(raw: unknown, tabs: PersistedTab[], activeTabId: string | null): string | undefined {
  if (!tabs.some((t) => t.id === activeTabId && t.special === 'tasks')) return undefined;
  const others = tabs.filter((t) => t.special !== 'tasks');
  if (typeof raw === 'string' && others.some((t) => t.id === raw)) return raw;
  return others[0]?.id;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
