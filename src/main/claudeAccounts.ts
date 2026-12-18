// Port „Claude-Konten“ (Ticket 53) im Hauptprozess: die Ordner der weiteren Konten im Datenordner, ihr Anmeldestand über
// `claude auth status --json` und das Abmelden über `claude auth logout`. Lädt nie Electron; Datenordner, Umgebung,
// Dateisystem und Prozessaufruf bekommt er hineingereicht, damit die Tests ihn ohne echtes Claude prüfen.
//
// Befunde aus Ticket 52 (docs/spikes/claude-hooks.md, „Claude-Konten (Ticket 52)“):
// - `claude auth status --json` liefert JSON, auch mit Exit-Code 1 (nicht angemeldet): `loggedIn`, `email`, `orgName`;
//   die beiden letzten können fehlen oder `null` sein. Rund 0,3 s, ohne Netz. Der erste Aufruf legt im Ordner eines
//   neuen Kontos `.claude.json` an; das ist erwartet.
// - Die Dateien von Claude (`.credentials.json`, `oauthAccount`) liest THub nie: Ihr Format ist nicht dokumentiert, und
//   unter Windows kann die Anmeldung in der Anmeldeverwaltung von Windows liegen.
// - Ausnahme seit Ticket 81: `voice` in der dokumentierten settings.json des Kontos, nur lesend (`voiceMode`, `voiceAutoSubmit`).
// - `claude auth logout` endet mit 0, auch wenn Anthropic den Widerruf nicht bestätigt; die Warnung steht dann auf stdout.

import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { extraAccountNumber, STANDARD_ACCOUNT_ID } from '../shared/accounts';
import type { AccountStatus, ClaudeAccounts, LogoutResult, VoiceMode } from './workspace/ports';

/** Der Unterordner des Datenordners für die Ordner der weiteren Konten, je benannt nach der Kennung. */
export const ACCOUNTS_FOLDER_NAME = 'claude-konten';
/** So lange darf `claude auth status` brauchen; danach bleibt der Stand unbekannt. */
export const STATUS_TIMEOUT_MS = 10_000;
/** So lange darf `claude auth logout` brauchen; es versucht dabei, die Anmeldung bei Anthropic zu widerrufen. */
export const LOGOUT_TIMEOUT_MS = 30_000;
/**
 * Im Testmodus der Ordner des heutigen Kontos unter `claude-konten` des Test-Datenordners: `claude auth` (Anmeldestand,
 * Anmelden, Abmelden) und das Übernehmen laufen dort, nie gegen den echten `.claude` des Nutzers.
 */
export const TEST_STANDARD_FOLDER_NAME = 'standard-testmodus';
/** Was „Einstellungen und persönliche CLAUDE.md übernehmen“ kopiert, sonst nichts. */
export const COPIED_FILES: readonly string[] = ['settings.json', 'CLAUDE.md'];

/** Wie ein Aufruf von `claude` endete. */
export interface ProcessResult {
  /** `null`, wenn der Prozess nicht starten konnte oder beendet wurde. */
  exitCode: number | null;
  stdout: string;
  stderr: string;
  /** Die Zeitgrenze ist abgelaufen; der Prozess wurde beendet. */
  timedOut: boolean;
}

/** Startet ein Programm mit dieser Umgebung und wartet höchstens `timeoutMs` auf sein Ende. */
export type RunProcess = (
  file: string,
  args: string[],
  options: { env: Record<string, string>; timeoutMs: number },
) => Promise<ProcessResult>;

/** Was der Port am Dateisystem tut. */
export interface AccountFiles {
  /** Legt einen Ordner samt fehlenden Elternordnern an. */
  mkdir(dir: string): void;
  /** Ob es diesen Ordner (oder eine Datei dieses Namens) gibt. */
  exists(path: string): boolean;
  copyFile(from: string, to: string): void;
  isFile(file: string): boolean;
  /** Der Inhalt als UTF-8; wirft, wenn es die Datei nicht gibt oder sie sich nicht lesen lässt. */
  readFile(file: string): string;
}

export interface ClaudeAccountsOptions {
  /** Der Datenordner von THub (im Testmodus unter `THUB_TEST_DATA_DIR`). */
  dataDir: string;
  /**
   * Der heutige Konfigurationsordner: `CLAUDE_CONFIG_DIR` aus der Umgebung von THub, sonst `%USERPROFILE%\.claude`.
   * Aus ihm übernimmt der Port settings.json und CLAUDE.md, wenn das heutige Konto das Standard-Konto ist; er ändert dort
   * nie etwas. Im Testmodus gilt stattdessen `claude-konten\standard-testmodus` im Test-Datenordner.
   */
  standardDir: string;
  /** Die Umgebung für `claude`, wie sie auch die Shells bekommen. */
  env: () => Record<string, string>;
  /**
   * Testmodus: Das heutige Konto läuft für `claude auth` und das Übernehmen mit einem Ordner unter dem Test-Datenordner
   * (`TEST_STANDARD_FOLDER_NAME`); jeder Aufruf steht in der Ausgabe.
   */
  testMode: boolean;
  /** Prozessaufruf; Standard: `runProcess`. */
  run?: RunProcess;
  /** Dateisystem; Standard: node:fs. */
  files?: AccountFiles;
  /** Findet `claude`; Standard: im PATH der Umgebung, claude.exe vor claude.cmd. */
  findClaude?: (env: Record<string, string>) => string | null;
  /** Zeilen für die Ausgabe; Standard: `console.log`. */
  log?: (line: string) => void;
}

export function createClaudeAccounts(options: ClaudeAccountsOptions): ClaudeAccounts {
  return new ProcessClaudeAccounts(options);
}

class ProcessClaudeAccounts implements ClaudeAccounts {
  private readonly root: string;
  /** Der heutige Ordner, aus dem das Übernehmen liest; im Testmodus der unter dem Test-Datenordner. */
  private readonly standardDir: string;
  private readonly run: RunProcess;
  private readonly files: AccountFiles;
  private readonly findClaude: (env: Record<string, string>) => string | null;
  private readonly log: (line: string) => void;

  constructor(private readonly options: ClaudeAccountsOptions) {
    this.root = path.win32.join(options.dataDir, ACCOUNTS_FOLDER_NAME);
    this.standardDir = options.testMode ? path.win32.join(this.root, TEST_STANDARD_FOLDER_NAME) : options.standardDir;
    this.run = options.run ?? runProcess;
    this.files = options.files ?? nodeFiles;
    this.findClaude = options.findClaude ?? ((env) => findClaudeInPath(pathOf(env), (f) => fs.existsSync(f), env));
    this.log = options.log ?? ((line) => console.log(line));
  }

  folder(accountId: string): string {
    // Nur Kennungen wie `k1`: So liegt der Ordner immer im Datenordner, nie daneben.
    if (extraAccountNumber(accountId) === null) throw new Error(`Keine Kennung eines weiteren Kontos: ${accountId}`);
    const folder = path.win32.join(this.root, accountId);
    if (!isInside(this.options.dataDir, folder)) throw new Error(`Ordner ausserhalb des Datenordners: ${folder}`);
    return folder;
  }

  exists(accountId: string): boolean {
    return this.files.exists(this.folder(accountId));
  }

  authDir(accountId: string): string | undefined {
    if (accountId !== STANDARD_ACCOUNT_ID) return this.folder(accountId);
    return this.options.testMode ? this.standardDir : undefined;
  }

  create(accountId: string, copyFrom?: string): void {
    const target = this.folder(accountId);
    // Nie einen Ordner übernehmen, den es schon gibt: Er gehörte einem früheren Konto, samt Anmeldung und Verlauf.
    if (this.files.exists(target)) throw new Error(`Den Ordner ${target} gibt es schon.`);
    this.files.mkdir(target);
    const copied: string[] = [];
    if (copyFrom !== undefined) {
      const source = copyFrom === STANDARD_ACCOUNT_ID ? this.standardDir : this.folder(copyFrom);
      for (const name of COPIED_FILES) {
        const from = path.win32.join(source, name);
        if (!this.files.isFile(from)) continue;
        this.files.copyFile(from, path.win32.join(target, name));
        copied.push(name);
      }
    }
    if (this.options.testMode) {
      const extra = copied.length > 0 ? `, übernommen: ${copied.join(', ')}` : '';
      this.log(`Testmodus: Claude-Konto ${accountId} angelegt in ${target}${extra}.`);
    }
  }

  async status(accountId: string): Promise<AccountStatus | null> {
    const result = await this.claude(accountId, ['auth', 'status', '--json'], STATUS_TIMEOUT_MS);
    if (!result || result.timedOut) return null;
    return readAuthStatus(result.stdout);
  }

  async logout(accountId: string): Promise<LogoutResult> {
    const result = await this.claude(accountId, ['auth', 'logout'], LOGOUT_TIMEOUT_MS);
    if (!result) return { ok: false, message: 'claude wurde nicht gefunden.' };
    if (result.timedOut) return { ok: false, message: `Claude hat nicht innert ${LOGOUT_TIMEOUT_MS / 1000} s geantwortet.` };
    return readLogout(result);
  }

  voiceMode(accountId: string): VoiceMode {
    return readVoiceMode(this.settingsText(accountId));
  }

  voiceAutoSubmit(accountId: string): boolean {
    return readVoiceAutoSubmit(this.settingsText(accountId));
  }

  /** Die settings.json des Kontos; leer, wenn es keine gibt: Dann war das Diktat dort nie eingeschaltet. */
  private settingsText(accountId: string): string {
    try {
      const dir = accountId === STANDARD_ACCOUNT_ID ? this.standardDir : this.folder(accountId);
      return this.files.readFile(path.win32.join(dir, 'settings.json'));
    } catch {
      return '';
    }
  }

  /**
   * Ruft `claude` mit diesen Argumenten auf, mit `CLAUDE_CONFIG_DIR` aus `authDir`: für ein weiteres Konto sein Ordner,
   * für das heutige die unveränderte Umgebung (im Testmodus der Ordner unter dem Test-Datenordner). `null`, wenn es
   * `claude` nicht gibt.
   */
  private async claude(accountId: string, args: string[], timeoutMs: number): Promise<ProcessResult | null> {
    const env = { ...this.options.env() };
    const dir = this.authDir(accountId);
    if (dir !== undefined) {
      for (const key of Object.keys(env)) if (key.toUpperCase() === 'CLAUDE_CONFIG_DIR') delete env[key];
      env.CLAUDE_CONFIG_DIR = dir;
    }
    const claude = this.findClaude(env);
    if (!claude) {
      if (this.options.testMode) this.log(`Testmodus: claude ${args.join(' ')} (${accountId}): claude wurde nicht gefunden.`);
      return null;
    }
    const result = await this.run(claude, args, { env, timeoutMs });
    if (this.options.testMode) {
      const end = result.timedOut ? 'Zeitgrenze abgelaufen' : `Exit-Code ${result.exitCode}`;
      this.log(`Testmodus: claude ${args.join(' ')} (${accountId}) → ${end}.`);
    }
    return result;
  }
}

/**
 * Der Anmeldestand aus der Ausgabe von `claude auth status --json`: `loggedIn` als Wahrheitswert, dazu `email` und
 * `orgName`, wenn sie Text sind. `null`, wenn die Ausgabe kein solches JSON ist. Eine Zeile vor dem JSON (etwa
 * „Proxy: …“) schadet nicht.
 */
export function readAuthStatus(stdout: string): AccountStatus | null {
  const json = parseJsonObject(stdout);
  if (!json || typeof json.loggedIn !== 'boolean') return null;
  const status: AccountStatus = { loggedIn: json.loggedIn };
  if (typeof json.email === 'string' && json.email.trim() !== '') status.email = json.email.trim();
  if (typeof json.orgName === 'string' && json.orgName.trim() !== '') status.orgName = json.orgName.trim();
  return status;
}

/**
 * Das Diktat aus dem Text einer settings.json (Ticket 81): `"voice": {"enabled": true, "mode": "hold"}`. Ohne `mode` gilt
 * `hold`, der Standard von Claude Code. Ohne `voice.enabled` zählt das ältere `"voiceEnabled": true`, das Claude Code
 * weiter liest; sind beide gesetzt, gilt `voice.enabled`. Alles andere, auch unlesbares JSON und ein unbekannter Modus,
 * heisst `off`: Dann füllte die Leertaste nur die Eingabe.
 */
export function readVoiceMode(text: string): VoiceMode {
  const settings = readSettings(text);
  const voice = isObject(settings.voice) ? settings.voice : {};
  if ((voice.enabled ?? settings.voiceEnabled) !== true) return 'off';
  if (voice.mode === undefined) return 'hold';
  return voice.mode === 'hold' || voice.mode === 'tap' ? voice.mode : 'off';
}

/** Ob Claude diktierten Text selbst abschickt (Ticket 83): `"voice": {"autoSubmit": true}`, Standard aus. */
export function readVoiceAutoSubmit(text: string): boolean {
  const { voice } = readSettings(text);
  return isObject(voice) && voice.autoSubmit === true;
}

/** Eine settings.json; leer, wenn sie unlesbar ist. */
function readSettings(text: string): Record<string, unknown> {
  try {
    // Manche Editoren stellen ein BOM voran; JSON.parse lehnt es ab.
    const settings: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
    return isObject(settings) ? settings : {};
  } catch {
    return {};
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Wie `claude auth logout` endete: Exit-Code 0 heisst abgemeldet; steht dabei etwas anderes als „Successfully logged
 * out …“ auf stdout (etwa „Logged out on this computer, but Anthropic didn't confirm the login was revoked …“), ist das
 * eine Warnung. Ein anderer Exit-Code ist ein Fehler mit Claudes Text.
 */
export function readLogout(result: ProcessResult): LogoutResult {
  const out = withoutProxyLines(result.stdout);
  if (result.exitCode === 0) {
    if (out === '' || /^Successfully logged out\b/i.test(out)) return { ok: true };
    return { ok: true, warning: out };
  }
  const text = [out, withoutProxyLines(result.stderr)].filter(Boolean).join('\n');
  return { ok: false, message: text || `Exit-Code ${result.exitCode ?? 'unbekannt'}` };
}

/** Der Text ohne Zeilen „Proxy: …“, die Claude bei gesetztem Proxy voranstellt, getrimmt. */
function withoutProxyLines(text: string): string {
  return text
    .split(/\r?\n/)
    .filter((line) => !/^Proxy:/.test(line.trim()))
    .join('\n')
    .trim();
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  for (const candidate of [trimmed, start >= 0 && end > start ? trimmed.slice(start, end + 1) : '']) {
    if (!candidate) continue;
    try {
      const value: unknown = JSON.parse(candidate);
      if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value as Record<string, unknown>;
    } catch {
      // nächster Versuch
    }
  }
  return null;
}

/**
 * `claude` im PATH wie der Starter: in jedem Ordner zuerst claude.exe, dann claude.cmd, nie claude.ps1; `%NAME%` in einem
 * Eintrag wird aus `env` eingesetzt.
 * @param isFile ob es diese Datei gibt
 */
export function findClaudeInPath(
  pathValue: string,
  isFile: (file: string) => boolean,
  env: Record<string, string> = {},
): string | null {
  for (const entry of pathValue.split(';')) {
    const dir = expandVariables(entry.trim().replace(/^"|"$/g, ''), env);
    if (!dir) continue;
    for (const name of ['claude.exe', 'claude.cmd']) {
      const candidate = path.win32.join(dir, name);
      if (isFile(candidate)) return candidate;
    }
  }
  return null;
}

/**
 * Setzt `%NAME%` aus der Umgebung ein, ohne Unterschied von Gross- und Kleinschreibung, wie `ExpandEnvironmentVariables`
 * im Starter; unbekannte Namen bleiben stehen.
 */
function expandVariables(text: string, env: Record<string, string>): string {
  return text.replace(/%([^%]+)%/g, (whole, name: string) => {
    const key = Object.keys(env).find((k) => k.toUpperCase() === name.toUpperCase());
    return key === undefined ? whole : env[key];
  });
}

/** Der PATH einer Umgebung; unter Windows heisst die Variable meist `Path`. */
function pathOf(env: Record<string, string>): string {
  const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH');
  return key ? env[key] : '';
}

/** Ob `child` im Ordner `parent` liegt (oder er selbst ist), ohne Unterschied von Gross- und Kleinschreibung. */
export function isInside(parent: string, child: string): boolean {
  const relative = path.win32.relative(path.win32.resolve(parent), path.win32.resolve(child));
  return relative === '' || (!relative.startsWith('..') && !path.win32.isAbsolute(relative));
}

const nodeFiles: AccountFiles = {
  mkdir: (dir) => fs.mkdirSync(dir, { recursive: true }),
  exists: (file) => fs.existsSync(file),
  copyFile: (from, to) => fs.copyFileSync(from, to),
  readFile: (file) => fs.readFileSync(file, 'utf8'),
  isFile: (file) => {
    try {
      return fs.statSync(file).isFile();
    } catch {
      return false;
    }
  },
};

/**
 * Startet `claude` ohne Fenster und ohne Eingabe, sammelt die Ausgabe als UTF-8 und beendet den Prozessbaum, wenn die
 * Zeitgrenze abläuft. Eine claude.cmd (npm) läuft über cmd.exe, weil Node Batch-Dateien nicht direkt startet.
 */
export function runProcess(
  file: string,
  args: string[],
  { env, timeoutMs }: { env: Record<string, string>; timeoutMs: number },
): Promise<ProcessResult> {
  return new Promise((resolve) => {
    const isBatch = /\.(cmd|bat)$/i.test(file);
    const child = isBatch
      ? spawn(env.ComSpec || process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `""${file}" ${args.join(' ')}"`], {
          env,
          windowsHide: true,
          windowsVerbatimArguments: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        })
      : spawn(file, args, { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let done = false;
    const finish = (exitCode: number | null, timedOut: boolean, extra = ''): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({
        exitCode,
        stdout: Buffer.concat(stdout).toString('utf8'),
        stderr: Buffer.concat(stderr).toString('utf8') + extra,
        timedOut,
      });
    };
    const timer = setTimeout(() => {
      if (child.pid !== undefined) {
        spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {});
      }
      finish(null, true);
    }, timeoutMs);
    child.stdout?.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr?.on('data', (chunk: Buffer) => stderr.push(chunk));
    child.on('error', (err) => finish(null, false, String(err)));
    child.on('close', (code) => finish(code, false));
  });
}
