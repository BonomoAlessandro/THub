import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DataTransfer, type DataTransferPorts } from '../../src/main/transfer/dataTransfer';
import { readExport } from '../../src/main/transfer/exportFile';
import {
  ALL_FILES_FILTER,
  EXPORT_FILTER,
  exportFileName,
  testPick,
  withJsonExtension,
  type OpenFileDialog,
  type SaveFileDialog,
} from '../../src/main/transfer/transferDialogs';
import { backupFileName, OUTCOME_FILE_NAME } from '../../src/main/transfer/transferFiles';
import { readPersistedState, type PersistedState } from '../../src/main/workspace/schema';
import { readTaskFile, type TaskFile } from '../../src/main/workspace/taskSchema';
import type { ExportResult, ImportApply, ImportPick } from '../../src/shared/dataTransfer';
import { makeTempDir } from '../support/tempDir';

// Export und Import im Hauptprozess (Ticket 82) mit echten Dateien in Temp-Ordnern und nachgemachten Datei-Dialogen und
// Kern: Optionen der Dialoge, „Abbrechen“, die geprüfte Datei bis zur Rückfrage, Sicherung, vorbereitetes Ersetzen,
// Ersetzen nach dem Ende des Kerns, Rückfall bei Fehlern und die Meldung nach dem Neustart.

const CTX = { homeDir: 'C:\\Users\\tester', defaultShellId: 'pwsh' };
const NOW = new Date(2026, 11, 17, 14, 5, 9).getTime();

/** Ein nachgemachter Kern mit Zustand und Aufgaben, wie `exportData` sie liefert. */
class FakeCore {
  transfer: string | undefined;
  constructor(
    public state: PersistedState,
    public tasks: TaskFile,
  ) {}
  exportData() {
    return { state: structuredClone(this.state), tasks: structuredClone(this.tasks) };
  }
  transferDir() {
    return this.transfer;
  }
  setTransferDir(dir: string) {
    this.transfer = dir;
  }
}

function stateWith(name: string, theme: 'dark' | 'light'): PersistedState {
  return readPersistedState(
    {
      version: 2,
      settings: { theme, claudeAccounts: { standardName: `Konto von ${name}` } },
      tabs: [
        { id: `${name}-1`, name: `${name} eins`, shellId: 'pwsh', startCwd: `C:\\${name}`, groupId: 'g' },
        { id: `${name}-2`, name: `${name} zwei`, shellId: 'cmd', startCwd: `C:\\${name}\\b`, groupId: 'g' },
      ],
      groups: [{ id: 'g', name: `Gruppe ${name}`, selectedTabId: `${name}-1` }],
      activeTabId: `${name}-2`,
    },
    CTX,
  ).state;
}

function tasksWith(title: string): TaskFile {
  return readTaskFile({ version: 2, lists: [{ id: 'l1', name: 'Post' }], tasks: [{ id: 't1', listId: 'l1', title }] });
}

interface Setup {
  dataDir: string;
  documents: string;
  core: FakeCore;
  transfer: DataTransfer;
  saveDialogs: SaveFileDialog[];
  openDialogs: OpenFileDialog[];
  restarts: number;
  /** Was die Dialoge als Nächstes liefern; `null` heisst „Abbrechen“. */
  pick: { save: string | null; open: string | null };
}

function setup(state = stateWith('alt', 'light'), tasks = tasksWith('Alte Aufgabe')): Setup {
  const dataDir = makeTempDir();
  const documents = makeTempDir();
  const s = {
    dataDir,
    documents,
    core: new FakeCore(state, tasks),
    saveDialogs: [],
    openDialogs: [],
    restarts: 0,
    pick: { save: null, open: null },
  } as unknown as Setup;
  const ports: DataTransferPorts = {
    dataDir,
    tasksFolder: path.join(dataDir, 'aufgaben'),
    appVersion: '0.12.0',
    documentsDir: documents,
    now: () => NOW,
    directoryExists: (dir) => fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory() ?? false,
    pickSaveFile: async (options) => {
      s.saveDialogs.push(options);
      return s.pick.save;
    },
    pickOpenFile: async (options) => {
      s.openDialogs.push(options);
      return s.pick.open;
    },
    workspace: s.core,
    schema: () => CTX,
    restart: () => {
      s.restarts++;
    },
    log: () => undefined,
  };
  s.transfer = new DataTransfer(ports);
  // Der Stand „auf der Platte“, so wie ihn der Kern beim Beenden schreibt.
  fs.writeFileSync(path.join(dataDir, 'state.json'), JSON.stringify(state));
  fs.writeFileSync(path.join(dataDir, 'aufgaben.json'), JSON.stringify(tasks));
  fs.mkdirSync(path.join(dataDir, 'history'));
  fs.writeFileSync(path.join(dataDir, 'history', 'alt-1.json'), '{"version":1,"savedAt":1,"content":"dir"}');
  return s;
}

/** Ein Export eines anderen Rechners als Datei in `dir`. */
async function exportFrom(dir: string, name = 'neu', theme: 'dark' | 'light' = 'dark'): Promise<string> {
  const other = setup(stateWith(name, theme), tasksWith(`Aufgabe von ${name}`));
  other.pick.save = path.join(dir, `${name}.json`);
  const result = await other.transfer.exportData({ width: 320, collapsed: true, closedGroups: ['g'] });
  if (result.kind !== 'saved') throw new Error(JSON.stringify(result));
  return result.path;
}

async function ready(s: Setup, file: string): Promise<Extract<ImportPick, { kind: 'ready' }>> {
  s.pick.open = file;
  const pick = await s.transfer.pickImport();
  if (pick.kind !== 'ready') throw new Error(JSON.stringify(pick));
  return pick;
}

function readJson(file: string): unknown {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function backups(dataDir: string): string[] {
  const dir = path.join(dataDir, 'sicherungen');
  return fs.existsSync(dir) ? fs.readdirSync(dir) : [];
}

const SIDEBAR = { width: 250, collapsed: false, closedGroups: [] as string[] };

describe('Datei-Dialoge', () => {
  it('Speichern: Vorschlag THub-Export-<Datum>.json beim ersten Mal in „Dokumente“, Filter *.json', async () => {
    const s = setup();

    await s.transfer.exportData(SIDEBAR);

    expect(exportFileName(NOW)).toBe('THub-Export-2026-12-17.json');
    expect(s.saveDialogs).toEqual([
      {
        title: 'THub exportieren',
        defaultPath: path.win32.join(s.documents, 'THub-Export-2026-12-17.json'),
        buttonLabel: 'Exportieren',
        filters: [{ name: 'THub-Export', extensions: ['json'] }],
      },
    ]);
  });

  it('Öffnen: eine Datei, Filter *.json und umschaltbar auf alle Dateien, beim ersten Mal in „Dokumente“', async () => {
    const s = setup();

    await s.transfer.pickImport();

    expect(s.openDialogs).toEqual([
      {
        title: 'THub-Export importieren',
        defaultPath: s.documents,
        buttonLabel: 'Importieren',
        filters: [EXPORT_FILTER, ALL_FILES_FILTER],
        properties: ['openFile'],
      },
    ]);
    expect(ALL_FILES_FILTER).toEqual({ name: 'Alle Dateien', extensions: ['*'] });
  });

  it('danach im Ordner des letzten Exports bzw. Imports; gibt es ihn nicht mehr, wieder in „Dokumente“', async () => {
    const s = setup();
    const target = makeTempDir();
    s.pick.save = path.join(target, 'mein-export');

    await s.transfer.exportData(SIDEBAR);
    await s.transfer.pickImport();
    await s.transfer.exportData(SIDEBAR);

    expect(s.core.transferDir()).toBe(target);
    expect(s.openDialogs[0].defaultPath).toBe(target);
    expect(path.win32.dirname(s.saveDialogs[1].defaultPath)).toBe(target);

    s.core.setTransferDir(path.join(target, 'gibt-es-nicht'));
    await s.transfer.pickImport();
    expect(s.openDialogs[1].defaultPath).toBe(s.documents);
  });

  it('ein Name ohne Endung bekommt .json; die Wahl im Testmodus kommt aus THUB_TEST_PICK_FILE', () => {
    expect(withJsonExtension('C:\\a\\export')).toBe('C:\\a\\export.json');
    expect(withJsonExtension('C:\\a\\export.json')).toBe('C:\\a\\export.json');
    expect(withJsonExtension('C:\\a\\export.txt')).toBe('C:\\a\\export.txt');
    expect(testPick({ THUB_TEST_PICK_FILE: 'C:\\tmp\\x.json' })).toBe('C:\\tmp\\x.json');
    expect(testPick({ THUB_TEST_PICK_FILE: '  ' })).toBeNull();
    expect(testPick({})).toBeNull();
  });
});

describe('Export', () => {
  it('schreibt die Datei mit allen drei Bereichen dorthin, wo sie hin soll', async () => {
    const s = setup();
    const target = makeTempDir();
    s.pick.save = path.join(target, 'mein-export');

    const result = await s.transfer.exportData({ width: 300, collapsed: true, closedGroups: ['g'] });

    const file = path.join(target, 'mein-export.json');
    expect(result).toEqual<ExportResult>({ kind: 'saved', path: file });
    const read = readExport(fs.readFileSync(file, 'utf8'), CTX);
    expect(read.ok && Object.keys(read.preview.areas)).toEqual(['settings', 'tabs', 'tasks']);
    expect(read.ok && read.data.settings?.sidebar).toEqual({ width: 300, collapsed: true });
    expect(read.ok && read.data.tabs?.closedGroups).toEqual(['g']);
    expect(fs.readdirSync(target)).toEqual(['mein-export.json']);
  });

  it('„Abbrechen“ schreibt nichts und merkt sich keinen Ordner', async () => {
    const s = setup();

    expect(await s.transfer.exportData(SIDEBAR)).toEqual({ kind: 'canceled' });
    expect(fs.readdirSync(s.documents)).toEqual([]);
    expect(s.core.transferDir()).toBeUndefined();
  });

  it('lässt sich die Datei nicht schreiben, kommt eine Meldung', async () => {
    const s = setup();
    const blocker = path.join(makeTempDir(), 'datei');
    fs.writeFileSync(blocker, 'x');
    s.pick.save = path.join(blocker, 'export.json');

    const result = await s.transfer.exportData(SIDEBAR);

    expect(result.kind).toBe('failed');
    expect(result.kind === 'failed' && result.message).toMatch(/^Die Datei konnte nicht geschrieben werden: /);
  });
});

describe('Import bis zur Rückfrage', () => {
  it('„Abbrechen“ im Öffnen-Dialog ändert nichts', async () => {
    const s = setup();

    expect(await s.transfer.pickImport()).toEqual({ kind: 'canceled' });
    expect(s.transfer.applyImport('irgendwas', ['settings'], SIDEBAR)).toMatchObject({ kind: 'failed' });
    expect(backups(s.dataDir)).toEqual([]);
    expect(s.restarts).toBe(0);
  });

  it('eine kaputte, fremde, neuere oder fehlende Datei: Meldung, nichts ändert sich', async () => {
    const s = setup();
    const dir = makeTempDir();
    const files: Record<string, string> = {
      kaputt: '{"format": "thub-',
      fremd: JSON.stringify({ name: 'package', version: '1.0.0' }),
      neuer: JSON.stringify({ format: 'thub-export', formatVersion: 99, appVersion: '9.0.0', settings: {} }),
    };
    const before = fs.readFileSync(path.join(s.dataDir, 'state.json'), 'utf8');

    for (const [name, content] of Object.entries(files)) {
      const file = path.join(dir, `${name}.json`);
      fs.writeFileSync(file, content);
      s.pick.open = file;
      const pick = await s.transfer.pickImport();
      expect(pick).toMatchObject({ kind: 'invalid', path: file });
    }
    s.pick.open = path.join(dir, 'gibt-es-nicht.json');
    expect(await s.transfer.pickImport()).toMatchObject({ kind: 'invalid', message: expect.stringMatching(/^Die Datei lässt sich nicht lesen/) });

    expect(fs.readFileSync(path.join(s.dataDir, 'state.json'), 'utf8')).toBe(before);
    expect(backups(s.dataDir)).toEqual([]);
    expect(s.restarts).toBe(0);
  });

  it('eine gültige Datei: Vorschau mit Pfad, Zeitpunkt, Version und Bereichen', async () => {
    const s = setup();
    const file = await exportFrom(makeTempDir());

    const pick = await ready(s, file);

    expect(pick.preview).toEqual({
      path: file,
      exportedAt: NOW,
      appVersion: '0.12.0',
      areas: { settings: { recentDirs: 0 }, tabs: { tabs: 2, groups: 1 }, tasks: { lists: 1, open: 1, done: 0 } },
    });
  });
});

describe('Import bestätigt', () => {
  it('Sicherung des bisherigen Stands aller drei Bereiche, dann vorbereiten und neu starten; ersetzt ist noch nichts', async () => {
    const s = setup();
    const pick = await ready(s, await exportFrom(makeTempDir()));
    const before = fs.readFileSync(path.join(s.dataDir, 'state.json'), 'utf8');

    const result = s.transfer.applyImport(pick.token, ['settings', 'tabs', 'tasks'], { width: 210, collapsed: false, closedGroups: [] });

    const backup = path.join(s.dataDir, 'sicherungen', backupFileName(NOW));
    expect(backupFileName(NOW)).toBe('vor-import-2026-12-17_14-05-09.json');
    expect(result).toEqual<ImportApply>({ kind: 'restarting', backup });
    expect(s.restarts).toBe(1);
    const saved = readExport(fs.readFileSync(backup, 'utf8'), CTX);
    expect(saved.ok && saved.data.tabs?.tabs.map((t) => t.name)).toEqual(['alt eins', 'alt zwei']);
    expect(saved.ok && saved.data.settings?.sidebar).toEqual({ width: 210, collapsed: false });
    expect(saved.ok && saved.data.tasks?.file.tasks.map((t) => t.title)).toEqual(['Alte Aufgabe']);
    expect(fs.readFileSync(path.join(s.dataDir, 'state.json'), 'utf8')).toBe(before);
    expect(fs.existsSync(path.join(s.dataDir, 'state.json.import'))).toBe(true);
    expect(fs.existsSync(path.join(s.dataDir, 'aufgaben.json.import'))).toBe(true);
    expect(s.transfer.hasStaged()).toBe(true);
  });

  it('nach dem Ende des Kerns ersetzt: Zustand, Aufgaben, kein Verlauf der bisherigen Tabs; die Meldung kommt einmal', async () => {
    const s = setup();
    const pick = await ready(s, await exportFrom(makeTempDir()));
    s.transfer.applyImport(pick.token, ['settings', 'tabs', 'tasks'], SIDEBAR);

    s.transfer.commit();

    const state = readPersistedState(readJson(path.join(s.dataDir, 'state.json')), CTX).state;
    expect(state.settings.theme).toBe('dark');
    // Die Konten dieses Rechners bleiben.
    expect(state.settings.claudeAccounts.standardName).toBe('Konto von alt');
    expect(state.tabs.map((t) => t.name)).toEqual(['neu eins', 'neu zwei']);
    expect(readTaskFile(readJson(path.join(s.dataDir, 'aufgaben.json'))).tasks.map((t) => t.title)).toEqual(['Aufgabe von neu']);
    expect(fs.existsSync(path.join(s.dataDir, 'history'))).toBe(false);
    expect(fs.existsSync(path.join(s.dataDir, 'state.json.import'))).toBe(false);
    expect(s.transfer.hasStaged()).toBe(false);

    const outcome = DataTransfer.atStart(s.dataDir);
    expect(outcome).toEqual({
      kind: 'done',
      backup: path.join(s.dataDir, 'sicherungen', backupFileName(NOW)),
      areas: ['settings', 'tabs', 'tasks'],
      sidebar: { width: 320, collapsed: true, closedGroups: ['g'] },
    });
    expect(DataTransfer.atStart(s.dataDir)).toBeNull();
  });

  it('nur gewählte Bereiche: die übrigen Dateien bleiben unverändert, auch der Verlauf', async () => {
    const s = setup();
    const pick = await ready(s, await exportFrom(makeTempDir()));
    const tasksBefore = fs.readFileSync(path.join(s.dataDir, 'aufgaben.json'), 'utf8');

    s.transfer.applyImport(pick.token, ['settings'], SIDEBAR);
    s.transfer.commit();

    const state = readPersistedState(readJson(path.join(s.dataDir, 'state.json')), CTX).state;
    expect(state.settings.theme).toBe('dark');
    expect(state.tabs.map((t) => t.name)).toEqual(['alt eins', 'alt zwei']);
    expect(fs.readFileSync(path.join(s.dataDir, 'aufgaben.json'), 'utf8')).toBe(tasksBefore);
    expect(fs.existsSync(path.join(s.dataDir, 'history', 'alt-1.json'))).toBe(true);
    expect(DataTransfer.atStart(s.dataDir)).toMatchObject({ areas: ['settings'], sidebar: { width: 320, collapsed: true } });
  });

  it('die Sicherung lässt sich wieder importieren: der alte Stand ist zurück', async () => {
    const s = setup();
    const pick = await ready(s, await exportFrom(makeTempDir()));
    const applied = s.transfer.applyImport(pick.token, ['settings', 'tabs', 'tasks'], SIDEBAR);
    s.transfer.commit();
    const backup = applied.kind === 'restarting' ? applied.backup : '';
    // Nach dem Neustart: Der Kern hat den importierten Stand.
    s.core.state = readPersistedState(readJson(path.join(s.dataDir, 'state.json')), CTX).state;
    s.core.tasks = readTaskFile(readJson(path.join(s.dataDir, 'aufgaben.json')));

    const again = await ready(s, backup);
    s.transfer.applyImport(again.token, ['settings', 'tabs', 'tasks'], SIDEBAR);
    s.transfer.commit();

    const state = readPersistedState(readJson(path.join(s.dataDir, 'state.json')), CTX).state;
    const original = stateWith('alt', 'light');
    expect(state.settings).toEqual(original.settings);
    expect(state.tabs).toEqual(original.tabs);
    expect(state.groups).toEqual(original.groups);
    expect(state.activeTabId).toBe(original.activeTabId);
    expect(readTaskFile(readJson(path.join(s.dataDir, 'aufgaben.json')))).toEqual(tasksWith('Alte Aufgabe'));
    // Zwei Sicherungen: vor dem Import und vor dem Zurückholen.
    expect(backups(s.dataDir)).toHaveLength(2);
  });

  it('eine falsche Kennung, kein Bereich oder ein zweiter Import ändern nichts', async () => {
    const s = setup();
    const pick = await ready(s, await exportFrom(makeTempDir()));

    expect(s.transfer.applyImport('falsch', ['settings'], SIDEBAR)).toMatchObject({ kind: 'failed' });
    expect(s.transfer.applyImport(pick.token, [], SIDEBAR)).toEqual({ kind: 'failed', message: 'Wähle mindestens einen Bereich.' });
    expect(s.transfer.applyImport(pick.token, ['unbekannt'], SIDEBAR)).toMatchObject({ kind: 'failed' });
    expect(backups(s.dataDir)).toEqual([]);
    expect(s.restarts).toBe(0);

    s.transfer.applyImport(pick.token, ['tasks'], SIDEBAR);
    expect(s.transfer.applyImport(pick.token, ['tasks'], SIDEBAR)).toMatchObject({ kind: 'failed' });
    expect(s.restarts).toBe(1);
  });

  it('lässt sich die Sicherung nicht schreiben, ändert sich nichts', async () => {
    const s = setup();
    const pick = await ready(s, await exportFrom(makeTempDir()));
    fs.writeFileSync(path.join(s.dataDir, 'sicherungen'), 'eine Datei statt eines Ordners');
    const before = fs.readFileSync(path.join(s.dataDir, 'state.json'), 'utf8');

    const result = s.transfer.applyImport(pick.token, ['settings', 'tabs', 'tasks'], SIDEBAR);

    expect(result.kind).toBe('failed');
    expect(result.kind === 'failed' && result.message).toMatch(/^Die Sicherung des bisherigen Stands konnte nicht geschrieben werden .*Nichts wurde geändert\.$/);
    expect(s.restarts).toBe(0);
    expect(s.transfer.hasStaged()).toBe(false);
    expect(fs.existsSync(path.join(s.dataDir, 'state.json.import'))).toBe(false);
    expect(fs.readFileSync(path.join(s.dataDir, 'state.json'), 'utf8')).toBe(before);
  });

  it('scheitert das Ersetzen der Aufgaben, kommt der bisherige Zustand zurück, und die Meldung sagt das', async () => {
    const s = setup();
    const pick = await ready(s, await exportFrom(makeTempDir()));
    s.transfer.applyImport(pick.token, ['settings', 'tabs', 'tasks'], SIDEBAR);
    const before = fs.readFileSync(path.join(s.dataDir, 'state.json'), 'utf8');
    // Ein Ordner, wo aufgaben.json hin soll: Das Umbenennen scheitert.
    fs.rmSync(path.join(s.dataDir, 'aufgaben.json'));
    fs.mkdirSync(path.join(s.dataDir, 'aufgaben.json'));
    fs.writeFileSync(path.join(s.dataDir, 'aufgaben.json', 'drin'), 'x');

    s.transfer.commit();

    expect(fs.readFileSync(path.join(s.dataDir, 'state.json'), 'utf8')).toBe(before);
    expect(fs.existsSync(path.join(s.dataDir, 'history', 'alt-1.json'))).toBe(true);
    expect(fs.existsSync(path.join(s.dataDir, 'state.json.import'))).toBe(false);
    const outcome = DataTransfer.atStart(s.dataDir);
    expect(outcome).toMatchObject({ kind: 'failed', backup: expect.stringContaining('vor-import-') });
    expect(outcome?.kind === 'failed' && outcome.message).toMatch(/Der bisherige Stand ist geblieben\.$/);
  });

  it('lässt sich danach auch der bisherige Zustand nicht zurückschreiben, sagt die Meldung, dass die Sicherung hilft', async () => {
    const s = setup();
    const pick = await ready(s, await exportFrom(makeTempDir()));
    s.transfer.applyImport(pick.token, ['settings', 'tabs', 'tasks'], SIDEBAR);
    fs.rmSync(path.join(s.dataDir, 'aufgaben.json'));
    fs.mkdirSync(path.join(s.dataDir, 'aufgaben.json', 'drin'), { recursive: true });
    // Ein Ordner, wo das Zurückschreiben seine Temp-Datei anlegt.
    fs.mkdirSync(path.join(s.dataDir, 'state.json.tmp', 'drin'), { recursive: true });

    s.transfer.commit();

    const outcome = DataTransfer.atStart(s.dataDir);
    expect(outcome?.kind === 'failed' && outcome.message).toMatch(
      /^Die Aufgaben liessen sich nicht ersetzen \(.*\), der übrige Stand schon\. Importiere die Sicherung, um den bisherigen Stand zurückzuholen\.$/,
    );
  });

  it('beim Start fallen vorbereitete Dateien eines abgebrochenen Imports weg; eine unlesbare Meldung zählt nicht', () => {
    const s = setup();
    fs.writeFileSync(path.join(s.dataDir, 'state.json.import'), '{}');
    fs.writeFileSync(path.join(s.dataDir, 'aufgaben.json.import'), '{}');
    fs.writeFileSync(path.join(s.dataDir, OUTCOME_FILE_NAME), 'kaputt');

    expect(DataTransfer.atStart(s.dataDir)).toBeNull();

    expect(fs.readdirSync(s.dataDir).sort()).toEqual(['aufgaben.json', 'history', 'state.json']);
  });
});
