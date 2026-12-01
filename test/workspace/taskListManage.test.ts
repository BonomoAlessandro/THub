import { describe, expect, it } from 'vitest';
import { startWorkspace, startWorkspaceWithApi, type TestWorkspace, type TestWorkspaceOptions } from '../support/harness';
import type { McpClient, ToolCallResult } from '../support/mcpClient';

// Listen verwalten (Ticket 46): umbenennen (`listRename`), umfärben (`listRecolor`) und samt Aufgaben löschen
// (`listDelete`), dazu die Ansicht der Übersicht in `tasksView` (Nach Zeit oder Liste, Filter, „Erledigte“). Die Listen
// entstehen wie im Betrieb über echte MCP-Aufrufe; ob ein Ordner ein Git-Repository ist, sagt das nachgemachte System.

/** Dienstag, 1. Dezember 2026, 10:15 Uhr (lokale Zeit). */
const NOW = new Date(2026, 11, 1, 10, 15).getTime();

const HOME = 'C:\\Users\\anna';
const WEB = `${HOME}\\code\\web`;

async function start(options: TestWorkspaceOptions = {}): Promise<TestWorkspace> {
  return startWorkspaceWithApi({ now: NOW, homeDir: HOME, directories: [WEB, `${WEB}\\.git`], ...options });
}

function ok(result: ToolCallResult): string {
  expect(result.isError, result.text).toBe(false);
  return result.text;
}

/** Die Liste, in der die eben erfasste Aufgabe steht, wie die Antwort sie nennt. */
async function capture(mcp: McpClient, args: Record<string, unknown> = {}): Promise<string> {
  const text = ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Etwas', ...args }));
  return /^Liste: (.*)$/m.exec(text)![1];
}

/** Ein Tab im Repository `web`; MCP-Aufrufe mit seiner Kennung. */
function webTab(h: TestWorkspace): McpClient {
  return h.mcp(h.workspace.createTab({ cwd: WEB }));
}

/** Liste „web“ (l1, Projekt) mit einer Aufgabe, „Post“ (l2) mit zwei offenen und einer erledigten, „Allgemein“ (l3). */
async function setup(): Promise<TestWorkspace> {
  const h = await start();
  const web = webTab(h);
  await capture(web, { titel: 'Installer testen' });
  await capture(web, { titel: 'Formular ausfüllen', liste: 'Post' });
  await capture(web, { titel: 'Marken kaufen', liste: 'Post' });
  await capture(web, { titel: 'Paket abholen', liste: 'Post' });
  await capture(h.mcp(), { titel: 'Zahnarzt anrufen' });
  h.workspace.taskSetDone('t4', true);
  return h;
}

function list(h: TestWorkspace, id: string) {
  return h.snapshot().tasks.lists.find((l) => l.id === id);
}

describe('Liste umbenennen: listRename', () => {
  it('benennt um, der Ordner bleibt; gespeichert und gemeldet', async () => {
    const h = await setup();
    const before = h.eventsOfType('tasks').length;

    h.workspace.listRename('l1', '  THub ');

    expect(list(h, 'l1')).toEqual({ id: 'l1', name: 'THub', folder: WEB, color: 'blue', createdAt: NOW });
    expect(h.storedTasks().lists.find((l) => l.id === 'l1')?.name).toBe('THub');
    expect(h.eventsOfType('tasks')).toHaveLength(before + 1);
  });

  it('eine neue Aufgabe aus dem Projekt landet weiter in der umbenannten Liste', async () => {
    const h = await setup();
    h.workspace.listRename('l1', 'THub');

    expect(await capture(webTab(h))).toBe('THub');
  });

  it.each([
    ['gleicher Name einer anderen Liste', 'Post'],
    ['ohne Gross und Klein', 'post'],
    ['mit Leerzeichen am Rand', ' POST '],
    ['leer', '   '],
  ])('abgelehnt: %s', async (_label, name) => {
    const h = await setup();
    const before = h.eventsOfType('tasks').length;

    h.workspace.listRename('l1', name);

    expect(list(h, 'l1')?.name).toBe('web');
    expect(h.eventsOfType('tasks')).toHaveLength(before);
  });

  it('ein ähnlicher Name ist von Hand erlaubt', async () => {
    const h = await setup();

    h.workspace.listRename('l1', 'Posts');

    expect(list(h, 'l1')?.name).toBe('Posts');
  });

  it('dieselbe Liste darf ihre Schreibweise ändern', async () => {
    const h = await setup();

    h.workspace.listRename('l2', 'POST');

    expect(list(h, 'l2')?.name).toBe('POST');
  });

  it('eine unbekannte Liste und unbrauchbare Werte ändern nichts', async () => {
    const h = await setup();
    const before = h.eventsOfType('tasks').length;

    h.workspace.listRename('l9', 'Neu');
    h.workspace.listRename('l1', 5 as never);
    h.workspace.listRename('l1', 'web');

    expect(h.eventsOfType('tasks')).toHaveLength(before);
  });
});

describe('Liste umfärben: listRecolor', () => {
  it('ändert die Farbe, gespeichert und gemeldet', async () => {
    const h = await setup();
    const before = h.eventsOfType('tasks').length;

    h.workspace.listRecolor('l2', 'pink');

    expect(list(h, 'l2')?.color).toBe('pink');
    expect(h.storedTasks().lists.find((l) => l.id === 'l2')?.color).toBe('pink');
    expect(h.eventsOfType('tasks')).toHaveLength(before + 1);
  });

  it('eine unbekannte Farbe oder Liste und dieselbe Farbe ändern nichts', async () => {
    const h = await setup();
    const before = h.eventsOfType('tasks').length;

    h.workspace.listRecolor('l2', 'gold' as never);
    h.workspace.listRecolor('l9', 'pink');
    h.workspace.listRecolor('l2', 'green');

    expect(list(h, 'l2')?.color).toBe('green');
    expect(h.eventsOfType('tasks')).toHaveLength(before);
  });
});

describe('Liste löschen: listDelete', () => {
  it('löscht die Liste samt allen Aufgaben, offenen und erledigten, ohne Hinweis zum Rückgängig', async () => {
    const h = await setup();
    const before = h.eventsOfType('tasks').length;

    h.workspace.listDelete('l2');

    expect(h.snapshot().tasks.lists.map((l) => l.name)).toEqual(['web', 'Allgemein']);
    expect(h.snapshot().tasks.tasks.map((t) => t.title)).toEqual(['Installer testen', 'Zahnarzt anrufen']);
    expect(h.storedTasks().tasks.map((t) => t.id)).toEqual(['t1', 't5']);
    expect(h.eventsOfType('tasks')).toHaveLength(before + 1);
    expect(h.snapshot().toasts).toEqual([]);
  });

  it('eine gelöschte Projekt-Liste entsteht beim nächsten Erfassen im Projekt neu, mit neuer Kennung', async () => {
    const h = await setup();
    h.workspace.listDelete('l1');

    expect(await capture(webTab(h))).toBe('web (neue Liste)');

    expect(h.snapshot().tasks.lists.find((l) => l.name === 'web')).toMatchObject({ id: 'l4', folder: WEB });
  });

  it('ebenso „Allgemein“', async () => {
    const h = await setup();
    h.workspace.listDelete('l3');

    expect(await capture(h.mcp())).toBe('Allgemein (neue Liste)');

    expect(h.snapshot().tasks.lists.find((l) => l.name === 'Allgemein')).toMatchObject({
      id: 'l4',
      folder: h.tasksFolder,
    });
  });

  it('eine unbekannte Liste ändert nichts', async () => {
    const h = await setup();
    const before = h.eventsOfType('tasks').length;

    h.workspace.listDelete('l9');
    h.workspace.listDelete(1 as never);

    expect(h.eventsOfType('tasks')).toHaveLength(before);
    expect(h.snapshot().tasks.lists).toHaveLength(3);
  });
});

describe('Listen und „Allgemein“ im Stand', () => {
  it('der Stand nennt die Liste mit dem Aufgaben-Ordner als „Allgemein“, auch umbenannt', async () => {
    const h = await setup();
    expect(h.snapshot().tasks.generalListId).toBe('l3');

    h.workspace.listRename('l3', 'Eingang');
    expect(h.snapshot().tasks.generalListId).toBe('l3');

    h.workspace.listDelete('l3');
    expect(h.snapshot().tasks.generalListId).toBeNull();
  });
});

describe('alles wird gespeichert und übersteht einen Neustart', () => {
  it('umbenannt, umgefärbt, gelöscht', async () => {
    const h = await setup();
    h.workspace.listRename('l1', 'THub');
    h.workspace.listRecolor('l1', 'violet');
    h.workspace.listDelete('l2');

    await h.restart();

    expect(h.snapshot().tasks.lists).toEqual([
      { id: 'l1', name: 'THub', folder: WEB, color: 'violet', createdAt: NOW },
      expect.objectContaining({ id: 'l3', name: 'Allgemein' }),
    ]);
    expect(h.snapshot().tasks.tasks.map((t) => t.id)).toEqual(['t1', 't5']);
  });
});

describe('Ansicht der Übersicht in `tasksView`', () => {
  it('Ansicht, Filter und „Erledigte“ ändern sich mit `tasksViewChange`, melden `tasks` und überstehen einen Neustart', async () => {
    const h = await setup();

    h.workspace.tasksViewChange({ groupBy: 'list', filter: 'l2', showDone: true });

    const view = { groupBy: 'list', filter: 'l2', showDone: true, claudeWidth: 0.4, claudeCollapsed: false };
    expect(h.snapshot().tasks.view).toEqual(view);
    expect(h.eventsOfType('tasks').at(-1)?.tasks.view).toEqual(view);
    expect(h.storedState().tasksView).toMatchObject({ groupBy: 'list', filter: 'l2', showDone: true });

    await h.restart();
    expect(h.snapshot().tasks.view).toEqual(view);

    h.workspace.tasksViewChange({ filter: null });
    expect(h.snapshot().tasks.view.filter).toBeNull();
  });

  it('ein Filter auf eine gelöschte Liste fällt auf „alle“ zurück, auch nach einem Neustart', async () => {
    const h = await setup();
    h.workspace.tasksViewChange({ filter: 'l2' });

    h.workspace.listDelete('l2');

    expect(h.snapshot().tasks.view.filter).toBeNull();
    expect(h.eventsOfType('tasks').at(-1)?.tasks.view.filter).toBeNull();
    expect(h.storedState().tasksView.filter).toBeNull();
    await h.restart();
    expect(h.snapshot().tasks.view.filter).toBeNull();
  });

  it('ein Filter auf eine Liste, die es beim Start nicht gibt, gilt als „alle“', () => {
    const h = startWorkspace({
      state: { version: 2, tabs: [], tasksView: { groupBy: 'list', filter: 'l7', showDone: true } },
      tasks: { version: 1, lists: [{ id: 'l1', name: 'Post', color: 'amber', createdAt: 1 }], tasks: [] },
    });

    expect(h.snapshot().tasks.view).toMatchObject({ groupBy: 'list', filter: null, showDone: true });
  });

  it('ein Filter auf eine unbekannte Liste wird nicht übernommen', async () => {
    const h = await setup();
    h.workspace.tasksViewChange({ filter: 'l2' });
    const before = h.eventsOfType('tasks').length;

    h.workspace.tasksViewChange({ filter: 'l9' });

    expect(h.snapshot().tasks.view.filter).toBe('l2');
    expect(h.eventsOfType('tasks')).toHaveLength(before);
  });
});
