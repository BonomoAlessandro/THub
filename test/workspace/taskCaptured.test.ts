import { describe, expect, it } from 'vitest';
import { startWorkspaceWithApi, type TestWorkspace, type TestWorkspaceOptions } from '../support/harness';
import type { McpClient, ToolCallResult } from '../support/mcpClient';

// Kurzmeldung „Aufgabe erfasst“ (Ticket 50): Jede Aufgabe, die Claude über `aufgabe_erfassen` neu anlegt, meldet der
// Kern der Oberfläche mit dem eigenen Ereignis `taskCaptured`, gleich aus welchem Tab und unabhängig von „Hinweise im
// Fenster“; nicht über den Stapel der Hinweise und ohne Windows-Benachrichtigung. Abgelehnte Aufrufe, die übrigen
// Werkzeuge und die Befehle der Übersicht, auch „Rückgängig“ (`taskRestore`), melden keines. Ein Klick auf die
// Kurzmeldung schickt `showTask`: Der Kern zeigt die Aufgabe wie „Aufgabe zeigen“ aus einer Erinnerung (Ticket 47).
// Die MCP-Aufrufe gehen als echte HTTP-Anfragen an /mcp.

/** Dienstag, 1. Dezember 2026, 10:15 Uhr (lokale Zeit). */
const NOW = new Date(2026, 11, 1, 10, 15).getTime();
const HOME = 'C:\\Users\\anna';
const WEB = `${HOME}\\code\\web`;

async function setup(options: TestWorkspaceOptions = {}): Promise<TestWorkspace> {
  const h = await startWorkspaceWithApi({ now: NOW, homeDir: HOME, directories: [WEB, `${WEB}\\.git`], ...options });
  h.showAllViews();
  return h;
}

function captured(h: TestWorkspace) {
  return h.eventsOfType('taskCaptured').map((e) => e.capture);
}

function ok(result: ToolCallResult): string {
  expect(result.isError, result.text).toBe(false);
  return result.text;
}

function failed(result: ToolCallResult): string {
  expect(result.isError, result.text).toBe(true);
  return result.text;
}

/** Erfasst eine Aufgabe ohne weitere Angaben; liefert ihre Kennung. */
async function capture(mcp: McpClient, args: Record<string, unknown> = {}): Promise<string> {
  const text = ok(await mcp.callTool('aufgabe_erfassen', { titel: 'Etwas', ...args }));
  return /^Kennung: (.*)$/m.exec(text)![1];
}

describe('Kurzmeldung „Aufgabe erfasst“: Ereignis taskCaptured', () => {
  it('aufgabe_erfassen ergibt genau ein Ereignis mit Kennung, Titel, Liste, Termin, Frist und neuer Liste', async () => {
    const h = await setup();

    ok(
      await h.mcp().callTool('aufgabe_erfassen', {
        titel: 'Installer testen',
        liste: 'THub',
        termine: ['2026-12-03T09:00'],
        frist: '2026-12-04',
        notiz: 'Vor dem Release',
      }),
    );

    expect(captured(h)).toEqual([
      {
        taskId: 't1',
        title: 'Installer testen',
        list: { name: 'THub', color: 'blue' },
        listCreated: true,
        termine: ['2026-12-03T09:00'],
        frist: '2026-12-04',
      },
    ]);
  });

  it('eine zweite Aufgabe in derselben Liste: ohne neue Liste, ohne Termin und Frist', async () => {
    const h = await setup();
    await capture(h.mcp(), { liste: 'Post' });

    await capture(h.mcp(), { titel: 'Formular ausfüllen', liste: 'post' });

    expect(captured(h)).toHaveLength(2);
    expect(captured(h)[1]).toEqual({
      taskId: 't2',
      title: 'Formular ausfüllen',
      list: { name: 'Post', color: 'blue' },
      listCreated: false,
      termine: [],
      frist: null,
    });
  });

  it('kommt nach dem Ereignis `tasks`, das die Aufgabe schon enthält', async () => {
    const h = await setup();

    await capture(h.mcp(), { titel: 'Installer testen' });

    const at = h.events.findIndex((e) => e.type === 'taskCaptured');
    const before = h.events.slice(0, at).filter((e) => e.type === 'tasks');
    expect(before.at(-1)?.tasks.tasks.map((t) => t.id)).toEqual(['t1']);
  });

  it('aus einem Projekt-Tab und aus dem Aufgaben-Tab: je eines, mit der Liste des Projekts bzw. „Allgemein“', async () => {
    const h = await setup();
    const projectTab = h.workspace.createTab({ cwd: WEB });
    const tasksTab = h.workspace.openTasks();

    await capture(h.mcp(projectTab), { titel: 'Login prüfen' });
    await capture(h.mcp(tasksTab), { titel: 'Formular ausfüllen' });

    expect(captured(h).map((c) => [c.title, c.list.name, c.listCreated])).toEqual([
      ['Login prüfen', 'web', true],
      ['Formular ausfüllen', 'Allgemein', true],
    ]);
  });

  it('abgelehnte Aufrufe ergeben keines: ähnliche Liste, ungültiges Datum, kein Titel, unbekanntes Werkzeug', async () => {
    const h = await setup();
    await capture(h.mcp(), { liste: 'Admin' });
    const before = h.events.length;

    failed(await h.mcp().callTool('aufgabe_erfassen', { titel: 'Zugang', liste: 'Admn' }));
    failed(await h.mcp().callTool('aufgabe_erfassen', { titel: 'Zugang', termine: ['morgen'] }));
    failed(await h.mcp().callTool('aufgabe_erfassen', { titel: 'Zugang', frist: '2026-13-01' }));
    failed(await h.mcp().callTool('aufgabe_erfassen', { titel: '  ' }));
    failed(await h.mcp().callTool('aufgabe_loeschen', { id: 't1' }));

    expect(captured(h)).toHaveLength(1);
    expect(h.events.slice(before)).toEqual([]);
    expect(h.storedTasks().tasks).toHaveLength(1);
  });

  it('mit neueListe nach der Rückfrage: eines, mit neuer Liste', async () => {
    const h = await setup();
    await capture(h.mcp(), { liste: 'Admin' });

    await capture(h.mcp(), { titel: 'Zugang', liste: 'Admn', neueListe: true });

    expect(captured(h).at(-1)).toMatchObject({ title: 'Zugang', list: { name: 'Admn' }, listCreated: true });
  });

  it('aufgabe_aendern, aufgabe_erledigen und die lesenden Werkzeuge ergeben keines', async () => {
    const h = await setup();
    const id = await capture(h.mcp(), { titel: 'Installer testen' });

    ok(await h.mcp().callTool('aufgabe_aendern', { id, titel: 'Installer prüfen', liste: 'Neu', frist: '2026-12-04' }));
    ok(await h.mcp().callTool('aufgabe_erledigen', { id }));
    ok(await h.mcp().callTool('aufgabe_erledigen', { id, erledigt: false }));
    ok(await h.mcp().callTool('aufgaben_auflisten', { stand: 'alle' }));
    ok(await h.mcp().callTool('listen_auflisten'));

    expect(captured(h)).toHaveLength(1);
  });

  it('die Befehle der Übersicht ergeben keines, auch „Rückgängig“ nach dem Löschen nicht', async () => {
    const h = await setup();
    const id = await capture(h.mcp(), { titel: 'Installer testen' });

    h.workspace.taskUpdate(id, { title: 'Installer prüfen' });
    h.workspace.taskSetDone(id, true);
    h.workspace.taskSetDone(id, false);
    h.workspace.taskDelete(id);
    h.workspace.taskRestore(id);

    expect(h.snapshot().tasks.tasks.map((t) => t.id)).toEqual([id]);
    expect(captured(h)).toHaveLength(1);
  });

  it('kommt auch bei ausgeschalteten „Hinweisen im Fenster“', async () => {
    const h = await setup();
    h.workspace.updateSettings({ notifications: false });

    await capture(h.mcp(), { titel: 'Installer testen' });

    expect(captured(h)).toHaveLength(1);
  });

  it('kein Hinweis im Stapel unten rechts und keine Windows-Benachrichtigung', async () => {
    const h = await setup();

    await capture(h.mcp(), { titel: 'Installer testen', termine: ['2026-12-03T09:00'] });

    expect(captured(h)).toHaveLength(1);
    expect(h.eventsOfType('toasts')).toEqual([]);
    expect(h.snapshot().toasts).toEqual([]);
    expect(h.notifications.shown).toEqual([]);
  });

  it('mehrere Aufgaben nacheinander: eines je Aufgabe, in der Reihenfolge der Aufrufe', async () => {
    const h = await setup();

    for (const titel of ['A', 'B', 'C', 'D']) await capture(h.mcp(), { titel });

    expect(captured(h).map((c) => [c.taskId, c.title])).toEqual([
      ['t1', 'A'],
      ['t2', 'B'],
      ['t3', 'C'],
      ['t4', 'D'],
    ]);
  });
});

describe('Klick auf die Kurzmeldung: showTask', () => {
  it('öffnet den Aufgaben-Tab und meldet `showTask` für die Aufgabe', async () => {
    const h = await setup();
    const id = await capture(h.mcp(), { titel: 'Installer testen' });
    const before = h.activeTab()!.id;

    h.workspace.showTask(id);

    expect(h.activeTab()?.special).toBe('tasks');
    expect(h.activeTab()?.id).not.toBe(before);
    expect(h.eventsOfType('showTask')).toEqual([{ type: 'showTask', taskId: id }]);
  });

  it('ist der Aufgaben-Tab schon offen, springt er zu ihm; es bleibt einer', async () => {
    const h = await setup();
    const tasksTab = h.workspace.openTasks();
    h.workspace.createTab();
    const id = await capture(h.mcp(), { titel: 'Installer testen' });

    h.workspace.showTask(id);

    expect(h.activeTab()?.id).toBe(tasksTab);
    expect(h.tabs().filter((t) => t.special === 'tasks')).toHaveLength(1);
  });

  it('hebt einen Filter auf eine andere Liste auf, wie „Aufgabe zeigen“', async () => {
    const h = await setup();
    const id = await capture(h.mcp(), { titel: 'Installer testen', liste: 'THub' });
    await capture(h.mcp(), { titel: 'Formular ausfüllen', liste: 'Post' });
    const post = h.snapshot().tasks.lists.find((l) => l.name === 'Post')!.id;
    h.workspace.tasksViewChange({ filter: post });

    h.workspace.showTask(id);

    expect(h.snapshot().tasks.view.filter).toBeNull();
    expect(h.eventsOfType('showTask').at(-1)).toEqual({ type: 'showTask', taskId: id });
  });

  it('ein Filter auf die eigene Liste bleibt', async () => {
    const h = await setup();
    const id = await capture(h.mcp(), { titel: 'Installer testen', liste: 'THub' });
    const thub = h.snapshot().tasks.lists[0].id;
    h.workspace.tasksViewChange({ filter: thub });

    h.workspace.showTask(id);

    expect(h.snapshot().tasks.view.filter).toBe(thub);
  });

  it('eine inzwischen erledigte Aufgabe: „Erledigte“ wird eingeschaltet', async () => {
    const h = await setup();
    const id = await capture(h.mcp(), { titel: 'Installer testen' });
    ok(await h.mcp().callTool('aufgabe_erledigen', { id }));

    h.workspace.showTask(id);

    expect(h.snapshot().tasks.view.showDone).toBe(true);
    expect(h.eventsOfType('showTask').at(-1)).toEqual({ type: 'showTask', taskId: id });
  });

  it('eine gelöschte oder unbekannte Aufgabe: nur der Aufgaben-Tab, ohne `showTask`', async () => {
    const h = await setup();
    const id = await capture(h.mcp(), { titel: 'Installer testen' });
    h.workspace.taskDelete(id);

    h.workspace.showTask(id);
    h.workspace.showTask('t99');

    expect(h.activeTab()?.special).toBe('tasks');
    expect(h.eventsOfType('showTask')).toEqual([]);
  });

  it('unbrauchbare Werte ändern nichts', async () => {
    const h = await setup();
    const before = h.activeTab()!.id;
    const events = h.events.length;

    h.workspace.showTask(7 as never);
    h.workspace.showTask(undefined as never);

    expect(h.activeTab()!.id).toBe(before);
    expect(h.events.slice(events)).toEqual([]);
  });

  it('nach dem Beenden geschieht nichts', async () => {
    const h = await setup();
    const id = await capture(h.mcp(), { titel: 'Installer testen' });
    await h.workspace.shutdown();
    const events = h.events.length;

    h.workspace.showTask(id);

    expect(h.events.slice(events)).toEqual([]);
  });
});
