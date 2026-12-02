import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { StateStore } from '../../src/main/store';
import { TaskFileStore } from '../../src/main/taskStore';
import { startWorkspaceWithApi, type TestWorkspace, type TestWorkspaceOptions } from '../support/harness';
import type { McpClient } from '../support/mcpClient';
import { makeTempDir } from '../support/tempDir';

// Speichern der Aufgaben (Ticket 42): eigene Datei aufgaben.json neben state.json, gespeichert, bevor die Antwort an
// Claude geht; Neustart, beschädigte Datei, tolerantes Lesen und die Einstellung reminderTime.

/** Dienstag, 1. Dezember 2026, 10:15 Uhr (lokale Zeit). */
const NOW = new Date(2026, 11, 1, 10, 15).getTime();

const running: TestWorkspace[] = [];

// Beendet die Kerne vor dem Aufräumen der Temp-Ordner, damit kein entprelltes Schreiben nachläuft.
afterEach(async () => {
  for (const h of running.splice(0)) await h.workspace.shutdown();
});

async function start(options: TestWorkspaceOptions = {}): Promise<{ h: TestWorkspace; mcp: () => McpClient }> {
  const h = await startWorkspaceWithApi({ now: NOW, ...options });
  running.push(h);
  // Nach einem Neustart hat der Kern eine neue Schnittstelle; der Client folgt ihr.
  return { h, mcp: () => h.mcp(h.activeTab()!.id) };
}

/** Der Kern auf state.json und aufgaben.json in einem frischen Temp-Ordner, optional mit vorhandener Aufgaben-Datei. */
async function startWithFiles(tasksContent?: string) {
  const dir = makeTempDir();
  const tasksFile = path.join(dir, 'aufgaben.json');
  if (tasksContent !== undefined) fs.writeFileSync(tasksFile, tasksContent, 'utf8');
  const started = await start({
    storage: new StateStore(path.join(dir, 'state.json')),
    taskStorage: new TaskFileStore(tasksFile),
  });
  return { ...started, dir, tasksFile };
}

async function ok(result: Promise<{ text: string; isError: boolean }>): Promise<string> {
  const { text, isError } = await result;
  expect(isError, text).toBe(false);
  return text;
}

describe('Aufgaben speichern (Ticket 42)', () => {
  it('in einer eigenen Datei neben state.json, geschrieben, bevor die Antwort an Claude geht', async () => {
    const { mcp, dir, tasksFile } = await startWithFiles();

    await ok(mcp().callTool('aufgabe_erfassen', { titel: 'Installer testen', frist: '2026-12-04' }));

    // Sofort nach der Antwort, ohne die Entprellzeit abzuwarten:
    const onDisk = JSON.parse(fs.readFileSync(tasksFile, 'utf8'));
    expect(onDisk).toMatchObject({
      version: 2,
      lists: [{ id: 'l1', name: 'Allgemein' }],
      tasks: [{ id: 't1', title: 'Installer testen', frist: '2026-12-04', doneAt: null }],
    });
    expect(fs.readdirSync(dir)).not.toContain('aufgaben.json.tmp');
    const stateFile = path.join(dir, 'state.json');
    if (fs.existsSync(stateFile)) expect(fs.readFileSync(stateFile, 'utf8')).not.toContain('Installer testen');
  });

  it('auch Ändern und Erledigen stehen sofort in der Datei', async () => {
    const { mcp, tasksFile } = await startWithFiles();
    await ok(mcp().callTool('aufgabe_erfassen', { titel: 'Installer testen' }));

    await ok(mcp().callTool('aufgabe_aendern', { id: 't1', termine: ['2026-12-03T09:00'] }));
    expect(JSON.parse(fs.readFileSync(tasksFile, 'utf8')).tasks[0].termine).toEqual(['2026-12-03T09:00']);
    await ok(mcp().callTool('aufgabe_erledigen', { id: 't1' }));
    expect(JSON.parse(fs.readFileSync(tasksFile, 'utf8')).tasks[0].doneAt).toBe(NOW);
  });

  it('ein Neustart (neuer Kern auf derselben Datei) zeigt alle Aufgaben wieder, offene und erledigte', async () => {
    const { h, mcp } = await startWithFiles();
    await ok(mcp().callTool('aufgabe_erfassen', { titel: 'Installer testen', termine: ['2026-12-03'] }));
    await ok(mcp().callTool('aufgabe_erfassen', { titel: 'Formular', liste: 'Post' }));
    await ok(mcp().callTool('aufgabe_erledigen', { id: 't2' }));
    const before = await ok(mcp().callTool('aufgaben_auflisten', { stand: 'alle' }));

    await h.restart();

    expect(await ok(mcp().callTool('aufgaben_auflisten', { stand: 'alle' }))).toBe(before);
    expect(await ok(mcp().callTool('aufgabe_erfassen', { titel: 'Dritte' }))).toContain('Kennung: t3\nListe: Allgemein\n');
  });

  it.each([
    ['abgeschnittenes JSON', '{ "version": 1, "tasks": ['],
    ['kein Objekt', '[]'],
  ])('eine beschädigte Datei (%s) wird beiseitegelegt; THub beginnt leer und zeigt den Hinweis tasksLoadError', async (_label, content) => {
    const { h, mcp, dir, tasksFile } = await startWithFiles(content);

    const toast = h.snapshot().toasts.find((t) => t.kind === 'tasksLoadError');
    expect(toast).toEqual({ id: expect.any(String), kind: 'tasksLoadError', backup: expect.any(String) });
    const backup = (toast as { backup: string }).backup;
    expect(path.dirname(backup)).toBe(dir);
    expect(path.basename(backup)).toMatch(/^aufgaben\.json\.corrupt-\d+$/);
    expect(fs.readFileSync(backup, 'utf8')).toBe(content);
    expect(fs.existsSync(tasksFile)).toBe(false);
    expect(await ok(mcp().callTool('aufgaben_auflisten'))).toContain('Offene Aufgaben in allen Listen: keine.');

    // Neue Aufgaben überschreiben die beiseitegelegte Datei nicht; nach einem Neustart steht kein Hinweis mehr da.
    await ok(mcp().callTool('aufgabe_erfassen', { titel: 'Neu' }));
    await h.restart();
    expect(h.snapshot().toasts.filter((t) => t.kind === 'tasksLoadError')).toEqual([]);
    expect(fs.readFileSync(backup, 'utf8')).toBe(content);
    expect(JSON.parse(fs.readFileSync(tasksFile, 'utf8')).tasks.map((t: { title: string }) => t.title)).toEqual(['Neu']);
  });

  it('der Hinweis tasksLoadError gehört zu keinem Tab und bleibt stehen, bis × oder ein Klick ihn schliesst', async () => {
    const { h } = await startWithFiles('kaputt');
    const toastId = h.snapshot().toasts.find((t) => t.kind === 'tasksLoadError')!.id;

    h.clock.advance(60_000);
    h.workspace.windowVisible(true);
    h.clock.advance(60_000);
    expect(h.snapshot().toasts.map((t) => t.id)).toContain(toastId);

    h.workspace.openToast(toastId);
    expect(h.snapshot().toasts).toEqual([]);
  });

  it('eine fehlende Datei ergibt leere Aufgaben ohne Hinweis', async () => {
    const { h, mcp } = await start();

    expect(h.snapshot().toasts).toEqual([]);
    expect(await ok(mcp().callTool('listen_auflisten'))).toContain('Noch keine Listen.');
  });

  it('unbekannte Felder werden übergangen, unbrauchbare Werte fallen auf Standards zurück', async () => {
    const { h, mcp } = await start({
      tasks: {
        version: 1,
        kommtSpäter: { irgendwas: true },
        lists: [
          { id: 'l1', name: 'Post', color: 'blue', createdAt: 1, extra: 'x' },
          { id: 'l2', name: 'Admin', color: 'neonpink', createdAt: 'gestern' },
          { name: 'ohne Kennung' },
        ],
        tasks: [
          {
            id: 't1',
            listId: 'l1',
            title: 'Formular',
            note: 'Notiz',
            termin: '2026-12-03',
            frist: 'bald',
            createdAt: 5,
            doneAt: null,
            acknowledged: { termin: null, frist: null },
            prio: 'hoch',
          },
          { id: 't2', listId: 'l2', title: 'Zertifikat', termin: '2026-12-02T09:00' },
          { id: 't3', listId: 'gibt-es-nicht', title: 'Verwaist' },
          { listId: 'l1', title: 'ohne Kennung' },
        ],
      },
    });

    expect(h.snapshot().toasts).toEqual([]);
    expect(await ok(mcp().callTool('aufgaben_auflisten'))).toBe(
      [
        'Jetzt: Di 01.12.2026 10:15',
        'Offene Aufgaben in allen Listen:',
        '',
        'Morgen',
        '- t2 · Zertifikat · Liste Admin · Termin Mi 02.12.2026 09:00',
        '',
        'Diese Woche',
        '- t1 · Formular · Liste Post · Termin Do 03.12.2026',
        '  Notiz: Notiz',
        '',
        'Ohne Termin',
        '- t3 · Verwaist · Liste Allgemein',
      ].join('\n'),
    );
    expect(h.storedTasks().lists.map((l) => [l.name, l.color])).toEqual([
      ['Post', 'blue'],
      ['Admin', 'slate'],
      ['Allgemein', 'green'],
    ]);
  });

  it('beim Beenden wird gespeichert: eine verwaiste Aufgabe steht danach in „Allgemein“ in der Datei', async () => {
    const orphan = { version: 1, lists: [], tasks: [{ id: 't1', listId: 'weg', title: 'Verwaist', createdAt: 1 }] };
    const { h, tasksFile } = await startWithFiles(JSON.stringify(orphan));

    await h.restart();

    expect(JSON.parse(fs.readFileSync(tasksFile, 'utf8'))).toMatchObject({
      lists: [{ id: 'l1', name: 'Allgemein', folder: h.tasksFolder }],
      tasks: [{ id: 't1', listId: 'l1', title: 'Verwaist' }],
    });
  });
});

describe('Schema-Version 2 mit mehreren Terminen (Ticket 51)', () => {
  /** Eine Aufgabe der Version 1 mit diesen Feldern, in „Post“. */
  function v1(task: Record<string, unknown>) {
    return {
      version: 1,
      lastIds: { task: 1, list: 1 },
      lists: [{ id: 'l1', name: 'Post', color: 'blue', createdAt: 1 }],
      tasks: [{ id: 't1', listId: 'l1', title: 'Formular', note: '', frist: null, createdAt: 2, doneAt: null, ...task }],
    };
  }

  it.each([
    ['ohne Termin', { termin: null, acknowledged: { termin: null, frist: null } }, [], []],
    ['mit Termin', { termin: '2026-12-03T09:00', acknowledged: { termin: null, frist: null } }, ['2026-12-03T09:00'], []],
    [
      'mit quittiertem Termin',
      { termin: '2026-12-01T09:00', acknowledged: { termin: '2026-12-01T09:00', frist: null } },
      ['2026-12-01T09:00'],
      ['2026-12-01T09:00'],
    ],
    [
      'mit überholtem quittierten Termin (der Termin ist inzwischen ein anderer)',
      { termin: '2026-12-03T09:00', acknowledged: { termin: '2026-12-01T09:00', frist: null } },
      ['2026-12-03T09:00'],
      [],
    ],
    ['mit ungültigem Termin', { termin: 'morgen' }, [], []],
  ])('Version 1 %s wird übernommen', async (_label, task, termine, acked) => {
    const { h } = await start({ tasks: v1(task) });

    expect(h.snapshot().tasks.tasks[0]).toMatchObject({ termine, acknowledged: { termine: acked, frist: null } });
    expect(h.snapshot().tasks.tasks[0]).not.toHaveProperty('termin');
  });

  it('Version 2: ungültige Einträge fallen weg, Doppelte werden zusammengefasst, die Reihenfolge wird sortiert', async () => {
    const { h } = await start({
      tasks: {
        version: 2,
        lists: [{ id: 'l1', name: 'Post', color: 'blue', createdAt: 1 }],
        tasks: [
          {
            id: 't1',
            listId: 'l1',
            title: 'Formular',
            termine: ['2026-12-09', 'Freitag', '2026-12-03T09:00', 7, '2026-12-09', '2026-12-03', null, '2026-02-30'],
            createdAt: 2,
            acknowledged: { termine: ['2026-12-09', '2026-12-01', 'x', '2026-12-09'], frist: null },
          },
          { id: 't2', listId: 'l1', title: 'Kein Feld', termine: 'nicht als Liste', createdAt: 3 },
        ],
      },
    });

    expect(h.snapshot().tasks.tasks.map((t) => [t.termine, t.acknowledged.termine])).toEqual([
      [['2026-12-03', '2026-12-03T09:00', '2026-12-09'], ['2026-12-09']],
      [[], []],
    ]);
  });

  it('eine Datei der Version 1 wird beim nächsten Schreiben als Version 2 geschrieben, ohne `termin`', async () => {
    const content = v1({ termin: '2026-12-01T09:00', acknowledged: { termin: '2026-12-01T09:00', frist: null } });
    const { h, mcp, tasksFile } = await startWithFiles(JSON.stringify(content));

    await ok(mcp().callTool('aufgabe_erfassen', { titel: 'Zweite', termine: ['2026-12-07', '2026-12-09T09:00'] }));

    const onDisk = JSON.parse(fs.readFileSync(tasksFile, 'utf8'));
    expect(onDisk.version).toBe(2);
    expect(onDisk.tasks).toEqual([
      expect.objectContaining({ id: 't1', termine: ['2026-12-01T09:00'], acknowledged: { termine: ['2026-12-01T09:00'], frist: null } }),
      expect.objectContaining({ id: 't2', termine: ['2026-12-07', '2026-12-09T09:00'], acknowledged: { termine: [], frist: null } }),
    ]);
    expect(JSON.stringify(onDisk)).not.toContain('"termin"');
    await h.restart();
    expect(h.snapshot().tasks.tasks.map((t) => t.termine)).toEqual([['2026-12-01T09:00'], ['2026-12-07', '2026-12-09T09:00']]);
  });
});

describe('Einstellung reminderTime (Ticket 42)', () => {
  /** Zwei Aufgaben heute: eine um 08:30, eine ohne Uhrzeit; um 08:00 gefragt. */
  async function todayOrder(state: unknown): Promise<{ reminderTime: string; order: string[] }> {
    const { h, mcp } = await start({ state, now: new Date(2026, 11, 1, 8, 0).getTime() });
    await ok(mcp().callTool('aufgabe_erfassen', { titel: 'Um halb neun', termine: ['2026-12-01T08:30'] }));
    await ok(mcp().callTool('aufgabe_erfassen', { titel: 'Ohne Uhrzeit', termine: ['2026-12-01'] }));
    const text = await ok(mcp().callTool('aufgaben_auflisten'));
    const order = text.split('\n').filter((l) => l.startsWith('- ')).map((l) => l.split(' · ')[1]);
    return { reminderTime: h.snapshot().settings.reminderTime, order };
  }

  it('wird aus state.json gelesen und bestimmt die Reihenfolge von Aufgaben ohne Uhrzeit', async () => {
    expect(await todayOrder({ version: 2, settings: { reminderTime: '07:30' } })).toEqual({
      reminderTime: '07:30',
      order: ['Ohne Uhrzeit', 'Um halb neun'],
    });
  });

  it.each([
    ['fehlt', { version: 2, settings: {} }],
    ['ungültig', { version: 2, settings: { reminderTime: '25:00' } }],
    ['ohne Zustand', null],
  ])('%s: es gilt 09:00', async (_label, state) => {
    expect(await todayOrder(state)).toEqual({ reminderTime: '09:00', order: ['Um halb neun', 'Ohne Uhrzeit'] });
  });
});
