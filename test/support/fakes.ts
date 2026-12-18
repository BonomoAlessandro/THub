// Nachgemachte Ports für die Kern-Tests. Nachgemacht wird nur an den Systemgrenzen, nie im Kern.

import type {
  AccountStatus,
  AppWindow,
  Autostart,
  CancelTimer,
  ClaudeAccounts,
  Clock,
  CloseNotification,
  DisplayInfo,
  HostSystem,
  KeepAwake,
  KeepAwakeLevel,
  LoginItem,
  LoginItemOrder,
  LogoutResult,
  NotificationContent,
  Notifications,
  ProcessInfo,
  ProcessProbe,
  StartOrder,
  StateStorage,
  TabHistory,
  TaskFileLoad,
  TaskStorage,
  TerminalBackend,
  TerminalListener,
  VoiceMode,
} from '../../src/main/workspace/ports';
import type { PersistedState } from '../../src/main/workspace/schema';
import type { TaskFile } from '../../src/main/workspace/taskSchema';

// ---------- Terminal-Backend ----------

export interface RecordedStart {
  tabId: string;
  order: StartOrder;
  pid: number;
}

/**
 * Zeichnet Startaufträge auf und lässt den Test rohe Ausgabestücke und Prozessende einspeisen.
 * Wie beim echten Backend meldet auch ein beendeter (kill) Prozess sein Ende.
 */
export class FakeTerminalBackend implements TerminalBackend {
  readonly starts: RecordedStart[] = [];
  readonly writes: { tabId: string; data: string }[] = [];
  readonly resizes: { tabId: string; cols: number; rows: number }[] = [];
  readonly kills: string[] = [];
  killAllCalls = 0;
  private readonly running = new Map<string, TerminalListener>();
  private nextPid = 1000;
  private readonly chosenPids: number[] = [];
  private startError: Error | null = null;

  start(tabId: string, order: StartOrder, listener: TerminalListener): number {
    if (this.startError) throw this.startError;
    if (this.running.has(tabId)) throw new Error(`Für diesen Tab läuft bereits eine Shell: ${tabId}`);
    const pid = this.chosenPids.shift() ?? this.nextPid++;
    this.running.set(tabId, listener);
    this.starts.push({ tabId, order: structuredClone(order), pid });
    return pid;
  }

  write(tabId: string, data: string): void {
    this.writes.push({ tabId, data });
  }

  resize(tabId: string, cols: number, rows: number): void {
    this.resizes.push({ tabId, cols, rows });
  }

  kill(tabId: string): void {
    this.kills.push(tabId);
    this.exit(tabId, 1);
  }

  killAll(_timeoutMs: number): Promise<void> {
    this.killAllCalls++;
    for (const tabId of [...this.running.keys()]) this.exit(tabId, 1);
    return Promise.resolve();
  }

  // ---------- Steuerung durch den Test ----------

  /** Die Shell des Tabs gibt ein rohes Stück Ausgabe aus. */
  output(tabId: string, chunk: string): void {
    const listener = this.running.get(tabId);
    if (!listener) throw new Error(`Keine laufende Shell für ${tabId}`);
    listener.data(chunk);
  }

  /** Die Shell des Tabs beendet sich. */
  exit(tabId: string, exitCode: number): void {
    const listener = this.running.get(tabId);
    if (!listener) return;
    this.running.delete(tabId);
    listener.exit(exitCode);
  }

  /** Die nächsten Starts melden diese Prozess-IDs, etwa die aus einem aufgezeichneten Prozessbaum. */
  usePids(...pids: number[]): void {
    this.chosenPids.push(...pids);
  }

  /** Der nächste Start scheitert mit dieser Meldung (bis `failStarts(null)`). */
  failStarts(message: string | null): void {
    this.startError = message === null ? null : new Error(message);
  }

  isRunning(tabId: string): boolean {
    return this.running.has(tabId);
  }

  startsFor(tabId: string): RecordedStart[] {
    return this.starts.filter((s) => s.tabId === tabId);
  }
}

// ---------- Speicher ----------

/**
 * Speicher im Arbeitsspeicher. `stored` ist der Zustand, `histories` der Verlauf pro Tab, so wie
 * beides „auf der Platte“ liegt.
 */
export class MemoryStorage implements StateStorage {
  stored: unknown;
  saves = 0;
  flushes = 0;
  readonly histories = new Map<string, TabHistory>();

  /** @param initial roher gespeicherter Zustand, z.B. eine Datei der Version 1 */
  constructor(initial: unknown = null) {
    this.stored = structuredClone(initial);
  }

  loadState(): unknown {
    return structuredClone(this.stored);
  }

  saveState(state: PersistedState): void {
    this.stored = structuredClone(state);
    this.saves++;
  }

  flush(): void {
    this.flushes++;
  }

  loadHistory(tabId: string): TabHistory | null {
    const history = this.histories.get(tabId);
    return history ? structuredClone(history) : null;
  }

  saveHistory(tabId: string, history: TabHistory): void {
    this.histories.set(tabId, structuredClone(history));
  }

  deleteHistory(tabId: string): void {
    this.histories.delete(tabId);
  }
}

// ---------- Aufgaben-Speicher ----------

/**
 * Aufgaben-Speicher im Arbeitsspeicher (Ticket 42). `stored` ist der rohe Inhalt von `aufgaben.json`, so wie er „auf der
 * Platte“ liegt; `null` heisst: keine Datei. Gespeichert wird sofort, `flushes` zählt das sofortige Schreiben.
 */
export class MemoryTaskStorage implements TaskStorage {
  stored: unknown;
  saves = 0;
  flushes = 0;

  /** @param initial roher Inhalt der Datei vor dem ersten Start; ohne Angabe gibt es keine Datei */
  constructor(initial: unknown = null) {
    this.stored = structuredClone(initial);
  }

  load(): TaskFileLoad {
    return this.stored === null ? { kind: 'missing' } : { kind: 'loaded', content: structuredClone(this.stored) };
  }

  save(file: TaskFile): void {
    this.stored = structuredClone(file);
    this.saves++;
  }

  flush(): void {
    this.flushes++;
  }
}

// ---------- Uhr ----------

/** Steuerbare Uhr: Die Zeit läuft nur mit `advance` und `jump`. */
export class FakeClock implements Clock {
  private time: number;
  private seq = 0;
  private timers: { due: number; seq: number; callback: () => void }[] = [];

  constructor(start = Date.UTC(2026, 10, 19, 8, 0, 0)) {
    this.time = start;
  }

  now(): number {
    return this.time;
  }

  schedule(ms: number, callback: () => void): CancelTimer {
    const timer = { due: this.time + Math.max(0, ms), seq: this.seq++, callback };
    this.timers.push(timer);
    return () => {
      this.timers = this.timers.filter((t) => t !== timer);
    };
  }

  /** Lässt die Zeit laufen und ruft fällige Zeitgeber der Reihe nach auf. */
  advance(ms: number): void {
    const target = this.time + ms;
    for (;;) {
      const due = this.timers
        .filter((t) => t.due <= target)
        .sort((a, b) => a.due - b.due || a.seq - b.seq)[0];
      if (!due) break;
      this.timers = this.timers.filter((t) => t !== due);
      this.time = due.due;
      due.callback();
    }
    this.time = target;
  }

  /**
   * Stellt die Uhr vor, ohne Zeitgeber auszulösen, wie ein Ruhezustand oder eine Zeitumstellung (Ticket 47): Wartende
   * Zeitgeber behalten ihre restliche Wartezeit und laufen erst mit `advance` ab, so wie der Zeitgeber von Node, der die
   * Zeit im Ruhezustand nicht mitzählt. `advance` dagegen löst alle aus, die dazwischen fällig werden.
   */
  jump(ms: number): void {
    this.time += ms;
    for (const timer of this.timers) timer.due += ms;
  }

  pendingTimers(): number {
    return this.timers.length;
  }

  /** Die restlichen Wartezeiten der wartenden Zeitgeber in ms (Ticket 47: keiner plant über die Minutenprüfung hinaus). */
  pendingDelays(): number[] {
    return this.timers.map((t) => t.due - this.time);
  }
}

// ---------- Benachrichtigungen ----------

/** Eine Windows-Benachrichtigung, wie sie der nachgemachte Port aufzeichnet. */
export interface RecordedNotification extends NotificationContent {
  /** Der Kern hat sie geschlossen. */
  closed: boolean;
  /** Ein Klick des Nutzers auf die Benachrichtigung. Nach dem Schliessen kommt keiner mehr an. */
  click(): void;
}

/**
 * Zeichnet die Windows-Benachrichtigungen auf (Ticket 47): gezeigte, mit ihrem Titel und Text, und ob der Kern sie
 * geschlossen hat; ein Klick lässt sich einspeisen.
 */
export class FakeNotifications implements Notifications {
  readonly shown: RecordedNotification[] = [];

  show(content: NotificationContent, clicked: () => void): CloseNotification {
    const notification: RecordedNotification = {
      title: content.title,
      body: content.body,
      closed: false,
      click: () => {
        if (!notification.closed) clicked();
      },
    };
    this.shown.push(notification);
    return () => {
      notification.closed = true;
    };
  }

  /** Die gezeigten, die noch nicht geschlossen sind. */
  open(): RecordedNotification[] {
    return this.shown.filter((n) => !n.closed);
  }
}

// ---------- Fenster ----------

/** Zählt, wie oft der Kern das Fenster nach vorne holt (Ticket 47). */
export class FakeWindow implements AppWindow {
  fronts = 0;
  /** Ticket 66: Ist die Bremse der Oberfläche gerade gelöst, und wie oft wurde sie gelöst bzw. wieder gesetzt? */
  throttleReleased = false;
  throttleReleases = 0;
  throttleRestores = 0;
  /** Wie viele sie gerade gelöst halten (Spiegel, Aufnahme): Gelöst ist sie, solange einer sie braucht (Ticket 81). */
  private throttleHolders = 0;

  bringToFront(): void {
    this.fronts++;
  }

  releaseThrottle(): () => void {
    this.throttleHolders++;
    this.throttleReleased = true;
    this.throttleReleases++;
    let held = true;
    return () => {
      if (!held) throw new Error('Die Bremse ist schon wieder gesetzt.');
      held = false;
      this.throttleHolders--;
      this.throttleReleased = this.throttleHolders > 0;
      this.throttleRestores++;
    };
  }
}

// ---------- Prozess-Sonde ----------

/**
 * Steuerbare Prozess-Sonde: liefert die Prozessliste und die Konsolen-Hosts, die der Test gesetzt hat. Mit
 * `hold()` bleibt eine Abfrage hängen, bis der Test sie mit `release()` beantwortet. Beendete Prozesse zeichnet sie
 * auf (`terminated`) und nimmt sie aus der Liste.
 */
export class FakeProcessProbe implements ProcessProbe {
  processes: ProcessInfo[] = [];
  queries = 0;
  /** Prozesse, die der Kern beendet hat, in der Reihenfolge der Aufträge. */
  readonly terminated: ProcessInfo[] = [];
  /** Prozess-IDs, deren Konsolen-Host der Kern abgefragt hat, in der Reihenfolge der Abfragen. */
  readonly hostQueries: number[] = [];
  private readonly hosts = new Map<number, number>();
  private held: (() => void)[] | null = null;

  set(processes: ProcessInfo[]): void {
    this.processes = processes;
  }

  /** Der Konsolen-Host dieses Prozesses; ohne Angabe ist er nicht lesbar (`null`). */
  setConsoleHost(pid: number, host: number): void {
    this.hosts.set(pid, host);
  }

  snapshot(): Promise<ProcessInfo[]> {
    this.queries++;
    const answer = () => structuredClone(this.processes);
    if (!this.held) return Promise.resolve(answer());
    const held = this.held;
    return new Promise((resolve) => held.push(() => resolve(answer())));
  }

  consoleHost(pid: number): number | null {
    this.hostQueries.push(pid);
    return this.hosts.get(pid) ?? null;
  }

  terminate(processes: ProcessInfo[]): void {
    this.terminated.push(...structuredClone(processes));
    const gone = new Set(processes.map((p) => `${p.pid}:${p.startTime}`));
    this.processes = this.processes.filter((p) => !gone.has(`${p.pid}:${p.startTime}`));
  }

  /** Prozess-IDs der beendeten Prozesse, in der Reihenfolge der Aufträge. */
  terminatedPids(): number[] {
    return this.terminated.map((p) => p.pid);
  }

  /** Abfragen bleiben ab jetzt hängen. */
  hold(): void {
    this.held ??= [];
  }

  /** Beantwortet hängende Abfragen mit der aktuellen Liste; danach antwortet die Sonde wieder sofort. */
  release(): void {
    const held = this.held ?? [];
    this.held = null;
    for (const answer of held) answer();
  }
}

// ---------- System ----------

export interface FakeSystemOptions {
  homeDir?: string;
  /** Ohne Angabe der letzte Teil des Benutzerordners, wie bei einem Windows-Konto meist. */
  userName?: string;
  /** Vorhandene Ordner; der Benutzerordner ist immer vorhanden. */
  directories?: string[];
  displays?: DisplayInfo[];
  /** 8.3-Kurzpfade und ihre Langform, z.B. `{ 'C:\\Users\\ANNA~1': 'C:\\Users\\anna.mueller' }`. */
  shortPaths?: Record<string, string>;
  /** Vorhandene Dateien (Ticket 42), etwa eine verwaltete `managed-mcp.json`. */
  files?: string[];
}

export const PRIMARY_DISPLAY: DisplayInfo = {
  bounds: { x: 0, y: 0, width: 1920, height: 1080 },
  workArea: { x: 0, y: 0, width: 1920, height: 1040 },
  primary: true,
};

/** Nachgemachtes System mit einer Liste vorhandener Ordner (Windows-Pfade, ohne Gross/klein). */
export class FakeSystem implements HostSystem {
  private readonly home: string;
  private readonly user: string;
  private readonly dirs = new Set<string>();
  private screens: DisplayInfo[];
  private readonly shortPaths: Record<string, string>;
  private readonly files = new Set<string>();

  constructor(options: FakeSystemOptions = {}) {
    this.home = options.homeDir ?? 'C:\\Users\\tester';
    this.user = options.userName ?? this.home.split('\\').filter(Boolean).pop() ?? 'tester';
    this.screens = options.displays ?? [PRIMARY_DISPLAY];
    this.shortPaths = options.shortPaths ?? {};
    this.addDirectory(this.home);
    for (const dir of options.directories ?? []) this.addDirectory(dir);
    for (const file of options.files ?? []) this.addFile(file);
  }

  addFile(file: string): void {
    this.files.add(dirKey(file));
  }

  removeFile(file: string): void {
    this.files.delete(dirKey(file));
  }

  fileExists(file: string): boolean {
    return this.files.has(dirKey(file));
  }

  /** `.git` als Ordner (`directories`) oder als Datei (`files`), wie bei einem Worktree (Ticket 43). */
  hasDotGit(dir: string): boolean {
    const dotGit = `${dir.replace(/[\\/]+$/, '')}\\.git`;
    return this.directoryExists(dotGit) || this.fileExists(dotGit);
  }

  addDirectory(dir: string): void {
    this.dirs.add(dirKey(dir));
  }

  removeDirectory(dir: string): void {
    this.dirs.delete(dirKey(dir));
  }

  setDisplays(displays: DisplayInfo[]): void {
    this.screens = displays;
  }

  directoryExists(dir: string): boolean {
    return this.dirs.has(dirKey(dir));
  }

  homeDir(): string {
    return this.home;
  }

  userName(): string {
    return this.user;
  }

  displays(): DisplayInfo[] {
    return structuredClone(this.screens);
  }

  /** Ersetzt einen bekannten Kurzpfad am Anfang durch seine Langform, wie GetLongPathName. */
  longPath(path: string): string {
    for (const [short, long] of Object.entries(this.shortPaths)) {
      const key = dirKey(short);
      const candidate = dirKey(path);
      if (candidate === key || candidate.startsWith(`${key}\\`)) return long + path.slice(short.length);
    }
    return path;
  }
}

function dirKey(dir: string): string {
  return dir.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
}

// ---------- Wachhalten ----------

/** Wann der nachgemachte Port Wachhalten scheitert: für eine Stufe der Fehler, mit dem er zurückweist, sonst nichts. */
export type KeepAwakeFailRule = (level: KeepAwakeLevel) => Error | undefined;

/**
 * Zeichnet jede Stufe auf, die der Kern dem Port Wachhalten meldet (Ticket 28). Mit `fail` weist er für die
 * gewünschten Stufen mit einem Fehler zurück (Ticket 31); die Antwort kommt wie beim echten Port erst nach dem Aufruf.
 */
export class FakeKeepAwake implements KeepAwake {
  readonly levels: KeepAwakeLevel[] = [];

  constructor(public fail: KeepAwakeFailRule | null = null) {}

  set(level: KeepAwakeLevel): Promise<void> {
    this.levels.push(level);
    const err = this.fail?.(level);
    return err ? Promise.reject(err) : Promise.resolve();
  }
}

// ---------- Claude-Konten ----------

/** Ein Aufruf des Ports „Claude-Konten“, wie ihn der nachgemachte Port aufzeichnet (Ticket 53). */
export type RecordedAccountCall =
  | { call: 'create'; accountId: string; copyFrom?: string }
  | { call: 'status'; accountId: string }
  | { call: 'logout'; accountId: string };

/**
 * Nachgemachter Port „Claude-Konten“ (Ticket 53): Der Ordner eines Kontos liegt unter einem festen Datenordner, Anlegen,
 * Abfragen und Abmelden werden aufgezeichnet. Den Anmeldestand je Konto stellt der Test ein (ohne Angabe nicht
 * angemeldet); mit `holdStatus` bleiben Abfragen hängen, bis `releaseStatus` sie beantwortet. Wie die Ordner auf der
 * Platte überdauern die angelegten einen Neustart.
 */
export class FakeClaudeAccounts implements ClaudeAccounts {
  readonly calls: RecordedAccountCall[] = [];
  /** Die angelegten Ordner; ein entferntes Konto lässt seinen liegen. */
  readonly folders = new Set<string>();
  /** Anmeldestand je Konto; `null` heisst unbekannt (Zeitgrenze, unlesbar). */
  readonly statuses = new Map<string, AccountStatus | null>();
  /** Was `logout` liefert; ohne Angabe abgemeldet ohne Warnung. */
  logoutResult: LogoutResult = { ok: true };
  /** Anlegen scheitert mit diesem Fehler. */
  createError: Error | null = null;
  /** Wie das Diktat je Konto eingestellt ist (Ticket 81); ohne Angabe `hold`. */
  readonly voiceModes = new Map<string, VoiceMode>();
  /** Konten, in denen Claude diktierten Text selbst abschickt (Ticket 83). */
  readonly voiceAutoSubmits = new Set<string>();
  /** Für welche Konten der Kern das Diktat gelesen hat, der Reihe nach. */
  readonly voiceReads: string[] = [];
  /**
   * Der Ordner, mit dem `claude auth` für das heutige Konto läuft; ohne Angabe keiner (unveränderte Umgebung). Der Port
   * im Testmodus nennt hier einen Ordner unter dem Test-Datenordner.
   */
  standardAuthDir: string | undefined = undefined;
  private held: (() => void)[] | null = null;

  constructor(readonly dataDir = 'C:\\Users\\tester\\AppData\\Roaming\\THub') {}

  folder(accountId: string): string {
    return `${this.dataDir}\\claude-konten\\${accountId}`;
  }

  exists(accountId: string): boolean {
    return this.folders.has(this.folder(accountId));
  }

  authDir(accountId: string): string | undefined {
    return accountId === 'standard' ? this.standardAuthDir : this.folder(accountId);
  }

  create(accountId: string, copyFrom?: string): void {
    this.calls.push(copyFrom === undefined ? { call: 'create', accountId } : { call: 'create', accountId, copyFrom });
    if (this.createError) throw this.createError;
    // Wie der echte Port: Einen Ordner, den es schon gibt, übernimmt ein neues Konto nie.
    if (this.exists(accountId)) throw new Error(`Den Ordner ${this.folder(accountId)} gibt es schon.`);
    this.folders.add(this.folder(accountId));
  }

  status(accountId: string): Promise<AccountStatus | null> {
    this.calls.push({ call: 'status', accountId });
    const answer = () => {
      const status = this.statuses.has(accountId) ? this.statuses.get(accountId)! : { loggedIn: false };
      return status && { ...status };
    };
    if (!this.held) return Promise.resolve(answer());
    const held = this.held;
    return new Promise((resolve) => held.push(() => resolve(answer())));
  }

  logout(accountId: string): Promise<LogoutResult> {
    this.calls.push({ call: 'logout', accountId });
    if (this.logoutResult.ok) this.statuses.set(accountId, { loggedIn: false });
    return Promise.resolve({ ...this.logoutResult });
  }

  voiceMode(accountId: string): VoiceMode {
    this.voiceReads.push(accountId);
    return this.voiceModes.get(accountId) ?? 'hold';
  }

  voiceAutoSubmit(accountId: string): boolean {
    return this.voiceAutoSubmits.has(accountId);
  }

  /** Abfragen des Anmeldestands bleiben ab jetzt hängen. */
  holdStatus(): void {
    this.held ??= [];
  }

  /** Beantwortet hängende Abfragen mit dem jetzt eingestellten Stand; danach antwortet der Port wieder sofort. */
  releaseStatus(): void {
    const held = this.held ?? [];
    this.held = null;
    for (const answer of held) answer();
  }

  /** Die aufgezeichneten Aufrufe einer Art. */
  callsOf<T extends RecordedAccountCall['call']>(call: T): Extract<RecordedAccountCall, { call: T }>[] {
    return this.calls.filter((c): c is Extract<RecordedAccountCall, { call: T }> => c.call === call);
  }
}

// ---------- Autostart ----------

/**
 * Der Eintrag „Mit Windows starten“ wie in der Registry (Ticket 48): Er überdauert Neustarts von THub. Der Test setzt ihn
 * so, wie Windows ihn hat (etwa im Task-Manager deaktiviert oder nach einer Neuinstallation mit anderem Pfad); der Port
 * zeichnet jedes Schreiben auf und führt den Eintrag danach wie Electron.
 */
export class FakeAutostart implements Autostart {
  readonly writes: LoginItemOrder[] = [];
  /** Lesen scheitert mit diesem Fehler. */
  readError: Error | null = null;
  /** Schreiben scheitert mit diesem Fehler (aufgezeichnet wird es trotzdem). */
  writeError: Error | null = null;

  constructor(public entry: LoginItem | null = null) {}

  read(): LoginItem | null {
    if (this.readError) throw this.readError;
    return this.entry ? { ...this.entry } : null;
  }

  write(order: LoginItemOrder): void {
    this.writes.push(order);
    if (this.writeError) throw this.writeError;
    this.entry = order.openAtLogin ? { current: true, enabled: order.enabled } : null;
  }
}
