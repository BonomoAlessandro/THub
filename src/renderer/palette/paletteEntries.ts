// Einträge der Befehlspalette: Tabs und Befehle, dazu die Unterlisten „Neues Terminal in …“ und „Zuletzt geschlossen“.
// Ohne DOM, damit sich prüfen lässt, dass jeder Befehl dasselbe bewirkt wie über Maus oder Tastenkürzel. Seit Ticket 65
// auch „Zu Zuhause wechseln“; die Tabs eines entfernten Rechners lassen sich nur ansehen (`viewOnly`). Seit Ticket 75 die
// Unterliste „Farbe des Projekts“ für den aktiven Tab, seit Ticket 80 „Tabs: Seitenleiste links“ bzw. „Tabs: Tab-Leiste
// oben“, seit Ticket 82 „Exportieren …“ und „Importieren …“.

import type {
  ClosedTabInfo,
  Computer,
  GroupSnapshot,
  KeepAwakeMode,
  RecentDir,
  SpecialTab,
  TabKind,
  TabLayout,
  TabSnapshot,
  TabStatus,
} from '../../shared/types';
import {
  closeOtherTabs,
  closeTab,
  copyVersion,
  createGroup,
  dissolveGroup,
  keepAwake,
  newTab,
  openTasks,
  pickDefaultFolder,
  pickFolderForNewTab,
  removeFromGroup,
  setKeepAwake,
  setTabLayout,
  showTab,
} from '../commands';
import { PROJECT_COLOR_NAMES } from '../../shared/projectColors';
import { shortcutHint } from '../shortcuts';
import { choosesProjectColor } from '../tabs/projectColor';
import { groupedName, tabLabel } from '../tabs/tabLabel';
import { focusTerminal } from '../terminal/terminalViews';
import type { SearchGroup } from './search';

/** Was die Palette zeigt: Tabs und Befehle oder eine der Unterlisten. */
export type PaletteMode = 'root' | 'folders' | 'closed' | 'colors';

/** Symbol eines Befehls (siehe `Palette.tsx`). */
export type PaletteIcon =
  | 'plus'
  | 'folder'
  | 'folderPlus'
  | 'folderOpen'
  | 'pencil'
  | 'close'
  | 'closeOthers'
  | 'history'
  | 'sliders'
  | 'keyboard'
  | 'coffee'
  | 'monitor'
  | 'copy'
  | 'folderOutput'
  | 'ungroup'
  | 'tasks'
  | 'computer'
  | 'tabBarLayout'
  | 'sidebarLayout'
  | 'export'
  | 'import';

export interface PaletteItem {
  /** Eindeutig in der Palette. */
  id: string;
  label: string;
  /** Kleiner daneben, z.B. der Ordner eines Tabs; die Suche findet ihn auch. */
  detail?: string;
  /** Ein Tab: Art und Status für das Symbol wie in der Seitenleiste, beim Aufgaben-Tab dazu `special` (Ticket 44). */
  tab?: { kind: TabKind; status: TabStatus; special?: SpecialTab };
  /** Symbol eines Befehls. */
  icon?: PaletteIcon;
  /**
   * Statt eines Symbols ein Farbfeld mit dieser Farbe der Palette (Ticket 75, „Farbe des Projekts“); `null` ist das leere
   * Feld für „Automatisch“.
   */
  swatch?: number | null;
  /** Tastenkürzel desselben Befehls, als Hinweis rechts; aus der Tabelle der Tastenkürzel. */
  hint?: string;
  /** Öffnet diese Unterliste, statt etwas auszuführen. */
  opens?: Exclude<PaletteMode, 'root'>;
  /** Führt den Eintrag aus; die Palette ist dann schon geschlossen und der Fokus im Terminal. */
  run?(): void;
}

export type PaletteGroup = SearchGroup<PaletteItem>;

/** Was die Befehle der Palette brauchen. */
export interface PaletteContext {
  /**
   * Der Rechner, dessen Tabs die Palette zeigt (Ticket 60): Tabs und Befehle zu Tabs gehen an ihn, die übrigen Befehle
   * an den eigenen Rechner.
   */
  computer: Computer;
  tabs: TabSnapshot[];
  /** Die Gruppen (Ticket 36): Tabs darin heissen „Gruppenname › Tabname“. */
  groups: GroupSnapshot[];
  activeTabId: string | null;
  /** Den Namen dieses Tabs bearbeiten (wie `F2`). */
  startRename(tabId: string): void;
  /** Den Namen dieser Gruppe bearbeiten (wie ein Doppelklick auf ihre Kopfzeile). */
  startRenameGroup(groupId: string): void;
  openSettings(): void;
  openShortcuts(): void;
  /** Rechner wach halten an/aus und die gewählte Stufe (Ticket 28). */
  keepAwake: { on: boolean; mode: KeepAwakeMode };
  /** Wie das Fenster die Tabs zeigt (Ticket 80); der Befehl wechselt zur anderen Darstellung. */
  tabLayout: TabLayout;
  /** „Exportieren …“ und „Importieren …“ wie unter „Daten“ in den Einstellungen (Ticket 82); ohne sie keine Einträge. */
  exportData?(): void;
  importData?(): void;
  /**
   * Die Tabs lassen sich nur ansehen (Ticket 65: die eines entfernten Rechners): Die Palette zeigt weder sie noch einen
   * Befehl, der Tabs ändert; was den eigenen Rechner betrifft, bleibt.
   */
  viewOnly?: boolean;
  /** Zum eigenen Rechner zurückschalten, vor „Aufgaben öffnen“ (Ticket 65). */
  showOwn?(): void;
  /** Die anderen wählbaren Rechner (Ticket 65): je ein Eintrag „Zu Zuhause wechseln“. */
  switchTargets?: { id: string; label: string }[];
  switchTo?(id: string): void;
}

/** Befehle der Palette, die Tabs ändern; beim nur Ansehen fehlen sie (Ticket 65). */
const CHANGES_TABS = new Set([
  'newTab',
  'newTabIn',
  'rename',
  'close',
  'closeOthers',
  'createGroup',
  'removeFromGroup',
  'renameGroup',
  'dissolveGroup',
  'closed',
  'projectColor',
]);

/**
 * Tabs und Befehle, wie im Prototyp. Was einen aktiven Tab bzw. einen zweiten Tab braucht, fehlt ohne ihn. Tabs in einer
 * Gruppe heissen „Gruppenname › Tabname“, so trifft die Suche auch den Namen der Gruppe; die Befehle zu Gruppen
 * (Ticket 36) erscheinen nur, wo sie zum aktiven Tab passen. Den Aufgaben-Tab (Ticket 44) kann man weder umbenennen noch
 * in eine Gruppe nehmen; bei ihm fehlen diese Befehle.
 */
export function rootGroups(ctx: PaletteContext): PaletteGroup[] {
  const { computer } = ctx;
  const active = ctx.activeTabId;
  const activeTab = ctx.tabs.find((t) => t.id === active);
  const activeGroup = activeTab?.groupId === undefined ? undefined : ctx.groups.find((g) => g.id === activeTab.groupId);
  // In einer Gruppe schliesst „Andere Tabs schliessen“ nur die anderen Tabs dieser Gruppe.
  const others = activeGroup ? activeGroup.tabIds.length - 1 : ctx.tabs.length - 1;
  const fixed = activeTab?.special !== undefined;
  const commands: (PaletteItem | false)[] = [
    { id: 'newTab', icon: 'plus', label: 'Neues Terminal', hint: shortcutHint('newTab'), run: () => newTab(computer) },
    { id: 'newTabIn', icon: 'folder', label: 'Neues Terminal in …', opens: 'folders' },
    active !== null &&
      !fixed && {
      id: 'rename',
      icon: 'pencil',
      label: 'Tab umbenennen',
      hint: shortcutHint('renameTab'),
      run: () => ctx.startRename(active),
    },
    active !== null && {
      id: 'close',
      icon: 'close',
      label: 'Tab schliessen',
      hint: shortcutHint('closeTab'),
      run: () => closeTab(computer, active),
    },
    active !== null &&
      others > 0 && {
        id: 'closeOthers',
        icon: 'closeOthers',
        label: 'Andere Tabs schliessen',
        run: () => closeOtherTabs(computer, active),
      },
    // Wie im Rechtsklick-Menü am Tab bzw. an der Kopfzeile der Gruppe.
    activeTab !== undefined &&
      activeGroup === undefined &&
      !fixed && {
        id: 'createGroup',
        icon: 'folderPlus',
        label: 'Neue Gruppe',
        run: () => createGroup(computer, activeTab.id),
      },
    activeTab !== undefined &&
      activeGroup !== undefined && {
        id: 'removeFromGroup',
        icon: 'folderOutput',
        label: 'Aus Gruppe nehmen',
        run: () => removeFromGroup(computer, activeTab.id),
      },
    activeGroup !== undefined && {
      id: 'renameGroup',
      icon: 'pencil',
      label: 'Gruppe umbenennen',
      run: () => ctx.startRenameGroup(activeGroup.id),
    },
    activeGroup !== undefined && {
      id: 'dissolveGroup',
      icon: 'ungroup',
      label: 'Gruppe auflösen',
      run: () => dissolveGroup(computer, activeGroup.id),
    },
    // Wie „Farbe des Projekts ▸“ im Rechtsklick-Menü am Tab (Ticket 75): nur mit Projekt, nie beim Aufgaben-Tab.
    activeTab !== undefined &&
      choosesProjectColor(activeTab) && {
        id: 'projectColor',
        swatch: activeTab.project?.color,
        label: 'Farbe des Projekts …',
        opens: 'colors',
      },
    {
      id: 'openTasks',
      icon: 'tasks',
      label: 'Aufgaben öffnen',
      hint: shortcutHint('openTasks'),
      // Die Aufgaben gehören dem eigenen Rechner: Zeigt das Fenster einen anderen, schaltet es zuerst zurück.
      run: () => {
        ctx.showOwn?.();
        openTasks();
      },
    },
    ...(ctx.switchTargets ?? []).map(
      (target): PaletteItem => ({
        id: `switch:${target.id}`,
        icon: 'computer',
        label: target.label,
        run: () => ctx.switchTo?.(target.id),
      }),
    ),
    {
      id: 'closed',
      icon: 'history',
      label: 'Zuletzt geschlossen …',
      hint: shortcutHint('reopenTab'),
      opens: 'closed',
    },
    { id: 'settings', icon: 'sliders', label: 'Einstellungen', run: ctx.openSettings },
    {
      id: 'defaultFolder',
      icon: 'folderOpen',
      label: 'Standardordner ändern',
      // Wie „Ändern …“ in den Einstellungen; danach zurück ins Terminal.
      run: () => void pickDefaultFolder().then(() => focusTerminal(computer, active)),
    },
    { id: 'shortcuts', icon: 'keyboard', label: 'Tastenkürzel anzeigen', run: ctx.openShortcuts },
    // Wie ein Klick auf die Versionszeile in den Einstellungen (Ticket 30).
    { id: 'copyVersion', icon: 'copy', label: 'Version kopieren', run: () => void copyVersion() },
    // Wie das Pfeil-Menü am Schalter: Stufe setzen und einschalten. Kein Tastenkürzel.
    { id: 'keepAwake', icon: 'coffee', label: 'Rechner wach halten', run: () => keepAwake('system') },
    {
      id: 'keepAwakeDisplay',
      icon: 'monitor',
      label: 'Rechner und Bildschirm wach halten',
      run: () => keepAwake('display'),
    },
    ctx.keepAwake.on && {
      id: 'keepAwakeOff',
      icon: ctx.keepAwake.mode === 'display' ? 'monitor' : 'coffee',
      label: 'Wachhalten beenden',
      run: () => setKeepAwake(false),
    },
    // Wie „Tabs“ unter „Darstellung“ in den Einstellungen (Ticket 80): zur anderen Darstellung. Gehört dem eigenen
    // Rechner, also auch beim Zuschauen.
    ctx.tabLayout === 'tabbar'
      ? {
          id: 'tabLayout',
          icon: 'sidebarLayout',
          label: 'Tabs: Seitenleiste links',
          run: () => setTabLayout('sidebar'),
        }
      : { id: 'tabLayout', icon: 'tabBarLayout', label: 'Tabs: Tab-Leiste oben', run: () => setTabLayout('tabbar') },
    // Wie unter „Daten“ in den Einstellungen (Ticket 82); gehört dem eigenen Rechner, also auch beim Zuschauen.
    ctx.exportData !== undefined && { id: 'exportData', icon: 'export', label: 'Exportieren …', run: ctx.exportData },
    ctx.importData !== undefined && { id: 'importData', icon: 'import', label: 'Importieren …', run: ctx.importData },
  ];
  const shown = commands.filter((c): c is PaletteItem => c !== false && !(ctx.viewOnly && CHANGES_TABS.has(c.id)));
  return [
    {
      title: 'Tabs',
      // Einen Tab wählen ändert den aktiven Tab; beim nur Ansehen stehen die Tabs nicht in der Palette.
      items: (ctx.viewOnly ? [] : ctx.tabs).map((tab) => ({
        id: `tab:${tab.id}`,
        label: tabLabel(tab, ctx.groups),
        detail: tab.cwd,
        tab: { kind: tab.kind, status: tab.status, special: tab.special },
        run: () => showTab(computer, tab.id, active),
      })),
    },
    { title: 'Befehle', items: shown },
  ];
}

/**
 * „Neues Terminal in …“: die zuletzt benutzten Ordner und „Ordner wählen …“, wie im Pfeil-Menü. Der neue Tab entsteht
 * bei diesem Rechner (Ticket 60); „Ordner wählen …“ beim entfernten nur mit Vorschlägen von ihm (Ticket 68), wie im
 * Pfeil-Menü.
 */
export function folderGroups(computer: Computer, recentDirs: RecentDir[]): PaletteGroup[] {
  const pickFolder: PaletteItem[] =
    computer.remote && !computer.suggestFolders
      ? []
      : [{ id: 'pickFolder', icon: 'folderPlus', label: 'Ordner wählen …', run: () => void pickFolderForNewTab(computer) }];
  return [
    {
      title: 'Neues Terminal in …',
      items: [
        ...recentDirs.map(
          (dir): PaletteItem => ({
            id: `dir:${dir.path}`,
            icon: 'folder',
            label: dir.name,
            detail: dir.path,
            run: () => computer.send({ type: 'createTab', cwd: dir.path }),
          }),
        ),
        ...pickFolder,
      ],
    },
  ];
}

/**
 * „Zuletzt geschlossen“: die geschlossenen Tabs, neueste zuerst; die Wahl öffnet genau diesen Tab wieder. Ein Tab, der
 * in eine Gruppe zurückkehrt, heisst „Gruppenname › Tabname“. Wieder geöffnet wird bei diesem Rechner (Ticket 60).
 */
export function closedGroups(computer: Computer, closed: ClosedTabInfo[]): PaletteGroup[] {
  return [
    {
      title: 'Zuletzt geschlossen',
      items: closed.map(
        (entry): PaletteItem => ({
          id: `closed:${entry.id}`,
          label: groupedName(entry.groupName, entry.name),
          detail: entry.cwd,
          tab: { kind: entry.kind, status: 'idle' },
          run: () => computer.send({ type: 'reopenClosedTab', tabId: entry.id }),
        }),
      ),
    },
  ];
}

/**
 * „Farbe des Projekts“ (Ticket 75): die acht Farben der Palette und „Automatisch“ für das Projekt des aktiven Tabs, wie im
 * Rechtsklick-Menü am Tab. Die Wahl gilt für alle Tabs des Projekts und geht an den Rechner des Tabs (Ticket 60). Ohne
 * Projekt (oder beim Aufgaben-Tab) ist die Liste leer.
 */
export function colorGroups(computer: Computer, tab: TabSnapshot | undefined): PaletteGroup[] {
  const project = tab?.project;
  if (!tab || !project || !choosesProjectColor(tab)) return [{ title: 'Farbe des Projekts', items: [] }];
  const send = (color: number | null) => computer.send({ type: 'setProjectColor', tabId: tab.id, color });
  return [
    {
      title: `Projekt „${project.name}“`,
      items: [
        ...PROJECT_COLOR_NAMES.map(
          (name, color): PaletteItem => ({
            id: `color:${color}`,
            swatch: color,
            label: name,
            ...(project.color === color ? { detail: project.manual ? 'gewählt' : 'jetzt' } : {}),
            run: () => send(color),
          }),
        ),
        {
          id: 'color:auto',
          swatch: null,
          label: 'Automatisch',
          ...(project.manual ? {} : { detail: 'gewählt' }),
          run: () => send(null),
        },
      ],
    },
  ];
}
