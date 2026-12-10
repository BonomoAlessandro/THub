// Test-Gerüst für Teststelle 1: ein Workspace-Kern mit nachgemachten Ports, so wie ihn die App
// beim Start erzeugt, und ein simulierter Neustart auf demselben gespeicherten Zustand.
// Mit `startWorkspaceWithApi` läuft dazu die echte lokale Schnittstelle auf 127.0.0.1, mit Hook-Datei
// in einem Temp-Datenordner, so wie beim Start der App.

import * as path from 'node:path';
import { afterEach } from 'vitest';
import { writeHookFiles } from '../../src/main/hookFile';
import { LocalApiServer } from '../../src/main/localApi';
import type { HeadlessKit } from '../../src/main/mirror/headless';
import { MirrorHub } from '../../src/main/mirror/mirrors';
import { TERMINAL_COLORS } from '../../src/shared/terminalColors';
import type { LocalApiInfo } from '../../src/main/workspace/claude';
import type { Energy, LoginItem, ProcessInfo, ShellInfo, StateStorage, TabHistory, TaskStorage } from '../../src/main/workspace/ports';
import type { PersistedState, PersistedTab } from '../../src/main/workspace/schema';
import type { TaskFile } from '../../src/main/workspace/taskSchema';
import { createWorkspace, type Workspace } from '../../src/main/workspace/workspace';
import type { TabSnapshot, WorkspaceEvent, WorkspaceSnapshot } from '../../src/shared/types';
import { ApiClient } from './apiClient';
import { McpClient } from './mcpClient';
import {
  FakeAutostart,
  FakeClaudeAccounts,
  FakeClock,
  FakeKeepAwake,
  FakeNotifications,
  FakeProcessProbe,
  FakeWindow,
  type KeepAwakeFailRule,
  FakeSystem,
  FakeTerminalBackend,
  MemoryStorage,
  MemoryTaskStorage,
  type FakeSystemOptions,
} from './fakes';
import { makeTempDir } from './tempDir';

/** Laufende lokale Schnittstellen; nach jedem Test geschlossen. */
const openApis = new Set<LocalApiServer>();

afterEach(async () => {
  const apis = [...openApis];
  openApis.clear();
  await Promise.all(apis.map((api) => api.close()));
});

/** Eine laufende lokale Schnittstelle mit ihrer Hook-Datei. */
export interface RunningApi {
  server: LocalApiServer;
  info: LocalApiInfo;
}

/** Startet die Schnittstelle und schreibt die Hook-Datei in den Datenordner, wie main.ts beim Start. */
async function startApi(dataDir: string): Promise<RunningApi> {
  const server = await LocalApiServer.start();
  openApis.add(server);
  const files = writeHookFiles(dataDir, server.url);
  return { server, info: { url: server.url, token: server.token, ...files } };
}

async function stopApi(api: RunningApi): Promise<void> {
  openApis.delete(api.server);
  await api.server.close();
}

export const TEST_SHELLS: ShellInfo[] = [
  { id: 'pwsh', name: 'PowerShell 7', file: 'pwsh.exe', args: [], capturesClaude: true, integration: 'powershell' },
  {
    id: 'powershell',
    name: 'Windows PowerShell',
    file: 'powershell.exe',
    args: [],
    capturesClaude: true,
    integration: 'powershell',
  },
  { id: 'cmd', name: 'cmd', file: 'cmd.exe', args: [], capturesClaude: true, integration: 'cmd' },
];

/** Wo eine verwaltete MCP-Konfiguration von Claude Code läge; das nachgemachte System kennt sie nur mit `files`. */
export const MANAGED_MCP_CONFIG = 'C:\\Program Files\\ClaudeCode\\managed-mcp.json';

export interface TestWorkspaceOptions extends FakeSystemOptions {
  /** Roher gespeicherter Zustand vor dem ersten Start, z.B. eine Datei der Version 1. */
  state?: unknown;
  /** Eigener Speicher, z.B. der echte StateStore in einem Temp-Ordner; ersetzt `state`. */
  storage?: StateStorage;
  /** Roher Inhalt von `aufgaben.json` vor dem ersten Start (Ticket 42); ohne Angabe gibt es keine Datei. */
  tasks?: unknown;
  /** Eigener Aufgaben-Speicher, z.B. der echte in einem Temp-Ordner; ersetzt `tasks`. */
  taskStorage?: TaskStorage;
  /** Startzeit der steuerbaren Uhr in Millisekunden; ohne Angabe 19.11.2026, 08:00 UTC. */
  now?: number;
  shells?: ShellInfo[];
  /** Ab dem ersten Start scheitert der Port Wachhalten nach dieser Regel (Ticket 31), auch nach jedem Neustart. */
  keepAwakeFail?: KeepAwakeFailRule;
  /** Der Eintrag „Mit Windows starten“ vor dem ersten Start (Ticket 48); ohne Angabe gibt es keinen. */
  autostart?: LoginItem | null;
  /**
   * Eine Uhr, die sich der Kern mit anderen teilt (Ticket 64: zwei Rechner und ein Vermittler im Arbeitsspeicher, siehe
   * remoteNetwork.ts); ersetzt `now`.
   */
  clock?: FakeClock;
  /**
   * Ticket 70: der Port Energie (Netzteil, Aufwachen, Eingaben danach), über Neustarts derselbe wie der Rechner; ohne ihn
   * hat der Kern keinen, wie ohne Fernsteuerung.
   */
  energy?: Energy;
  /**
   * Ticket 71: wie die Spiegel xterm.js ohne Anzeige laden; ohne Angabe das echte Paket. Für lange Läufe mit nachgemachter
   * Zeit gibt es eines, das jedes Stück sofort verarbeitet (syncMirror.ts).
   */
  mirrorLoad?: () => HeadlessKit;
  /** Ticket 71: Ereignisse des Kerns nicht aufheben (`events`), für Tests mit sehr viel Ausgabe. */
  keepEvents?: boolean;
}

/**
 * Die Oberfläche, soweit die Kern-Tests sie brauchen: Sie zeigt pro Tab den wiederhergestellten Verlauf
 * und die Ausgabe der Shell an und liefert diesen Inhalt, wenn der Kern den Verlauf anfordert. Sie
 * antwortet sofort; mit `answersHistory = false` spielt sie einen Renderer, der nicht mehr antwortet.
 */
export class TestRenderer {
  answersHistory = true;
  /** Ticket 66: Ohne merkt sie sich die Ausgabe nicht (für Tests mit sehr viel Ausgabe). */
  keepsOutput = true;
  private readonly screens = new Map<string, string>();

  constructor(private readonly workspace: Workspace) {}

  /** Was im Terminal des Tabs steht. */
  screen(tabId: string): string {
    return this.screens.get(tabId) ?? '';
  }

  handle(event: WorkspaceEvent): void {
    switch (event.type) {
      case 'restoreHistory':
        this.screens.set(event.tabId, event.content);
        return;
      case 'output':
        if (this.keepsOutput) this.screens.set(event.tabId, this.screen(event.tabId) + event.data);
        return;
      case 'requestHistory':
        if (!this.answersHistory) return;
        for (const tabId of event.tabIds) this.workspace.saveHistory(tabId, this.screen(tabId));
        return;
    }
  }
}

interface Instance {
  workspace: Workspace;
  /** Die echten Spiegel (Ticket 66); es gibt sie erst mit der Freigabe. */
  mirrors: MirrorHub;
  terminal: FakeTerminalBackend;
  keepAwake: FakeKeepAwake;
  notifications: FakeNotifications;
  window: FakeWindow;
  renderer: TestRenderer;
  events: WorkspaceEvent[];
  api: RunningApi | null;
}

export class TestWorkspace {
  readonly storage: StateStorage;
  /** Der Aufgaben-Speicher (Ticket 42), über Neustarts derselbe. */
  readonly taskStorage: TaskStorage;
  readonly clock: FakeClock;
  readonly processes = new FakeProcessProbe();
  readonly system: FakeSystem;
  /** Der Eintrag „Mit Windows starten“ (Ticket 48): wie die Registry über Neustarts derselbe. */
  readonly autostart: FakeAutostart;
  /**
   * Der Port „Claude-Konten“ (Ticket 53): Aufrufe aufgezeichnet, Anmeldestand einstellbar; wie die Ordner auf der Platte
   * über Neustarts derselbe.
   */
  readonly accounts: FakeClaudeAccounts;
  /** Ticket 70: der Port Energie, falls der Test einen mitgibt. */
  readonly energy: Energy | undefined;
  /**
   * Der Aufgaben-Ordner, wie ihn der Hauptprozess beim Start anlegt und dem Kern mitgibt (Ticket 42): unter dem
   * Datenordner im Benutzerordner. Das nachgemachte System führt ihn als vorhandenen Ordner.
   */
  readonly tasksFolder: string;
  private shells: ShellInfo[];
  private current: Instance;
  /** Regel, nach der der Port Wachhalten scheitert; gilt für den laufenden Kern und jeden Neustart. */
  private keepAwakeFailRule: KeepAwakeFailRule | null;
  /** Ticket 71: Laden von xterm.js für die Spiegel und ob Ereignisse aufgehoben werden. */
  private readonly mirrorLoad: (() => HeadlessKit) | undefined;
  private readonly keepEvents: boolean;

  /** @param api bereits laufende lokale Schnittstelle; ohne sie läuft der Kern wie ohne Server */
  constructor(options: TestWorkspaceOptions = {}, api: RunningApi | null = null) {
    this.storage = options.storage ?? new MemoryStorage(options.state ?? null);
    this.taskStorage = options.taskStorage ?? new MemoryTaskStorage(options.tasks ?? null);
    this.clock = options.clock ?? new FakeClock(options.now);
    this.system = new FakeSystem(options);
    this.autostart = new FakeAutostart(options.autostart ?? null);
    this.energy = options.energy;
    this.accounts = new FakeClaudeAccounts(`${this.system.homeDir()}\\AppData\\Roaming\\THub`);
    this.tasksFolder = `${this.system.homeDir()}\\AppData\\Roaming\\THub\\aufgaben`;
    this.system.addDirectory(this.tasksFolder);
    this.shells = options.shells ?? TEST_SHELLS;
    this.keepAwakeFailRule = options.keepAwakeFail ?? null;
    this.mirrorLoad = options.mirrorLoad;
    this.keepEvents = options.keepEvents !== false;
    this.current = this.boot(api);
  }

  /** Der laufende Kern; nach `restart()` ein neuer. */
  get workspace(): Workspace {
    return this.current.workspace;
  }

  /** Terminal-Backend des laufenden Kerns; nach einem Neustart laufen keine Shells mehr. */
  get terminal(): FakeTerminalBackend {
    return this.current.terminal;
  }

  /**
   * Die Spiegel des laufenden Kerns (Ticket 66), echt mit `@xterm/headless`; nach einem Neustart neue, wie bei einem neuen
   * Prozess. Ohne Freigabe (`mirrorTerminals`) entsteht keiner.
   */
  get mirrors(): MirrorHub {
    return this.current.mirrors;
  }

  /** Port Wachhalten des laufenden Kerns; nach einem Neustart ein neuer, wie bei einem neuen Prozess. */
  get keepAwake(): FakeKeepAwake {
    return this.current.keepAwake;
  }

  /**
   * Windows-Benachrichtigungen des laufenden Kerns (Ticket 47); nach einem Neustart ein neuer Port, wie bei einem neuen
   * Prozess, der die Benachrichtigungen des alten nicht mehr schliessen kann.
   */
  get notifications(): FakeNotifications {
    return this.current.notifications;
  }

  /** Port „Fenster nach vorne“ des laufenden Kerns (Ticket 47). */
  get window(): FakeWindow {
    return this.current.window;
  }

  /** Lässt den Port Wachhalten ab jetzt nach dieser Regel scheitern (`null`: nie), auch nach einem Neustart. */
  set keepAwakeFail(rule: KeepAwakeFailRule | null) {
    this.keepAwakeFailRule = rule;
    this.current.keepAwake.fail = rule;
  }

  /** Ereignisse, die der Renderer vom laufenden Kern bekommen hat. */
  get events(): WorkspaceEvent[] {
    return this.current.events;
  }

  /** Die Oberfläche des laufenden Kerns; nach einem Neustart eine neue mit leeren Terminals. */
  get renderer(): TestRenderer {
    return this.current.renderer;
  }

  /**
   * Die lokale Schnittstelle des laufenden Kerns: Adresse, Token, Hook-Datei.
   * Nach einem Neustart eine neue, mit neuem Port und neuem Token.
   */
  get localApi(): LocalApiInfo {
    if (!this.current.api) throw new Error('Dieser Kern läuft ohne lokale Schnittstelle (startWorkspaceWithApi)');
    return this.current.api.info;
  }

  /** Schickt echte HTTP-Anfragen mit dem gültigen Token an die lokale Schnittstelle. */
  get api(): ApiClient {
    return new ApiClient(this.localApi.url, this.localApi.token);
  }

  /**
   * MCP-Aufrufe an `/mcp` wie von Claude Code (Ticket 42): echte HTTP-Anfragen mit Token und, falls angegeben, Tab in
   * `X-THub-Tab`.
   */
  mcp(tabId?: string): McpClient {
    return new McpClient(this.api, tabId);
  }

  /**
   * Simuliert einen Neustart der App: Der Kern wird geordnet beendet, danach entsteht ein neuer
   * Kern auf demselben gespeicherten Zustand, mit frischem Terminal-Backend und, falls vorhanden,
   * neuer lokaler Schnittstelle samt neu geschriebener Hook-Datei.
   * @param options.shells die Shells, die die Erkennung beim neuen Start findet (etwa nach einer Deinstallation)
   * @param options.downtimeMs so lange war THub geschlossen (Ticket 47: verpasste Erinnerungen); die Uhr springt vor
   */
  async restart(options: { shells?: ShellInfo[]; downtimeMs?: number } = {}): Promise<void> {
    if (options.shells) this.shells = options.shells;
    const { workspace, api } = this.current;
    await workspace.shutdown();
    if (options.downtimeMs) this.clock.jump(options.downtimeMs);
    let nextApi: RunningApi | null = null;
    if (api) {
      await stopApi(api);
      nextApi = await startApi(path.dirname(api.info.hookFile));
    }
    this.current = this.boot(nextApi);
  }

  snapshot(): WorkspaceSnapshot {
    return this.workspace.snapshot();
  }

  tabs(): TabSnapshot[] {
    return this.snapshot().tabs;
  }

  activeTab(): TabSnapshot | undefined {
    const { tabs, activeTabId } = this.snapshot();
    return tabs.find((t) => t.id === activeTabId);
  }

  /** Der gesicherte Verlauf eines Tabs, so wie er im Speicher liegt. */
  storedHistory(tabId: string): TabHistory | null {
    return this.storage.loadHistory(tabId);
  }

  tabNamed(name: string): TabSnapshot {
    const tab = this.tabs().find((t) => t.name === name);
    if (!tab) throw new Error(`Kein Tab mit dem Namen ${name}`);
    return tab;
  }

  /** Wie der Renderer nach dem Laden: Jede Ansicht meldet „bereit“ mit ihrer Grösse. */
  showAllViews(cols = 120, rows = 30): void {
    for (const tab of this.tabs()) this.workspace.viewReady(tab.id, cols, rows);
  }

  /**
   * Der nächste Takt der Prozess-Sonde (1,5 Sekunden) mit dieser Prozessliste: Die Uhr läuft bis dahin, die
   * Abfrage ist beantwortet und ausgewertet.
   */
  async probe(processes: ProcessInfo[]): Promise<void> {
    this.processes.set(processes);
    this.clock.advance(PROBE_INTERVAL_MS);
    await settle();
  }

  eventsOfType<T extends WorkspaceEvent['type']>(type: T): Extract<WorkspaceEvent, { type: T }>[] {
    return this.events.filter((e): e is Extract<WorkspaceEvent, { type: T }> => e.type === type);
  }

  /** Was im Speicher „auf der Platte“ liegt; nur mit dem Speicher im Arbeitsspeicher. */
  storedState(): PersistedState {
    if (!(this.storage instanceof MemoryStorage)) throw new Error('storedState braucht den MemoryStorage');
    return structuredClone(this.storage.stored) as PersistedState;
  }

  /** Was in `aufgaben.json` „auf der Platte“ liegt (Ticket 42); nur mit dem Aufgaben-Speicher im Arbeitsspeicher. */
  storedTasks(): TaskFile {
    if (!(this.taskStorage instanceof MemoryTaskStorage)) throw new Error('storedTasks braucht den MemoryTaskStorage');
    return structuredClone(this.taskStorage.stored) as TaskFile;
  }

  /** Ein Tab, wie er gespeichert ist, mit seiner Claude-Zuordnung. */
  storedTab(tabId: string): PersistedTab | undefined {
    return this.storedState().tabs.find((t) => t.id === tabId);
  }

  private boot(api: RunningApi | null): Instance {
    const terminal = new FakeTerminalBackend();
    const keepAwake = new FakeKeepAwake(this.keepAwakeFailRule);
    const notifications = new FakeNotifications();
    const window = new FakeWindow();
    const events: WorkspaceEvent[] = [];
    // Wie main.ts: Die Spiegel gibt es immer als Port; xterm.js ohne Anzeige lädt erst der erste.
    const mirrors = new MirrorHub({ colors: () => TERMINAL_COLORS.dark, ...(this.mirrorLoad ? { load: this.mirrorLoad } : {}) });
    const workspace = createWorkspace(
      {
        terminal,
        storage: this.storage,
        tasks: this.taskStorage,
        clock: this.clock,
        processes: this.processes,
        system: this.system,
        keepAwake,
        notifications,
        window,
        autostart: this.autostart,
        accounts: this.accounts,
        mirrors,
        energy: this.energy,
      },
      { shells: this.shells, localApi: api?.info, tasksFolder: this.tasksFolder, managedMcpConfig: MANAGED_MCP_CONFIG },
    );
    api?.server.connect(workspace);
    const renderer = new TestRenderer(workspace);
    workspace.subscribe((event) => {
      if (this.keepEvents) events.push(event);
      renderer.handle(event);
    });
    return { workspace, mirrors, terminal, keepAwake, notifications, window, renderer, events, api };
  }
}

/** Takt der Prozess-Sonde im Kern. */
export const PROBE_INTERVAL_MS = 1500;

/** Wartet, bis erfüllte Versprechen (etwa die Antwort der Prozess-Sonde) verarbeitet sind. */
export function settle(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

export function startWorkspace(options?: TestWorkspaceOptions): TestWorkspace {
  return new TestWorkspace(options);
}

/** Wie `startWorkspace`, dazu die echte lokale Schnittstelle auf 127.0.0.1 mit Hook-Datei. */
export async function startWorkspaceWithApi(options?: TestWorkspaceOptions): Promise<TestWorkspace> {
  return new TestWorkspace(options, await startTestApi());
}

/** Eine laufende lokale Schnittstelle mit Hook-Datei in einem Temp-Datenordner, für einen eigenen `TestWorkspace`. */
export function startTestApi(): Promise<RunningApi> {
  return startApi(makeTempDir());
}
