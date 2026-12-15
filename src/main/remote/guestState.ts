// Was ein Gast vom Zustand des Gastgebers bekommt (Ticket 65, Spezifikation „Was der Gast bekommt und darf“ → Zustand),
// rein und ohne Electron. Die Gastgeber-Seite baut den Stand aus dem Schnappschuss des Workspace-Kerns, indem sie jedes
// erlaubte Feld einzeln übernimmt: eine Aufzählung des Erlaubten, keine Liste von Verbotenem. Ein neues Feld im
// Schnappschuss erreicht einen Gast also erst, wenn es hier steht. Die Gast-Seite liest den Stand wie Daten von aussen
// und baut daraus den Schnappschuss eines Rechners für ihre Oberfläche.
//
// Erlaubt: Tabs (seit Ticket 75 mit Projekt und Farbe) und Gruppen ohne den Aufgaben-Tab, der gemeinsame aktive Tab, wer
// steuert, Shells und Standard-Shell,
// Verbrauch ohne den Aufgaben-Tab, Namen und Anmeldestand der Konten für den Verbrauchsbalken, seit Ticket 70 ob und warum
// der Rechner wach gehalten wird (ohne den Namen dessen, der ausgesetzt hat). Nie: Aufgaben, Listen,
// Erinnerungen, Einstellungen, Regeln der Konten, gespeicherte Verläufe, Hinweise (die kommen seit Ticket 69 als eigene Nachricht), Benutzerordner, Token
// der lokalen Schnittstelle, Schlüssel.

import {
  accountEntries,
  STANDARD_ACCOUNT_ID,
  STANDARD_ACCOUNT_NAME,
  type AccountEntry,
  type ClaudeAccountSettings,
} from '../../shared/accounts';
import { isProjectColor } from '../../shared/projectColors';
import type { HostKeepAwake } from '../../shared/remoteComputers';
import type {
  AccountLimits,
  AccountLogin,
  ClaudeError,
  ComputerSnapshot,
  Controller,
  GroupSnapshot,
  ShellOption,
  TabProject,
  TabSnapshot,
  TabUsage,
  UsageExtraLimit,
  UsageLimit,
  UsageSnapshot,
  WorkspaceSnapshot,
} from '../../shared/types';

/** Der Zustand, den ein Gast bekommt. */
export interface GuestState {
  /** Tabs ohne den Aufgaben-Tab, in der Reihenfolge der Leiste. */
  tabs: TabSnapshot[];
  groups: GroupSnapshot[];
  /** Der gemeinsame aktive Tab, nie der Aufgaben-Tab. */
  activeTabId: string | null;
  /** Wer steuert. */
  controller: Controller;
  shells: ShellOption[];
  defaultShellId: string;
  /** Verbrauch ohne den Aufgaben-Tab. */
  usage: UsageSnapshot;
  /** Die Claude-Konten nur mit Namen, das heutige zuerst. */
  accounts: AccountEntry[];
  accountLogins: Record<string, AccountLogin>;
  /** Ob und warum der Rechner wach gehalten wird (Ticket 70); fehlt in einem Stand, der es nicht nennt. */
  awake?: HostKeepAwake;
}

// ---------- Gastgeber: aus dem Schnappschuss ----------

/** Der Stand für einen Gast, Feld für Feld aus dem Schnappschuss des Kerns übernommen. */
export function guestState(snapshot: WorkspaceSnapshot): GuestState {
  const tabs = snapshot.tabs.filter((tab) => tab.special === undefined).map(pickTab);
  const visible = new Set(tabs.map((tab) => tab.id));
  const shared = snapshot.sharedActiveTabId;
  return {
    tabs,
    groups: snapshot.groups.flatMap((group) => pickGroup(group, visible)),
    activeTabId: shared !== null && visible.has(shared) ? shared : null,
    controller: pickController(snapshot.controller),
    shells: snapshot.shells.map(({ id, name }) => ({ id, name })),
    defaultShellId: snapshot.defaultShellId,
    usage: pickUsage(snapshot.usage, visible),
    accounts: accountEntries(snapshot.settings.claudeAccounts).map(({ id, name }) => ({ id, name })),
    accountLogins: Object.fromEntries(
      Object.entries(snapshot.accountLogins).map(([id, login]) => [id, pickLogin(login)]),
    ),
    awake: pickAwake(snapshot),
  };
}

/**
 * Das Wachhalten für einen Gast (Ticket 70): wach gehalten, ausgesetzt (ohne das hielte etwas den Rechner wach) oder
 * warum nichts ihn wach hält. Wer ausgesetzt hat und welche Stufe gilt, bekommt er nicht.
 */
function pickAwake(snapshot: WorkspaceSnapshot): HostKeepAwake {
  const { level, sharing, pausedBy } = snapshot.keepAwake;
  if (level !== 'off') return { kind: 'awake' };
  if (pausedBy !== null && (snapshot.settings.keepAwake || sharing === 'awake')) return { kind: 'paused' };
  if (sharing === 'battery' || sharing === 'failed') return { kind: 'idle', why: sharing };
  return { kind: 'idle', why: 'off' };
}

function pickTab(tab: TabSnapshot): TabSnapshot {
  const picked: TabSnapshot = {
    id: tab.id,
    name: tab.name,
    shellId: tab.shellId,
    shellName: tab.shellName,
    cwd: tab.cwd,
    process: tab.process,
    kind: tab.kind,
    status: tab.status,
    paused: tab.paused,
  };
  if (tab.groupId !== undefined) picked.groupId = tab.groupId;
  if (tab.error) picked.error = { kind: tab.error.kind, message: tab.error.message };
  if (tab.accountId !== undefined) picked.accountId = tab.accountId;
  if (tab.chosenAccountId !== undefined) picked.chosenAccountId = tab.chosenAccountId;
  if (tab.switchingTo !== undefined) picked.switchingTo = tab.switchingTo;
  // Projekt und Farbe bestimmt der Gastgeber (Ticket 75); der Gast zeigt sie mit seiner Palette.
  if (tab.project) {
    const { folder, name, color, manual } = tab.project;
    picked.project = { folder, name, color, manual };
  }
  return picked;
}

/** Eine Gruppe nur mit den Tabs, die der Gast sieht; ohne solche keine. */
function pickGroup(group: GroupSnapshot, visible: ReadonlySet<string>): GroupSnapshot[] {
  const tabIds = group.tabIds.filter((id) => visible.has(id));
  if (tabIds.length === 0) return [];
  return [
    {
      id: group.id,
      name: group.name,
      tabIds,
      selectedTabId: visible.has(group.selectedTabId) ? group.selectedTabId : tabIds[0],
      status: group.status,
      dot: group.dot,
    },
  ];
}

function pickController(controller: Controller): Controller {
  return controller.side === 'local'
    ? { side: 'local' }
    : { side: 'guest', guestId: controller.guestId, name: controller.name };
}

/** Modell und Kosten nur der Tabs, die der Gast sieht; ein Stand der Limits nennt nur einen solchen Tab. */
function pickUsage(usage: UsageSnapshot, visible: ReadonlySet<string>): UsageSnapshot {
  const tabs: Record<string, TabUsage> = {};
  for (const [id, tab] of Object.entries(usage.tabs)) if (visible.has(id)) tabs[id] = pickTabUsage(tab);
  const limits: Record<string, AccountLimits> = {};
  for (const [account, limit] of Object.entries(usage.limits)) {
    const seen = visible.has(limit.tabId);
    limits[account] = {
      ...optional('session', limit.session && pickLimit(limit.session)),
      ...optional('week', limit.week && pickLimit(limit.week)),
      extra: limit.extra.map(pickExtraLimit),
      reportedAt: limit.reportedAt,
      tabId: seen ? limit.tabId : '',
      tabName: seen ? limit.tabName : '',
    };
  }
  return { tabs, limits };
}

function pickTabUsage(tab: TabUsage): TabUsage {
  return {
    ...optional('modelId', tab.modelId),
    ...optional('modelName', tab.modelName),
    ...optional('effort', tab.effort),
    ...optional('costUsd', tab.costUsd),
  };
}

function pickLimit(limit: UsageLimit): UsageLimit {
  return { usedPercent: limit.usedPercent, ...optional('resetsAt', limit.resetsAt) };
}

function pickExtraLimit(limit: UsageExtraLimit): UsageExtraLimit {
  return {
    key: limit.key,
    usedPercent: limit.usedPercent,
    ...optional('resetsAt', limit.resetsAt),
    ...optional('usedUsd', limit.usedUsd),
    ...optional('limitUsd', limit.limitUsd),
  };
}

function pickLogin(login: AccountLogin): AccountLogin {
  return {
    state: login.state,
    ...optional('email', login.email),
    ...optional('orgName', login.orgName),
    checking: login.checking,
  };
}

/** `{ [key]: value }`, ohne das Feld, wenn der Wert fehlt. */
function optional<K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } {
  return (value === undefined ? {} : { [key]: value }) as { [P in K]?: V };
}

// ---------- Gast: lesen wie Daten von aussen ----------

/** Höchstens so viele Tabs, Gruppen, Shells und Konten nimmt der Gast; mehr ist kein brauchbarer Stand. */
const MAX_ITEMS = 1000;
/** Längster Text eines Felds (etwa ein Pfad oder eine Fehlermeldung von Claude). */
const MAX_TEXT = 8192;

const PROCESS_STATES = ['pending', 'running', 'exited'] as const;
const TAB_KINDS = ['terminal', 'claude'] as const;
const TAB_STATUSES = ['paused', 'waiting', 'working', 'error', 'finished', 'processes', 'idle'] as const;
const GROUP_DOTS = ['waiting', 'error', 'finished', 'none'] as const;
const ERROR_KINDS = ['connection', 'overloaded', 'rateLimit', 'auth', 'other'] as const;
const LOGIN_STATES = ['loggedIn', 'loggedOut', 'unknown'] as const;
const IDLE_REASONS = ['battery', 'off', 'failed'] as const;

type Raw = Record<string, unknown>;

/**
 * Liest den Stand eines Gastgebers; `null`, wenn er nicht taugt. Was nicht passt, fällt weg (ein Tab ohne Kennung, eine
 * Gruppe mit einem unbekannten Tab); Gruppen und der aktive Tab nennen nur Tabs, die es im Stand gibt. Eine Gruppe gibt
 * es nur einmal, und ein Tab gehört nur zu der Gruppe, die er selbst nennt, und dort nur einmal. Karten nach Kennung
 * (Anmeldestand, Verbrauch) übergehen den Schlüssel `__proto__`, der sonst den Prototyp setzte.
 */
export function readGuestState(raw: unknown): GuestState | null {
  if (!isObject(raw)) return null;
  const tabsRaw = list(raw.tabs);
  const shells = list(raw.shells)?.flatMap((s) => readShell(s) ?? []);
  const controller = readController(raw.controller);
  const defaultShellId = text(raw.defaultShellId);
  const usage = readUsage(raw.usage);
  const accounts = list(raw.accounts)?.flatMap((a) => readAccount(a) ?? []);
  if (!tabsRaw || !shells || !controller || defaultShellId === undefined || !usage || !accounts) return null;

  const tabs: TabSnapshot[] = [];
  const seen = new Set<string>();
  for (const entry of tabsRaw) {
    const tab = readTab(entry);
    if (!tab || seen.has(tab.id)) continue;
    seen.add(tab.id);
    tabs.push(tab);
  }
  // Wozu jeder Tab gehören will; eine Gruppe nimmt nur ihre eigenen, jeden einmal.
  const wanted = new Map(tabs.flatMap((t) => (t.groupId === undefined ? [] : [[t.id, t.groupId] as const])));
  const groups: GroupSnapshot[] = [];
  for (const entry of list(raw.groups) ?? []) {
    const group = readGroup(entry, wanted);
    if (group && !groups.some((g) => g.id === group.id)) groups.push(group);
  }
  const member = new Map(groups.flatMap((g) => g.tabIds.map((id) => [id, g.id] as const)));
  for (const tab of tabs) if (tab.groupId !== undefined && member.get(tab.id) !== tab.groupId) delete tab.groupId;
  const active = text(raw.activeTabId);
  const accountLogins: Record<string, AccountLogin> = {};
  for (const [id, value] of entries(raw.accountLogins)) {
    const login = readLogin(value);
    if (login) accountLogins[id] = login;
  }
  const awake = readAwake(raw.awake);
  return {
    tabs,
    groups,
    activeTabId: active !== undefined && seen.has(active) ? active : null,
    controller,
    shells,
    defaultShellId,
    usage,
    accounts,
    accountLogins,
    ...(awake ? { awake } : {}),
  };
}

/** Das Wachhalten eines Gastgebers (Ticket 70); fehlt es oder passt es nicht, gibt es keinen Eintrag dafür. */
function readAwake(raw: unknown): HostKeepAwake | null {
  if (!isObject(raw)) return null;
  if (raw.kind === 'awake' || raw.kind === 'paused') return { kind: raw.kind };
  const why = oneOf(raw.why, IDLE_REASONS);
  return raw.kind === 'idle' && why ? { kind: 'idle', why } : null;
}

function readTab(raw: unknown): TabSnapshot | null {
  if (!isObject(raw)) return null;
  const id = text(raw.id);
  const name = text(raw.name);
  const shellId = text(raw.shellId);
  const shellName = text(raw.shellName);
  const cwd = text(raw.cwd);
  const process = oneOf(raw.process, PROCESS_STATES);
  const kind = oneOf(raw.kind, TAB_KINDS);
  const status = oneOf(raw.status, TAB_STATUSES);
  if (!id || name === undefined || shellId === undefined || shellName === undefined || cwd === undefined) return null;
  if (!process || !kind || !status || typeof raw.paused !== 'boolean') return null;
  const tab: TabSnapshot = { id, name, shellId, shellName, cwd, process, kind, status, paused: raw.paused };
  const groupId = text(raw.groupId);
  if (groupId) tab.groupId = groupId;
  const error = readError(raw.error);
  if (error) tab.error = error;
  for (const key of ['accountId', 'chosenAccountId', 'switchingTo'] as const) {
    const value = text(raw[key]);
    if (value) tab[key] = value;
  }
  const project = readProject(raw.project);
  if (project) tab.project = project;
  return tab;
}

/** Projekt und Farbe eines Tabs (Ticket 75); eine Farbe ausserhalb der Palette oder ein leerer Ordner taugt nicht. */
function readProject(raw: unknown): TabProject | null {
  if (!isObject(raw)) return null;
  const folder = text(raw.folder);
  const name = text(raw.name);
  if (!folder || name === undefined || !isProjectColor(raw.color) || typeof raw.manual !== 'boolean') return null;
  return { folder, name, color: raw.color, manual: raw.manual };
}

function readError(raw: unknown): ClaudeError | null {
  if (!isObject(raw)) return null;
  const kind = oneOf(raw.kind, ERROR_KINDS);
  const message = text(raw.message);
  return kind && message !== undefined ? { kind, message } : null;
}

/**
 * Eine Gruppe mit den Tabs, die sie nennt und die auch sie nennen (`wanted`: Tab → Gruppe des Tabs), jeden einmal.
 */
function readGroup(raw: unknown, wanted: ReadonlyMap<string, string>): GroupSnapshot | null {
  if (!isObject(raw)) return null;
  const id = text(raw.id);
  const name = text(raw.name);
  const status = oneOf(raw.status, TAB_STATUSES);
  const dot = oneOf(raw.dot, GROUP_DOTS);
  const listed = list(raw.tabIds);
  if (!id || name === undefined || !status || !dot || !listed) return null;
  const tabIds = [
    ...new Set(
      listed.flatMap((t) => {
        const tabId = text(t);
        return tabId && wanted.get(tabId) === id ? [tabId] : [];
      }),
    ),
  ];
  if (tabIds.length === 0) return null;
  const selected = text(raw.selectedTabId);
  return { id, name, tabIds, selectedTabId: selected && tabIds.includes(selected) ? selected : tabIds[0], status, dot };
}

function readController(raw: unknown): Controller | null {
  if (!isObject(raw)) return null;
  if (raw.side === 'local') return { side: 'local' };
  const guestId = text(raw.guestId);
  const name = text(raw.name);
  return raw.side === 'guest' && guestId !== undefined && name !== undefined ? { side: 'guest', guestId, name } : null;
}

function readShell(raw: unknown): ShellOption | null {
  if (!isObject(raw)) return null;
  const id = text(raw.id);
  const name = text(raw.name);
  return id && name !== undefined ? { id, name } : null;
}

function readAccount(raw: unknown): AccountEntry | null {
  if (!isObject(raw)) return null;
  const id = text(raw.id);
  const name = text(raw.name);
  return id && name !== undefined ? { id, name } : null;
}

function readLogin(raw: unknown): AccountLogin | null {
  if (!isObject(raw)) return null;
  const state = oneOf(raw.state, LOGIN_STATES);
  if (!state || typeof raw.checking !== 'boolean') return null;
  const login: AccountLogin = { state, checking: raw.checking };
  const email = text(raw.email);
  const orgName = text(raw.orgName);
  if (email) login.email = email;
  if (orgName) login.orgName = orgName;
  return login;
}

function readUsage(raw: unknown): UsageSnapshot | null {
  if (!isObject(raw) || !isObject(raw.tabs) || !isObject(raw.limits)) return null;
  const tabs: Record<string, TabUsage> = {};
  for (const [id, value] of entries(raw.tabs)) {
    if (!isObject(value)) continue;
    const usage: TabUsage = {};
    for (const key of ['modelId', 'modelName', 'effort'] as const) {
      const v = text(value[key]);
      if (v !== undefined) usage[key] = v;
    }
    const cost = finite(value.costUsd);
    if (cost !== undefined) usage.costUsd = cost;
    tabs[id] = usage;
  }
  const limits: Record<string, AccountLimits> = {};
  for (const [account, value] of entries(raw.limits)) {
    if (!isObject(value)) continue;
    const reportedAt = finite(value.reportedAt);
    const tabId = text(value.tabId);
    const tabName = text(value.tabName);
    if (reportedAt === undefined || tabId === undefined || tabName === undefined) continue;
    const entry: AccountLimits = {
      extra: (list(value.extra) ?? []).flatMap((e) => readExtraLimit(e) ?? []),
      reportedAt,
      tabId,
      tabName,
    };
    const session = readLimit(value.session);
    const week = readLimit(value.week);
    if (session) entry.session = session;
    if (week) entry.week = week;
    limits[account] = entry;
  }
  return { tabs, limits };
}

function readLimit(raw: unknown): UsageLimit | null {
  if (!isObject(raw)) return null;
  const usedPercent = finite(raw.usedPercent);
  if (usedPercent === undefined) return null;
  const limit: UsageLimit = { usedPercent };
  const resetsAt = finite(raw.resetsAt);
  if (resetsAt !== undefined) limit.resetsAt = resetsAt;
  return limit;
}

function readExtraLimit(raw: unknown): UsageExtraLimit | null {
  const limit = readLimit(raw);
  const key = isObject(raw) ? text(raw.key) : undefined;
  if (!limit || !key || !isObject(raw)) return null;
  const extra: UsageExtraLimit = { key, ...limit };
  const usedUsd = finite(raw.usedUsd);
  const limitUsd = finite(raw.limitUsd);
  if (usedUsd !== undefined) extra.usedUsd = usedUsd;
  if (limitUsd !== undefined) extra.limitUsd = limitUsd;
  return extra;
}

/**
 * Die Einträge einer Karte nach Kennung, höchstens {@link MAX_ITEMS}, ohne `__proto__`: Zugewiesen setzte er den Prototyp
 * des neuen Objekts, statt einen Eintrag anzulegen (`JSON.parse` liefert ihn als gewöhnlichen Schlüssel).
 */
function entries(value: unknown): [string, unknown][] {
  if (!isObject(value)) return [];
  return Object.entries(value)
    .filter(([key]) => key !== '__proto__')
    .slice(0, MAX_ITEMS);
}

function isObject(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function list(value: unknown): unknown[] | undefined {
  return Array.isArray(value) && value.length <= MAX_ITEMS ? value : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.length <= MAX_TEXT ? value : undefined;
}

function finite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  return allowed.includes(value as T) ? (value as T) : undefined;
}

// ---------- Gast: für die Oberfläche ----------

/** Der Schnappschuss eines entfernten Rechners für die Oberfläche; die Konten nur mit Namen, ohne Regeln. */
export function computerSnapshot(state: GuestState): ComputerSnapshot {
  return {
    tabs: state.tabs,
    groups: state.groups,
    activeTabId: state.activeTabId,
    sharedActiveTabId: state.activeTabId,
    controller: state.controller,
    settings: { claudeAccounts: accountSettings(state.accounts) },
    shells: state.shells,
    defaultShellId: state.defaultShellId,
    usage: state.usage,
    accountLogins: state.accountLogins,
  };
}

/** Ein entfernter Rechner ohne Stand: keine Tabs. */
export function emptyComputerSnapshot(): ComputerSnapshot {
  return {
    tabs: [],
    groups: [],
    activeTabId: null,
    sharedActiveTabId: null,
    controller: { side: 'local' },
    settings: { claudeAccounts: accountSettings([]) },
    shells: [],
    defaultShellId: '',
    usage: { tabs: {}, limits: {} },
    accountLogins: {},
  };
}

/** Konten nach Namen als Einstellung der Oberfläche: ohne Regeln, das Standard-Konto ist für den Balken ohne Belang. */
function accountSettings(accounts: readonly AccountEntry[]): ClaudeAccountSettings {
  return {
    standardName: accounts.find((a) => a.id === STANDARD_ACCOUNT_ID)?.name ?? STANDARD_ACCOUNT_NAME,
    extra: accounts.filter((a) => a.id !== STANDARD_ACCOUNT_ID).map(({ id, name }) => ({ id, name, createdAt: 0 })),
    defaultId: STANDARD_ACCOUNT_ID,
    rules: [],
    lastNumber: 0,
  };
}
