// Die Exportdatei (Ticket 82): Einstellungen, Tabs und Gruppen sowie Aufgaben in einer lesbaren JSON-Datei mit eigener
// Formatversion, und der Weg zurück. Reine Funktionen ohne Dateisystem und ohne Electron:
// - `buildExport` macht aus dem Zustand, den Aufgaben und der Seitenleiste die Datei. Was hineinkommt, ist Feld für Feld
//   aufgezählt, damit ein später dazukommendes Feld nie unbemerkt mitgeht: keine Claude-Konten, keine offenen Punkte
//   (Text aus Claudes Antworten), kein Verlauf, keine Fenster, keine Limits, nichts zur Fernsteuerung.
// - `readExport` prüft eine Datei ganz, bevor irgendetwas geändert wird, mit denselben Regeln wie beim Laden von
//   `state.json` und `aufgaben.json` (`readPersistedState`, `readTaskFile`): Unbrauchbare Felder fallen auf Standardwerte,
//   unbrauchbare Einträge fallen weg. Eine fremde Datei, eine neuere Formatversion oder eine ohne Bereich lehnt es ab.
// - `composeImport` ersetzt die gewählten Bereiche im bisherigen Stand; was nicht im Export steht, bleibt.

import * as path from 'node:path';
import type { ImportPreview, TransferArea } from '../../shared/dataTransfer';
import { readSidebarTransfer, type SidebarTransfer } from '../../shared/sidebar';
import type { Settings } from '../../shared/types';
import { samePath } from '../workspace/folders';
import type { PersistedProjectColor } from '../workspace/projectColors';
import {
  normalizeSettings,
  readPersistedState,
  type PersistedClaudeLink,
  type PersistedGroup,
  type PersistedState,
  type PersistedTab,
  type PersistedTasksView,
  type SchemaContext,
} from '../workspace/schema';
import { readTaskFile, type TaskFile } from '../workspace/taskSchema';

/** Kennung des Formats: Daran erkennt THub einen Export und lehnt jede andere JSON-Datei ab. */
export const EXPORT_FORMAT = 'thub-export';
/**
 * Die Formatversion, die diese THub schreibt und höchstens liest. Eine spätere THub liest ältere Exporte weiter; eine
 * ältere lehnt einen neueren ab, statt halb zu importieren.
 */
export const EXPORT_FORMAT_VERSION = 1;

/** Die Einstellungen ohne die Claude-Konten: Sie gehören nie in einen Export. */
export type ExportedSettings = Omit<Settings, 'claudeAccounts'>;

/** Ein Tab im Export: wie gespeichert, ohne offene Punkte (Text aus Claudes Antworten). */
export type ExportedTab = Omit<PersistedTab, 'openPoints'>;

/** Der Bereich „Einstellungen“. */
export interface ExportSettings {
  settings: ExportedSettings;
  /** Zuletzt benutzte Ordner, neueste zuerst. */
  recentDirs: string[];
  /** Breite der Seitenleiste und ob sie auf Symbolbreite zugeklappt ist. */
  sidebar: { width: number; collapsed: boolean };
}

/** Der Bereich „Tabs und Gruppen“. */
export interface ExportTabs {
  /** Geordnet wie in der Oberfläche, mit dem Aufgaben-Tab, falls er offen ist. */
  tabs: ExportedTab[];
  groups: PersistedGroup[];
  /** Der angezeigte Tab. */
  activeTabId: string | null;
  /** Der gemeinsame aktive Tab, nur wenn der angezeigte der Aufgaben-Tab ist. */
  sharedActiveTabId?: string;
  projectColors: PersistedProjectColor[];
  /** Ansicht des Aufgaben-Tabs mit seiner gemerkten Claude-Session. */
  tasksView: PersistedTasksView;
  /** Die in der Seitenleiste zugeklappten Gruppen. */
  closedGroups: string[];
}

/** Der Bereich „Aufgaben“: der Inhalt von `aufgaben.json`, dazu welche Liste „Allgemein“ ist. */
export interface ExportTasks extends TaskFile {
  /**
   * Die Liste „Allgemein“, deren Ordner der Aufgaben-Ordner im Datenordner ist. Er heisst auf jedem Rechner anders; beim
   * Import bekommt diese Liste den Aufgaben-Ordner des Rechners, damit „Allgemein“ nicht doppelt entsteht.
   */
  generalListId: string | null;
}

/** Inhalt einer Exportdatei. */
export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  formatVersion: typeof EXPORT_FORMAT_VERSION;
  /** Version von THub beim Export, etwa „0.12.0“. */
  appVersion: string;
  /** Zeitpunkt des Exports, ISO 8601 in UTC. */
  exportedAt: string;
  settings: ExportSettings;
  tabs: ExportTabs;
  tasks: ExportTasks;
}

/** Was in einen Export kommt. */
export interface ExportInput {
  /** Der Zustand, wie er jetzt gespeichert würde. */
  state: PersistedState;
  tasks: TaskFile;
  /** Der Aufgaben-Ordner dieses Rechners, um „Allgemein“ zu erkennen. */
  tasksFolder: string;
  /** Die Seitenleiste des eigenen Rechners aus der Oberfläche; ohne Angabe die Vorgabe. */
  sidebar: SidebarTransfer | null;
  appVersion: string;
  now: number;
}

export function buildExport(input: ExportInput): ExportFile {
  const { state, tasks } = input;
  const sidebar = input.sidebar ?? readSidebarTransfer({})!;
  const groupIds = new Set(state.groups.map((g) => g.id));
  const tabs: ExportTabs = {
    tabs: state.tabs.map(exportedTab),
    groups: state.groups.map((g) => ({ id: g.id, name: g.name, selectedTabId: g.selectedTabId })),
    activeTabId: state.activeTabId,
    projectColors: state.projectColors.map((c) => ({ ...c })),
    tasksView: exportedTasksView(state.tasksView),
    closedGroups: sidebar.closedGroups.filter((id) => groupIds.has(id)),
  };
  if (state.sharedActiveTabId !== undefined) tabs.sharedActiveTabId = state.sharedActiveTabId;
  return {
    format: EXPORT_FORMAT,
    formatVersion: EXPORT_FORMAT_VERSION,
    appVersion: input.appVersion,
    exportedAt: new Date(input.now).toISOString(),
    settings: {
      settings: exportedSettings(state.settings),
      recentDirs: [...state.recentDirs],
      sidebar: { width: sidebar.width, collapsed: sidebar.collapsed },
    },
    tabs,
    tasks: {
      version: tasks.version,
      lastIds: { ...tasks.lastIds },
      lists: structuredClone(tasks.lists),
      tasks: structuredClone(tasks.tasks),
      generalListId: tasks.lists.find((l) => l.folder !== undefined && samePath(l.folder, input.tasksFolder))?.id ?? null,
    },
  };
}

/** Die Datei als Text: eingerückt und mit Zeilenende, damit sie sich lesen und vergleichen lässt. */
export function serializeExport(file: ExportFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

/** Die Einstellungen Feld für Feld, ohne die Claude-Konten. */
function exportedSettings(settings: Settings): ExportedSettings {
  const result: ExportedSettings = {
    defaultCwd: settings.defaultCwd,
    theme: settings.theme,
    tabLayout: settings.tabLayout,
    fontSize: settings.fontSize,
    notifications: settings.notifications,
    openPoints: settings.openPoints,
    keepAwake: settings.keepAwake,
    keepAwakeMode: settings.keepAwakeMode,
    reminderTime: settings.reminderTime,
    openAtLogin: settings.openAtLogin,
    voiceButton: settings.voiceButton,
    voiceKey: settings.voiceKey,
    voiceKeyGlobal: settings.voiceKeyGlobal,
  };
  if (settings.defaultShellId !== undefined) result.defaultShellId = settings.defaultShellId;
  return result;
}

/** Ein Tab Feld für Feld, ohne offene Punkte. */
function exportedTab(tab: PersistedTab): ExportedTab {
  const result: ExportedTab = {
    id: tab.id,
    name: tab.name,
    nameIsManual: tab.nameIsManual,
    shellId: tab.shellId,
    startCwd: tab.startCwd,
  };
  if (tab.lastCwd !== undefined) result.lastCwd = tab.lastCwd;
  if (tab.claude) result.claude = exportedClaudeLink(tab.claude);
  if (tab.groupId !== undefined) result.groupId = tab.groupId;
  if (tab.special !== undefined) result.special = tab.special;
  if (tab.chosenAccountId !== undefined) result.chosenAccountId = tab.chosenAccountId;
  return result;
}

/** Die Claude-Zuordnung Feld für Feld: Session, Ordner, bestätigt, hatte Prompt und die Kennung des Kontos. */
function exportedClaudeLink(link: PersistedClaudeLink): PersistedClaudeLink {
  const result: PersistedClaudeLink = { cwd: link.cwd, confirmed: link.confirmed, hadPrompt: link.hadPrompt };
  if (link.sessionId !== undefined) result.sessionId = link.sessionId;
  if (link.accountId !== undefined) result.accountId = link.accountId;
  return result;
}

function exportedTasksView(view: PersistedTasksView): PersistedTasksView {
  const result: PersistedTasksView = {
    groupBy: view.groupBy,
    filter: view.filter,
    showDone: view.showDone,
    claudeWidth: view.claudeWidth,
    claudeCollapsed: view.claudeCollapsed,
  };
  if (view.claude) {
    result.claude = { sessionId: view.claude.sessionId, hadPrompt: view.claude.hadPrompt, confirmed: view.claude.confirmed };
    if (view.claude.accountId !== undefined) result.claude.accountId = view.claude.accountId;
  }
  if (view.chosenAccountId !== undefined) result.chosenAccountId = view.chosenAccountId;
  return result;
}

// ---------- Lesen ----------

/** Eine geprüfte Datei: nur die Bereiche, die sie enthält, schon nach den Regeln des Ladens gelesen. */
export interface ImportData {
  exportedAt: number | null;
  appVersion: string;
  settings?: {
    settings: ExportedSettings;
    recentDirs: string[];
    sidebar: { width: number; collapsed: boolean };
  };
  tabs?: {
    tabs: PersistedTab[];
    groups: PersistedGroup[];
    activeTabId: string | null;
    sharedActiveTabId?: string;
    projectColors: PersistedProjectColor[];
    tasksView: PersistedTasksView;
    closedGroups: string[];
  };
  tasks?: { file: TaskFile; generalListId: string | null };
}

/** Warum eine Datei abgelehnt wird. */
export type ExportProblem = 'unreadable' | 'foreign' | 'newer' | 'empty';

export type ReadExportResult =
  | { ok: true; data: ImportData; preview: Omit<ImportPreview, 'path'> }
  | { ok: false; problem: ExportProblem; message: string };

/**
 * Prüft den Inhalt einer Datei ganz. Abgelehnt wird, was kein JSON-Objekt ist, eine andere Kennung des Formats hat, eine
 * neuere Formatversion oder gar keinen Bereich; sonst gilt jeder Bereich, der ein Objekt ist, nach den Regeln des Ladens.
 */
export function readExport(text: string, ctx: SchemaContext): ReadExportResult {
  let raw: unknown;
  try {
    // Ein BOM (z.B. nach Bearbeiten im Editor) ist kein Grund, die Datei abzulehnen.
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return { ok: false, problem: 'unreadable', message: 'Die Datei lässt sich nicht lesen: Sie ist keine gültige JSON-Datei.' };
  }
  if (!isRecord(raw) || raw.format !== EXPORT_FORMAT) {
    return { ok: false, problem: 'foreign', message: 'Die Datei ist kein Export von THub.' };
  }
  const version = raw.formatVersion;
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) {
    return { ok: false, problem: 'foreign', message: 'Die Datei nennt keine gültige Formatversion.' };
  }
  const appVersion = typeof raw.appVersion === 'string' ? raw.appVersion.trim() : '';
  if (version > EXPORT_FORMAT_VERSION) {
    const from = appVersion ? ` (THub ${appVersion})` : '';
    return {
      ok: false,
      problem: 'newer',
      message:
        `Die Datei stammt aus einer neueren THub${from} und hat Formatversion ${version}; diese THub liest höchstens ` +
        `Version ${EXPORT_FORMAT_VERSION}. Aktualisiere THub und importiere dann.`,
    };
  }

  const settingsRaw = isRecord(raw.settings) ? raw.settings : null;
  const tabsRaw = isRecord(raw.tabs) ? raw.tabs : null;
  const tasksRaw = isRecord(raw.tasks) ? raw.tasks : null;
  if (!settingsRaw && !tabsRaw && !tasksRaw) {
    return { ok: false, problem: 'empty', message: 'Die Datei enthält weder Einstellungen noch Tabs noch Aufgaben.' };
  }

  // Einstellungen und Tabs zusammen durch dieselbe Prüfung wie `state.json`.
  const read = readPersistedState(
    {
      version: 2,
      settings: settingsRaw?.settings,
      recentDirs: settingsRaw?.recentDirs,
      tabs: tabsRaw?.tabs,
      groups: tabsRaw?.groups,
      activeTabId: tabsRaw?.activeTabId,
      sharedActiveTabId: tabsRaw?.sharedActiveTabId,
      projectColors: tabsRaw?.projectColors,
      tasksView: tabsRaw?.tasksView,
    },
    ctx,
  ).state;

  const exportedAtMs = typeof raw.exportedAt === 'string' ? Date.parse(raw.exportedAt) : Number.NaN;
  const data: ImportData = { exportedAt: Number.isFinite(exportedAtMs) ? exportedAtMs : null, appVersion };
  const preview: Omit<ImportPreview, 'path'> = { exportedAt: data.exportedAt, appVersion, areas: {} };

  if (settingsRaw) {
    const sidebar = readSidebarTransfer(settingsRaw.sidebar) ?? readSidebarTransfer({})!;
    data.settings = {
      settings: exportedSettings(normalizeSettings(settingsRaw.settings)),
      recentDirs: read.recentDirs,
      sidebar: { width: sidebar.width, collapsed: sidebar.collapsed },
    };
    preview.areas.settings = { recentDirs: read.recentDirs.length };
  }
  if (tabsRaw) {
    const groupIds = new Set(read.groups.map((g) => g.id));
    const closed = readSidebarTransfer({ closedGroups: tabsRaw.closedGroups })!.closedGroups;
    data.tabs = {
      // Offene Punkte kommen nie aus einem Export, auch nicht aus einer von Hand ergänzten Datei.
      tabs: read.tabs.map((tab) => exportedTab(tab)),
      groups: read.groups,
      activeTabId: read.activeTabId,
      projectColors: read.projectColors,
      tasksView: read.tasksView,
      closedGroups: closed.filter((id) => groupIds.has(id)),
    };
    if (read.sharedActiveTabId !== undefined) data.tabs.sharedActiveTabId = read.sharedActiveTabId;
    preview.areas.tabs = { tabs: read.tabs.filter((t) => t.special === undefined).length, groups: read.groups.length };
  }
  if (tasksRaw) {
    const file = readTaskFile(tasksRaw);
    const general = typeof tasksRaw.generalListId === 'string' ? tasksRaw.generalListId : null;
    data.tasks = { file, generalListId: file.lists.some((l) => l.id === general) ? general : null };
    const open = file.tasks.filter((t) => t.doneAt === null).length;
    preview.areas.tasks = { lists: file.lists.length, open, done: file.tasks.length - open };
  }
  return { ok: true, data, preview };
}

// ---------- Ersetzen ----------

/** Was das Ersetzen vom Rechner braucht. */
export interface ComposeContext extends SchemaContext {
  /** Der Aufgaben-Ordner dieses Rechners: Ordner der Liste „Allgemein“ und des Aufgaben-Tabs. */
  tasksFolder: string;
  /** Ordner der importierten Datei: der neue Ordner des letzten Exports bzw. Imports. */
  transferDir: string;
}

/** Der neue Stand nach dem Ersetzen. */
export interface ComposedImport {
  state: PersistedState;
  /** Die neuen Aufgaben; `null`, wenn die Aufgaben nicht ersetzt werden. */
  tasks: TaskFile | null;
  /** Was die Oberfläche an der Seitenleiste setzt. */
  sidebar: Partial<SidebarTransfer>;
  /** Die Tabs werden ersetzt: Der Verlauf der bisherigen und die zuletzt geschlossenen fallen weg. */
  replacesTabs: boolean;
}

/**
 * Ersetzt die gewählten Bereiche (`areas`, nur solche, die die Datei enthält) im bisherigen Stand:
 * - **Einstellungen:** alle ausser den Claude-Konten, dazu die zuletzt benutzten Ordner und Breite und Symbolbreite der
 *   Seitenleiste.
 * - **Tabs und Gruppen:** Tabs, Gruppen, angezeigter Tab, Projektfarben, Ansicht des Aufgaben-Tabs und die zugeklappten
 *   Gruppen. Die zuletzt geschlossenen Tabs fallen weg, ihr Verlauf mit denen der bisherigen Tabs. Der Aufgaben-Tab
 *   bekommt den Aufgaben-Ordner dieses Rechners.
 * - **Aufgaben:** der ganze Inhalt von `aufgaben.json`; „Allgemein“ bekommt den Aufgaben-Ordner dieses Rechners.
 *
 * Was nicht im Export steht (Claude-Konten, Fenster, Limits), bleibt. Der neue Stand geht noch einmal durch die Prüfung
 * des Ladens, damit er so gilt, wie der nächste Start ihn liest.
 */
export function composeImport(
  current: { state: PersistedState; tasks: TaskFile },
  data: ImportData,
  areas: readonly TransferArea[],
  ctx: ComposeContext,
): ComposedImport {
  const state = structuredClone(current.state);
  const sidebar: Partial<SidebarTransfer> = {};
  let tasks: TaskFile | null = null;

  if (areas.includes('settings') && data.settings) {
    state.settings = { ...structuredClone(data.settings.settings), claudeAccounts: current.state.settings.claudeAccounts };
    state.recentDirs = [...data.settings.recentDirs];
    sidebar.width = data.settings.sidebar.width;
    sidebar.collapsed = data.settings.sidebar.collapsed;
  }
  const replacesTabs = areas.includes('tabs') && data.tabs !== undefined;
  if (replacesTabs && data.tabs) {
    state.tabs = data.tabs.tabs.map((tab) => localTab(tab, ctx.tasksFolder));
    state.groups = structuredClone(data.tabs.groups);
    state.activeTabId = data.tabs.activeTabId;
    if (data.tabs.sharedActiveTabId !== undefined) state.sharedActiveTabId = data.tabs.sharedActiveTabId;
    else delete state.sharedActiveTabId;
    state.projectColors = structuredClone(data.tabs.projectColors);
    state.tasksView = structuredClone(data.tabs.tasksView);
    state.closedTabs = [];
    sidebar.closedGroups = [...data.tabs.closedGroups];
  }
  if (areas.includes('tasks') && data.tasks) {
    const file = structuredClone(data.tasks.file);
    const general = data.tasks.generalListId;
    for (const list of file.lists) if (list.id === general) list.folder = ctx.tasksFolder;
    tasks = file;
  }
  state.transferDir = ctx.transferDir;
  return { state: readPersistedState(state, ctx).state, tasks, sidebar, replacesTabs };
}

/** Der Aufgaben-Tab arbeitet im Aufgaben-Ordner dieses Rechners; jeder andere Tab behält seine Ordner. */
function localTab(tab: PersistedTab, tasksFolder: string): PersistedTab {
  const copy = structuredClone(tab);
  if (copy.special !== 'tasks') return copy;
  copy.startCwd = tasksFolder;
  delete copy.lastCwd;
  if (copy.claude) copy.claude.cwd = tasksFolder;
  return copy;
}

/** Der Ordner einer gewählten Datei, für den nächsten Datei-Dialog. */
export function folderOf(file: string): string {
  return path.win32.dirname(file);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
