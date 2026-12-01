import { describe, expect, it } from 'vitest';
import { startWorkspaceWithApi, type TestWorkspace } from '../support/harness';

// Abhaken in der Übersicht (Ticket 45): Der Befehl `taskSetDone` der Oberfläche hakt eine Aufgabe ab oder öffnet sie
// wieder. Der Aufgaben-Kern speichert die Änderung, und der Workspace-Kern meldet den neuen Stand mit `tasks`. Die
// Aufgaben entstehen wie im Betrieb über echte MCP-Aufrufe an die lokale Schnittstelle.

async function setup(): Promise<TestWorkspace> {
  const h = await startWorkspaceWithApi();
  await h.mcp().callTool('aufgabe_erfassen', { titel: 'Installer testen', frist: '2026-12-04' });
  await h.mcp().callTool('aufgabe_erfassen', { titel: 'Formular ausfüllen', liste: 'Post' });
  return h;
}

function lastTasksEvent(h: TestWorkspace) {
  return h.eventsOfType('tasks').at(-1)?.tasks;
}

describe('Abhaken in der Übersicht: taskSetDone', () => {
  it('hakt ab: gespeichert, mit dem Zeitpunkt der Uhr, und gemeldet mit `tasks`', async () => {
    const h = await setup();
    const before = h.eventsOfType('tasks').length;
    h.clock.advance(60_000);

    h.workspace.taskSetDone('t1', true);

    const doneAt = h.clock.now();
    expect(h.storedTasks().tasks.find((t) => t.id === 't1')?.doneAt).toBe(doneAt);
    expect(h.eventsOfType('tasks')).toHaveLength(before + 1);
    expect(lastTasksEvent(h)?.tasks).toMatchObject([
      { id: 't1', doneAt },
      { id: 't2', doneAt: null },
    ]);
    expect(lastTasksEvent(h)).toEqual(h.snapshot().tasks);
  });

  it('und zurück: wieder offen, gespeichert und gemeldet', async () => {
    const h = await setup();
    h.workspace.taskSetDone('t1', true);
    const before = h.eventsOfType('tasks').length;

    h.workspace.taskSetDone('t1', false);

    expect(h.storedTasks().tasks.find((t) => t.id === 't1')?.doneAt).toBeNull();
    expect(h.eventsOfType('tasks')).toHaveLength(before + 1);
    expect(lastTasksEvent(h)?.tasks.find((t) => t.id === 't1')?.doneAt).toBeNull();
  });

  it('Claude sieht die abgehakte Aufgabe als erledigt', async () => {
    const h = await setup();

    h.workspace.taskSetDone('t1', true);

    const open = await h.mcp().callTool('aufgaben_auflisten');
    expect(open.text).not.toContain('Installer testen');
    const done = await h.mcp().callTool('aufgaben_auflisten', { stand: 'erledigt' });
    expect(done.text).toContain('Installer testen');
  });

  it('übersteht einen Neustart', async () => {
    const h = await setup();
    h.workspace.taskSetDone('t2', true);
    const doneAt = h.clock.now();

    await h.restart();

    expect(h.snapshot().tasks.tasks.find((t) => t.id === 't2')?.doneAt).toBe(doneAt);
  });

  it('ein zweites Abhaken behält den ersten Zeitpunkt und meldet nichts', async () => {
    const h = await setup();
    h.workspace.taskSetDone('t1', true);
    const doneAt = h.clock.now();
    const before = h.eventsOfType('tasks').length;
    h.clock.advance(60_000);

    h.workspace.taskSetDone('t1', true);

    expect(h.snapshot().tasks.tasks.find((t) => t.id === 't1')?.doneAt).toBe(doneAt);
    expect(h.eventsOfType('tasks')).toHaveLength(before);
  });

  it('eine unbekannte Kennung und unbrauchbare Werte ändern nichts', async () => {
    const h = await setup();
    const before = h.eventsOfType('tasks').length;
    const stored = h.storedTasks();

    h.workspace.taskSetDone('t9', true);
    h.workspace.taskSetDone('t1', 'ja' as never);
    h.workspace.taskSetDone(7 as never, true);

    expect(h.eventsOfType('tasks')).toHaveLength(before);
    expect(h.storedTasks()).toEqual(stored);
  });
});
