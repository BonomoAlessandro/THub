import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { StateStore } from '../../src/main/store';
import { TaskFileStore } from '../../src/main/taskStore';
import { DataTransfer } from '../../src/main/transfer/dataTransfer';
import { startWorkspaceWithApi, type TestWorkspace, type TestWorkspaceOptions } from '../support/harness';
import { makeTempDir } from '../support/tempDir';

// Export und Import (Ticket 82) mit dem echten Kern und den echten Speichern in Temp-Ordnern, wie zwei Rechner: Auf dem
// ersten einrichten und exportieren, auf dem zweiten mit eigenem Stand importieren, „neu starten“ und vergleichen; dann
// die Sicherung zurückholen. Dazu Tabs mit einem Konto oder Ordner, den es auf dem zweiten Rechner nicht gibt: Sie starten
// wie heute in solchen Fällen.

const OLD_HOME = 'C:\\Users\\alt';
const NEW_HOME = 'C:\\Users\\neu';
const PROJ = 'C:\\proj';
const WEB = 'C:\\proj\\web';
const NOW = Date.UTC(2026, 11, 17, 13, 0, 0);

const PS = '"$env:SystemRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoProfile -NoLogo -ExecutionPolicy Bypass';
const psResume = (id: string): string =>
  `if ($env:THUB_STARTER) { & ${PS} -File $env:THUB_STARTER --resume ${id} } else { claude --resume ${id} }`;

const running: TestWorkspace[] = [];

afterEach(async () => {
  for (const h of running.splice(0)) await h.workspace.shutdown();
});

/** Ein Rechner: Datenordner mit echtem Speicher für Zustand und Aufgaben, und der Kern darauf. */
interface Machine {
  dataDir: string;
  h: TestWorkspace;
  transfer: DataTransfer;
  /** Was die Datei-Dialoge als Nächstes liefern. */
  pick: { save: string | null; open: string | null };
  restarts: number;
}

async function boot(dataDir: string, options: TestWorkspaceOptions): Promise<Machine> {
  const h = await startWorkspaceWithApi({
    ...options,
    now: NOW,
    storage: new StateStore(path.join(dataDir, 'state.json')),
    taskStorage: new TaskFileStore(path.join(dataDir, 'aufgaben.json')),
  });
  running.push(h);
  h.showAllViews();
  const machine = { dataDir, h, pick: { save: null, open: null }, restarts: 0 } as unknown as Machine;
  machine.transfer = new DataTransfer({
    dataDir,
    tasksFolder: h.tasksFolder,
    appVersion: '0.12.0',
    documentsDir: dataDir,
    now: () => NOW,
    directoryExists: () => true,
    pickSaveFile: async () => machine.pick.save,
    pickOpenFile: async () => machine.pick.open,
    workspace: h.workspace,
    schema: () => ({ homeDir: h.system.homeDir(), defaultShellId: h.snapshot().defaultShellId }),
    restart: () => {
      machine.restarts++;
    },
    log: () => undefined,
  });
  return machine;
}

/** Wie main.ts nach einem bestätigten Import: Kern beenden, Speicher schliessen, ersetzen, neu starten. */
async function restartAfterImport(m: Machine, options: TestWorkspaceOptions): Promise<Machine> {
  await m.h.workspace.shutdown();
  running.splice(running.indexOf(m.h), 1);
  m.transfer.commit();
  return boot(m.dataDir, options);
}

/** Der erste Rechner: Einstellungen, Tabs in einer Gruppe mit Projektfarbe, Claude-Tabs, Aufgaben. */
async function oldMachine(): Promise<Machine> {
  const dataDir = makeTempDir();
  const tasksFolder = `${OLD_HOME}\\AppData\\Roaming\\THub\\aufgaben`;
  fs.writeFileSync(
    path.join(dataDir, 'state.json'),
    JSON.stringify({
      version: 2,
      settings: {
        defaultCwd: PROJ,
        defaultShellId: 'pwsh',
        theme: 'dark',
        tabLayout: 'sidebar',
        fontSize: 17,
        notifications: false,
        reminderTime: '07:45',
        claudeAccounts: { standardName: 'Alt-Firma', extra: [{ id: 'k5', name: 'Alt-Privat' }], lastNumber: 5 },
      },
      tabs: [
        { id: 'tab-std', name: 'proj', shellId: 'pwsh', startCwd: PROJ, claude: { sessionId: 'sess-std', cwd: PROJ, confirmed: true, hadPrompt: true } },
        {
          id: 'tab-web',
          name: 'web',
          nameIsManual: true,
          shellId: 'pwsh',
          startCwd: WEB,
          groupId: 'g1',
          chosenAccountId: 'k5',
          claude: { sessionId: 'sess-web', cwd: WEB, confirmed: true, hadPrompt: true, accountId: 'k5' },
        },
        { id: 'tab-cmd', name: 'build', nameIsManual: true, shellId: 'cmd', startCwd: WEB, groupId: 'g1' },
      ],
      groups: [{ id: 'g1', name: 'Kunde', selectedTabId: 'tab-cmd' }],
      activeTabId: 'tab-std',
      recentDirs: [WEB, PROJ],
      projectColors: [{ folder: WEB, color: 6, manual: true, seenAt: 1 }],
    }),
  );
  fs.writeFileSync(
    path.join(dataDir, 'aufgaben.json'),
    JSON.stringify({
      version: 2,
      lastIds: { task: 3, list: 2 },
      lists: [
        { id: 'l1', name: 'Allgemein', folder: tasksFolder, color: 'slate', createdAt: 1 },
        { id: 'l2', name: 'Post', color: 'amber', createdAt: 2 },
      ],
      tasks: [
        { id: 't1', listId: 'l1', title: 'Steuern', termine: ['2026-12-20T10:00'], frist: '2026-12-24', createdAt: 3, doneAt: null },
        { id: 't3', listId: 'l2', title: 'Brief einwerfen', createdAt: 4, doneAt: 5 },
      ],
    }),
  );
  return boot(dataDir, { homeDir: OLD_HOME, directories: [PROJ, WEB] });
}

/** Der zweite Rechner mit eigenem Stand; dort gibt es C:\proj nicht und das Konto k5 nicht. */
const NEW_OPTIONS: TestWorkspaceOptions = { homeDir: NEW_HOME, directories: ['D:\\eigen'] };

async function newMachine(): Promise<Machine> {
  const dataDir = makeTempDir();
  fs.writeFileSync(
    path.join(dataDir, 'state.json'),
    JSON.stringify({
      version: 2,
      settings: { theme: 'light', defaultShellId: 'cmd', claudeAccounts: { standardName: 'Neu-Firma', extra: [{ id: 'k1', name: 'Neu-Privat' }], lastNumber: 1 } },
      tabs: [{ id: 'eigen-1', name: 'eigen', nameIsManual: true, shellId: 'cmd', startCwd: 'D:\\eigen' }],
      activeTabId: 'eigen-1',
    }),
  );
  fs.writeFileSync(
    path.join(dataDir, 'aufgaben.json'),
    JSON.stringify({ version: 2, lists: [{ id: 'l1', name: 'Eigene' }], tasks: [{ id: 't1', listId: 'l1', title: 'Eigene Aufgabe' }] }),
  );
  return boot(dataDir, NEW_OPTIONS);
}

async function exportTo(m: Machine, file: string): Promise<void> {
  m.pick.save = file;
  const result = await m.transfer.exportData({ width: 280, collapsed: false, closedGroups: ['g1'] });
  expect(result).toEqual({ kind: 'saved', path: file });
}

async function importAll(m: Machine, file: string): Promise<string> {
  m.pick.open = file;
  const pick = await m.transfer.pickImport();
  if (pick.kind !== 'ready') throw new Error(JSON.stringify(pick));
  const applied = m.transfer.applyImport(pick.token, ['settings', 'tabs', 'tasks'], { width: 200, collapsed: true, closedGroups: [] });
  if (applied.kind !== 'restarting') throw new Error(JSON.stringify(applied));
  expect(m.restarts).toBe(1);
  return applied.backup;
}

/** Was ein Vergleich der beiden Rechner betrachtet. */
function view(h: TestWorkspace) {
  const snap = h.snapshot();
  const { claudeAccounts: _accounts, ...settings } = snap.settings;
  return {
    settings,
    tabs: snap.tabs.map((t) => ({ id: t.id, name: t.name, groupId: t.groupId, special: t.special, project: t.project })),
    activeTabId: snap.activeTabId,
    groups: snap.groups.map((g) => ({ id: g.id, name: g.name, tabIds: g.tabIds })),
    lists: snap.tasks.lists.map((l) => ({ id: l.id, name: l.name, color: l.color })),
    tasks: snap.tasks.tasks.map((t) => ({ id: t.id, title: t.title, termine: t.termine, frist: t.frist, doneAt: t.doneAt })),
  };
}

describe('Export und Import zwischen zwei Rechnern', () => {
  it('nach Import und Neustart: Einstellungen, Tabs mit Gruppen und Farben und Aufgaben wie im Export; Konten bleiben', async () => {
    const a = await oldMachine();
    const file = path.join(makeTempDir(), 'THub-Export.json');
    await exportTo(a, file);
    const b = await newMachine();

    await importAll(b, file);
    // Bis zum Neustart ändert sich am Kern nichts.
    expect(b.h.tabs().map((t) => t.name)).toEqual(['eigen']);
    const b2 = await restartAfterImport(b, NEW_OPTIONS);

    expect(view(b2.h)).toEqual(view(a.h));
    expect(b2.h.snapshot().settings.claudeAccounts.standardName).toBe('Neu-Firma');
    expect(b2.h.snapshot().settings.claudeAccounts.extra.map((x) => x.name)).toEqual(['Neu-Privat']);
    // Die Farbe des Projekts, auch wenn es den Ordner hier nicht gibt.
    const stored = JSON.parse(fs.readFileSync(path.join(b2.dataDir, 'state.json'), 'utf8'));
    expect(stored.projectColors).toContainEqual(expect.objectContaining({ folder: WEB, color: 6, manual: true }));
    expect(b2.h.tabs().find((t) => t.id === 'tab-web')?.project).toMatchObject({ color: 6, manual: true });
    expect(stored.transferDir).toBe(path.dirname(file));
    // „Allgemein“ hat den Aufgaben-Ordner dieses Rechners.
    expect(b2.h.snapshot().tasks.generalListId).toBe('l1');
    expect(b2.h.snapshot().tasks.lists.find((l) => l.id === 'l1')?.folder).toBe(b2.h.tasksFolder);
    expect(b2.h.tasksFolder.startsWith(NEW_HOME)).toBe(true);
  });

  it('Tabs mit einem Ordner, den es nicht gibt: Sie starten im Benutzerordner, die Claude-Session wird fortgesetzt', async () => {
    const a = await oldMachine();
    const file = path.join(makeTempDir(), 'x.json');
    await exportTo(a, file);
    const b = await newMachine();
    await importAll(b, file);

    const b2 = await restartAfterImport(b, NEW_OPTIONS);

    const start = b2.h.terminal.startsFor('tab-std')[0];
    expect(start.order).toMatchObject({ cwd: NEW_HOME, startCommand: psResume('sess-std') });
    b2.h.workspace.activateTab('tab-cmd');
    expect(b2.h.terminal.startsFor('tab-cmd')[0]?.order.cwd).toBe(NEW_HOME);
  });

  it('Tabs mit einem Konto, das es hier nicht gibt: kein Fortsetzen, neue Sessions nach den Regeln wie nach dem Löschen eines Kontos', async () => {
    const a = await oldMachine();
    const file = path.join(makeTempDir(), 'x.json');
    await exportTo(a, file);
    const b = await newMachine();
    await importAll(b, file);

    const b2 = await restartAfterImport(b, NEW_OPTIONS);
    b2.h.workspace.activateTab('tab-web');

    expect(b2.h.terminal.startsFor('tab-web').map((s) => s.order.startCommand ?? '')).not.toContainEqual(
      expect.stringContaining('--resume'),
    );
    expect(b2.h.tabs().find((t) => t.id === 'tab-web')).not.toHaveProperty('chosenAccountId');
    const res = await b2.h.api.launch({ tabId: 'tab-web', case: 'new', cwd: NEW_HOME });
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).not.toHaveProperty('configDir');
  });

  it('die Sicherung zurückimportiert: der alte Stand des zweiten Rechners ist wieder da', async () => {
    const a = await oldMachine();
    const file = path.join(makeTempDir(), 'x.json');
    await exportTo(a, file);
    const b = await newMachine();
    const before = view(b.h);

    const backup = await importAll(b, file);
    const b2 = await restartAfterImport(b, NEW_OPTIONS);
    expect(view(b2.h)).not.toEqual(before);
    await importAll(b2, backup);
    const b3 = await restartAfterImport(b2, NEW_OPTIONS);

    expect(view(b3.h)).toEqual(before);
    expect(fs.readdirSync(path.join(b3.dataDir, 'sicherungen'))).toHaveLength(2);
  });
});
