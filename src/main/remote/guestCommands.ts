// Befehle eines Gasts (Ticket 67, Spezifikation „Was der Gast bekommt und darf“ → Befehle, Werte prüfen), rein und ohne
// Electron: die Aufzählung des Erlaubten auf der Gastgeber-Seite. Was hier nicht steht, hat keine Wirkung.
//
// - Jeder Befehl kommt als Daten von aussen. Jeder Wert wird geprüft: Art, Länge, Zahlenbereich und das Ziel. Ein Tab oder
//   eine Gruppe muss zu dem gehören, was der Gast bekommt (`guestState`, also nie der Aufgaben-Tab); ein geschlossener Tab
//   zu „Zuletzt geschlossen“; ein Konto zu den Konten, die er kennt. Ist ein Wert unbrauchbar, bleibt der ganze Befehl
//   ohne Wirkung, auch wenn andere Ziele gültig wären.
// - Mit Steuerung (`control`): alles zu Tabs und Gruppen samt Rückfrage vor dem Schliessen und Wiederöffnen, Neustart einer
//   Shell, Wechsel des Kontos eines Tabs. Ohne Steuerung bleiben sie hier schon ohne Wirkung, und der Kern prüft es noch
//   einmal (Ticket 61).
// - Ohne Steuerung: übernehmen und die Grösse der eigenen Ansicht melden („bereit“ und Grösse merkt sich der Kern für jede
//   Seite; wirksam ist die der steuernden). Eingaben, Bild, Fenster und die Abfragen der zuletzt benutzten Ordner und der
//   geschlossenen Tabs regelt die Gastgeber-Seite selbst (`GUEST_MESSAGES` in hostSide.ts).
// - Befehle des Kerns, die hier fehlen (Aufgaben, Einstellungen, Konten verwalten, Schrift, Verlauf, Stand des
//   Spiegels, Fenster), bekommt ein Gast nie.
// - Wachhalten (Ticket 70): Aussetzen und Fortsetzen gehen ohne Steuerung, nur mit einem Wahrheitswert. Der Kern ändert
//   damit nur den Arbeitsspeicher, nie die Einstellungen des Gastgebers.
// - Hinweise (Ticket 69): Wegklicken und Anhalten ohne Steuerung, Öffnen mit; jeder nur für einen Hinweis, den der Gast
//   bekommt. Die Kennungen sind fortlaufend: Eine erratene Kennung einer Erinnerung bleibt so ohne Wirkung, und der Kern
//   prüft es noch einmal.

import { isProjectColor } from '../../shared/projectColors';
import type { Workspace } from '../workspace/workspace';
import type { GuestState } from './guestState';

/** Was die Befehle vom Kern brauchen. */
export type GuestCommandWorkspace = Pick<
  Workspace,
  | 'createTab'
  | 'duplicateTab'
  | 'renameTab'
  | 'moveTab'
  | 'activateTab'
  | 'activateRelativeTab'
  | 'activateTabAt'
  | 'createGroup'
  // Ticket 76
  | 'groupTabs'
  | 'moveTabToGroup'
  | 'removeTabFromGroup'
  | 'renameGroup'
  | 'moveGroup'
  | 'dissolveGroup'
  | 'closeGroup'
  | 'newTabInGroup'
  | 'requestClose'
  | 'closeOtherTabs'
  | 'closeTabs'
  | 'reopenClosedTab'
  | 'restartTab'
  | 'accountSwitch'
  // Ticket 75
  | 'setProjectColor'
  | 'viewReady'
  | 'resizeTab'
  | 'takeControl'
  // Ticket 70
  | 'pauseKeepAwake'
  // Ticket 69
  | 'openToast'
  | 'dismissToast'
  | 'holdToast'
>;

/** Was ein Gast sehen und nennen darf, zum Prüfen der Ziele. */
export interface GuestTargets {
  /** Die Tabs, die er bekommt (ohne Aufgaben-Tab). */
  tabs: ReadonlySet<string>;
  groups: ReadonlySet<string>;
  /** „Zuletzt geschlossen“, wie er es abfragen kann. */
  closed: ReadonlySet<string>;
  /** Die Konten, deren Namen er kennt. */
  accounts: ReadonlySet<string>;
  /** Ticket 69: die Hinweise, die er bekommt. */
  toasts: ReadonlySet<string>;
}

/** Ein erlaubter Befehl: ob er die Steuerung braucht, und wie er geprüft und ausgeführt wird. */
interface GuestCommandSpec {
  control: boolean;
  /**
   * Prüft die Werte und liefert die Ausführung; `null`, wenn ein Wert unbrauchbar ist oder ein Ziel nicht dem Gast gehört.
   */
  read(raw: Record<string, unknown>, targets: GuestTargets): ((ws: GuestCommandWorkspace, side: string) => void) | null;
}

/** Höchstens so lange: Namen, Ordner, Kennungen. */
const MAX_NAME = 200;
const MAX_PATH = 4096;
const MAX_ID = 200;
/** Höchstens so viele Tabs in einem Befehl. */
const MAX_TAB_IDS = 1000;
/** Positionen und Schritte in der Leiste. */
const MAX_INDEX = 10_000;
/** Spalten und Zeilen einer Ansicht. */
const MAX_COLS = 2000;
const MAX_ROWS = 1000;

function text(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max;
}

function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function tabOf(raw: Record<string, unknown>, targets: GuestTargets): string | null {
  return text(raw.tabId, MAX_ID) && targets.tabs.has(raw.tabId) ? raw.tabId : null;
}

function groupOf(raw: Record<string, unknown>, targets: GuestTargets): string | null {
  return text(raw.groupId, MAX_ID) && targets.groups.has(raw.groupId) ? raw.groupId : null;
}

/**
 * Eine Stelle, die fehlen darf (Ticket 76: in der Gruppe bzw. in der Leiste): `undefined` ohne Angabe, `null`, wenn sie
 * keine ganze Zahl im Bereich ist.
 */
function optionalIndex(raw: Record<string, unknown>): number | undefined | null {
  if (raw.index === undefined) return undefined;
  return integer(raw.index, 0, MAX_INDEX) ? raw.index : null;
}

/** Eine Liste von Tabs des Gasts, ohne Doppelte; `null`, wenn einer fremd oder unbrauchbar ist. */
function tabsOf(raw: Record<string, unknown>, targets: GuestTargets): string[] | null {
  const ids = raw.tabIds;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_TAB_IDS) return null;
  const out: string[] = [];
  for (const id of ids) {
    if (!text(id, MAX_ID) || !targets.tabs.has(id)) return null;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** Spalten und Zeilen einer Ansicht. */
function sizeOf(raw: Record<string, unknown>): { cols: number; rows: number } | null {
  return integer(raw.cols, 1, MAX_COLS) && integer(raw.rows, 1, MAX_ROWS) ? { cols: raw.cols, rows: raw.rows } : null;
}

/** Ein Befehl zu einem Tab des Gasts ohne weitere Werte. */
function onTab(run: (ws: GuestCommandWorkspace, tabId: string, side: string) => void): GuestCommandSpec {
  return {
    control: true,
    read: (raw, targets) => {
      const tabId = tabOf(raw, targets);
      return tabId === null ? null : (ws, side) => run(ws, tabId, side);
    },
  };
}

/** Ein Befehl zu einer Gruppe des Gasts ohne weitere Werte. */
function onGroup(run: (ws: GuestCommandWorkspace, groupId: string, side: string) => void): GuestCommandSpec {
  return {
    control: true,
    read: (raw, targets) => {
      const groupId = groupOf(raw, targets);
      return groupId === null ? null : (ws, side) => run(ws, groupId, side);
    },
  };
}

/**
 * Die Aufzählung des Erlaubten: Befehl des Kerns (wie `WorkspaceCommand`) → Prüfung. Ein neuer Befehl erreicht einen
 * Gast erst, wenn er hier steht; `test/remote/guestCommands.test.ts` scheitert, bis jemand für jeden entschieden hat.
 */
export const GUEST_COMMANDS: Readonly<Record<string, GuestCommandSpec>> = {
  createTab: {
    control: true,
    read: (raw) => {
      if (raw.cwd !== undefined && !text(raw.cwd, MAX_PATH)) return null;
      if (raw.shellId !== undefined && !text(raw.shellId, MAX_NAME)) return null;
      const options = {
        ...(typeof raw.cwd === 'string' ? { cwd: raw.cwd } : {}),
        ...(typeof raw.shellId === 'string' ? { shellId: raw.shellId } : {}),
      };
      return (ws, side) => void ws.createTab(options, side);
    },
  },
  duplicateTab: onTab((ws, tabId, side) => void ws.duplicateTab(tabId, side)),
  renameTab: {
    control: true,
    read: (raw, targets) => {
      const tabId = tabOf(raw, targets);
      const name = raw.name;
      if (tabId === null || !text(name, MAX_NAME)) return null;
      return (ws, side) => ws.renameTab(tabId, name, side);
    },
  },
  moveTab: {
    control: true,
    read: (raw, targets) => {
      const tabId = tabOf(raw, targets);
      const index = raw.index;
      if (tabId === null || !integer(index, 0, MAX_INDEX)) return null;
      return (ws, side) => ws.moveTab(tabId, index, side);
    },
  },
  activateTab: onTab((ws, tabId, side) => ws.activateTab(tabId, side)),
  activateRelativeTab: {
    control: true,
    read: (raw) => {
      const offset = raw.offset;
      return integer(offset, -MAX_INDEX, MAX_INDEX) ? (ws, side) => ws.activateRelativeTab(offset, side) : null;
    },
  },
  activateTabAt: {
    control: true,
    read: (raw) => {
      const index = raw.index;
      return integer(index, 0, MAX_INDEX) ? (ws, side) => ws.activateTabAt(index, side) : null;
    },
  },
  createGroup: onTab((ws, tabId, side) => void ws.createGroup(tabId, side)),
  // Ticket 76: Gruppe aus zwei Tabs; beide müssen dem Gast gehören.
  groupTabs: {
    control: true,
    read: (raw, targets) => {
      const tabId = tabOf(raw, targets);
      const targetTabId = text(raw.targetTabId, MAX_ID) && targets.tabs.has(raw.targetTabId) ? raw.targetTabId : null;
      if (tabId === null || targetTabId === null) return null;
      return (ws, side) => void ws.groupTabs(targetTabId, tabId, side);
    },
  },
  moveTabToGroup: {
    control: true,
    read: (raw, targets) => {
      const tabId = tabOf(raw, targets);
      const groupId = groupOf(raw, targets);
      const index = optionalIndex(raw);
      if (tabId === null || groupId === null || index === null) return null;
      return (ws, side) => ws.moveTabToGroup(tabId, groupId, index, side);
    },
  },
  removeTabFromGroup: {
    control: true,
    read: (raw, targets) => {
      const tabId = tabOf(raw, targets);
      const index = optionalIndex(raw);
      if (tabId === null || index === null) return null;
      return (ws, side) => ws.removeTabFromGroup(tabId, index, side);
    },
  },
  renameGroup: {
    control: true,
    read: (raw, targets) => {
      const groupId = groupOf(raw, targets);
      const name = raw.name;
      if (groupId === null || !text(name, MAX_NAME)) return null;
      return (ws, side) => ws.renameGroup(groupId, name, side);
    },
  },
  moveGroup: {
    control: true,
    read: (raw, targets) => {
      const groupId = groupOf(raw, targets);
      const index = raw.index;
      if (groupId === null || !integer(index, 0, MAX_INDEX)) return null;
      return (ws, side) => ws.moveGroup(groupId, index, side);
    },
  },
  dissolveGroup: onGroup((ws, groupId, side) => ws.dissolveGroup(groupId, side)),
  closeGroup: onGroup((ws, groupId, side) => ws.closeGroup(groupId, side)),
  newTabInGroup: onGroup((ws, groupId, side) => void ws.newTabInGroup(groupId, side)),
  requestClose: {
    control: true,
    read: (raw, targets) => {
      const tabIds = tabsOf(raw, targets);
      return tabIds ? (ws, side) => ws.requestClose(tabIds, side) : null;
    },
  },
  closeOtherTabs: onTab((ws, tabId, side) => ws.closeOtherTabs(tabId, side)),
  closeTabs: {
    control: true,
    read: (raw, targets) => {
      const tabIds = tabsOf(raw, targets);
      return tabIds ? (ws, side) => ws.closeTabs(tabIds, side) : null;
    },
  },
  reopenClosedTab: {
    control: true,
    read: (raw, targets) => {
      if (raw.tabId === undefined) return (ws, side) => void ws.reopenClosedTab(undefined, side);
      const tabId = raw.tabId;
      if (!text(tabId, MAX_ID) || !targets.closed.has(tabId)) return null;
      return (ws, side) => void ws.reopenClosedTab(tabId, side);
    },
  },
  restartTab: onTab((ws, tabId, side) => ws.restartTab(tabId, side)),
  accountSwitch: {
    control: true,
    read: (raw, targets) => {
      const tabId = tabOf(raw, targets);
      const accountId = raw.accountId;
      if (tabId === null || !text(accountId, MAX_ID) || !targets.accounts.has(accountId)) return null;
      return (ws, side) => ws.accountSwitch(tabId, accountId, side);
    },
  },
  // Farbe des Projekts (Ticket 75): eine Nummer der Palette oder `null` für „Automatisch“, nur mit Steuerung.
  setProjectColor: {
    control: true,
    read: (raw, targets) => {
      const tabId = tabOf(raw, targets);
      const color = raw.color;
      if (tabId === null || (color !== null && !isProjectColor(color))) return null;
      return (ws, side) => ws.setProjectColor(tabId, color, side);
    },
  },
  // Ohne Steuerung: Der Kern merkt sich Ansicht und Grösse jeder Seite; wirksam ist die der steuernden.
  viewReady: {
    control: false,
    read: (raw, targets) => {
      const tabId = tabOf(raw, targets);
      const size = sizeOf(raw);
      if (tabId === null || !size) return null;
      return (ws, side) => ws.viewReady(tabId, size.cols, size.rows, side);
    },
  },
  resizeTab: {
    control: false,
    read: (raw, targets) => {
      const tabId = tabOf(raw, targets);
      const size = sizeOf(raw);
      if (tabId === null || !size) return null;
      return (ws, side) => ws.resizeTab(tabId, size.cols, size.rows, side);
    },
  },
  takeControl: {
    control: false,
    read: () => (ws, side) => ws.takeControl(side),
  },
  // Wachhalten aussetzen bzw. fortsetzen (Ticket 70), ohne Steuerung; nur im Arbeitsspeicher des Gastgebers.
  pauseKeepAwake: {
    control: false,
    read: (raw) => {
      const pause = raw.pause;
      return typeof pause === 'boolean' ? (ws, side) => ws.pauseKeepAwake(pause, side) : null;
    },
  },
  // Hinweise (Ticket 69): Öffnen zeigt den Tab und braucht deshalb die Steuerung; die Oberfläche übernimmt vorher.
  openToast: {
    control: true,
    read: (raw, targets) => {
      const toastId = toastOf(raw, targets);
      return toastId === null ? null : (ws, side) => ws.openToast(toastId, side);
    },
  },
  dismissToast: {
    control: false,
    read: (raw, targets) => {
      const toastId = toastOf(raw, targets);
      return toastId === null ? null : (ws, side) => ws.dismissToast(toastId, side);
    },
  },
  holdToast: {
    control: false,
    read: (raw, targets) => {
      const hold = raw.hold;
      // Loslassen auch für einen Hinweis, den er nicht mehr bekommt: Es löst nur, was er selbst anhält (der Kern prüft).
      const toastId = hold === false && text(raw.toastId, MAX_ID) ? raw.toastId : toastOf(raw, targets);
      if (toastId === null || typeof hold !== 'boolean') return null;
      return (ws, side) => ws.holdToast(toastId, hold, side);
    },
  },
};

/** Ein Hinweis, den der Gast bekommt (Ticket 69). */
function toastOf(raw: Record<string, unknown>, targets: GuestTargets): string | null {
  return text(raw.toastId, MAX_ID) && targets.toasts.has(raw.toastId) ? raw.toastId : null;
}

/**
 * Die Ziele, die ein Gast nennen darf, aus seinem Stand, „Zuletzt geschlossen“ und, seit Ticket 69, den Hinweisen, die er
 * bekommt.
 */
export function guestTargets(
  state: GuestState,
  closedTabIds: readonly string[],
  toastIds: readonly string[] = [],
): GuestTargets {
  return {
    tabs: new Set(state.tabs.map((t) => t.id)),
    groups: new Set(state.groups.map((g) => g.id)),
    closed: new Set(closedTabIds),
    accounts: new Set(state.accounts.map((a) => a.id)),
    toasts: new Set(toastIds),
  };
}

/**
 * Liest einen Befehl eines Gasts. Liefert die Ausführung und ob er die Steuerung braucht; `null` für alles, was nicht in
 * der Aufzählung steht oder einen unbrauchbaren Wert hat.
 */
export function readGuestCommand(
  raw: unknown,
  targets: GuestTargets,
): { type: string; control: boolean; run: (ws: GuestCommandWorkspace, side: string) => void } | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const command = raw as Record<string, unknown>;
  const type = command.type;
  if (typeof type !== 'string' || !Object.hasOwn(GUEST_COMMANDS, type)) return null;
  const spec = GUEST_COMMANDS[type];
  const run = spec.read(command, targets);
  return run ? { type, control: spec.control, run } : null;
}
