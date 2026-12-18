import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { CLIPBOARD_POLL_MS, MemoryClipboard, WatchedClipboard } from '../../src/main/clipboard';
import { GUEST_COMMANDS } from '../../src/main/remote/guestCommands';
import { GUEST_MESSAGES, HostSide, type HostSideDeps, type SessionHub, type SessionMessage } from '../../src/main/remote/hostSide';
import type { SessionListener } from '../../src/main/remote/machines';
import type { Workspace } from '../../src/main/workspace/workspace';
import { MAX_CLIPBOARD_BYTES } from '../../src/shared/remoteInput';
import type { WorkspaceCommand } from '../../src/shared/types';
import type { LocalApiServer } from '../../src/main/localApi';
import { hookEvent, hookPayload, type HookSample } from '../support/apiClient';
import { startWorkspace, TestWorkspace, type RunningApi } from '../support/harness';

// Befehle eines Gasts (Ticket 67): Die Gastgeber-Seite schickt dem Kern nur, was in ihrer Aufzählung steht, und prüft
// jeden Wert, auch das Ziel. Der Test schickt als Gast jeden Befehl, den der Kern kennt, mit und ohne Steuerung, mit
// eigenen, fremden und erratenen Kennungen (Aufgaben-Tab, geschlossener Tab), und vergleicht mit der Aufzählung. Kommt
// ein neuer Befehl dazu, scheitert er (beim Typecheck an `DECISIONS`, beim Lauf am Vergleich mit types.ts), bis jemand
// entschieden hat.
//
// Seit Ticket 69 auch die Befehle zu Hinweisen: Wegklicken und Anhalten ohne Steuerung, Öffnen mit, jeder nur für einen
// Hinweis, den der Gast bekommt. Erratene Kennungen der übrigen Arten (Hinweis des Aufgaben-Tabs, Erinnerung, gelöschte
// Aufgabe, Hinweis zu den Konten) bewirken nichts. Die Szene mit Hinweisen hat Claude in B und im Aufgaben-Tab, ohne
// Netz: Die lokale Schnittstelle ist nur nachgemacht, Starter und Hooks gehen direkt an den Kern.

const HOME = 'C:\\Users\\anna';
const WEB = 'C:\\kunde\\web';
const API = 'C:\\kunde\\api';
const DB = 'C:\\kunde\\db';
const GUEST = 'gast';

/** Was ein Gast mit einem Befehl des Kerns darf. */
type Decision =
  /** Nur, solange er steuert; ein Ziel muss ihm gehören. */
  | 'mitSteuerung'
  /** Auch ohne Steuerung; was zählt, entscheidet der Kern. */
  | 'ohneSteuerung'
  /** Nur über die Nachricht `input` (mit Zeit, Quittung und Prüfung auf alte Eingaben), nie als Befehl. */
  | 'eingabe'
  /** Nie. */
  | 'nie';

/** Für jeden Befehl des Kerns, was ein Gast damit darf. Ein neuer Befehl lässt den Typecheck hier scheitern. */
const DECISIONS: Record<WorkspaceCommand['type'], Decision> = {
  createTab: 'mitSteuerung',
  duplicateTab: 'mitSteuerung',
  renameTab: 'mitSteuerung',
  moveTab: 'mitSteuerung',
  activateTab: 'mitSteuerung',
  activateRelativeTab: 'mitSteuerung',
  activateTabAt: 'mitSteuerung',
  createGroup: 'mitSteuerung',
  // Ticket 76: Gruppe aus zwei Tabs per Ziehen.
  groupTabs: 'mitSteuerung',
  moveTabToGroup: 'mitSteuerung',
  removeTabFromGroup: 'mitSteuerung',
  renameGroup: 'mitSteuerung',
  moveGroup: 'mitSteuerung',
  dissolveGroup: 'mitSteuerung',
  closeGroup: 'mitSteuerung',
  newTabInGroup: 'mitSteuerung',
  requestClose: 'mitSteuerung',
  closeOtherTabs: 'mitSteuerung',
  closeTabs: 'mitSteuerung',
  reopenClosedTab: 'mitSteuerung',
  restartTab: 'mitSteuerung',
  accountSwitch: 'mitSteuerung',
  // Ticket 75: die Farbe des Projekts eines Tabs, wie alles zu Tabs nur mit Steuerung.
  setProjectColor: 'mitSteuerung',
  viewReady: 'ohneSteuerung',
  resizeTab: 'ohneSteuerung',
  takeControl: 'ohneSteuerung',
  // Ticket 70: Wachhalten aussetzen und fortsetzen, nur im Arbeitsspeicher des Gastgebers.
  pauseKeepAwake: 'ohneSteuerung',
  writeToTab: 'eingabe',
  // Ticket 81: Claude hört auf das Mikrofon seines eigenen Rechners.
  dictationStart: 'nie',
  dictationStop: 'nie',
  dictationSeen: 'nie',
  dictationErase: 'nie',
  dictationSubmit: 'nie',
  dictationText: 'nie',
  dictationMissed: 'nie',
  saveHistory: 'nie',
  mirrorState: 'nie',
  windowForeground: 'nie',
  windowVisible: 'nie',
  // Ticket 69: Öffnen zeigt den Tab und braucht die Steuerung, Wegklicken und Anhalten nicht; nur eigene Hinweise.
  openToast: 'mitSteuerung',
  dismissToast: 'ohneSteuerung',
  holdToast: 'ohneSteuerung',
  updateSettings: 'nie',
  openTasks: 'nie',
  tasksViewChange: 'nie',
  taskSetDone: 'nie',
  taskUpdate: 'nie',
  taskDelete: 'nie',
  taskRestore: 'nie',
  showTask: 'nie',
  listRename: 'nie',
  listRecolor: 'nie',
  listDelete: 'nie',
  reminderAction: 'nie',
  accountCreate: 'nie',
  accountRename: 'nie',
  accountSetDefault: 'nie',
  accountRemove: 'nie',
  accountLogin: 'nie',
  accountLogout: 'nie',
  accountsRefresh: 'nie',
  accountRuleAdd: 'nie',
  accountRuleChange: 'nie',
  accountRuleRemove: 'nie',
  stepFontSize: 'nie',
};

/** Die Arten von `WorkspaceCommand`, wie sie in types.ts stehen. */
function commandTypesInSource(): string[] {
  const source = fs.readFileSync(path.join(__dirname, '../../src/shared/types.ts'), 'utf8');
  const start = source.indexOf('export type WorkspaceCommand =');
  const end = source.indexOf('export type Unsubscribe', start);
  return [...source.slice(start, end).matchAll(/\{ type: '(\w+)'/g)].map((m) => m[1]);
}

/** Sitzungen ohne Netz: Nachrichten des Gasts gehen direkt an die Gastgeber-Seite. */
class Hub implements SessionHub {
  listener: SessionListener | null = null;
  readonly delivered: Record<string, unknown>[] = [];
  ended: string[] = [];

  subscribeSessions(listener: SessionListener): () => void {
    this.listener = listener;
    return () => (this.listener = null);
  }

  sendSession(_peer: string, _role: unknown, message: SessionMessage | readonly SessionMessage[]): boolean {
    // Seit Ticket 71 trägt ein Paket auch mehrere Nachrichten.
    const list = Array.isArray(message) ? message : [message];
    for (const m of list) this.delivered.push(JSON.parse(new TextDecoder().decode(m as Uint8Array)) as Record<string, unknown>);
    return true;
  }

  endGuestSession(peer: string): void {
    this.ended.push(peer);
  }
}

/** Aufrufe des Kerns, die etwas ändern können; Lesen zählt nicht. */
const READS = new Set(['snapshot', 'subscribe', 'controller', 'closedTabs', 'recentDirs', 'connectGuest', 'disconnectGuest']);

interface Scene {
  h: TestWorkspace;
  hub: Hub;
  /** Was die Gastgeber-Seite am Kern aufgerufen hat (ausser Lesen). */
  calls: { method: string; args: unknown[] }[];
  a: string;
  b: string;
  c: string;
  d: string;
  group: string;
  tasks: string;
  /** Ein geschlossener Tab. */
  closed: string;
  /**
   * Ticket 69, nur in der Szene mit Hinweisen: „fertig“ in B, den der Gast bekommt, und die Kennungen der übrigen
   * Hinweise („fertig“ im Aufgaben-Tab, Erinnerung, gelöschte Aufgabe, Hinweis zu den Konten), die er nicht bekommt.
   */
  toasts: { own: string; foreign: string[] };
  send(message: Record<string, unknown>): void;
}

/** Eine lokale Schnittstelle, die es nur für den Kern gibt: Starter und Hooks gehen in diesem Test direkt an ihn. */
const FAKE_API: RunningApi = {
  server: { connect: () => undefined } as unknown as LocalApiServer,
  info: { url: 'http://127.0.0.1:9', token: 'token', hookFile: 'C:\\thub\\hooks.json', mcpConfig: 'C:\\thub\\mcp.json' },
};

/** Claude startet im Tab und wird fertig, wie über Starter und Hooks, aber direkt am Kern. */
function claudeFinishes(h: TestWorkspace, tabId: string): void {
  const sessionId = h.workspace.claudeLaunch({ tabId, case: 'new', cwd: WEB })?.sessionId;
  for (const sample of ['SessionStart-startup', 'UserPromptSubmit', 'Stop'] satisfies HookSample[]) {
    const payload = hookPayload(sample, { session_id: sessionId, cwd: WEB, last_assistant_message: 'Fertig.' });
    h.workspace.claudeHook(tabId, hookEvent(sample), payload);
  }
}

/** Ortszeit als Termin, wie Claude ihn angibt (JJJJ-MM-TTTHH:MM). */
function localTermin(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Die Hinweise der Szene (Ticket 69): eine Erinnerung, eine gelöschte Aufgabe, ein Hinweis zu den Konten, „fertig“ im
 * Aufgaben-Tab und, zuletzt, „fertig“ in B. Liefert die Kennung von „fertig“ in B und die der übrigen.
 */
function makeToasts(h: TestWorkspace, b: string, tasks: string): Scene['toasts'] {
  const termin = localTermin(h.clock.now() + 120_000);
  h.workspace.claudeToolCall(undefined, 'aufgabe_erfassen', { titel: 'Erinnern', termine: [termin] });
  h.workspace.claudeToolCall(undefined, 'aufgabe_erfassen', { titel: 'Löschen' });
  h.clock.advance(180_000);
  h.workspace.taskDelete(h.snapshot().tasks.tasks.find((t) => t.title === 'Löschen')!.id);
  h.workspace.accountCreate('', false);
  claudeFinishes(h, tasks);
  claudeFinishes(h, b);
  const toasts = h.snapshot().toasts;
  const own = toasts.find((t) => t.kind === 'finished' && t.tabId === b);
  if (!own) throw new Error(`Kein „fertig“ in B: ${JSON.stringify(toasts)}`);
  const foreign = toasts.filter((t) => t !== own);
  expect(foreign.map((t) => t.kind).sort()).toEqual(['accountNotice', 'finished', 'reminder', 'taskDeleted']);
  return { own: own.id, foreign: foreign.map((t) => t.id) };
}

/**
 * Die Leiste: A, B, die Gruppe G mit C und D, der Aufgaben-Tab; ein geschlossener Tab; der Gast ist verbunden. Mit
 * `toasts` dazu die Hinweise aus `makeToasts`; der Gast hat „Hinweise im Fenster“ an, und sein Fenster ist sichtbar.
 */
function scene(options: { toasts?: boolean } & Pick<HostSideDeps, 'clipboard' | 'folders'> = {}): Scene {
  const h = options.toasts
    ? new TestWorkspace({ homeDir: HOME, directories: [WEB, API, DB] }, FAKE_API)
    : startWorkspace({ homeDir: HOME, directories: [WEB, API, DB] });
  const a = h.activeTab()!.id;
  const b = h.workspace.createTab({ cwd: WEB });
  const c = h.workspace.createTab({ cwd: API });
  const d = h.workspace.createTab({ cwd: DB });
  const group = h.workspace.createGroup(c);
  h.workspace.moveTabToGroup(d, group);
  const closed = h.workspace.createTab({ cwd: WEB });
  h.workspace.closeTab(closed);
  const tasks = h.workspace.openTasks();
  h.workspace.activateTab(a);
  h.showAllViews();
  const toasts = options.toasts ? makeToasts(h, b, tasks) : { own: '', foreign: [] };
  const calls: Scene['calls'] = [];
  const target = h.workspace;
  const spied = new Proxy(target, {
    get(obj, prop) {
      const value = Reflect.get(obj, prop) as unknown;
      if (typeof value !== 'function') return value;
      if (typeof prop === 'string' && !READS.has(prop)) {
        return (...args: unknown[]) => {
          calls.push({ method: prop, args });
          return (value as (...a: unknown[]) => unknown).apply(obj, args);
        };
      }
      return (value as (...a: unknown[]) => unknown).bind(obj);
    },
  }) as Workspace;
  const hub = new Hub();
  const side = new HostSide({ workspace: spied, sessions: hub, clock: h.clock, allowed: () => true, clipboard: options.clipboard, folders: options.folders });
  side.start();
  hub.listener?.opened?.(GUEST, 'host');
  const start = h.clock.now();
  let n = 0;
  const send = (message: Record<string, unknown>) =>
    hub.listener?.message?.(
      GUEST,
      'host',
      new TextEncoder().encode(JSON.stringify({ t: h.clock.now() - start, n: ++n, ...message })),
    );
  if (options.toasts) send({ type: 'window', foreground: false, showsHost: false, visible: true, notifications: true });
  return { h, hub, calls, a, b, c, d, group, tasks, closed, toasts, send };
}

/** Alles, was ein Befehl ändern könnte: Zustand, Gespeichertes, Terminal-Backend, Antworten an den Gast. */
function fingerprint(s: Scene): string {
  return JSON.stringify({
    snapshot: s.h.snapshot(),
    stored: s.h.storedState(),
    closed: s.h.workspace.closedTabs(),
    starts: s.h.terminal.starts,
    writes: s.h.terminal.writes,
    resizes: s.h.terminal.resizes,
    kills: s.h.terminal.kills,
    toGuest: s.hub.delivered.filter((m) => m.type === 'event' || m.type === 'reply'),
  });
}

function take(s: Scene): void {
  s.send({ type: 'cmd', command: { type: 'takeControl' } });
  expect(s.h.workspace.controller()).toEqual({ side: 'guest', guestId: GUEST, name: GUEST });
  s.calls.length = 0;
}

/** Ein erlaubter Befehl: einer mit eigenen Zielen, und welche mit fremden, erratenen oder unbrauchbaren Werten. */
interface Allowed {
  /** Was vorher geschehen muss, damit der Befehl wirkt (am eigenen Rechner, bevor der Gast übernimmt). */
  prepare?(s: Scene): void;
  own(s: Scene): Record<string, unknown>;
  foreign(s: Scene): Record<string, unknown>[];
  /** Die Methode des Kerns, die er aufruft. */
  method: string;
  /** Die Szene, in der er geprüft wird (Ticket 69: mit Hinweisen). */
  scene?: { toasts?: boolean };
}

/** Fremde Hinweise (Ticket 69): die übrigen Arten der Szene, erratene und unbrauchbare Kennungen. */
function foreignToasts(s: Scene): unknown[] {
  return [...s.toasts.foreign, 'toast-999', ...GUESSED, 5, null, { id: s.toasts.own }];
}

const GUESSED = ['tab-999', 'ABC', '', 'x'.repeat(201)];

/** Unbrauchbare Stellen (Ticket 76): negativ, gebrochen, als Text, zu gross, leer. */
const BAD_INDEXES: unknown[] = [-1, 0.5, '0', 20_000, null, Number.NaN, [0]];

/** Fremde Tab-Kennungen: Aufgaben-Tab, geschlossener Tab, Gruppe statt Tab, erratene und unbrauchbare. */
function foreignTabs(s: Scene): unknown[] {
  return [s.tasks, s.closed, s.group, ...GUESSED, 5, null, { id: s.b }];
}

function foreignGroups(s: Scene): unknown[] {
  return [s.a, s.tasks, 'group-999', ...GUESSED, 7, null];
}

const ALLOWED: Record<string, Allowed> = {
  createTab: {
    method: 'createTab',
    own: () => ({ type: 'createTab', cwd: WEB }),
    foreign: () => [
      { type: 'createTab', cwd: 5 },
      { type: 'createTab', shellId: ['cmd'] },
      { type: 'createTab', cwd: 'C:\\'.padEnd(5000, 'x') },
    ],
  },
  duplicateTab: {
    method: 'duplicateTab',
    own: (s) => ({ type: 'duplicateTab', tabId: s.b }),
    foreign: (s) => foreignTabs(s).map((tabId) => ({ type: 'duplicateTab', tabId })),
  },
  renameTab: {
    method: 'renameTab',
    own: (s) => ({ type: 'renameTab', tabId: s.b, name: 'Build' }),
    foreign: (s) => [
      ...foreignTabs(s).map((tabId) => ({ type: 'renameTab', tabId, name: 'Build' })),
      { type: 'renameTab', tabId: s.b, name: 'x'.repeat(201) },
      { type: 'renameTab', tabId: s.b, name: 3 },
    ],
  },
  moveTab: {
    method: 'moveTab',
    own: (s) => ({ type: 'moveTab', tabId: s.b, index: 0 }),
    foreign: (s) => [
      ...foreignTabs(s).map((tabId) => ({ type: 'moveTab', tabId, index: 0 })),
      { type: 'moveTab', tabId: s.b, index: -1 },
      { type: 'moveTab', tabId: s.b, index: 0.5 },
      { type: 'moveTab', tabId: s.b, index: '0' },
    ],
  },
  activateTab: {
    method: 'activateTab',
    own: (s) => ({ type: 'activateTab', tabId: s.b }),
    foreign: (s) => foreignTabs(s).map((tabId) => ({ type: 'activateTab', tabId })),
  },
  activateRelativeTab: {
    method: 'activateRelativeTab',
    own: () => ({ type: 'activateRelativeTab', offset: 1 }),
    foreign: () => [
      { type: 'activateRelativeTab', offset: 1.5 },
      { type: 'activateRelativeTab', offset: 1e9 },
      { type: 'activateRelativeTab' },
    ],
  },
  activateTabAt: {
    method: 'activateTabAt',
    own: () => ({ type: 'activateTabAt', index: 1 }),
    foreign: () => [
      { type: 'activateTabAt', index: -1 },
      { type: 'activateTabAt', index: 'eins' },
    ],
  },
  createGroup: {
    method: 'createGroup',
    own: (s) => ({ type: 'createGroup', tabId: s.b }),
    foreign: (s) => foreignTabs(s).map((tabId) => ({ type: 'createGroup', tabId })),
  },
  groupTabs: {
    method: 'groupTabs',
    own: (s) => ({ type: 'groupTabs', targetTabId: s.a, tabId: s.b }),
    foreign: (s) => [
      ...foreignTabs(s).map((targetTabId) => ({ type: 'groupTabs', targetTabId, tabId: s.b })),
      ...foreignTabs(s).map((tabId) => ({ type: 'groupTabs', targetTabId: s.a, tabId })),
      { type: 'groupTabs', tabId: s.b },
    ],
  },
  moveTabToGroup: {
    method: 'moveTabToGroup',
    own: (s) => ({ type: 'moveTabToGroup', tabId: s.b, groupId: s.group }),
    foreign: (s) => [
      ...foreignTabs(s).map((tabId) => ({ type: 'moveTabToGroup', tabId, groupId: s.group })),
      ...foreignGroups(s).map((groupId) => ({ type: 'moveTabToGroup', tabId: s.b, groupId })),
      // Ticket 76: Die Stelle in der Gruppe ist eine ganze Zahl im Bereich, sonst bleibt der ganze Befehl ohne Wirkung.
      ...BAD_INDEXES.map((index) => ({ type: 'moveTabToGroup', tabId: s.d, groupId: s.group, index })),
    ],
  },
  removeTabFromGroup: {
    method: 'removeTabFromGroup',
    own: (s) => ({ type: 'removeTabFromGroup', tabId: s.c }),
    foreign: (s) => [
      ...foreignTabs(s).map((tabId) => ({ type: 'removeTabFromGroup', tabId })),
      ...foreignTabs(s).map((tabId) => ({ type: 'removeTabFromGroup', tabId, index: 0 })),
      // Ticket 76: Die Stelle in der Leiste ebenso.
      ...BAD_INDEXES.map((index) => ({ type: 'removeTabFromGroup', tabId: s.c, index })),
    ],
  },
  renameGroup: {
    method: 'renameGroup',
    own: (s) => ({ type: 'renameGroup', groupId: s.group, name: 'Kunde' }),
    foreign: (s) => [
      ...foreignGroups(s).map((groupId) => ({ type: 'renameGroup', groupId, name: 'Kunde' })),
      { type: 'renameGroup', groupId: s.group, name: null },
    ],
  },
  moveGroup: {
    method: 'moveGroup',
    own: (s) => ({ type: 'moveGroup', groupId: s.group, index: 0 }),
    foreign: (s) => [
      ...foreignGroups(s).map((groupId) => ({ type: 'moveGroup', groupId, index: 0 })),
      { type: 'moveGroup', groupId: s.group, index: 20_000 },
    ],
  },
  dissolveGroup: {
    method: 'dissolveGroup',
    own: (s) => ({ type: 'dissolveGroup', groupId: s.group }),
    foreign: (s) => foreignGroups(s).map((groupId) => ({ type: 'dissolveGroup', groupId })),
  },
  closeGroup: {
    method: 'closeGroup',
    own: (s) => ({ type: 'closeGroup', groupId: s.group }),
    foreign: (s) => foreignGroups(s).map((groupId) => ({ type: 'closeGroup', groupId })),
  },
  newTabInGroup: {
    method: 'newTabInGroup',
    own: (s) => ({ type: 'newTabInGroup', groupId: s.group }),
    foreign: (s) => foreignGroups(s).map((groupId) => ({ type: 'newTabInGroup', groupId })),
  },
  requestClose: {
    method: 'requestClose',
    own: (s) => ({ type: 'requestClose', tabIds: [s.b] }),
    foreign: (s) => [
      ...foreignTabs(s).map((tabId) => ({ type: 'requestClose', tabIds: [tabId] })),
      // Ein fremdes Ziel unter eigenen: der ganze Befehl bleibt ohne Wirkung.
      { type: 'requestClose', tabIds: [s.b, s.tasks] },
      { type: 'requestClose', tabIds: [] },
      { type: 'requestClose', tabIds: s.b },
    ],
  },
  closeOtherTabs: {
    method: 'closeOtherTabs',
    own: (s) => ({ type: 'closeOtherTabs', tabId: s.a }),
    foreign: (s) => foreignTabs(s).map((tabId) => ({ type: 'closeOtherTabs', tabId })),
  },
  closeTabs: {
    method: 'closeTabs',
    own: (s) => ({ type: 'closeTabs', tabIds: [s.b] }),
    foreign: (s) => [
      ...foreignTabs(s).map((tabId) => ({ type: 'closeTabs', tabIds: [tabId] })),
      { type: 'closeTabs', tabIds: [s.b, s.closed] },
    ],
  },
  reopenClosedTab: {
    method: 'reopenClosedTab',
    own: (s) => ({ type: 'reopenClosedTab', tabId: s.closed }),
    foreign: (s) => [s.b, s.tasks, ...GUESSED, 5].map((tabId) => ({ type: 'reopenClosedTab', tabId })),
  },
  restartTab: {
    method: 'restartTab',
    prepare: (s) => s.h.terminal.exit(s.b, 0),
    own: (s) => ({ type: 'restartTab', tabId: s.b }),
    foreign: (s) => foreignTabs(s).map((tabId) => ({ type: 'restartTab', tabId })),
  },
  accountSwitch: {
    method: 'accountSwitch',
    own: (s) => ({ type: 'accountSwitch', tabId: s.b, accountId: 'standard' }),
    foreign: (s) => [
      ...foreignTabs(s).map((tabId) => ({ type: 'accountSwitch', tabId, accountId: 'standard' })),
      { type: 'accountSwitch', tabId: s.b, accountId: 'k-unbekannt' },
      { type: 'accountSwitch', tabId: s.b, accountId: '__proto__' },
    ],
  },
  // Ticket 75: eine Nummer der Palette (0 bis 7) oder null für „Automatisch“, nur für einen Tab, den der Gast bekommt.
  setProjectColor: {
    method: 'setProjectColor',
    own: (s) => ({ type: 'setProjectColor', tabId: s.b, color: 5 }),
    foreign: (s) => [
      ...foreignTabs(s).map((tabId) => ({ type: 'setProjectColor', tabId, color: 5 })),
      { type: 'setProjectColor', tabId: s.b, color: 8 },
      { type: 'setProjectColor', tabId: s.b, color: -1 },
      { type: 'setProjectColor', tabId: s.b, color: 1.5 },
      { type: 'setProjectColor', tabId: s.b, color: '5' },
      { type: 'setProjectColor', tabId: s.b, color: 'Türkis' },
      { type: 'setProjectColor', tabId: s.b },
    ],
  },
  viewReady: {
    method: 'viewReady',
    own: (s) => ({ type: 'viewReady', tabId: s.b, cols: 100, rows: 40 }),
    foreign: (s) => [
      ...foreignTabs(s).map((tabId) => ({ type: 'viewReady', tabId, cols: 100, rows: 40 })),
      { type: 'viewReady', tabId: s.b, cols: 0, rows: 40 },
      { type: 'viewReady', tabId: s.b, cols: 100, rows: 1e6 },
      { type: 'viewReady', tabId: s.b, cols: '100', rows: 40 },
    ],
  },
  resizeTab: {
    method: 'resizeTab',
    own: (s) => ({ type: 'resizeTab', tabId: s.b, cols: 90, rows: 30 }),
    foreign: (s) => [
      ...foreignTabs(s).map((tabId) => ({ type: 'resizeTab', tabId, cols: 90, rows: 30 })),
      { type: 'resizeTab', tabId: s.b, cols: 90.5, rows: 30 },
    ],
  },
  takeControl: {
    method: 'takeControl',
    own: () => ({ type: 'takeControl' }),
    foreign: () => [],
  },
  // Ticket 70
  pauseKeepAwake: {
    method: 'pauseKeepAwake',
    own: () => ({ type: 'pauseKeepAwake', pause: true }),
    foreign: () => [
      { type: 'pauseKeepAwake', pause: 'ja' },
      { type: 'pauseKeepAwake', pause: 1 },
      { type: 'pauseKeepAwake' },
    ],
  },
  openToast: {
    method: 'openToast',
    scene: { toasts: true },
    own: (s) => ({ type: 'openToast', toastId: s.toasts.own }),
    foreign: (s) => foreignToasts(s).map((toastId) => ({ type: 'openToast', toastId })),
  },
  dismissToast: {
    method: 'dismissToast',
    scene: { toasts: true },
    own: (s) => ({ type: 'dismissToast', toastId: s.toasts.own }),
    foreign: (s) => foreignToasts(s).map((toastId) => ({ type: 'dismissToast', toastId })),
  },
  holdToast: {
    method: 'holdToast',
    scene: { toasts: true },
    own: (s) => ({ type: 'holdToast', toastId: s.toasts.own, hold: true }),
    foreign: (s) => [
      ...foreignToasts(s).map((toastId) => ({ type: 'holdToast', toastId, hold: true })),
      { type: 'holdToast', toastId: s.toasts.own, hold: 'ja' },
      { type: 'holdToast', toastId: s.toasts.own },
    ],
  },
};

/** Ein Befehl, den ein Gast nie geben darf, mit allem, was ein Befehl nennen kann, aus eigenen Zielen. */
function neverCommand(type: string, s: Scene): Record<string, unknown> {
  return {
    type,
    tabId: s.b,
    tabIds: [s.b],
    groupId: s.group,
    data: 'dir\r',
    content: 'Verlauf',
    seq: 1,
    image: { cols: 80, rows: 24, seq: 1, data: '' },
    foreground: true,
    visible: true,
    toastId: 't1',
    hold: true,
    patch: { fontSize: 30, defaultCwd: WEB, claudeWidth: 0.5 },
    taskId: 'a1',
    done: true,
    change: { title: 'X' },
    listId: 'l1',
    name: 'Neu',
    color: 'blau',
    action: 'done',
    accountId: 'standard',
    copySettings: true,
    folder: WEB,
    step: 1,
  };
}

describe('Aufzählung der Befehle eines Gasts', () => {
  it('jede Art von WorkspaceCommand ist entschieden, und die Aufzählung der Gastgeber-Seite passt dazu', () => {
    const inSource = commandTypesInSource();
    expect(inSource.length).toBeGreaterThan(40);
    expect([...inSource].sort()).toEqual(Object.keys(DECISIONS).sort());
    const allowed = Object.entries(DECISIONS)
      .filter(([, decision]) => decision === 'mitSteuerung' || decision === 'ohneSteuerung')
      .map(([type]) => type)
      .sort();
    expect(Object.keys(GUEST_COMMANDS).sort()).toEqual(allowed);
    for (const [type, spec] of Object.entries(GUEST_COMMANDS)) {
      expect(spec.control, type).toBe(DECISIONS[type as WorkspaceCommand['type']] === 'mitSteuerung');
    }
    expect(Object.keys(ALLOWED).sort()).toEqual(allowed);
    // Ticket 68: `paste` (über die Zwischenablage, dann `^V`) und `folders` (Vorschläge für Ordner), unten geprüft.
    // Ticket 71: `seen` (Bestätigung der Ausgabe für den Rückstau), geprüft in test/remote/transfer.test.ts.
    expect([...GUEST_MESSAGES].sort()).toEqual([
      'closedTabs',
      'cmd',
      'folders',
      'input',
      'paste',
      'recentDirs',
      'seen',
      'watch',
      'window',
    ]);
  });

  for (const [type, decision] of Object.entries(DECISIONS)) {
    if (decision !== 'mitSteuerung') continue;
    const allowed = ALLOWED[type];
    it(`${type}: wirkt nur mit Steuerung und eigenen Zielen`, () => {
      // Ohne Steuerung: nichts, auch mit eigenen Zielen.
      let s = scene(allowed.scene);
      allowed.prepare?.(s);
      s.calls.length = 0;
      let before = fingerprint(s);
      s.send({ type: 'cmd', command: allowed.own(s) });
      expect(s.calls, 'ohne Steuerung').toEqual([]);
      expect(fingerprint(s), 'ohne Steuerung').toBe(before);

      // Mit Steuerung und fremden, erratenen oder unbrauchbaren Werten: nichts. Jeder Befehl nennt die Kennungen der Szene,
      // in die er geht; sonst wären alle Ziele schon deshalb fremd, und eine unbrauchbare Stelle bliebe ungeprüft (Ticket 76).
      const count = allowed.foreign(s).length;
      for (let i = 0; i < count; i++) {
        s = scene(allowed.scene);
        allowed.prepare?.(s);
        take(s);
        const command = allowed.foreign(s)[i];
        before = fingerprint(s);
        s.send({ type: 'cmd', command });
        expect(s.calls, JSON.stringify(command)).toEqual([]);
        expect(fingerprint(s), JSON.stringify(command)).toBe(before);
      }

      // Mit Steuerung und eigenen Zielen: genau dieser Aufruf, mit der Kennung des Gasts als Seite.
      s = scene(allowed.scene);
      allowed.prepare?.(s);
      take(s);
      before = fingerprint(s);
      s.send({ type: 'cmd', command: allowed.own(s) });
      expect(s.calls.map((c) => c.method)).toEqual([allowed.method]);
      expect(s.calls[0].args.at(-1)).toBe(GUEST);
      // Der Kern hat etwas geändert (beim Wechsel des Kontos ruht der Tab nicht im Claude-Zustand; dort reicht der Aufruf).
      if (type !== 'accountSwitch') expect(fingerprint(s)).not.toBe(before);
    });
  }

  for (const type of ['viewReady', 'resizeTab'] as const) {
    it(`${type}: geht auch ohne Steuerung an den Kern, der sich die Grösse merkt; nie für fremde Tabs`, () => {
      const allowed = ALLOWED[type];
      let s = scene();
      if (type === 'resizeTab') s.send({ type: 'cmd', command: { type: 'viewReady', tabId: s.b, cols: 100, rows: 40 } });
      s.calls.length = 0;
      const before = fingerprint(s);
      s.send({ type: 'cmd', command: allowed.own(s) });
      expect(s.calls.map((c) => c.method)).toEqual([type]);
      // Zuschauend ändert sich nichts an der Shell …
      expect(fingerprint(s)).toBe(before);
      // … übernimmt er, gilt die gemerkte Grösse.
      s.send({ type: 'cmd', command: { type: 'takeControl' } });
      const size = allowed.own(s) as { cols: number; rows: number };
      expect(s.h.terminal.resizes.at(-1)).toEqual({ tabId: s.b, cols: size.cols, rows: size.rows });

      for (const command of allowed.foreign(s)) {
        s = scene();
        s.calls.length = 0;
        const unchanged = fingerprint(s);
        s.send({ type: 'cmd', command });
        expect(s.calls, JSON.stringify(command)).toEqual([]);
        expect(fingerprint(s), JSON.stringify(command)).toBe(unchanged);
      }
    });
  }

  for (const type of ['dismissToast', 'holdToast'] as const) {
    it(`${type}: geht auch ohne Steuerung an den Kern, nur für Hinweise, die der Gast bekommt (Ticket 69)`, () => {
      const allowed = ALLOWED[type];
      for (const controls of [false, true]) {
        const s = scene(allowed.scene);
        if (controls) take(s);
        s.calls.length = 0;
        const before = fingerprint(s);
        s.send({ type: 'cmd', command: allowed.own(s) });
        expect(s.calls.map((c) => [c.method, c.args.at(-1)])).toEqual([[type, GUEST]]);
        // Weggeklickt bzw. angehalten: Der Countdown von „fertig“ lief, weil das Fenster des Gasts sichtbar ist.
        const toast = s.h.snapshot().toasts.find((t) => t.id === s.toasts.own);
        if (type === 'dismissToast') expect(toast).toBeUndefined();
        else expect(toast).toMatchObject({ kind: 'finished', countdown: { running: false } });
        expect(fingerprint(s)).not.toBe(before);
      }
      for (const command of allowed.foreign(scene(allowed.scene))) {
        const s = scene(allowed.scene);
        s.calls.length = 0;
        const unchanged = fingerprint(s);
        s.send({ type: 'cmd', command });
        expect(s.calls, JSON.stringify(command)).toEqual([]);
        expect(fingerprint(s), JSON.stringify(command)).toBe(unchanged);
      }
    });
  }

  it('holdToast: Loslassen auch für einen Hinweis, den der Gast nicht bekommt, löst aber nur sein eigenes Anhalten', () => {
    const s = scene({ toasts: true });
    // Zuhause hält „fertig“ in B an; das Loslassen des Gasts ändert daran nichts, auch nicht mit erratenen Kennungen.
    s.h.workspace.holdToast(s.toasts.own, true);
    s.calls.length = 0;
    const before = fingerprint(s);
    for (const toastId of [s.toasts.own, ...s.toasts.foreign, 'toast-999']) {
      s.send({ type: 'cmd', command: { type: 'holdToast', toastId, hold: false } });
    }
    expect(s.calls.every((c) => c.method === 'holdToast')).toBe(true);
    expect(fingerprint(s)).toBe(before);
    expect(s.h.snapshot().toasts.find((t) => t.id === s.toasts.own)).toMatchObject({ countdown: { running: false } });
  });

  it('Wegklicken und Anhalten dürfen zu spät kommen, Öffnen nicht (Ticket 69)', () => {
    const late = (s: Scene, command: Record<string, unknown>) =>
      s.hub.listener?.message?.(GUEST, 'host', new TextEncoder().encode(JSON.stringify({ type: 'cmd', n: 99, command })));
    let s = scene({ toasts: true });
    late(s, { type: 'holdToast', toastId: s.toasts.own, hold: true });
    late(s, { type: 'dismissToast', toastId: s.toasts.own });
    expect(s.hub.ended).toEqual([]);
    expect(s.h.snapshot().toasts.map((t) => t.id)).not.toContain(s.toasts.own);
    s = scene({ toasts: true });
    take(s);
    late(s, { type: 'openToast', toastId: s.toasts.own });
    expect(s.hub.ended).toEqual([GUEST]);
    expect(s.h.snapshot().sharedActiveTabId).toBe(s.a);
  });

  // Ticket 76: Umsortieren in der Liste und Herausziehen in die Leiste nennen eine Stelle; der Kern bekommt sie so.
  it('moveTabToGroup und removeTabFromGroup mit Stelle: nur mit Steuerung, die Stelle kommt beim Kern an', () => {
    let s = scene();
    s.send({ type: 'cmd', command: { type: 'moveTabToGroup', tabId: s.d, groupId: s.group, index: 0 } });
    expect(s.calls).toEqual([]);

    take(s);
    s.send({ type: 'cmd', command: { type: 'moveTabToGroup', tabId: s.d, groupId: s.group, index: 0 } });
    expect(s.calls.map((c) => [c.method, ...c.args])).toEqual([['moveTabToGroup', s.d, s.group, 0, GUEST]]);
    expect(s.h.snapshot().groups[0].tabIds).toEqual([s.d, s.c]);

    s = scene();
    take(s);
    s.send({ type: 'cmd', command: { type: 'removeTabFromGroup', tabId: s.c, index: 0 } });
    expect(s.calls.map((c) => [c.method, ...c.args])).toEqual([['removeTabFromGroup', s.c, 0, GUEST]]);
    expect(s.h.tabs()[0].id).toBe(s.c);
    expect(s.h.snapshot().groups[0].tabIds).toEqual([s.d]);
  });

  it('takeControl geht ohne Steuerung', () => {
    const s = scene();
    s.send({ type: 'cmd', command: { type: 'takeControl' } });
    expect(s.calls.map((c) => c.method)).toEqual(['takeControl']);
    expect(s.h.workspace.controller()).toMatchObject({ side: 'guest', guestId: GUEST });
  });

  // Ticket 70: Aussetzen und Fortsetzen sind Daten von aussen; sie wirken nur im Arbeitsspeicher.
  it('pauseKeepAwake geht ohne Steuerung, nur mit einem Wahrheitswert, und ändert nie die Einstellungen', () => {
    const s = scene();
    s.h.workspace.updateSettings({ keepAwake: true });
    const stored = JSON.stringify(s.h.storedState());
    s.calls.length = 0;
    s.send({ type: 'cmd', command: { type: 'pauseKeepAwake', pause: true } });
    expect(s.calls.map((c) => [c.method, ...c.args])).toEqual([['pauseKeepAwake', true, GUEST]]);
    expect(s.h.snapshot().keepAwake).toEqual({ level: 'off', sharing: 'off', pausedBy: GUEST });
    expect(s.h.keepAwake.levels.at(-1)).toBe('off');
    s.send({ type: 'cmd', command: { type: 'pauseKeepAwake', pause: false } });
    expect(s.h.snapshot().keepAwake).toEqual({ level: 'system', sharing: 'off', pausedBy: null });
    expect(s.h.snapshot().settings.keepAwake).toBe(true);
    expect(JSON.stringify(s.h.storedState())).toBe(stored);

    for (const command of ALLOWED.pauseKeepAwake.foreign(s)) {
      const t = scene();
      t.calls.length = 0;
      const before = fingerprint(t);
      t.send({ type: 'cmd', command });
      expect(t.calls, JSON.stringify(command)).toEqual([]);
      expect(fingerprint(t), JSON.stringify(command)).toBe(before);
    }
  });

  for (const [type, decision] of Object.entries(DECISIONS)) {
    if (decision !== 'nie' && decision !== 'eingabe') continue;
    it(`${type}: als Befehl nie, mit und ohne Steuerung`, () => {
      for (const controls of [false, true]) {
        const s = scene();
        if (controls) take(s);
        const before = fingerprint(s);
        s.send({ type: 'cmd', command: neverCommand(type, s) });
        // Auch als eigene Nachricht neben `cmd`, wie ein Gast sie erfinden könnte.
        s.send({ ...neverCommand(type, s) });
        expect(s.calls, `${type} ${controls ? 'mit' : 'ohne'} Steuerung`).toEqual([]);
        expect(fingerprint(s)).toBe(before);
      }
    });
  }
});

describe('Eingaben, Fenster und Abfragen eines Gasts', () => {
  it('Eingabe nur mit Steuerung und nur in seine Tabs, Stück für Stück', () => {
    let s = scene();
    s.send({ type: 'input', tabId: s.b, data: ['a'] });
    expect(s.h.terminal.writes).toEqual([]);
    take(s);
    for (const tabId of foreignTabs(s)) s.send({ type: 'input', tabId, data: ['x'] });
    s.send({ type: 'input', tabId: s.b, data: 'kein Array' });
    s.send({ type: 'input', tabId: s.b, data: [1] });
    s.send({ type: 'input', tabId: s.b, data: [] });
    expect(s.h.terminal.writes).toEqual([]);
    s.send({ type: 'input', tabId: s.b, data: ['d', 'i', 'r', '\r'] });
    expect(s.h.terminal.writes).toEqual(['d', 'i', 'r', '\r'].map((data) => ({ tabId: s.b, data })));
    expect(s.calls.map((c) => [c.method, c.args.at(-1)])).toEqual([
      ['writeToTab', GUEST],
      ['writeToTab', GUEST],
      ['writeToTab', GUEST],
      ['writeToTab', GUEST],
    ]);
    // Eine Eingabe ohne brauchbare Zeit gilt als zu alt: Die Sitzung endet.
    s = scene();
    take(s);
    s.hub.listener?.message?.(
      GUEST,
      'host',
      new TextEncoder().encode(JSON.stringify({ type: 'input', tabId: s.b, data: ['x'], n: 99 })),
    );
    expect(s.h.terminal.writes).toEqual([]);
    expect(s.hub.ended).toEqual([GUEST]);
  });

  it('eine Eingabe in Teilen erst vollständig, in ihrer Reihenfolge; jeder Teil davor sofort bestätigt', () => {
    const s = scene();
    take(s);
    const part = (index: number, data: string, id = 1, count = 3) => ({
      type: 'input',
      tabId: s.b,
      data: [data],
      part: { id, index, count },
    });
    s.send(part(0, 'eins-'));
    expect(s.hub.delivered.at(-1)).toMatchObject({ type: 'ack' });
    s.send(part(1, 'zwei-'));
    expect(s.h.terminal.writes).toEqual([]);
    s.send(part(2, 'drei'));
    expect(s.h.terminal.writes).toEqual([{ tabId: s.b, data: 'eins-zwei-drei' }]);
    // Ein Teil aus der Reihe verwirft die angefangene Eingabe.
    s.send(part(0, 'a', 2));
    s.send(part(2, 'c', 2));
    s.send(part(1, 'b', 2));
    expect(s.h.terminal.writes).toHaveLength(1);
    // In einen fremden Tab nie.
    s.send({ ...part(0, 'a', 3), tabId: s.tasks });
    s.send({ ...part(1, 'b', 3), tabId: s.tasks });
    s.send({ ...part(2, 'c', 3), tabId: s.tasks });
    expect(s.h.terminal.writes).toHaveLength(1);
  });

  it('Fenster und Abfragen gehen ohne Steuerung; geschlossene Tabs ohne den Aufgaben-Tab', () => {
    const s = scene();
    s.send({ type: 'window', foreground: true, showsHost: true });
    expect(s.calls.map((c) => c.method)).toEqual(['guestWindow']);
    s.send({ type: 'window', foreground: 'ja', showsHost: true });
    expect(s.calls).toHaveLength(1);
    s.send({ type: 'recentDirs', id: 1 });
    s.send({ type: 'closedTabs', id: 2 });
    s.send({ type: 'closedTabs', id: 'drei' });
    const replies = s.hub.delivered.filter((m) => m.type === 'reply');
    expect(replies.map((r) => r.id)).toEqual([1, 2]);
    expect((replies[0].recentDirs as { path: string }[]).map((d) => d.path)).toContain(WEB);
    expect((replies[1].closedTabs as { id: string }[]).map((t) => t.id)).toEqual([s.closed]);
    expect(JSON.stringify(replies)).not.toContain(s.tasks);
  });

  it('Unbekanntes bleibt ohne Wirkung', () => {
    const s = scene();
    take(s);
    const before = fingerprint(s);
    for (const message of [
      { type: 'updateSettings', patch: { fontSize: 30 } },
      { type: 'state', state: {} },
      { type: 'cmd', command: null },
      { type: 'cmd', command: { type: '__proto__' } },
      { type: 'cmd', command: { type: 'toString' } },
      { type: 'cmd', command: ['createTab'] },
      { type: 'watch', tabId: 5 },
      { type: 42 },
    ]) {
      s.send(message);
    }
    expect(s.calls).toEqual([]);
    expect(fingerprint(s)).toBe(before);
  });
});


describe('Zwischenablage und Ordner eines Gasts (Ticket 68)', () => {
  const flush = () => new Promise((resolve) => setImmediate(resolve));

  /** Wie `scene`, mit dem echten Port Zwischenablage über einer im Speicher und nachgemachten Vorschlägen für Ordner. */
  function portScene() {
    let s: Scene | null = null;
    const memory = new MemoryClipboard();
    const clipboard = new WatchedClipboard(memory, () => Promise.resolve(memory), {
      now: () => s!.h.clock.now(),
      schedule: (ms, callback) => s!.h.clock.schedule(ms, callback),
    });
    const suggest = vi.fn((input: string) => Promise.resolve({ folders: ['web'], exists: input.endsWith('web') }));
    s = scene({ clipboard, folders: { suggest } });
    const tick = async () => {
      s!.h.clock.advance(CLIPBOARD_POLL_MS);
      await flush();
    };
    const sentBack = () => s!.hub.delivered.filter((m) => m.type === 'clipboard').map((m) => m.text);
    const replies = () => s!.hub.delivered.filter((m) => m.type === 'reply');
    return { s, memory, suggest, tick, sentBack, replies };
  }

  it('paste: nur vom steuernden Gast in seine Tabs; der Text liegt in der Zwischenablage, bevor `^V` kommt', async () => {
    const { s, memory } = portScene();
    const text = 'Get-ChildItem\r\nGet-Date\r\n';
    s.send({ type: 'paste', tabId: s.b, data: [text] });
    await flush();
    expect(await memory.readText()).toBe('');
    expect(s.h.terminal.writes).toEqual([]);

    take(s);
    for (const tabId of foreignTabs(s)) s.send({ type: 'paste', tabId, data: [text] });
    for (const data of [[], [''], ['a', 'b'], 'kein Array', [5]]) s.send({ type: 'paste', tabId: s.b, data });
    await flush();
    expect(await memory.readText()).toBe('');
    expect(s.h.terminal.writes).toEqual([]);

    // Gleich danach getippt: kommt nach `^V`, wie es geschickt wurde.
    let atPaste: string | null = null;
    const write = s.h.workspace.writeToTab.bind(s.h.workspace);
    s.h.workspace.writeToTab = (tabId, data, side) => {
      if (data === '\x16') void memory.readText().then((t) => (atPaste = t));
      write(tabId, data, side);
    };
    s.send({ type: 'paste', tabId: s.b, data: [text] });
    s.send({ type: 'input', tabId: s.b, data: ['x'] });
    await flush();
    expect(atPaste).toBe(text);
    expect(s.h.terminal.writes).toEqual([
      { tabId: s.b, data: '\x16' },
      { tabId: s.b, data: 'x' },
    ]);
  });

  it('paste in Teilen erst vollständig; über 1 MB nie', async () => {
    const { s, memory } = portScene();
    take(s);
    const part = (index: number, data: string, id: number, count: number) => ({
      type: 'paste',
      tabId: s.b,
      data: [data],
      part: { id, index, count },
    });
    s.send(part(0, 'eins-', 1, 2));
    await flush();
    expect(s.h.terminal.writes).toEqual([]);
    s.send(part(1, 'zwei', 1, 2));
    await flush();
    expect(await memory.readText()).toBe('eins-zwei');
    expect(s.h.terminal.writes).toEqual([{ tabId: s.b, data: '\x16' }]);
    // Eine Eingabe in Teilen setzt keine Einfügung fort.
    s.send(part(0, 'a', 2, 2));
    s.send({ type: 'input', tabId: s.b, data: ['b'], part: { id: 2, index: 1, count: 2 } });
    await flush();
    expect(s.h.terminal.writes).toHaveLength(1);
    // 17 Teile zu 64 Ki Zeichen sind mehr als 1 MB.
    const big = 'a'.repeat(64 * 1024);
    for (let i = 0; i < 17; i++) s.send(part(i, big, 3, 17));
    await flush();
    expect(17 * big.length).toBeGreaterThan(MAX_CLIPBOARD_BYTES);
    expect(await memory.readText()).toBe('eins-zwei');
    expect(s.h.terminal.writes).toHaveLength(1);
  });

  it('Befehle zu Tabs warten hinter einer Einfügung über die Zwischenablage, wie Tasten (Nacharbeit nach dem Review)', async () => {
    const { s } = portScene();
    take(s);
    s.send({ type: 'paste', tabId: s.b, data: ['eingefügt'] });
    s.send({ type: 'cmd', command: { type: 'renameTab', tabId: s.b, name: 'Danach' } });
    s.send({ type: 'input', tabId: s.b, data: ['x'] });
    // Die eigene Grösse wartet nicht; sie ändert an den Tabs nichts.
    s.send({ type: 'cmd', command: { type: 'resizeTab', tabId: s.b, cols: 90, rows: 30 } });
    expect(s.calls.map((c) => c.method)).toEqual(['resizeTab']);
    await flush();
    expect(s.calls.map((c) => [c.method, c.args[1]])).toEqual([
      ['resizeTab', 90],
      ['writeToTab', '\x16'],
      ['renameTab', 'Danach'],
      ['writeToTab', 'x'],
    ]);
  });

  it('folders: nur mit Steuerung; ohne Steuerung keine Vorschläge und keine Frage ans Dateisystem', async () => {
    const { s, suggest, replies } = portScene();
    s.send({ type: 'folders', id: 1, path: 'C:\\kunde\\' });
    await flush();
    expect(suggest).not.toHaveBeenCalled();
    expect(replies()).toEqual([expect.objectContaining({ id: 1, folders: [], exists: null })]);

    take(s);
    s.send({ type: 'folders', id: 2, path: 'C:\\kunde\\web' });
    s.send({ type: 'folders', id: 3, path: 5 });
    s.send({ type: 'folders', id: 4, path: 'C:\\'.padEnd(5000, 'x') });
    s.send({ type: 'folders', id: 'fünf', path: 'C:\\' });
    await flush();
    expect(suggest.mock.calls).toEqual([['C:\\kunde\\web']]);
    expect(replies().map((r) => [r.id, r.folders, r.exists])).toEqual([
      [1, [], null],
      [3, [], null],
      [4, [], null],
      [2, ['web'], true],
    ]);
    expect(s.calls).toEqual([]);
  });

  it('Text zurück nur an den steuernden Gast im Vordergrund; nie von vorher, nie Eigenes, Markiertes oder zu Grosses', async () => {
    const { s, memory, tick, sentBack } = portScene();
    memory.put('von vorher');
    s.send({ type: 'window', foreground: true, showsHost: true });
    memory.put('ohne Steuerung');
    await tick();
    expect(sentBack()).toEqual([]);

    take(s);
    await flush();
    await tick();
    expect(sentBack()).toEqual([]);
    memory.put('/copy aus Claude');
    await tick();
    expect(sentBack()).toEqual(['/copy aus Claude']);

    memory.put('geheim', { ExcludeClipboardContentFromMonitorProcessing: null });
    await tick();
    memory.put('geheim', { 'Clipboard Viewer Ignore': null });
    await tick();
    memory.put('geheim', { CanUploadToCloudClipboard: 0 });
    await tick();
    memory.put('a'.repeat(MAX_CLIPBOARD_BYTES + 1));
    await tick();
    memory.put('');
    await tick();
    expect(sentBack()).toEqual(['/copy aus Claude']);
    memory.put('erlaubt', { CanUploadToCloudClipboard: 1 });
    await tick();
    expect(sentBack()).toEqual(['/copy aus Claude', 'erlaubt']);

    // Eben Eingefügtes kommt nie zurück.
    s.send({ type: 'paste', tabId: s.b, data: ['eingefügt'] });
    await flush();
    await tick();
    expect(sentBack()).toHaveLength(2);

    // Aus dem Vordergrund oder einen anderen Rechner gezeigt: sofort nichts mehr; wieder vorne nur, was danach kommt.
    s.send({ type: 'window', foreground: false, showsHost: true });
    memory.put('im Hintergrund');
    await tick();
    s.send({ type: 'window', foreground: true, showsHost: false });
    memory.put('anderer Rechner');
    await tick();
    s.send({ type: 'window', foreground: true, showsHost: true });
    await flush();
    await tick();
    expect(sentBack()).toHaveLength(2);
    memory.put('wieder vorne');
    await tick();
    expect(sentBack().at(-1)).toBe('wieder vorne');

    // Steuerung zurückgeholt: nichts mehr.
    s.h.workspace.reclaimControl();
    memory.put('nach dem Zurückholen');
    await tick();
    expect(sentBack()).toHaveLength(3);
  });
});
