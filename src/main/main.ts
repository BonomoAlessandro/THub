import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeTheme,
  net,
  Notification,
  powerMonitor,
  safeStorage,
  screen,
  session,
  shell,
} from 'electron';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { ExportResult, ImportApply, ImportOutcome, ImportPick } from '../shared/dataTransfer';
import type { RelaySetupCommand } from '../shared/relaySetup';
import type { RemoteCommand } from '../shared/remote';
import { TERMINAL_COLORS } from '../shared/terminalColors';
import { IPC, type DirectoryPurpose, type WorkspaceCommand } from '../shared/types';
import { createAutostart } from './autostart';
import { createClipboard, type ClipboardPort } from './clipboard';
import { createClaudeAccounts } from './claudeAccounts';
import { dataFolders, takeOverLegacyData, type DataFolders } from './dataFolder';
import { createEnergy, testPowerFromEnv } from './energy';
import { checkExecutionPolicy, type ExecutionPolicyCheck } from './executionPolicy';
import { writeHookFiles } from './hookFile';
import { LocalApiServer } from './localApi';
import { openTabFolder } from './openFolder';
import { openWebLink } from './openLink';
import { PtyManager } from './ptyManager';
import { QuitGuard } from './quitQuestion';
import { createRelayConnector, type ElectronWebSocketClass } from './relayConnection';
import { startRelaySetup } from './relaySetupMain';
import { SharedRelease } from './sharedRelease';
import { MirrorHub } from './mirror/mirrors';
import { remoteStartup } from './remote/enabled';
import type { RelaySetupController } from './remote/relaySetup';
import { emptyComputerSnapshot } from './remote/guestState';
import { createRemoteControl, type RemoteControl } from './remote/remoteControl';
import { FolderSuggester, nodeFolderFs } from './remote/folderSuggestions';
import { startRemoteSides, type RemoteSides } from './remote/remoteSides';
import { REMOTE_FILE_NAME, RemoteFileStore } from './remoteStore';
import { createSecrets } from './secrets';
import { shellEnv } from './shellEnv';
import { shellIntegrationDir } from './shellLaunch';
import { detectShells } from './shells';
import { STATE_FILE_NAME, StateStore } from './store';
import { TASKS_FILE_NAME, TASKS_FOLDER_NAME, TaskFileStore } from './taskStore';
import { DataTransfer } from './transfer/dataTransfer';
import { testPick, type FileFilter } from './transfer/transferDialogs';
import { createProcessProbe } from './processProbe';
import { createKeepAwake } from './keepAwake';
import { createNotifications, setAppId } from './notifications';
import { hostSystem, systemClock } from './system';
import { VoiceKeys } from './voiceKeys';
import { createGlobalKeys, followTestFile, TestModeKeys } from './voiceKeysPort';
import { createVoiceOverlay } from './voiceOverlay';
import { devMenu } from './devMenu';
import type { LocalApiInfo } from './workspace/claude';
import type { Energy, ShellInfo } from './workspace/ports';
import { frontForOwn } from './ownWindow';
import { createThemeSource, followTheme, followThemeSetting, showRemoteChrome, windowChrome, type ThemeSource } from './theme';
import { createWorkspace, LOCAL_SIDE, type Workspace } from './workspace/workspace';

// Datenordner %APPDATA%\THub, unpaketiert (npm start) %APPDATA%\THub-dev, damit die Entwicklung die
// installierte App nie berührt. Muss vor dem ersten Zugriff auf userData und vor dem ready-Ereignis
// passieren, und vor der Einzelinstanz-Sperre: Die hängt am Datenordner, so hat die Entwicklung ihre eigene.
// Testmodus: THUB_TEST_DATA_DIR ersetzt %APPDATA% als Wurzel der Datenordner, damit automatische Prüfungen
// eigene Daten und eine eigene Einzelinstanz-Sperre haben. Electron selbst ignoriert ein umgeleitetes APPDATA.
const appDataRoot = process.env.THUB_TEST_DATA_DIR || app.getPath('appData');
const folders = dataFolders(appDataRoot, app.isPackaged);
app.setPath('userData', folders.current);
// App-Kennung, unter der Windows die Benachrichtigungen der Erinnerungen THub zuordnet (Ticket 47): installiert die des
// Installers, im Entwicklungsstart eine eigene, damit die Entwicklung die installierte THub nicht berührt.
setAppId(app);

let mainWindow: BrowserWindow | null = null;

/**
 * Testmodus für automatische Prüfungen der echten App (Agenten, Tests): Mit `THUB_TEST_HIDDEN=1` öffnet
 * das Fenster ausserhalb des Bildschirms, ohne Aktivierung und ohne Taskleisten-Eintrag; Grösse und Lage
 * werden nicht gespeichert, und ein zweiter Start holt es nicht nach vorne. Gilt auch für die gebaute App.
 */
const TEST_HIDDEN = process.env.THUB_TEST_HIDDEN === '1';
/**
 * Wie die Fernsteuerung startet (Tickets 62 und 72), entschieden an einer Stelle (remote/enabled.ts): Es gibt sie seit
 * Ticket 72 auch in der installierten THub; ohne eingerichteten Vermittler bleibt sie ohne Wirkung. Nur im Testmodus und im
 * Entwicklungsstart gelten Testvariablen: `THUB_TEST_REMOTE=0` schaltet sie für Prüfungen aus (dann entsteht keine
 * Verbindung, keine Datei und kein Bereich in den Einstellungen), ein Vermittler auf 127.0.0.1 ohne TLS und einer aus
 * `THUB_TEST_RELAY` zählen.
 */
const REMOTE_STARTUP = remoteStartup({ testMode: TEST_HIDDEN, packaged: app.isPackaged, env: process.env });
const REMOTE = REMOTE_STARTUP.enabled;
let workspace: Workspace | null = null;
let remote: RemoteControl | null = null;
/** Gastgeber- und Gast-Seite (Ticket 65); nur mit Fernsteuerung. */
let sides: RemoteSides | null = null;
/** Das Fenster zeigt gerade einen entfernten Rechner (Ticket 65): Die Fensterknöpfe tragen dann seine Farbe. */
let showsRemote = false;
/** Einrichten des Vermittlers bei Cloudflare (Ticket 63); nur mit Fernsteuerung. */
let relaySetup: RelaySetupController | null = null;
let localApi: LocalApiServer | null = null;
let shutdown: 'running' | 'stopping' | 'done' = 'running';
/** Das geltende Design; der Spiegel nennt seine Terminal-Farben, wenn ein Programm danach fragt (Ticket 66). */
let themeSource: ThemeSource | null = null;
/** Rückfrage beim Schliessen, solange die Freigabe an ist (Ticket 70); entsteht mit dem Fenster. */
let quitGuard: QuitGuard | null = null;
/** Export und Import (Ticket 82). */
let transfer: DataTransfer | null = null;
/** Die Speicher von Zustand und Aufgaben: Vor dem Ersetzen durch einen Import schreiben sie nichts mehr (Ticket 82). */
let stateStore: StateStore | null = null;
let taskStore: TaskFileStore | null = null;
/** Wie der letzte Import ausging (Ticket 82); die Oberfläche holt es einmal ab. */
let importOutcome: ImportOutcome | null = null;

// Nur eine Instanz: Ein zweiter Start gibt hier sofort auf, bevor er Zustand lädt, Shells oder die lokale
// Schnittstelle startet oder Dateien (Zustand, Hook-Datei) schreibt. Die laufende Instanz bekommt dafür
// 'second-instance' und holt ihr Fenster nach vorne.
if (app.requestSingleInstanceLock()) {
  // Die Shell-Erkennung läuft sofort an, parallel zum Start von Electron und der lokalen Schnittstelle.
  const shells = detectShells();
  // Ob eine Gruppenrichtlinie den claude-Starter blockiert, prüft ein verstecktes powershell.exe, ebenfalls
  // parallel. Darauf wartet der Start nicht: Die Shells fragen das Ergebnis erst ab, wenn sie starten.
  const executionPolicy = checkExecutionPolicy();
  app.on('second-instance', bringWindowToFront);
  app.whenReady().then(() => start(shells, executionPolicy));
  app.on('before-quit', onBeforeQuit);
  app.on('window-all-closed', () => app.quit());
} else {
  app.quit();
}

/**
 * Start der einzigen Instanz: lokale Schnittstelle und Hook-Datei, Zustand laden, Fenster öffnen.
 * @param detectedShells die laufende Shell-Erkennung
 * @param executionPolicy die laufende Prüfung, ob die Shells den claude-Ersatz bekommen
 */
async function start(detectedShells: Promise<ShellInfo[]>, executionPolicy: ExecutionPolicyCheck): Promise<void> {
  // Im Dev-Modus ein Menü mit DevTools und Neu laden, aber ohne Zoom; die installierte App hat keines. Mit
  // Fernsteuerung gehört Ctrl+Shift+R dem Umschalter (Ticket 65), „Neu laden erzwingen“ bekommt ein anderes Kürzel.
  Menu.setApplicationMenu(app.isPackaged ? null : Menu.buildFromTemplate(devMenu(REMOTE)));

  // Erst nach der Einzelinstanz-Sperre, damit nie zwei Starts zugleich übernehmen, und vor dem Laden.
  takeOverOldData(folders);
  // Nach einem Import (Ticket 82): wie er ausging, für die Kurzmeldung; Reste eines abgebrochenen fallen weg.
  importOutcome = DataTransfer.atStart(app.getPath('userData'));
  const [api, shells] = await Promise.all([startLocalApi(), detectedShells]);
  localApi = api?.server ?? null;
  console.log(`Erkannte Shells: ${shells.map((s) => `${s.name} (${s.file})`).join(', ')}`);
  // Eine Sonde für Kern und Terminal-Backend: Der Kern liest daraus den Status und beendet geschlossene Tabs samt
  // ihren Nachfahren, das Backend räumt damit den Konsolen-Host einer beendeten Shell weg.
  const processes = createProcessProbe();
  // Die Spiegel der Terminals (Ticket 66): nur mit Fernsteuerung, und auch dann erst mit der Freigabe. `@xterm/headless`
  // lädt erst der erste.
  const mirrors = REMOTE ? new MirrorHub({ colors: () => TERMINAL_COLORS[themeSource?.current() ?? 'dark'] }) : undefined;
  // Port Energie (Tickets 62 und 70): Einschlafen und Aufwachen für die Verbindung, Netzteil und Eingaben nach dem
  // Aufwachen für das Wachhalten durch die Freigabe; nur mit Fernsteuerung. Im Testmodus steht das Netzteil fest
  // (`THUB_TEST_POWER`), und echte Werte liest THub dort nie.
  const energy = REMOTE
    ? createEnergy(powerMonitor, {
        ...(TEST_HIDDEN ? { testPower: testPowerFromEnv(process.env) } : { readings: powerMonitor }),
        now: () => performance.now(),
      })
    : undefined;
  stateStore = new StateStore(path.join(app.getPath('userData'), STATE_FILE_NAME));
  // Die Aufgaben in einer eigenen Datei neben state.json (Ticket 42).
  taskStore = new TaskFileStore(path.join(app.getPath('userData'), TASKS_FILE_NAME));
  const tasksFolder = createTasksFolder();
  workspace = createWorkspace(
    {
      // Die Integrationsdateien liegen im Paket ausserhalb des asar-Archivs (extraResources). Den claude-Ersatz
      // bekommen die Shells nur, wenn keine Gruppenrichtlinie den Starter blockiert.
      terminal: new PtyManager({
        shellDir: shellIntegrationDir(app.isPackaged, process.resourcesPath, app.getAppPath()),
        claudeStarter: () => executionPolicy.starterAllowed(),
        processes,
      }),
      storage: stateStore,
      tasks: taskStore,
      clock: systemClock,
      processes,
      system: hostSystem,
      // Energie-Anforderungen bei Windows (Ticket 28); im Testmodus nur eine Zeile in der Ausgabe, mit
      // THUB_TEST_KEEPAWAKE_FAIL=1 scheitert dort jedes Einschalten (Fehler-Hinweis prüfen, Ticket 31).
      keepAwake: createKeepAwake({
        testMode: TEST_HIDDEN,
        failInTestMode: process.env.THUB_TEST_KEEPAWAKE_FAIL === '1',
      }),
      // Windows-Benachrichtigungen der Erinnerungen (Ticket 47); im Testmodus nur eine Zeile in der Ausgabe.
      notifications: createNotifications({ testMode: TEST_HIDDEN, Notification }),
      // Ein Klick auf eine Windows-Benachrichtigung holt das Fenster nach vorne (Ticket 47), mit dem eigenen Rechner
      // (Ticket 65): Zeigte es einen entfernten, schaltet die Oberfläche zuerst zurück.
      window: {
        ...frontForOwn(bringWindowToFront, () => sendToRenderer(IPC.windowShowOwn)),
        // Für den Stand des Spiegels löst der Kern die Bremse der Oberfläche kurz (Ticket 66).
        releaseThrottle: () => rendererThrottle.hold(),
      },
      // „Mit Windows starten“ (Ticket 48); im Testmodus und im Entwicklungsstart nur eine Zeile in der Ausgabe.
      autostart: createAutostart({ testMode: TEST_HIDDEN, app }),
      // Claude-Konten (Ticket 53): Ordner im Datenordner, Anmeldestand und Abmelden über `claude auth`, mit `claude` aus
      // dem PATH von THub (im Testmodus das nachgemachte der Test-App) und der Umgebung der Shells. Der heutige Ordner ist
      // der, den Claude ohne THub benutzt.
      accounts: createClaudeAccounts({
        dataDir: app.getPath('userData'),
        standardDir: process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'),
        env: () => shellEnv(),
        testMode: TEST_HIDDEN,
      }),
      mirrors,
      energy,
    },
    {
      shells,
      localApi: api?.info,
      tasksFolder,
      // Liegt eine verwaltete MCP-Konfiguration von Claude Code vor, bekommt Claude keine eigene (Ticket 42).
      managedMcpConfig: path.join(process.env.ProgramFiles || 'C:\\Program Files', 'ClaudeCode', 'managed-mcp.json'),
    },
  );
  localApi?.connect(workspace);
  workspace.subscribe((event) => sendToRenderer(IPC.workspaceEvent, event));
  transfer = startTransfer(workspace, tasksFolder);
  const voiceKeys = startVoiceKeys(workspace);

  // Design hell/dunkel nach der Wahl in den Einstellungen; bei „System“ folgt es Windows (nativeTheme)
  // und zieht bei jedem Wechsel sofort mit. Vor dem Fenster, damit es gleich richtig erscheint.
  const theme = createThemeSource(nativeTheme);
  themeSource = theme;
  followThemeSetting(theme, workspace);
  ipcMain.handle(IPC.themeCurrent, () => theme.current());
  // Zeigt das Fenster einen entfernten Rechner, tragen die Fensterknöpfe die Farbe seiner Titelleiste (Ticket 65).
  ipcMain.on(IPC.windowShowsRemote, (_e, next: unknown) => {
    showsRemote = next === true;
    if (mainWindow) showRemoteChrome(mainWindow, theme.current(), showsRemote);
  });

  // Port Zwischenablage (Ticket 68): im Testmodus eine eigene im Speicher, nie die echte des Nutzers; was ein anderes
  // Programm dort ablegt, kommt dann aus der Datei `THUB_TEST_CLIPBOARD`.
  const clipboardPort = createClipboard({
    testMode: TEST_HIDDEN,
    text: clipboard,
    clock: systemClock,
    testFile: process.env.THUB_TEST_CLIPBOARD,
  });
  registerIpc(workspace, clipboardPort);
  ipcMain.handle(IPC.voiceKeyStatus, () => voiceKeys.status());
  // Fernsteuerung (Ticket 62): erst nach `ready`, weil `net.WebSocket` und die Session vorher werfen.
  remote = REMOTE && energy ? startRemote(energy) : null;
  // Gastgeber- und Gast-Seite (Ticket 65): Tabs dieses Rechners für Gäste, Tabs der Rechner, die dieser steuern kann.
  sides = remote ? startSides(workspace, remote, mirrors, clipboardPort) : null;
  relaySetup = remote
    ? startRelaySetup({
        remote,
        sessionFetch: (url, init) => session.defaultSession.fetch(url, init),
        appPath: app.getAppPath(),
        clock: systemClock,
        testMode: TEST_HIDDEN,
        env: process.env,
        openExternal: (url) => shell.openExternal(url),
        send: (view) => sendToRenderer(IPC.relaySetupEvent, view),
      })
    : null;
  registerRemoteIpc();
  createWindow(workspace, theme, voiceKeys);
}

/**
 * Startet die Fernsteuerung mit ihren echten Ports: Verbindung über Chromium (`net.WebSocket` und `fetch` der
 * Standard-Session, damit Proxy und Zertifikate von Windows gelten), Geheimnisse über `safeStorage`, Einschlafen und
 * Aufwachen über `powerMonitor`, `fernsteuerung.json` im Datenordner. Im Testmodus und im Entwicklungsstart gilt ein
 * Vermittler aus `THUB_TEST_RELAY` und `THUB_TEST_RELAY_KEY` als eingerichtet, in der installierten THub nie. Ohne
 * Vermittler entsteht keine Datei und keine Verbindung.
 */
function startRemote(energy: Energy): RemoteControl {
  const control = createRemoteControl({
    connector: createRelayConnector({
      WebSocket: net.WebSocket as unknown as ElectronWebSocketClass,
      session: session.defaultSession,
      online: () => net.isOnline(),
    }),
    clock: systemClock,
    storage: new RemoteFileStore(path.join(app.getPath('userData'), REMOTE_FILE_NAME)),
    secrets: createSecrets(safeStorage),
    energy,
    allowLocalRelay: REMOTE_STARTUP.allowLocalRelay,
    // Ticket 64: Vorgabe für den Namen dieses Rechners und die Version im ersten Austausch einer Sitzung.
    hostName: os.hostname(),
    appVersion: app.getVersion(),
  });
  control.subscribe(() => sendToRenderer(IPC.remoteEvent, control.fullView()));
  control
    .start(REMOTE_STARTUP.testRelay)
    .catch((err: unknown) => console.error('Fernsteuerung konnte nicht starten:', err));
  return control;
}

/**
 * Gastgeber- und Gast-Seite (Ticket 65): Die Gast-Seite meldet der Oberfläche die Liste der Rechner, die dieser steuern
 * kann, und jeden neuen Stand eines davon.
 */
function startSides(
  ws: Workspace,
  control: RemoteControl,
  mirrors: MirrorHub | undefined,
  clipboardPort: ClipboardPort,
): RemoteSides {
  // Dauern misst die Fernsteuerung monoton (Ticket 67): Eine korrigierte Uhrzeit macht keine Eingabe alt. Zwischenablage
  // und Vorschläge für Ordner bringt Ticket 68.
  const started = startRemoteSides(ws, control, systemClock, mirrors, () => performance.now(), {
    clipboard: clipboardPort,
    folders: new FolderSuggester(nodeFolderFs, systemClock),
  });
  started.guest.subscribe({
    computers: (view) => sendToRenderer(IPC.computersEvent, view),
    event: (computerId, event) => sendToRenderer(IPC.computerEvent, computerId, event),
  });
  return started;
}

/** Kanäle des Bereichs „Fernsteuerung“; ohne Fernsteuerung liefert er `null`, und die Oberfläche zeigt keinen Bereich. */
function registerRemoteIpc(): void {
  ipcMain.handle(IPC.remoteView, () => remote?.fullView() ?? null);
  ipcMain.on(IPC.remoteCommand, (_e, command: RemoteCommand) => remote?.command(command));
  // Einrichten bei Cloudflare (Ticket 63): Der Schlüssel kommt nur mit `start` herein und bleibt im Hauptprozess.
  ipcMain.handle(IPC.relaySetupView, () => relaySetup?.view() ?? null);
  ipcMain.on(IPC.relaySetupCommand, (_e, command: RelaySetupCommand) => relaySetup?.command(command));
  // Die Rechner, die dieser steuern kann, und ihr Stand (Ticket 65); ohne Fernsteuerung keine bzw. ein leerer.
  ipcMain.handle(IPC.computersView, () => sides?.guest.computers() ?? null);
  ipcMain.handle(IPC.computerSnapshot, (_e, computerId: unknown) =>
    sides && typeof computerId === 'string' ? sides.guest.snapshot(computerId) : emptyComputerSnapshot(),
  );
  // Welchen entfernten Rechner das Fenster sichtbar zeigt (Ticket 66): Nur dessen angezeigter Tab bekommt Bild und Ausgabe.
  ipcMain.on(IPC.computersWatch, (_e, computerId: unknown, visible: unknown, foreground: unknown) =>
    sides?.guest.setShown(typeof computerId === 'string' ? computerId : null, visible === true, foreground === true),
  );
  // Befehle und Abfragen an einen entfernten Rechner (Ticket 67); die Gast-Seite prüft, der Gastgeber entscheidet.
  ipcMain.on(IPC.computerCommand, (_e, computerId: unknown, command: WorkspaceCommand) => {
    if (typeof computerId === 'string') sides?.guest.command(computerId, command);
  });
  ipcMain.handle(IPC.computerRecentDirs, (_e, computerId: unknown) =>
    sides && typeof computerId === 'string' ? sides.guest.recentDirs(computerId) : [],
  );
  ipcMain.handle(IPC.computerClosedTabs, (_e, computerId: unknown) =>
    sides && typeof computerId === 'string' ? sides.guest.closedTabs(computerId) : [],
  );
  // Ticket 68: Einfügen über die Zwischenablage des Gastgebers (PowerShell) und Vorschläge für Ordner auf ihm.
  ipcMain.on(IPC.computerPaste, (_e, computerId: unknown, tabId: unknown, text: unknown) => {
    if (typeof computerId === 'string' && typeof tabId === 'string' && typeof text === 'string') {
      sides?.guest.pasteViaClipboard(computerId, tabId, text);
    }
  });
  ipcMain.handle(IPC.computerFolders, (_e, computerId: unknown, input: unknown) =>
    sides && typeof computerId === 'string' && typeof input === 'string' ? sides.guest.folders(computerId, input) : null,
  );
}

/**
 * Export und Import (Ticket 82) mit den echten Datei-Dialogen von Windows am Fenster. Im Testmodus geht nie ein Dialog
 * auf: Die Wahl ist `THUB_TEST_PICK_FILE`, ohne die Variable ein Abbruch; die Angaben des Dialogs stehen in der Ausgabe.
 */
function startTransfer(ws: Workspace, tasksFolder: string): DataTransfer {
  const filters = (list: FileFilter[]) => list.map((f) => `${f.name} (*.${f.extensions.join(', *.')})`).join(', ');
  return new DataTransfer({
    dataDir: app.getPath('userData'),
    tasksFolder,
    appVersion: app.getVersion(),
    documentsDir: app.getPath('documents'),
    now: () => systemClock.now(),
    directoryExists: (dir) => hostSystem.directoryExists(dir),
    pickSaveFile: async (options) => {
      if (TEST_HIDDEN) {
        const picked = testPick(process.env);
        console.log(
          `Testmodus: Speichern-Dialog „${options.title}“ (Vorschlag ${options.defaultPath}, Filter ${filters(options.filters)}) liefert ${picked ?? 'Abbruch'}.`,
        );
        return picked;
      }
      if (!mainWindow) return null;
      const result = await dialog.showSaveDialog(mainWindow, options);
      return result.canceled || !result.filePath ? null : result.filePath;
    },
    pickOpenFile: async (options) => {
      if (TEST_HIDDEN) {
        const picked = testPick(process.env);
        console.log(
          `Testmodus: Öffnen-Dialog „${options.title}“ (Ordner ${options.defaultPath}, Filter ${filters(options.filters)}) liefert ${picked ?? 'Abbruch'}.`,
        );
        return picked;
      }
      if (!mainWindow) return null;
      const result = await dialog.showOpenDialog(mainWindow, options);
      return result.canceled ? null : (result.filePaths[0] ?? null);
    },
    workspace: ws,
    schema: () => ({ homeDir: hostSystem.homeDir(), defaultShellId: ws.snapshot().defaultShellId }),
    restart: restartForImport,
  });
}

/**
 * Nach einem bestätigten Import: THub beendet sich geordnet wie über „THub schliessen“ (`onBeforeQuit`, ohne die
 * Rückfrage der Freigabe) und startet neu; ersetzt wird dazwischen, nach dem Ende des Kerns. Im Testmodus startet THub
 * versteckt neu, mit derselben Umgebung (`THUB_TEST_HIDDEN`, `THUB_TEST_DATA_DIR`) und denselben Argumenten.
 */
function restartForImport(): void {
  if (shutdown !== 'running') return;
  if (TEST_HIDDEN) console.log('Testmodus: THub startet nach dem Import neu, versteckt und mit demselben Datenordner.');
  app.relaunch();
  // Erst nach der Antwort an die Oberfläche.
  setTimeout(() => app.quit(), 0);
}

/**
 * Nach dem Ende des Kerns, wenn ein Import bestätigt ist (Ticket 82): Zustand und Aufgaben schreiben ab jetzt nichts mehr,
 * dann ersetzen die vorbereiteten Dateien. Scheitert das, bleibt der alte Stand; die Meldung kommt nach dem Neustart.
 */
function commitPendingImport(): void {
  if (!transfer?.hasStaged()) return;
  stateStore?.close();
  taskStore?.close();
  transfer.commit();
}

/**
 * Einmalige Übernahme von Zustand und Verlauf aus dem Datenordner, den die App unter ihrem alten Namen
 * „TermHub“ hatte. Scheitert sie, startet die App ohne die alten Daten, wie bei einem ersten Start.
 */
function takeOverOldData(f: DataFolders): void {
  try {
    if (takeOverLegacyData(f) === 'taken-over') console.log(`Zustand und Verlauf aus ${f.legacy} übernommen.`);
  } catch (err) {
    console.error(`Zustand und Verlauf aus ${f.legacy} konnten nicht übernommen werden:`, err);
  }
}

/**
 * Legt den Aufgaben-Ordner `<Datenordner>\aufgaben` an (Ticket 42), den Ordner der Liste „Allgemein“, und liefert seinen
 * Pfad. Scheitert das Anlegen, läuft THub trotzdem; die Liste hat dann einen Ordner, den es noch nicht gibt.
 */
function createTasksFolder(): string {
  const folder = path.join(app.getPath('userData'), TASKS_FOLDER_NAME);
  try {
    fs.mkdirSync(folder, { recursive: true });
  } catch (err) {
    console.error(`Der Aufgaben-Ordner ${folder} konnte nicht angelegt werden:`, err);
  }
  return folder;
}

/**
 * Startet die lokale Schnittstelle und schreibt die Hook-Datei für diesen Start neu (Adresse und Port ändern
 * sich bei jedem Start). Scheitert das, läuft THub ohne Claude-Erkennung: Der Starter erreicht THub
 * nicht und startet claude unverändert.
 */
async function startLocalApi(): Promise<{ server: LocalApiServer; info: LocalApiInfo } | null> {
  let server: LocalApiServer | null = null;
  try {
    server = await LocalApiServer.start();
    // Beide Hook-Dateien, mit und ohne `statusLine` (Ticket 38); welche ein Start bekommt, entscheidet der Kern. Dazu die
    // MCP-Konfiguration claude-mcp.json für die Aufgaben-Werkzeuge (Ticket 42).
    const files = writeHookFiles(app.getPath('userData'), server.url);
    return { server, info: { url: server.url, token: server.token, ...files } };
  } catch (err) {
    console.error('Lokale Schnittstelle konnte nicht gestartet werden, Claude wird nicht erkannt:', err);
    await server?.close();
    return null;
  }
}

/**
 * Ein zweiter Start oder ein Klick auf eine Windows-Benachrichtigung (Ticket 47): Das bestehende Fenster kommt nach vorne,
 * auch aus minimiertem Zustand. Im Testmodus nimmt es niemandem den Fokus; das steht nur in der Ausgabe.
 */
function bringWindowToFront(): void {
  if (TEST_HIDDEN) {
    console.log('Testmodus: Das Fenster käme jetzt nach vorne.');
    return;
  }
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

/**
 * Die Taste für die Sprachaufnahme in ganz Windows und das Anzeigefenster dazu (Ticket 83). Im Testmodus meldet THub nie
 * eine echte Taste an und zeigt das Fenster nie; gedrückt wird dort über die Datei `THUB_TEST_KEYS`.
 */
function startVoiceKeys(ws: Workspace): VoiceKeys {
  const keys = createGlobalKeys({ testMode: TEST_HIDDEN, globalShortcut });
  const voice = new VoiceKeys({
    keys,
    overlay: createVoiceOverlay({
      testMode: TEST_HIDDEN,
      createWindow: (options) => new BrowserWindow(options),
      screen: () => screen,
      page: path.join(__dirname, '..', 'renderer', 'voice.html'),
      theme: () => themeSource?.current() ?? 'dark',
    }),
    clock: systemClock,
    press: () => ws.voiceKeyPressed(),
    submit: () => ws.dictationSubmit(),
    tabName: (tabId) => ws.snapshot().tabs.find((tab) => tab.id === tabId)?.name ?? '',
  });
  ws.subscribe((event) => {
    if (event.type === 'dictation') voice.dictation(event.state);
    else if (event.type === 'dictationMissed') voice.missed(event.reason);
    else if (event.type === 'settings') voice.settingsChanged(event.settings);
  });
  voice.settingsChanged(ws.snapshot().settings);
  // Mit dem Ende von THub ist jede Taste wieder frei, auch wenn das geordnete Beenden vorher scheitert.
  app.on('before-quit', () => voice.stop());
  app.on('will-quit', () => voice.stop());
  const { THUB_TEST_KEYS } = process.env;
  if (keys instanceof TestModeKeys && THUB_TEST_KEYS) {
    followTestFile(THUB_TEST_KEYS, keys, (front) => voice.foregroundChanged(front));
  }
  return voice;
}

// Erst Verlauf und Zustand sichern und alle Shells sauber beenden, dann wirklich beenden.
function onBeforeQuit(event: Electron.Event): void {
  if (shutdown === 'done' || !workspace) return;
  event.preventDefault();
  if (shutdown === 'stopping') return;
  shutdown = 'stopping';
  // Die Verbindung zum Vermittler endet sofort, ohne auf ihr `close` zu warten (Ticket 62); ein Einrichten ebenso.
  relaySetup?.shutdown();
  sides?.stop();
  remote?.shutdown();
  workspace
    .shutdown()
    .catch((err: unknown) => console.error('Zustand konnte beim Beenden nicht gesichert werden:', err))
    .then(() => localApi?.close())
    .catch((err: unknown) => console.error('Die lokale Schnittstelle liess sich nicht schliessen:', err))
    // Ein bestätigter Import ersetzt erst jetzt, nach dem letzten Schreiben des Kerns (Ticket 82).
    .then(() => commitPendingImport())
    .finally(() => {
      shutdown = 'done';
      app.quit();
    });
}

/**
 * Löst die Bremse der Oberfläche, damit sie trotz minimiertem Fenster sofort antwortet (Ticket 66, Stand für den
 * Spiegel; Ticket 81, Claudes Eingabe während einer Aufnahme); wie lange, bestimmt der Kern (für den Spiegel höchstens 5
 * Sekunden). Brauchen sie beide, gilt sie erst wieder, wenn der Letzte fertig ist. Danach meldet die Oberfläche ihre
 * Sichtbarkeit neu: Gelöst meldete sie sich immer als sichtbar. Beim Beenden bleibt sie gelöst (`handleWindowEnd`).
 */
const rendererThrottle = new SharedRelease(
  () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    mainWindow.webContents.setBackgroundThrottling(false);
    // Gelöst meldet sich auch ein minimiertes Fenster als sichtbar; die Gast-Seite holt dafür nichts.
    sides?.guest.pauseVisibility(true);
    return true;
  },
  () => {
    sides?.guest.pauseVisibility(false);
    if (shutdown !== 'running' || !mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents.setBackgroundThrottling(true);
    mainWindow.webContents.send(IPC.windowReportVisible);
  },
);

function sendToRenderer(channel: string, ...args: unknown[]): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, ...args);
}

/** Leitet einen Befehl aus dem Renderer an den Workspace-Kern weiter. */
function handleCommand(ws: Workspace, command: WorkspaceCommand): void {
  switch (command.type) {
    case 'createTab':
      ws.createTab({
        cwd: typeof command.cwd === 'string' ? command.cwd : undefined,
        shellId: typeof command.shellId === 'string' ? command.shellId : undefined,
      });
      return;
    case 'duplicateTab':
      ws.duplicateTab(command.tabId);
      return;
    case 'renameTab':
      ws.renameTab(command.tabId, command.name);
      return;
    case 'moveTab':
      ws.moveTab(command.tabId, command.index);
      return;
    case 'activateTab':
      ws.activateTab(command.tabId);
      return;
    case 'activateRelativeTab':
      ws.activateRelativeTab(command.offset);
      return;
    case 'activateTabAt':
      ws.activateTabAt(command.index);
      return;
    case 'createGroup':
      ws.createGroup(command.tabId);
      return;
    case 'groupTabs':
      ws.groupTabs(command.targetTabId, command.tabId);
      return;
    case 'moveTabToGroup':
      ws.moveTabToGroup(command.tabId, command.groupId, command.index);
      return;
    case 'removeTabFromGroup':
      ws.removeTabFromGroup(command.tabId, command.index);
      return;
    case 'renameGroup':
      ws.renameGroup(command.groupId, command.name);
      return;
    case 'moveGroup':
      ws.moveGroup(command.groupId, command.index);
      return;
    case 'dissolveGroup':
      ws.dissolveGroup(command.groupId);
      return;
    case 'closeGroup':
      ws.closeGroup(command.groupId);
      return;
    case 'newTabInGroup':
      ws.newTabInGroup(command.groupId);
      return;
    case 'requestClose':
      ws.requestClose(stringList(command.tabIds));
      return;
    case 'closeOtherTabs':
      ws.closeOtherTabs(command.tabId);
      return;
    case 'closeTabs':
      ws.closeTabs(stringList(command.tabIds));
      return;
    case 'reopenClosedTab':
      ws.reopenClosedTab(typeof command.tabId === 'string' ? command.tabId : undefined);
      return;
    case 'viewReady':
      // Die Ansichten der Oberfläche folgen der Grösse eines steuernden Gasts (Ticket 67).
      ws.viewReady(command.tabId, command.cols, command.rows, LOCAL_SIDE, { follows: command.follows === true });
      return;
    case 'resizeTab':
      ws.resizeTab(command.tabId, command.cols, command.rows);
      return;
    case 'writeToTab':
      ws.writeToTab(command.tabId, command.data);
      return;
    case 'restartTab':
      ws.restartTab(command.tabId);
      return;
    // Sprach-Knopf (Ticket 81); der Kern prüft Tab, Aufnahme und Zahl.
    case 'dictationStart':
      ws.dictationStart(command.tabId);
      return;
    case 'dictationStop':
      ws.dictationStop();
      return;
    case 'dictationSeen':
      ws.dictationSeen(command.run, command.sign);
      return;
    case 'dictationErase':
      ws.dictationErase(command.run, command.count);
      return;
    // Enter und die Taste für die Aufnahme (Ticket 83).
    case 'dictationSubmit':
      ws.dictationSubmit();
      return;
    case 'dictationText':
      ws.dictationText(command.run, command.text);
      return;
    case 'dictationMissed':
      ws.dictationMissed(command.reason);
      return;
    case 'saveHistory':
      ws.saveHistory(command.tabId, command.content);
      return;
    // Der Stand eines Terminals für seinen Spiegel (Ticket 66); der Kern prüft ihn wie Daten von aussen.
    case 'mirrorState':
      ws.mirrorState(command.tabId, command.seq, command.image);
      return;
    case 'windowForeground':
      ws.windowForeground(command.foreground === true);
      return;
    case 'windowVisible':
      ws.windowVisible(command.visible === true);
      return;
    case 'openToast':
      ws.openToast(command.toastId);
      return;
    case 'dismissToast':
      ws.dismissToast(command.toastId);
      return;
    case 'holdToast':
      ws.holdToast(command.toastId, command.hold === true);
      return;
    case 'updateSettings':
      ws.updateSettings(command.patch);
      return;
    case 'stepFontSize':
      ws.stepFontSize(command.step);
      return;
    case 'openTasks':
      ws.openTasks();
      return;
    case 'showTask':
      // Klick auf die Kurzmeldung „Aufgabe erfasst“ (Ticket 50); der Kern übergeht unbrauchbare Werte.
      ws.showTask(command.taskId);
      return;
    case 'tasksViewChange':
      // Der Kern übernimmt nur brauchbare Felder.
      ws.tasksViewChange(command.patch);
      return;
    case 'taskSetDone':
      // Der Kern übergeht unbrauchbare Werte, ebenso bei den Befehlen der Übersicht aus Ticket 46.
      ws.taskSetDone(command.taskId, command.done);
      return;
    case 'taskUpdate':
      ws.taskUpdate(command.taskId, command.change);
      return;
    case 'taskDelete':
      ws.taskDelete(command.taskId);
      return;
    case 'taskRestore':
      ws.taskRestore(command.taskId);
      return;
    case 'listRename':
      ws.listRename(command.listId, command.name);
      return;
    case 'listRecolor':
      ws.listRecolor(command.listId, command.color);
      return;
    case 'listDelete':
      ws.listDelete(command.listId);
      return;
    case 'reminderAction':
      // Der Kern übergeht unbrauchbare Werte.
      ws.reminderAction(command.toastId, command.action, command.later);
      return;
    // Claude-Konten (Ticket 53); der Kern übergeht unbrauchbare Werte.
    case 'accountCreate':
      ws.accountCreate(command.name, command.copySettings === true);
      return;
    case 'accountRename':
      ws.accountRename(command.accountId, command.name);
      return;
    case 'accountSetDefault':
      ws.accountSetDefault(command.accountId);
      return;
    case 'accountRemove':
      ws.accountRemove(command.accountId);
      return;
    case 'accountLogin':
      ws.accountLogin(command.accountId);
      return;
    case 'accountLogout':
      ws.accountLogout(command.accountId);
      return;
    case 'accountsRefresh':
      ws.accountsRefresh();
      return;
    case 'accountRuleAdd':
      ws.accountRuleAdd(command.folder, command.accountId);
      return;
    case 'accountRuleChange':
      ws.accountRuleChange(command.folder, command.accountId);
      return;
    case 'accountRuleRemove':
      ws.accountRuleRemove(command.folder);
      return;
    // Konto eines Claude-Tabs wechseln (Ticket 54); der Kern übergeht unbrauchbare Werte.
    case 'accountSwitch':
      ws.accountSwitch(command.tabId, command.accountId);
      return;
    // Farbe des Projekts (Ticket 75); der Kern übergeht eine Nummer ausserhalb der Palette.
    case 'setProjectColor':
      ws.setProjectColor(command.tabId, command.color);
      return;
    // „Steuerung zurückholen“ am eigenen Rechner (Ticket 67).
    case 'takeControl':
      ws.reclaimControl();
      return;
  }
}

/** Titel des Ordner-Dialogs je Zweck. */
const DIALOG_TITLES: Record<DirectoryPurpose, string> = {
  newTab: 'Ordner für das neue Terminal wählen',
  defaultCwd: 'Standardordner wählen',
  // Regel „Ordner → Konto“ der Claude-Konten (Ticket 53).
  accountRule: 'Ordner für die Regel wählen',
};

/** Eine Liste von Kennungen aus dem Renderer; alles andere als Zeichenketten fällt weg. */
function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function registerIpc(ws: Workspace, clipboardPort: ClipboardPort): void {
  ipcMain.handle(IPC.workspaceSnapshot, () => ws.snapshot());
  ipcMain.on(IPC.workspaceCommand, (_e, command: WorkspaceCommand) => handleCommand(ws, command));
  ipcMain.handle(IPC.workspaceRecentDirs, () => ws.recentDirs());
  ipcMain.handle(IPC.workspaceClosedTabs, () => ws.closedTabs());

  // Ordner-Dialog von Windows. Er startet im Standardordner, ohne ihn im Benutzerordner.
  // Im Testmodus geht kein Dialog auf dem Desktop auf: Die Wahl ist `THUB_TEST_PICK_DIR`, sonst abgebrochen.
  ipcMain.handle(IPC.dialogPickDirectory, async (_e, purpose: DirectoryPurpose) => {
    if (TEST_HIDDEN) {
      const picked = process.env.THUB_TEST_PICK_DIR || null;
      console.log(`Testmodus: Ordner-Dialog (${purpose}) liefert ${picked ?? 'Abbruch'}.`);
      return picked;
    }
    if (!mainWindow) return null;
    const defaultCwd = ws.snapshot().settings.defaultCwd;
    const result = await dialog.showOpenDialog(mainWindow, {
      title: DIALOG_TITLES[purpose] ?? DIALOG_TITLES.newTab,
      defaultPath: defaultCwd && hostSystem.directoryExists(defaultCwd) ? defaultCwd : hostSystem.homeDir(),
      properties: ['openDirectory'],
    });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });

  // „Ordner im Explorer öffnen“: Den Ordner bestimmt der Kern, aus dem Renderer kommt nur die Tab-Kennung.
  // Im Testmodus geht kein Explorer-Fenster auf dem Desktop auf; der Ordner steht stattdessen in der Ausgabe.
  ipcMain.handle(IPC.tabOpenFolder, async (_e, tabId: unknown) => {
    await openTabFolder(ws, tabId, {
      directoryExists: (dir) => hostSystem.directoryExists(dir),
      openPath: (dir) => {
        if (!TEST_HIDDEN) return shell.openPath(dir);
        console.log(`Testmodus: Der Explorer würde ${dir} öffnen.`);
        return Promise.resolve('');
      },
    });
  });

  // Version für die Versionszeile im Einstellungsdialog (Ticket 30).
  ipcMain.handle(IPC.appInfo, () => ({ version: app.getVersion(), packaged: app.isPackaged }));

  // Export und Import (Ticket 82); während THub endet, geht beides nicht mehr.
  ipcMain.handle(IPC.dataExport, (_e, sidebar: unknown): Promise<ExportResult> | ExportResult =>
    transfer && shutdown === 'running'
      ? transfer.exportData(sidebar)
      : { kind: 'failed', message: 'THub wird gerade beendet.' },
  );
  ipcMain.handle(IPC.dataImportPick, (): Promise<ImportPick> | ImportPick =>
    transfer && shutdown === 'running' ? transfer.pickImport() : { kind: 'canceled' },
  );
  ipcMain.handle(
    IPC.dataImportApply,
    (_e, token: unknown, areas: unknown, sidebar: unknown): ImportApply =>
      transfer && shutdown === 'running'
        ? transfer.applyImport(token, areas, sidebar)
        : { kind: 'failed', message: 'THub wird gerade beendet; nichts wurde geändert.' },
  );
  // Einmal: Ein Neuladen der Oberfläche zeigt die Kurzmeldung nicht noch einmal.
  ipcMain.handle(IPC.dataImportOutcome, () => {
    const outcome = importOutcome;
    importOutcome = null;
    return outcome;
  });

  // Antwort auf die Rückfrage beim Schliessen eines freigegebenen Rechners (Ticket 70); ohne offene Frage ohne Wirkung.
  ipcMain.on(IPC.windowAnswerQuit, (_e, quit: unknown) => quitGuard?.answer(quit));

  // Im Testmodus eine eigene Zwischenablage im Speicher: Prüfungen von „Pfad kopieren“ oder Kopieren im Terminal
  // dürfen die echte Zwischenablage des Nutzers weder lesen noch überschreiben. Beides über den Port (Ticket 68).
  ipcMain.handle(IPC.clipboardRead, () => clipboardPort.readText());
  ipcMain.handle(IPC.clipboardWrite, (_e, text: string) => clipboardPort.writeText(String(text)));

  // Ctrl+Klick auf einen Link im Terminal. Die Adresse prüft der Hauptprozess selbst noch einmal (nur http und https),
  // bevor er sie im Standardbrowser öffnet. Im Testmodus geht kein Browser auf dem Desktop auf; die Adresse steht nur
  // in der Ausgabe.
  ipcMain.handle(IPC.linkOpen, async (_e, url: unknown) => {
    await openWebLink(url, {
      openExternal: (link) => {
        if (!TEST_HIDDEN) return shell.openExternal(link);
        console.log(`Testmodus: Der Browser würde ${link} öffnen.`);
        return Promise.resolve();
      },
    });
  });
}

/** Öffnet das Fenster so, wie der Kern es vorgibt, und meldet ihm jede Änderung von Grösse und Lage. */
function createWindow(ws: Workspace, theme: ThemeSource, voiceKeys: VoiceKeys): void {
  const { bounds, maximized } = ws.windowState();
  const win = new BrowserWindow({
    ...bounds,
    // Testmodus: ausserhalb des Bildschirms, ohne Taskleisten-Eintrag (siehe TEST_HIDDEN).
    ...(TEST_HIDDEN ? { x: -32000, y: -32000, skipTaskbar: true } : {}),
    minWidth: 600,
    minHeight: 360,
    show: false,
    // Ohne Windows-Rahmen: Die Oberfläche zeichnet die Titelleiste mit den Tabs selbst. Die nativen
    // Fensterknöpfe bleiben als Overlay darüber, mit ihnen die Andock-Layouts von Windows 11.
    titleBarStyle: 'hidden',
    // Deckende Fensterfarbe des Designs (--win-solid), damit beim Öffnen nichts aufblitzt, und die
    // Farben der Fensterknöpfe. Kein Mica, keine Transparenz.
    ...windowChrome(theme.current()),
    title: 'THub',
    // Eigenes Symbol (Ticket 29), auch unpaketiert; sonst zeigte `npm start` das von Electron. build.mjs legt es nach dist.
    icon: path.join(__dirname, '..', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  mainWindow = win;

  // Das Fenster zeigt nur die eigene Oberfläche. Ein auf das Fenster gezogener Link oder eine Datei würde
  // sonst wegnavigieren, und eine fremde Seite bekäme Zugriff auf die Terminal-Schnittstelle aus dem Preload.
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.on('will-redirect', (event) => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  // Lädt die Oberfläche neu, stürzt sie ab oder antwortet sie nicht mehr, könnte niemand eine Aufnahme über den
  // Sprach-Knopf beenden, und das Bild fehlte, an dem THub ihr Ende erkennt: Sie endet sofort (Ticket 81).
  const endDictation = (): void => ws.dictationStop('reload');
  win.webContents.on('did-start-loading', endDictation);
  win.webContents.on('render-process-gone', endDictation);
  win.on('unresponsive', endDictation);

  // Im Vordergrund ist keine Taste bei Windows angemeldet (Ticket 83): Dort wirkt sie im Fenster.
  win.on('focus', () => voiceKeys.foregroundChanged(true));
  win.on('blur', () => voiceKeys.foregroundChanged(false));

  // Gemeldet werden die normale Grösse und Lage (auch im maximierten Zustand) und ob maximiert.
  // Minimiert bleibt der zuletzt gemeldete Zustand stehen, sonst ginge „maximiert“ verloren.
  const reportWindow = (): void => {
    if (TEST_HIDDEN || win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
    ws.windowChanged({ bounds: win.getNormalBounds(), maximized: win.isMaximized() });
  };
  win.on('resize', reportWindow);
  win.on('move', reportWindow);
  win.on('maximize', reportWindow);
  win.on('unmaximize', reportWindow);
  win.on('close', reportWindow);
  win.on('closed', () => {
    mainWindow = null;
  });
  win.once('closed', followTheme(win, theme, () => showsRemote));
  handleWindowEnd(win, ws);

  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  if (TEST_HIDDEN) {
    // Ohne Aktivierung zeigen: Das Fenster nimmt niemandem den Fokus weg.
    win.showInactive();
    return;
  }
  // Maximiert öffnen: Darunter bleibt die gespeicherte normale Grösse, „Wiederherstellen“ führt dorthin.
  if (maximized) win.maximize();
  win.show();
}

/**
 * Beenden über das Fenster (`×`, Alt+F4, Taskleiste): Das Schliessen wird abgefangen und läuft als
 * geordnetes Beenden (onBeforeQuit), solange der Renderer noch lebt und dem Kern den Verlauf liefern
 * kann. Erst danach schliesst sich das Fenster wirklich. Ist die Freigabe an, fragt THub vorher (Ticket 70).
 * Bei einer Windows-Abmeldung oder einem Neustart schreibt der Kern sofort, ohne auf den Renderer zu warten.
 */
function handleWindowEnd(win: BrowserWindow, ws: Workspace): void {
  // Ticket 70: Ist die Freigabe an, fragt THub erst nach (quitQuestion.ts); sonst und nach „THub schliessen“ wie bisher.
  const guard = new QuitGuard({
    sharing: () => remote?.fullView().machines?.sharing === true,
    controller: () => {
      const controller = ws.controller();
      return controller.side === 'guest' ? controller.name : null;
    },
    front: bringWindowToFront,
    // Zustand und Aufgaben sind danach geschrieben, der Verlauf ist angestossen (aus den Spiegeln meist in Millisekunden);
    // im Testmodus meldet eine zweite Zeile, wenn alles geschrieben ist.
    save: () => {
      void ws.saveNow().then((saved) => {
        if (!TEST_HIDDEN) return;
        console.log(
          saved
            ? 'Testmodus: Zustand und Verlauf für die Rückfrage sind gesichert.'
            : 'Testmodus: Zustand und Verlauf für die Rückfrage liessen sich nicht vollständig sichern.',
        );
      });
    },
    ask: (question) => {
      if (TEST_HIDDEN) console.log('Testmodus: Rückfrage beim Schliessen; Sichern von Zustand und Verlauf angestossen.');
      sendToRenderer(IPC.windowAskQuit, question);
    },
    quit: () => closeWindowNow(win),
    schedule: (ms, callback) => systemClock.schedule(ms, callback),
  });
  quitGuard = guard;
  win.on('close', (event) => {
    if (shutdown === 'done') return;
    event.preventDefault();
    if (shutdown === 'running') guard.close();
    else closeWindowNow(win);
  });

  const onSessionEnd = (): void => {
    try {
      ws.sessionEnding();
    } catch (err) {
      console.error('Zustand konnte bei der Windows-Abmeldung nicht gesichert werden:', err);
    }
  };
  // Bei Abmeldung, Neustart und Herunterfahren fragt THub nie nach (Ticket 70); endet die Sitzung nach der Anfrage nicht
  // innert 30 Sekunden, war das Herunterfahren abgebrochen, und THub fragt wieder.
  win.on('query-session-end', () => {
    guard.sessionQuery();
    onSessionEnd();
  });
  win.on('session-end', () => {
    guard.sessionEnd();
    onSessionEnd();
  });
}

/**
 * Das Fenster verschwindet sofort, und THub endet geordnet (onBeforeQuit). Versteckt darf der Renderer nicht gebremst
 * werden, sonst käme seine Antwort mit dem Verlauf womöglich erst nach dem Zeitlimit.
 */
function closeWindowNow(win: BrowserWindow): void {
  if (!win.isDestroyed()) {
    win.webContents.setBackgroundThrottling(false);
    win.hide();
  }
  app.quit();
}
