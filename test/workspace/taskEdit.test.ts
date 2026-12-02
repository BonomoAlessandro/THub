import { describe, expect, it } from 'vitest';
import { startWorkspaceWithApi, type TestWorkspace, type TestWorkspaceOptions } from '../support/harness';
import type { ToolCallResult } from '../support/mcpClient';
import type { ToastSnapshot } from '../../src/shared/types';

// Aufgaben von Hand bearbeiten (Ticket 46): Die Oberfläche ändert eine Aufgabe mit `taskUpdate`, löscht sie mit
// `taskDelete` und macht das Löschen mit `taskRestore` rückgängig, solange der Hinweis `taskDeleted` steht. Kennungen
// gelöschter Aufgaben und Listen kommen nie wieder (Entscheidung des Koordinators). Die Aufgaben entstehen wie im
// Betrieb über echte MCP-Aufrufe an die lokale Schnittstelle.

/** Dienstag, 1. Dezember 2026, 10:15 Uhr (lokale Zeit). */
const NOW = new Date(2026, 11, 1, 10, 15).getTime();

async function start(options: TestWorkspaceOptions = {}): Promise<TestWorkspace> {
  return startWorkspaceWithApi({ now: NOW, ...options });
}

function ok(result: ToolCallResult): string {
  expect(result.isError, result.text).toBe(false);
  return result.text;
}

/** „Installer testen“ in „Allgemein“ (t1 in l1) und „Formular ausfüllen“ in „Post“ (t2 in l2). */
async function setup(options: TestWorkspaceOptions = {}): Promise<TestWorkspace> {
  const h = await start(options);
  ok(
    await h.mcp().callTool('aufgabe_erfassen', {
      titel: 'Installer testen',
      termine: ['2026-12-03T09:00'],
      frist: '2026-12-04',
      notiz: 'Auf Windows 11',
    }),
  );
  ok(await h.mcp().callTool('aufgabe_erfassen', { titel: 'Formular ausfüllen', liste: 'Post', notiz: 'Formular im Download-Ordner' }));
  return h;
}

function task(h: TestWorkspace, id: string) {
  return h.snapshot().tasks.tasks.find((t) => t.id === id);
}

function storedTask(h: TestWorkspace, id: string) {
  return h.storedTasks().tasks.find((t) => t.id === id);
}

function deletedToasts(h: TestWorkspace): Extract<ToastSnapshot, { kind: 'taskDeleted' }>[] {
  return h.snapshot().toasts.filter((t): t is Extract<ToastSnapshot, { kind: 'taskDeleted' }> => t.kind === 'taskDeleted');
}

describe('Bearbeiten von Hand: taskUpdate', () => {
  it.each([
    ['Titel', { title: 'Installer auf Windows 11 testen' }, { title: 'Installer auf Windows 11 testen' }],
    ['Titel ohne Leerzeichen am Rand', { title: '  Installer prüfen ' }, { title: 'Installer prüfen' }],
    ['Notiz, mehrzeilig', { note: 'Zuerst x64\nDann ARM' }, { note: 'Zuerst x64\nDann ARM' }],
    ['leere Notiz', { note: '' }, { note: '' }],
    ['Termin mit Uhrzeit', { termine: ['2026-12-02T14:30'] }, { termine: ['2026-12-02T14:30'] }],
    ['Termin ohne Uhrzeit', { termine: ['2026-12-07'] }, { termine: ['2026-12-07'] }],
    ['Frist mit Uhrzeit', { frist: '2026-12-04T17:00' }, { frist: '2026-12-04T17:00' }],
    ['Termin entfernt', { termine: [] }, { termine: [], frist: '2026-12-04' }],
    ['Frist entfernt', { frist: null }, { termine: ['2026-12-03T09:00'], frist: null }],
    ['beides entfernt', { termine: [], frist: null }, { termine: [], frist: null }],
    [
      'mehrere Termine, unsortiert und doppelt (Ticket 51)',
      { termine: ['2026-12-09', '2026-12-03T09:00', '2026-12-07', '2026-12-09'] },
      { termine: ['2026-12-03T09:00', '2026-12-07', '2026-12-09'] },
    ],
    [
      'zehn Termine (Ticket 51)',
      { termine: Array.from({ length: 10 }, (_, i) => `2026-12-${i + 10}`) },
      { termine: Array.from({ length: 10 }, (_, i) => `2026-12-${i + 10}`) },
    ],
  ])('%s: gespeichert und gemeldet mit `tasks`', async (_label, change, expected) => {
    const h = await setup();
    const before = h.eventsOfType('tasks').length;

    h.workspace.taskUpdate('t1', change);

    expect(task(h, 't1')).toMatchObject(expected);
    expect(storedTask(h, 't1')).toMatchObject(expected);
    expect(h.eventsOfType('tasks')).toHaveLength(before + 1);
    expect(h.eventsOfType('tasks').at(-1)?.tasks).toEqual(h.snapshot().tasks);
  });

  it('Wechsel der Liste: die Aufgabe steht danach in der gewählten Liste; Claude sieht es', async () => {
    const h = await setup();

    h.workspace.taskUpdate('t1', { listId: 'l2' });

    expect(task(h, 't1')?.listId).toBe('l2');
    expect(storedTask(h, 't1')?.listId).toBe('l2');
    const list = ok(await h.mcp().callTool('aufgaben_auflisten'));
    expect(list).toContain('t1 · Installer testen · Liste Post');
  });

  it('mehrere Felder auf einmal', async () => {
    const h = await setup();

    h.workspace.taskUpdate('t2', { title: 'Formular abgeben', note: '', frist: '2026-12-10', listId: 'l1' });

    expect(task(h, 't2')).toMatchObject({ title: 'Formular abgeben', note: '', frist: '2026-12-10', listId: 'l1' });
  });

  it.each([
    ['leerer Titel', { title: '' }],
    ['Titel nur aus Leerzeichen', { title: '   ' }],
    ['ungültiger Termin', { termine: ['2026-02-30'] }],
    ['ein ungültiger neben gültigen Terminen', { termine: ['2026-12-07', 'Freitag'] }],
    ['Termine keine Liste', { termine: '2026-12-07' }],
    ['Termine null', { termine: null }],
    ['elf Termine', { termine: Array.from({ length: 11 }, (_, i) => `2026-12-${i + 10}`) }],
    ['nur das alte Feld termin', { termin: '2026-12-07' }],
    ['Frist als Text', { frist: 'Freitag' }],
    ['unbekannte Liste', { listId: 'l9' }],
    ['Notiz keine Zeichenkette', { note: 5 }],
    ['leerer Titel neben gültigen Feldern', { title: '', note: 'neu' }],
    ['keine Änderung', {}],
    ['kein Objekt', 'Titel'],
  ])('abgelehnt, der alte Stand bleibt: %s', async (_label, change) => {
    const h = await setup();
    const before = h.eventsOfType('tasks').length;
    const stored = h.storedTasks();

    h.workspace.taskUpdate('t1', change as never);

    expect(h.storedTasks()).toEqual(stored);
    expect(task(h, 't1')?.title).toBe('Installer testen');
    expect(h.eventsOfType('tasks')).toHaveLength(before);
  });

  it('eine unbekannte Aufgabe und gleiche Werte ändern nichts und melden nichts', async () => {
    const h = await setup();
    const before = h.eventsOfType('tasks').length;

    h.workspace.taskUpdate('t9', { title: 'Neu' });
    h.workspace.taskUpdate(7 as never, { title: 'Neu' });
    h.workspace.taskUpdate('t1', { title: 'Installer testen', termine: ['2026-12-03T09:00'] });

    expect(h.eventsOfType('tasks')).toHaveLength(before);
  });

  it('ein geänderter Termin fällt aus den quittierten; ein bleibender bleibt quittiert, die Frist ebenso (Ticket 51)', async () => {
    const h = await start({
      tasks: {
        version: 2,
        lists: [{ id: 'l1', name: 'Post', color: 'amber', createdAt: 1 }],
        tasks: [
          {
            id: 't1',
            listId: 'l1',
            title: 'Formular',
            termine: ['2026-12-01T08:00', '2026-12-01T09:00'],
            frist: '2026-12-02',
            createdAt: 1,
            acknowledged: { termine: ['2026-12-01T08:00', '2026-12-01T09:00'], frist: '2026-12-02' },
          },
        ],
      },
    });

    h.workspace.taskUpdate('t1', { termine: ['2026-12-01T08:00', '2026-12-03T09:00'] });

    expect(task(h, 't1')).toMatchObject({
      termine: ['2026-12-01T08:00', '2026-12-03T09:00'],
      acknowledged: { termine: ['2026-12-01T08:00'], frist: '2026-12-02' },
    });
    expect(storedTask(h, 't1')?.acknowledged).toEqual({ termine: ['2026-12-01T08:00'], frist: '2026-12-02' });
  });

  it('mehr als zehn Termine gehen nur, wenn es nicht mehr werden (eine Aufgabe mit elf aus „Später“)', async () => {
    const eleven = Array.from({ length: 11 }, (_, i) => `2026-12-${i + 10}`);
    const h = await start({
      tasks: {
        version: 2,
        lists: [{ id: 'l1', name: 'Post', color: 'amber', createdAt: 1 }],
        tasks: [{ id: 't1', listId: 'l1', title: 'Formular', termine: eleven, createdAt: 1 }],
      },
    });

    h.workspace.taskUpdate('t1', { termine: [...eleven.slice(1), '2026-12-31'] });
    expect(task(h, 't1')?.termine).toEqual([...eleven.slice(1), '2026-12-31']);
    h.workspace.taskUpdate('t1', { termine: [...eleven, '2026-12-30'] });
    expect(task(h, 't1')?.termine).toHaveLength(11);
    h.workspace.taskUpdate('t1', { termine: eleven.slice(2) });
    expect(task(h, 't1')?.termine).toHaveLength(9);
  });

  it('übersteht einen Neustart', async () => {
    const h = await setup();
    h.workspace.taskUpdate('t1', { title: 'Installer prüfen', note: 'x64', termine: [], listId: 'l2' });

    await h.restart();

    expect(task(h, 't1')).toMatchObject({ title: 'Installer prüfen', note: 'x64', termine: [], listId: 'l2' });
  });
});

describe('Löschen mit Rückgängig: taskDelete und taskRestore', () => {
  it('löscht ohne Rückfrage: weg aus Stand und Datei, gemeldet, mit Hinweis „gelöscht“ samt Countdown von 8 Sekunden', async () => {
    const h = await setup();
    const before = h.eventsOfType('tasks').length;

    h.workspace.taskDelete('t1');

    expect(task(h, 't1')).toBeUndefined();
    expect(storedTask(h, 't1')).toBeUndefined();
    expect(h.eventsOfType('tasks')).toHaveLength(before + 1);
    expect(deletedToasts(h)).toEqual([
      {
        id: expect.any(String),
        kind: 'taskDeleted',
        taskId: 't1',
        title: 'Installer testen',
        countdown: { totalMs: 8000, remainingMs: 8000, running: false },
      },
    ]);
    // Claude kennt sie nicht mehr.
    const answer = await h.mcp().callTool('aufgabe_aendern', { id: 't1', titel: 'x' });
    expect(answer.isError).toBe(true);
  });

  it('Rückgängig stellt die Aufgabe mit derselben Kennung und demselben Stand wieder her, auch das Quittierte', async () => {
    const original = {
      id: 't1',
      listId: 'l1',
      title: 'Formular',
      note: 'Notiz',
      termine: ['2026-12-01T09:00', '2026-12-05'],
      frist: '2026-12-02',
      createdAt: 5,
      doneAt: null,
      acknowledged: { termine: ['2026-12-01T09:00'], frist: null },
    };
    const h = await start({
      tasks: {
        version: 2,
        lists: [{ id: 'l1', name: 'Post', color: 'amber', createdAt: 1 }],
        tasks: [original, { ...original, id: 't2', title: 'Erledigt', createdAt: 6, doneAt: 7 }],
      },
    });

    h.workspace.taskDelete('t2');
    h.workspace.taskDelete('t1');
    h.workspace.taskRestore('t1');
    h.workspace.taskRestore('t2');

    expect(h.snapshot().tasks.tasks).toEqual([original, { ...original, id: 't2', title: 'Erledigt', createdAt: 6, doneAt: 7 }]);
    expect(h.storedTasks().tasks).toEqual(h.snapshot().tasks.tasks);
    // Der Hinweis ist mit dem Rückgängig weg.
    expect(deletedToasts(h)).toEqual([]);
  });

  it('jedes Löschen hat seinen eigenen Hinweis', async () => {
    const h = await setup();

    h.workspace.taskDelete('t1');
    h.workspace.taskDelete('t2');

    expect(deletedToasts(h).map((t) => [t.taskId, t.title])).toEqual([
      ['t1', 'Installer testen'],
      ['t2', 'Formular ausfüllen'],
    ]);
    h.workspace.taskRestore('t1');
    expect(deletedToasts(h).map((t) => t.taskId)).toEqual(['t2']);
    expect(h.snapshot().tasks.tasks.map((t) => t.id)).toEqual(['t1']);
  });

  it('ohne Tab und unabhängig von „Hinweise im Fenster“', async () => {
    const h = await setup({ state: { version: 2, settings: { notifications: false } } });

    h.workspace.taskDelete('t1');

    expect(deletedToasts(h)).toHaveLength(1);
    expect(deletedToasts(h)[0].tabId).toBeUndefined();
  });

  it('der Countdown läuft nur bei sichtbarem Fenster; nach 8 Sekunden ist der Hinweis weg und Rückgängig nicht mehr möglich', async () => {
    const h = await setup();
    h.workspace.taskDelete('t1');

    h.clock.advance(30_000);
    expect(deletedToasts(h)).toHaveLength(1);

    h.workspace.windowVisible(true);
    expect(deletedToasts(h)[0].countdown).toEqual({ totalMs: 8000, remainingMs: 8000, running: true });
    h.clock.advance(7_999);
    expect(deletedToasts(h)[0].countdown.remainingMs).toBe(1);
    h.clock.advance(1);
    expect(deletedToasts(h)).toEqual([]);

    h.workspace.taskRestore('t1');
    expect(task(h, 't1')).toBeUndefined();
  });

  it('die Maus auf dem Hinweis hält den Countdown an', async () => {
    const h = await setup();
    h.workspace.windowVisible(true);
    h.workspace.taskDelete('t1');
    const toastId = deletedToasts(h)[0].id;

    h.clock.advance(3_000);
    h.workspace.holdToast(toastId, true);
    h.clock.advance(60_000);
    expect(deletedToasts(h)[0].countdown).toEqual({ totalMs: 8000, remainingMs: 5000, running: false });

    h.workspace.holdToast(toastId, false);
    h.clock.advance(5_000);
    expect(deletedToasts(h)).toEqual([]);
  });

  it('× nimmt den Hinweis weg; danach bleibt die Aufgabe gelöscht', async () => {
    const h = await setup();
    h.workspace.taskDelete('t1');

    h.workspace.dismissToast(deletedToasts(h)[0].id);
    h.workspace.taskRestore('t1');

    expect(task(h, 't1')).toBeUndefined();
  });

  it('ist die Liste inzwischen gelöscht, kommt die Aufgabe nach „Allgemein“', async () => {
    const h = await setup();
    h.workspace.taskDelete('t2');
    h.workspace.listDelete('l2');

    h.workspace.taskRestore('t2');

    expect(task(h, 't2')).toMatchObject({ title: 'Formular ausfüllen', listId: 'l1' });
    expect(h.snapshot().tasks.lists.find((l) => l.id === 'l1')?.name).toBe('Allgemein');
  });

  it('gibt es „Allgemein“ nicht, entsteht sie dafür neu', async () => {
    const h = await start();
    ok(await h.mcp().callTool('aufgabe_erfassen', { titel: 'Formular ausfüllen', liste: 'Post' }));
    h.workspace.taskDelete('t1');
    h.workspace.listDelete('l1');

    h.workspace.taskRestore('t1');

    const lists = h.snapshot().tasks.lists;
    expect(lists).toEqual([expect.objectContaining({ id: 'l2', name: 'Allgemein', folder: h.tasksFolder })]);
    expect(task(h, 't1')?.listId).toBe('l2');
  });

  it('eine unbekannte Kennung ändert nichts', async () => {
    const h = await setup();
    const before = h.eventsOfType('tasks').length;

    h.workspace.taskDelete('t9');
    h.workspace.taskRestore('t1');
    h.workspace.taskDelete(3 as never);

    expect(h.eventsOfType('tasks')).toHaveLength(before);
    expect(h.snapshot().toasts).toEqual([]);
  });

  it('gelöscht und wiederhergestellt übersteht einen Neustart', async () => {
    const h = await setup();
    h.workspace.taskDelete('t1');
    h.workspace.taskDelete('t2');
    h.workspace.taskRestore('t2');

    await h.restart();

    expect(h.snapshot().tasks.tasks.map((t) => t.id)).toEqual(['t2']);
    expect(h.snapshot().toasts).toEqual([]);
  });
});

describe('Kennungen gelöschter Aufgaben und Listen kommen nie wieder', () => {
  it('löschen, neu erfassen, Rückgängig: zwei Aufgaben mit verschiedenen Kennungen', async () => {
    const h = await setup();

    h.workspace.taskDelete('t2');
    const text = ok(await h.mcp().callTool('aufgabe_erfassen', { titel: 'Zertifikat erneuern' }));
    h.workspace.taskRestore('t2');

    expect(text).toContain('Kennung: t3');
    expect(h.snapshot().tasks.tasks.map((t) => [t.id, t.title])).toEqual([
      ['t1', 'Installer testen'],
      ['t2', 'Formular ausfüllen'],
      ['t3', 'Zertifikat erneuern'],
    ]);
  });

  it('auch über einen Neustart: der Zähler steht in aufgaben.json', async () => {
    const h = await setup();
    h.workspace.taskDelete('t2');
    h.workspace.listDelete('l2');

    await h.restart();
    ok(await h.mcp().callTool('aufgabe_erfassen', { titel: 'Formular ausfüllen', liste: 'Post' }));

    expect(h.storedTasks()).toMatchObject({ lastIds: { task: 3, list: 3 } });
    expect(h.snapshot().tasks.tasks.map((t) => t.id)).toEqual(['t1', 't3']);
    expect(h.snapshot().tasks.lists.map((l) => [l.id, l.name])).toEqual([
      ['l1', 'Allgemein'],
      ['l3', 'Post'],
    ]);
  });

  it.each([
    ['fehlt', undefined, 't6'],
    ['kleiner als der Bestand', { task: 2, list: 1 }, 't6'],
    ['grösser als der Bestand', { task: 9, list: 4 }, 't10'],
    ['unbrauchbar', { task: 'viele', list: -1 }, 't6'],
  ])('der Zähler wird tolerant gelesen: %s', async (_label, lastIds, next) => {
    const h = await start({
      tasks: {
        version: 1,
        lastIds,
        lists: [{ id: 'l2', name: 'Post', color: 'amber', createdAt: 1 }],
        tasks: [
          { id: 't1', listId: 'l2', title: 'Eins', createdAt: 1 },
          { id: 't5', listId: 'l2', title: 'Fünf', createdAt: 2 },
        ],
      },
    });

    const text = ok(await h.mcp().callTool('aufgabe_erfassen', { titel: 'Neu', liste: 'Post' }));

    expect(text).toContain(`Kennung: ${next}`);
  });
});
