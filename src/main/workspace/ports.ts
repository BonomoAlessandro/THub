// Ports: die schmalen Schnittstellen, über die der Workspace-Kern mit der Aussenwelt spricht.
// Im Betrieb sind sie echt (node-pty, state.json, Electron), in den Tests nachgemacht.
// Dieses Modul und der Kern laden nie Electron.

import type { TerminalImage } from '../../shared/terminalImage';
import type { KeepAwakeFailureReason, KeepAwakeMode } from '../../shared/types';
import type { PersistedState } from './schema';
import type { TaskFile } from './taskSchema';

// ---------- Terminal-Backend ----------

/**
 * Welche mitgelieferte Shell-Integration eine Shell bekommt (Ticket 07): Profil des Nutzers, danach
 * Ordner-Meldungen und Startbefehl.
 */
export type ShellIntegration = 'powershell' | 'cmd' | 'bash';

/** Startauftrag für eine Shell. */
export interface StartOrder {
  /** Programm, z.B. "C:\Program Files\PowerShell\7\pwsh.exe". */
  file: string;
  /**
   * Startargumente ohne Integration. Mit Integration bestimmt das Backend die Argumente selbst; diese hier
   * gelten dann nur, wenn die Integration fehlt (Rückfall).
   */
  args: string[];
  cwd: string;
  /** Zusätzliche Umgebungsvariablen; das Backend ergänzt sie zur eigenen, bereinigten Umgebung. */
  env: Record<string, string>;
  cols: number;
  rows: number;
  /** Mit dieser Integration starten; fehlt sie (etwa bei WSL), startet die Shell ohne. */
  integration?: ShellIntegration;
  /**
   * Befehl, den die Shell-Integration genau einmal ausführt, sobald die Shell bereit ist, in der Sprache
   * der Shell. Ohne Integration entfällt er.
   */
  startCommand?: string;
}

/** Meldungen eines gestarteten Shell-Prozesses. */
export interface TerminalListener {
  /** Rohe Ausgabe in Stücken, so wie sie ankommt. */
  data(chunk: string): void;
  exit(exitCode: number): void;
}

/** Startet und steuert die Shell-Prozesse, höchstens einen pro Tab. */
export interface TerminalBackend {
  /** Startet die Shell eines Tabs und liefert die Prozess-ID. Wirft, wenn der Start scheitert. */
  start(tabId: string, order: StartOrder, listener: TerminalListener): number;
  write(tabId: string, data: string): void;
  resize(tabId: string, cols: number, rows: number): void;
  /**
   * Beendet die Shell des Tabs, indem es ihre Pseudokonsole schliesst. Prozesse mit eigener Konsole (etwa per
   * `Start-Process` gestartet) erreicht das nicht; die beendet der Kern über die Prozess-Sonde.
   */
  kill(tabId: string): void;
  /** Beendet alle Shells und wartet, bis sie weg sind, höchstens `timeoutMs`. */
  killAll(timeoutMs: number): Promise<void>;
}

// ---------- Spiegel (Ticket 66) ----------

/**
 * Was das Bild eines Terminals ändert, in der Reihenfolge, in der der Kern es fortlaufend nummeriert: Ausgabe der Shell,
 * neue Grösse und was THub selbst ins Terminal schreibt (Verlauf, Hinweis, Ende, leerer Bereich vor dem Neustart).
 */
export type TerminalStreamItem =
  | { kind: 'output'; data: string }
  | { kind: 'resize'; cols: number; rows: number }
  | { kind: 'history'; content: string; savedAt: number }
  | { kind: 'notice'; level: 'info' | 'error'; text: string; beforeStart: boolean }
  | { kind: 'exit'; exitCode: number }
  | { kind: 'restart' };

/** Was der Kern einem neuen Spiegel mitgibt. */
export interface MirrorOptions {
  /** Grösse des Terminals an der Stelle, an der der Spiegel beginnt. */
  cols: number;
  rows: number;
  /** Nummer des letzten Stücks vor dieser Stelle; das erste Bild nennt sie, das erste Stück danach hat die nächste. */
  seq: number;
  /** Antwort des Spiegels auf eine Anfrage eines Programms; geht an die Shell, ohne als Eingabe zu zählen. */
  answer(data: string): void;
  /**
   * Der Spiegel beginnt nicht leer, sondern mit dem Stand der Oberfläche (Freigabe bei laufender Shell eingeschaltet):
   * Bis `begin` kommt, hält er die weitere Ausgabe zurück.
   */
  awaitState: boolean;
}

/** Ein Spiegel, wie ihn der Kern bedient. */
export interface TerminalMirror {
  /** Ein Stück des Bilds, mit fortlaufender Nummer. */
  push(seq: number, item: TerminalStreamItem): void;
  /**
   * Der Spiegel beginnt (nur mit `awaitState`): mit dem Stand der Oberfläche oder, wenn sie nicht antwortet, leer. Danach
   * verarbeitet er, was er zurückgehalten hat.
   */
  begin(state: TerminalImage | null): void;
  /**
   * Ob der Spiegel alles hat, was die Ansicht zeigt: Er entstand mit dem Start der Shell oder begann mit dem Stand der
   * Oberfläche, und seither fiel nichts weg (Überlauf). Solange er wartet und nachdem er leer begann, nicht.
   */
  readonly complete: boolean;
  /**
   * Der Verlauf zum Sichern (letzte 1000 Zeilen des normalen Puffers), sobald alle bisherige Ausgabe verarbeitet ist;
   * `null`, wenn der Spiegel dann nicht alles hat (`complete`).
   */
  history(): Promise<string | null>;
  /** Endet sofort, ohne zu verarbeiten, was er noch hat, und ohne zu antworten. */
  dispose(): void;
}

/** Die Spiegel der Tabs: entstehen, enden, werden gelesen. Lädt `@xterm/headless` erst beim ersten. */
export interface TerminalMirrors {
  /** Ein neuer Spiegel für diesen Tab; ein bestehender endet sofort. */
  create(tabId: string, options: MirrorOptions): TerminalMirror;
  /**
   * Der Spiegel des Tabs endet: `drain` verarbeitet erst noch alles, was er schon hat (damit er Anfragen darin noch
   * beantwortet), `now` sofort.
   */
  remove(tabId: string, how: 'drain' | 'now'): void;
}

// ---------- Speicher ----------

/** Der gesicherte Inhalt eines Terminals. */
export interface TabHistory {
  /** Serialisierter Terminal-Inhalt: Text mit Escape-Sequenzen, so wie ihn der Renderer liefert. */
  content: string;
  /** Wann gesichert wurde, in Millisekunden seit 1970. */
  savedAt: number;
}

/** Lädt und speichert den Zustand und den Verlauf pro Tab. */
export interface StateStorage {
  /**
   * Liest den gespeicherten Zustand roh, also noch nicht übernommen oder geprüft.
   * Liefert `null`, wenn es keinen gibt. Eine unlesbare Datei legt der Speicher beiseite.
   */
  loadState(): unknown;
  /** Merkt den Zustand zum Speichern vor; darf entprellt schreiben. */
  saveState(state: PersistedState): void;
  /** Schreibt vorgemerkten Zustand sofort. */
  flush(): void;

  /** Liest den Verlauf eines Tabs; `null`, wenn es keinen (lesbaren) gibt. */
  loadHistory(tabId: string): TabHistory | null;
  /** Schreibt den Verlauf eines Tabs sofort und ersetzt den bisherigen. */
  saveHistory(tabId: string, history: TabHistory): void;
  /** Löscht den Verlauf eines Tabs; gibt es keinen, passiert nichts. */
  deleteHistory(tabId: string): void;
}

// ---------- Aufgaben-Speicher ----------

/**
 * Was beim Laden der Aufgaben-Datei herauskam (Ticket 42): keine Datei, ihr roher Inhalt (noch nicht geprüft) oder eine
 * unlesbare Datei, die der Speicher beiseitegelegt hat.
 */
export type TaskFileLoad =
  | { kind: 'missing' }
  | { kind: 'loaded'; content: unknown }
  | {
      kind: 'corrupt';
      /** Wohin die unlesbare Datei gelegt wurde: `aufgaben.json.corrupt-<Zeit>`. */
      backup: string;
    };

/** Lädt und speichert die Aufgaben (`aufgaben.json`), getrennt vom Zustand der Tabs. */
export interface TaskStorage {
  /** Liest die Aufgaben-Datei. Eine unlesbare legt er beiseite, statt sie später zu überschreiben. */
  load(): TaskFileLoad;
  /** Merkt die Aufgaben zum Speichern vor; darf entprellt schreiben. */
  save(file: TaskFile): void;
  /** Schreibt vorgemerkte Aufgaben sofort. Wirft, wenn das Schreiben scheitert. */
  flush(): void;
}

// ---------- Uhr ----------

export type CancelTimer = () => void;

export interface Clock {
  /** Millisekunden seit 1970, wie `Date.now()`. */
  now(): number;
  /** Ruft `callback` einmal nach `ms` Millisekunden auf. */
  schedule(ms: number, callback: () => void): CancelTimer;
}

// ---------- Prozess-Sonde ----------

/**
 * Ein Prozess, wie ihn die Sonde sieht. Er ist erst mit (Prozess-ID, Startzeit) eindeutig: Windows vergibt
 * Prozess-IDs wieder, und die Eltern-ID kann auf einen beendeten Prozess zeigen.
 */
export interface ProcessInfo {
  pid: number;
  /** Prozess-ID des Elternprozesses beim Start; zeigt womöglich auf einen beendeten oder neuen Prozess. */
  ppid: number;
  /** Programmname, z.B. "node.exe". */
  name: string;
  /** Startzeit in Millisekunden seit 1970, mit Bruchteilen; dieselbe Zeitbasis wie `Clock.now()`. */
  startTime: number;
}

export interface ProcessProbe {
  /**
   * Liefert in einer einzigen Abfrage alle Prozesse des Systems. Wird abgefragt, während noch eine Abfrage läuft,
   * darf die Sonde beide mit demselben Ergebnis beantworten.
   */
  snapshot(): Promise<ProcessInfo[]>;
  /**
   * Prozess-ID des Konsolen-Hosts (`conhost.exe`, `OpenConsole.exe`), an dem der Prozess hängt; `null`, wenn
   * sie sich nicht lesen lässt. Der Kern fragt nur für einzelne Prozesse (Git-Bash-Shells und Waisen).
   */
  consoleHost(pid: number): number | null;
  /**
   * Beendet diese Prozesse sofort, in dieser Reihenfolge (Ticket 15). Ein Prozess wird nur beendet, wenn er noch
   * derselbe ist, also Prozess-ID und Startzeit wie in der Abfrage hat; beendete und nicht zugängliche Prozesse werden
   * übergangen.
   */
  terminate(processes: ProcessInfo[]): void;
}

// ---------- System ----------

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DisplayInfo {
  bounds: Rect;
  workArea: Rect;
  primary: boolean;
}

export interface HostSystem {
  directoryExists(path: string): boolean;
  /** Ob es diese Datei gibt (Ticket 42: die verwaltete `managed-mcp.json` von Claude Code). */
  fileExists(path: string): boolean;
  /**
   * Ob in diesem Ordner `.git` liegt, als Ordner oder (bei Worktrees) als Datei (Ticket 43): Hier beginnt ein
   * Git-Repository, das Projekt eines Tabs für die Aufgaben.
   */
  hasDotGit(dir: string): boolean;
  homeDir(): string;
  userName(): string;
  displays(): DisplayInfo[];
  /**
   * Langform eines Pfads: 8.3-Kurznamen wie `C:\Users\ANNA~1` aufgelöst. Andere Pfade und Pfade,
   * die es nicht gibt, bleiben unverändert.
   */
  longPath(path: string): string;
}

// ---------- Shells ----------

/** Eine Shell, die der Kern starten kann. Die Liste kommt von der Shell-Erkennung (`src/main/shells.ts`). */
export interface ShellInfo {
  /** Stabile Kennung: "pwsh", "powershell", "cmd", "gitbash" oder "wsl:<Distribution>". */
  id: string;
  /** Anzeigename, z.B. "PowerShell 7" oder "Ubuntu (WSL)". */
  name: string;
  /** Programm, wie es die Erkennung gefunden hat, meist mit vollem Pfad. */
  file: string;
  /**
   * Startargumente ohne Integration, auch für den Rückfall, wenn die Integration fehlt. Bei WSL
   * `-d <Distribution>`; den Ordner ergänzt der Kern mit `--cd <Ordner>`.
   */
  args: string[];
  /** Ob Claude in dieser Shell erfasst wird (alle ausser WSL). */
  capturesClaude: boolean;
  /** Mitgelieferte Integration; alle Windows-Shells haben eine, WSL keine. */
  integration?: ShellIntegration;
}

// ---------- Wachhalten ----------

/** Wie weit Windows den Rechner wach hält (Ticket 28): gar nicht, nur den Rechner, Rechner und Bildschirm. */
export type KeepAwakeLevel = 'off' | KeepAwakeMode;

export interface KeepAwake {
  /**
   * Hält den Rechner ab jetzt auf dieser Stufe wach. Idempotent: Dieselbe Stufe zweimal ergibt eine einzige Anforderung
   * bei Windows. Das Versprechen erfüllt sich, sobald die Stufe gilt, und weist mit einem `KeepAwakeError` zurück, wenn
   * sie sich nicht setzen liess (Ticket 31):
   * - Scheitert das Setzen (`phase: 'set'`), hebt der Port vorher alles auf, was gesetzt war; danach hält er nichts wach.
   * - Scheitert nur das Aufheben (`phase: 'clear'`), bleibt gesetzt, was sich nicht aufheben liess.
   * Ein späterer Aufruf versucht es erneut.
   */
  set(level: KeepAwakeLevel): Promise<void>;
}

/** Ein gescheitertes Wachhalten: in welcher Phase, warum und mit welchem Fehlercode von Windows. */
export class KeepAwakeError extends Error {
  constructor(
    message: string,
    /** `set`: Setzen einer Art scheiterte; `clear`: Aufheben scheiterte. */
    readonly phase: 'set' | 'clear',
    readonly reason: KeepAwakeFailureReason,
    /** Fehlercode von Windows, nur bei `windows`. */
    readonly code?: number,
  ) {
    super(message);
    this.name = 'KeepAwakeError';
  }
}

// ---------- Energie (Ticket 62, erweitert in Ticket 70) ----------

/** Woher der Rechner Strom hat: am Netzteil, auf Akku, oder er hat keinen Akku. */
export type PowerSource = 'ac' | 'battery' | 'none';

/** Was der Port Energie meldet; jeder Empfänger nimmt nur, was er braucht. */
export interface EnergyListener {
  /** Der Rechner schläft gleich ein. */
  suspend?(): void;
  /** Der Rechner ist aufgewacht. */
  resume?(): void;
  /** Netzteil eingesteckt oder abgezogen (Ticket 70). */
  power?(source: PowerSource): void;
}

/**
 * Port Energie: Einschlafen und Aufwachen (Ticket 62, für die Verbindung der Fernsteuerung), seit Ticket 70 dazu Netzteil
 * oder Akku und ob nach dem Aufwachen jemand den Rechner benutzt hat (für das Wachhalten durch die Freigabe im Kern). Im
 * Betrieb `powerMonitor` von Electron; THub liest nur, es weckt nie einen Rechner und lässt ihn nie einschlafen.
 */
export interface Energy {
  subscribe(listener: EnergyListener): () => void;
  /** Woher der Rechner jetzt Strom hat. */
  power(): PowerSource;
  /**
   * Ob seit dem letzten Aufwachen jemand den Rechner benutzt hat: Die Leerlaufzeit von Windows ist kürzer als die Zeit
   * seit dem Aufwachen. Ohne Aufwachen seit dem Start nie. Ein Aufwachen ohne Eingabe (etwa für Updates) zählt nicht.
   */
  usedSinceResume(): boolean;
}

// ---------- Benachrichtigungen ----------

/** Was eine Windows-Benachrichtigung zeigt (Ticket 47): Titel und eine Zeile Text, ohne Knöpfe. */
export interface NotificationContent {
  title: string;
  body: string;
}

/** Schliesst eine gezeigte Windows-Benachrichtigung, auch im Infocenter; danach meldet sie keinen Klick mehr. */
export type CloseNotification = () => void;

/**
 * Windows-Benachrichtigungen der Erinnerungen (Ticket 47). Im Betrieb `Notification` von Electron, im Testmodus nur eine
 * Zeile in der Ausgabe. Unterdrückt Windows eine Benachrichtigung (etwa „Nicht stören“) oder scheitert sie, meldet der
 * Port keinen Fehler; der Hinweis in THub bleibt.
 */
export interface Notifications {
  /** Zeigt eine Benachrichtigung, auch wenn THub im Vordergrund ist; `clicked` meldet einen Klick darauf. */
  show(content: NotificationContent, clicked: () => void): CloseNotification;
}

// ---------- Fenster ----------

/** Der Weg des Kerns zum Fenster (Ticket 47): bisher gab es keinen. */
export interface AppWindow {
  /** Holt das Fenster nach vorne, auch aus dem minimierten Zustand (Klick auf eine Windows-Benachrichtigung). */
  bringToFront(): void;
  /**
   * Löst die Bremse der Oberfläche (`setBackgroundThrottling(false)`), damit sie trotz minimiertem Fenster sofort
   * antwortet (Ticket 66, Stand für den Spiegel; Ticket 81, das Bild während einer Aufnahme). Liefert, wie man sie wieder
   * setzt; danach meldet die Oberfläche ihre Sichtbarkeit neu. Mehrere Aufrufe gelten unabhängig: Sie ist gelöst, solange
   * einer sie braucht. Nie dauerhaft: Die Seite meldet sich gelöst immer als sichtbar.
   */
  releaseThrottle?(): () => void;
}

// ---------- Autostart ----------

/** Der Eintrag „Mit Windows starten“ (Ticket 48), wie ihn der Port unter `Run` des Benutzers gefunden hat. */
export interface LoginItem {
  /** Ob er genau diese THub ohne Argumente startet; nach einer Neuinstallation an einem anderen Ort nicht. */
  current: boolean;
  /** Ob er im Task-Manager unter „Autostart“ aktiviert ist. */
  enabled: boolean;
}

/**
 * Was der Port an den Eintrag schreibt: ihn auf diese THub setzen, aktiviert oder (wie im Task-Manager) deaktiviert, oder
 * ihn entfernen.
 */
export type LoginItemOrder = { openAtLogin: true; enabled: boolean } | { openAtLogin: false };

/**
 * „Mit Windows starten“ (Ticket 48). Im Betrieb die Anmelde-Einstellungen von Electron mit dem festen Namen „THub“; im
 * Testmodus und im Entwicklungsstart tut der Port nichts am System und schreibt nur eine Zeile in die Ausgabe.
 */
export interface Autostart {
  /** Liest den Eintrag „THub“; `null`, wenn es keinen gibt (im Testmodus und im Entwicklungsstart immer). */
  read(): LoginItem | null;
  /** Schreibt den Eintrag. */
  write(order: LoginItemOrder): void;
}

// ---------- Claude-Konten ----------

/**
 * Was `claude auth status --json` über ein Konto meldet (Ticket 53): angemeldet oder nicht, dazu E-Mail-Adresse und
 * Organisation, soweit Claude sie kennt.
 */
export interface AccountStatus {
  loggedIn: boolean;
  email?: string;
  orgName?: string;
}

/**
 * Wie `claude auth logout` endete (Ticket 53): abgemeldet, auf Wunsch mit Claudes Warnung, dass Anthropic den Widerruf
 * nicht bestätigt hat (Exit-Code 0); sonst ein Fehler mit Claudes Text.
 */
export type LogoutResult = { ok: true; warning?: string } | { ok: false; message: string };

/**
 * Die Claude-Konten auf der Platte und in Claude Code (Ticket 53). Im Betrieb legt der Port die Ordner der weiteren
 * Konten im Datenordner an und ruft `claude auth status` und `claude auth logout` auf; Electron, Dateisystem und
 * Prozessaufruf bekommt er hineingereicht. Er ändert nie etwas ausserhalb des Datenordners; den heutigen Ordner liest er
 * höchstens (beim Übernehmen der Einstellungen).
 */
/**
 * Das Diktat von Claude Code in einem Konto (Ticket 81): `hold` (Leertaste halten), `tap` (antippen) oder `off`, auch
 * wenn sich die Einstellung nicht lesen lässt.
 */
export type VoiceMode = 'hold' | 'tap' | 'off';

export interface ClaudeAccounts {
  /** Der Konfigurationsordner eines weiteren Kontos: im Datenordner unter `claude-konten\<Kennung>`. */
  folder(accountId: string): string;
  /**
   * Ob es den Ordner eines weiteren Kontos schon gibt, etwa von einem früheren Konto nach einer beiseitegelegten
   * state.json. Ein neues Konto bekommt nie einen solchen Ordner.
   */
  exists(accountId: string): boolean;
  /**
   * Legt den Ordner eines neuen Kontos an. Mit `copyFrom` kopiert er dessen settings.json und persönliche CLAUDE.md
   * (`standard`: aus dem heutigen Ordner), sonst nichts. Wirft, wenn sich der Ordner nicht anlegen lässt oder es ihn schon
   * gibt.
   */
  create(accountId: string, copyFrom?: string): void;
  /**
   * Der Ordner, mit dem `claude auth` (Anmeldestand, Anmelden, Abmelden) für dieses Konto läuft, als `CLAUDE_CONFIG_DIR`:
   * bei einem weiteren Konto sein Ordner, beim heutigen keiner (unveränderte Umgebung). Im Testmodus auch beim heutigen
   * ein Ordner unter dem Test-Datenordner, damit nie der echte `.claude` gefragt wird.
   */
  authDir(accountId: string): string | undefined;
  /**
   * Der Anmeldestand über `claude auth status --json`, mit `CLAUDE_CONFIG_DIR` aus `authDir`. `null`, wenn er unbekannt
   * bleibt (Zeitgrenze, unlesbare Ausgabe).
   */
  status(accountId: string): Promise<AccountStatus | null>;
  /** Meldet das Konto über `claude auth logout` ab, wie `status` mit `authDir`. */
  logout(accountId: string): Promise<LogoutResult>;
  /**
   * Wie das Diktat in diesem Konto eingestellt ist (Ticket 81), bei jedem Aufruf neu aus seiner settings.json gelesen,
   * nie geschrieben. Fehlt die Datei oder ist sie unlesbar, `off`. Wirft nie.
   */
  voiceMode(accountId: string): VoiceMode;
  /** Ob Claude in diesem Konto diktierten Text selbst abschickt (`autoSubmit`, Ticket 83); gelesen wie `voiceMode`. */
  voiceAutoSubmit(accountId: string): boolean;
}

/** Alle Ports zusammen, wie sie der Kern beim Erzeugen bekommt. */
export interface WorkspacePorts {
  terminal: TerminalBackend;
  storage: StateStorage;
  /** Aufgaben-Speicher (Ticket 42). */
  tasks: TaskStorage;
  clock: Clock;
  processes: ProcessProbe;
  system: HostSystem;
  keepAwake: KeepAwake;
  /** Windows-Benachrichtigungen der Erinnerungen (Ticket 47). */
  notifications: Notifications;
  /** Fenster nach vorne (Ticket 47). */
  window: AppWindow;
  /** „Mit Windows starten“ (Ticket 48). */
  autostart: Autostart;
  /** Die Claude-Konten (Ticket 53). */
  accounts: ClaudeAccounts;
  /**
   * Die Spiegel der Terminals (Ticket 66); ohne sie entsteht nie einer. Ob es welche gibt, entscheidet die Freigabe
   * (`mirrorTerminals`).
   */
  mirrors?: TerminalMirrors;
  /**
   * Netzteil oder Akku, Aufwachen und Eingaben danach (Ticket 70), für das Wachhalten durch die Freigabe; nur mit
   * Fernsteuerung. Ohne den Port gilt der Rechner als am Netzteil.
   */
  energy?: Energy;
}
