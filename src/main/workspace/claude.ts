// Claude-Zuordnung (Ticket 10): welche Claude-Session in einem Tab läuft.
// Hier stehen der Vertrag der Eingänge (Meldungen des Starters, Hook-Ereignisse von Claude Code) und die
// reinen Regeln nach der Tabelle „Claude-Status: Zustandsautomat pro Tab“ der Spezifikation. Die Status-Zeilen
// (arbeitet, wartet, ruht) stehen in `tabStatus.ts`. Der Workspace-Kern wendet beides an.

import * as path from 'node:path';
import { STANDARD_ACCOUNT_ID } from '../../shared/accounts';
import type { PersistedClaudeLink } from './schema';
import type { ToolResult } from './taskTools';

/**
 * Die drei Fälle eines interaktiven Aufrufs, wie sie der Starter einordnet:
 * - `new`: ohne `--resume`, `--continue`, `--session-id`; THub vergibt die Kennung;
 * - `withId`: `--resume <Kennung>` bzw. `-r <Kennung>` oder `--session-id <Kennung>`;
 * - `withoutId`: `--continue`/`-c` oder `--resume` ohne Wert; erst Claude meldet die Kennung.
 */
export type LaunchCase = 'new' | 'withId' | 'withoutId';
export const LAUNCH_CASES: readonly LaunchCase[] = ['new', 'withId', 'withoutId'];

/** Meldung des Starters vor dem Start von Claude (`POST /claude/launch`). */
export interface ClaudeLaunchRequest {
  tabId: string;
  case: LaunchCase;
  /** Angegebene Kennung; zählt nur im Fall „mit Kennung“. */
  sessionId?: string;
  /** Aktueller Ordner der Shell; fehlt er, gilt der Ordner des Tabs. */
  cwd?: string;
}

/** Startparameter für den Starter. */
export interface ClaudeLaunchResponse {
  /** Aktueller Tab-Name, für `-n`. */
  tabName: string;
  /** Neue Session-Kennung, nur im Fall „neu“, für `--session-id`. */
  sessionId?: string;
  /** Pfad zur Hook-Datei, für `--settings`. */
  hookFile: string;
  /**
   * Pfad zur MCP-Konfiguration mit dem Server `thub` (Ticket 42), für `--mcp-config=<Pfad>`. Fehlt, wenn eine verwaltete
   * `managed-mcp.json` vorliegt: Claude bräche mit `--mcp-config` sonst beim Start ab.
   */
  mcpConfig?: string;
  /**
   * Der Konfigurationsordner des Kontos, mit dem Claude startet (Ticket 53): Der Starter setzt damit `CLAUDE_CONFIG_DIR`
   * nur für den Claude-Prozess. Fehlt beim heutigen Konto; dann bleibt die geerbte Umgebung unverändert.
   */
  configDir?: string;
}

/**
 * Anfrage des Starters bei einem durchgereichten Aufruf, der trotzdem eine Claude-Session hat (Ticket 53): `-p`/`--print`,
 * `--bg`/`--background`, `--cloud`. Er fragt nur nach dem Konto; eine Claude-Zuordnung entsteht dabei nicht.
 */
export interface ClaudeAccountRequest {
  tabId: string;
  /** Kennung aus `--resume <Kennung>` bzw. `--session-id`, falls der Aufruf eine Session fortsetzt. */
  sessionId?: string;
  /** Aktueller Ordner der Shell; fehlt er, gilt der Ordner des Tabs. */
  cwd?: string;
}

/** Das Konto für einen durchgereichten Aufruf: der Ordner eines weiteren Kontos, beim heutigen keiner. */
export interface ClaudeAccountResponse {
  configDir?: string;
}

/**
 * Eingänge von Starter und Claude Code, wie sie die lokale Schnittstelle an den Kern weitergibt.
 * Meldungen zu unbekannten Tabs ignoriert der Kern, ebenso alle Meldungen, sobald die Zuordnungen
 * eingefroren sind.
 */
export interface ClaudeReceiver {
  /** Der Starter will Claude starten. Liefert die Startparameter; `null` heisst: unbekannter Tab. */
  claudeLaunch(request: ClaudeLaunchRequest): ClaudeLaunchResponse | null;
  /**
   * Der Starter fragt bei einem durchgereichten Aufruf mit Claude-Session nur nach dem Konto (Ticket 53), aufgelöst wie
   * bei `claudeLaunch`, ohne Zuordnung, Status oder Meldungen. `null` heisst: unbekannter Tab.
   */
  claudeAccount(request: ClaudeAccountRequest): ClaudeAccountResponse | null;
  /** Claude läuft, mit dieser Prozess-ID. */
  claudeStarted(tabId: string, pid: number): void;
  /** Claude hat sich beendet; Session-Kennung, soweit der Starter sie kennt. */
  claudeExit(tabId: string, sessionId: string | undefined, exitCode: number): void;
  /** Hook-Ereignis von Claude Code (`event` wie `hook_event_name`), mit den rohen Nutzdaten. */
  claudeHook(tabId: string, event: string, payload: unknown): void;
  /**
   * Was der Empfänger Claude auf ein Hook-Ereignis antwortet, bevor es verarbeitet wird; `undefined` heisst leer. Einzige
   * Ausnahme von der leeren Antwort: `SessionStart` bei eingeschalteter Einstellung „Offene Punkte“ (Ticket 22) liefert
   * die Anweisung als zusätzlichen Kontext. Nie Entscheidungsfelder.
   */
  claudeHookReply(tabId: string, event: string): object | undefined;
  /**
   * JSON der Statuszeile von Claude Code (Ticket 38), roh; Modell, Kosten und Limits für den Verbrauchsbalken. Claude
   * bekommt darauf immer eine leere Antwort und zeigt deshalb keine eigene Statuszeile.
   */
  claudeStatusLine(tabId: string, payload: unknown): void;
  /**
   * Aufruf eines Aufgaben-Werkzeugs über `POST /mcp` (Ticket 42), Tab aus `X-THub-Tab`, falls Claude ihn mitschickt.
   * Liefert den Text für das Modell, bei einem Fehler mit `isError`. Eine Änderung ist gespeichert, bevor die Antwort an
   * Claude geht.
   */
  claudeToolCall(tabId: string | undefined, name: string, args: unknown): ToolResult;
  /**
   * `claude auth login` im Anmelde-Tab ist zu Ende (Ticket 53), mit seinem Exit-Code (0 angemeldet, 130 abgebrochen).
   * Der Kern holt dann den Anmeldestand des Kontos neu.
   */
  claudeLoginExit(tabId: string, exitCode: number): void;
}

/** Die laufende lokale Schnittstelle, wie der Kern sie an Terminals und Starter weitergibt. */
export interface LocalApiInfo {
  /** Adresse, z.B. "http://127.0.0.1:51234"; kommt als THUB_API in jedes Terminal. */
  url: string;
  /** Pro App-Start zufällig; kommt als THUB_TOKEN in jedes Terminal. */
  token: string;
  /**
   * Die bei diesem Start geschriebene Hook-Datei, mit dem Eintrag `statusLine` für den Verbrauchsbalken (Ticket 38),
   * sofern es curl.exe gibt; seit Ticket 54 für jeden Start von Claude.
   */
  hookFile: string;
  /** Die bei diesem Start geschriebene MCP-Konfiguration `claude-mcp.json` mit dem Server `thub` (Ticket 42). */
  mcpConfig: string;
}

/** Was an einem Hook-Ereignis für die Zuordnung zählt. */
export interface HookFacts {
  event: string;
  sessionId?: string;
  /** Ordner, so wie Claude ihn meldet; kann ein 8.3-Kurzpfad sein. */
  cwd?: string;
  /** Grund bei `SessionEnd`. */
  reason?: string;
  /** Quelle bei `SessionStart`: `startup`, `resume`, `clear`, `compact`. */
  source?: string;
  /** Art bei `Notification`, z.B. `permission_prompt` oder `idle_prompt`. */
  notificationType?: string;
  /**
   * Text der fertigen Antwort bei `Stop`, für die offenen Punkte (Ticket 22). Bei `StopFailure` Claudes Text zum
   * API-Fehler, etwa „API Error: Connection lost mid-response. …“ (Ticket 49).
   */
  lastAssistantMessage?: string;
  /** Art des API-Fehlers bei `StopFailure` (`error`, etwa `server_error`, `rate_limit`; Ticket 49). */
  error?: string;
  /** Einzelheiten zum API-Fehler bei `StopFailure` (`error_details`), falls Claude sie mitschickt (Ticket 49). */
  errorDetails?: string;
  /**
   * Kennung des Agenten, aus dem das Ereignis kommt (`agent_id`, Ticket 37): bei `SubagentStart` und `SubagentStop` und
   * bei allen Ereignissen, die ein Agent auslöst (Werkzeuge, Rückfragen). Fehlt bei Ereignissen von Claude selbst.
   */
  agentId?: string;
  /**
   * Die laufenden Agenten im Hintergrund laut `background_tasks` (Einträge `type: "subagent"`, `status: "running"`), bei
   * `Stop` und `SubagentStop`. Fehlt, wenn das Ereignis keine Liste mitbringt.
   */
  runningAgents?: string[];
  /**
   * Bei `UserPromptSubmit` mit einer Meldung über eine Hintergrund-Aufgabe (`<task-notification>`): deren Kennung
   * (`<task-id>`). Bei einem Agenten ist das seine `agent_id`.
   */
  taskNotificationId?: string;
  /** Das Werkzeug bei `PreToolUse` (`tool_name`), für die angekündigte Rückfrage (`announcesQuestion`, Ticket 81). */
  toolName?: string;
}

/** Werkzeuge, auf deren `PreToolUse` immer eine Rückfrage an den Nutzer folgt: Fragen und der fertige Plan. */
const ASKING_TOOLS = new Set(['AskUserQuestion', 'ExitPlanMode']);

/**
 * Ob gleich eine Rückfrage erscheint (Ticket 81). Claude wartet auf die Antwort von `PreToolUse`, bevor es weitermacht;
 * was der Kern bis dahin beendet, ist sicher vor der Rückfrage zu Ende. `PermissionRequest` kommt dagegen erst mit ihr.
 */
export function announcesQuestion(hook: HookFacts): boolean {
  return hook.event === 'PreToolUse' && hook.toolName !== undefined && ASKING_TOOLS.has(hook.toolName);
}

/** `SessionEnd` mit diesen Gründen beendet Claude nicht: Es folgt ein `SessionStart` mit neuer Kennung. */
const SESSION_END_CONTINUES = new Set(['clear', 'resume']);

export function readHook(event: string, payload: unknown): HookFacts {
  const p = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
  const facts: HookFacts = {
    event,
    sessionId: nonEmpty(p.session_id),
    cwd: nonEmpty(p.cwd),
    reason: nonEmpty(p.reason),
    source: nonEmpty(p.source),
    notificationType: nonEmpty(p.notification_type),
    lastAssistantMessage: nonEmpty(p.last_assistant_message),
  };
  const agentId = nonEmpty(p.agent_id);
  if (agentId !== undefined) facts.agentId = agentId;
  const error = nonEmpty(p.error);
  if (error !== undefined) facts.error = error;
  const errorDetails = nonEmpty(p.error_details);
  if (errorDetails !== undefined) facts.errorDetails = errorDetails;
  if (Array.isArray(p.background_tasks)) facts.runningAgents = runningAgents(p.background_tasks);
  const taskId = event === 'UserPromptSubmit' ? taskNotificationId(p.prompt) : undefined;
  if (taskId !== undefined) facts.taskNotificationId = taskId;
  const toolName = event === 'PreToolUse' ? nonEmpty(p.tool_name) : undefined;
  if (toolName !== undefined) facts.toolName = toolName;
  return facts;
}

/** Die laufenden Agenten aus `background_tasks`; Befehle im Hintergrund (`type: "shell"`) zählen nicht. */
function runningAgents(tasks: unknown[]): string[] {
  const ids: string[] = [];
  for (const task of tasks) {
    if (typeof task !== 'object' || task === null) continue;
    const { id, type, status } = task as Record<string, unknown>;
    if (type === 'subagent' && status === 'running' && typeof id === 'string' && id !== '') ids.push(id);
  }
  return ids;
}

/** Die Kennung aus einer Meldung `<task-notification>…<task-id>…</task-id>`, die Claude als Prompt bekommt. */
function taskNotificationId(prompt: unknown): string | undefined {
  if (typeof prompt !== 'string' || !prompt.startsWith('<task-notification>')) return undefined;
  return nonEmpty(/<task-id>([^<]*)<\/task-id>/.exec(prompt)?.[1]?.trim());
}

/**
 * Ob das Ereignis eine Session beginnt: `SessionStart`, oder ein anderes Ereignis (ausser `SessionEnd`) mit einer
 * anderen Kennung als der gespeicherten. Das zweite gilt als Ersatz, falls `SessionStart` nicht ankam (etwa ohne
 * curl.exe), und wird danach normal verarbeitet. Ereignisse aus einem Agenten beginnen nie eine Session (Ticket 37).
 */
export function startsSession(link: PersistedClaudeLink | undefined, hook: HookFacts): boolean {
  if (hook.event === 'SessionEnd' || !hook.sessionId || hook.agentId !== undefined) return false;
  return hook.event === 'SessionStart' || hook.sessionId !== link?.sessionId;
}

/**
 * Zuordnung nach dem Start durch den Starter: Claude-Tab, unbestätigt, mit dem Konto, mit dem Claude startet (Ticket 53).
 * Das heutige Konto steht nicht darin: Ohne Angabe gilt es, so bleibt die Zuordnung mit nur einem Konto wie bisher.
 */
export function linkAfterLaunch(
  previous: PersistedClaudeLink | undefined,
  sessionId: string | undefined,
  cwd: string,
  accountId: string,
): PersistedClaudeLink {
  const link = withSession(previous, sessionId, cwd, false);
  if (accountId === STANDARD_ACCOUNT_ID) delete link.accountId;
  else link.accountId = accountId;
  return link;
}

/**
 * Zuordnung nach einem Hook-Ereignis; `undefined` heisst normales Terminal.
 * @param normalizeCwd macht aus dem gemeldeten Ordner den gespeicherten
 */
export function linkAfterHook(
  link: PersistedClaudeLink | undefined,
  hook: HookFacts,
  normalizeCwd: (raw: string) => string,
): PersistedClaudeLink | undefined {
  // Ereignisse aus einem Agenten ändern die Zuordnung nie (Ticket 37).
  if (hook.agentId !== undefined) return link;
  if (hook.event === 'SessionEnd') {
    // Die Ausnahme nach einem von THub gestarteten Fortsetzen ohne SessionStart wendet der Kern an (Ticket 12):
    // Bis Claude sich meldet, gibt er SessionEnd gar nicht hierher weiter.
    return hook.reason !== undefined && SESSION_END_CONTINUES.has(hook.reason) ? link : undefined;
  }

  let next = link;
  // SessionStart übernimmt Kennung und Ordner. Ein anderes Ereignis mit einer neuen Kennung zählt genauso,
  // falls SessionStart nicht ankam (etwa ohne curl.exe).
  if (startsSession(link, hook)) {
    const cwd = hook.cwd ? normalizeCwd(hook.cwd) : (link?.cwd ?? '');
    next = withSession(link, hook.sessionId, cwd, true);
  }
  if (hook.event === 'UserPromptSubmit' && next && !next.hadPrompt) next = { ...next, hadPrompt: true };
  return next;
}

export function sameLink(a: PersistedClaudeLink | undefined, b: PersistedClaudeLink | undefined): boolean {
  if (!a || !b) return a === b;
  return (
    a.sessionId === b.sessionId &&
    a.cwd === b.cwd &&
    a.confirmed === b.confirmed &&
    a.hadPrompt === b.hadPrompt &&
    a.accountId === b.accountId
  );
}

/**
 * Ordner, wie ihn Starter oder Claude melden, in gespeicherter Form: Windows-Schreibweise ohne
 * abschliessenden Trenner, 8.3-Kurznamen aufgelöst.
 * @param longPath löst Kurznamen auf (Port „System“)
 */
export function normalizeDirectory(raw: string, longPath: (dir: string) => string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  let dir = path.win32.normalize(trimmed);
  if (!/^[a-z]:\\$/i.test(dir)) dir = dir.replace(/\\+$/, '');
  return longPath(dir);
}

function withSession(
  previous: PersistedClaudeLink | undefined,
  sessionId: string | undefined,
  cwd: string,
  confirmed: boolean,
): PersistedClaudeLink {
  const link: PersistedClaudeLink = {
    cwd,
    confirmed,
    // „Hatte Prompt“ gehört zur Session: Bei einer neuen Kennung beginnt es von vorn.
    hadPrompt: sessionId !== undefined && previous?.sessionId === sessionId && previous.hadPrompt,
  };
  if (sessionId) link.sessionId = sessionId;
  // Das Konto gehört zum Claude-Prozess (Ticket 53): Auch eine neue Kennung (`/clear`) läuft im selben Ordner weiter.
  if (previous?.accountId !== undefined) link.accountId = previous.accountId;
  return link;
}

function nonEmpty(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}
