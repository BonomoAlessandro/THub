import { describe, expect, it } from 'vitest';
import type { MemoryTaskStorage } from '../support/fakes';
import { startWorkspaceWithApi, type TestWorkspace, type TestWorkspaceOptions } from '../support/harness';
import type { ToolCallResult } from '../support/mcpClient';
import type { ToastSnapshot } from '../../src/shared/types';

// Erinnerungen (Ticket 47) im Workspace-Kern mit steuerbarer Uhr: zum Termin und, orange, zur Frist einer offenen
// Aufgabe ein Hinweis unten rechts und immer eine Windows-Benachrichtigung (aufzeichnender Port). Jede Reaktion quittiert
// die Erinnerung mit dem Wert, zu dem sie gehörte. Die Aufgaben entstehen wie im Betrieb über echte MCP-Aufrufe.

/** Lokaler Zeitpunkt im Dezember 2026 (oder im angegebenen Monat, 1 bis 12, und Jahr). */
const at = (day: number, hours = 0, minutes = 0, month = 12, year = 2026) =>
  new Date(year, month - 1, day, hours, minutes).getTime();

/** Dienstag, 1. Dezember 2026, 10:15 Uhr (lokale Zeit). */
const NOW = at(1, 10, 15);
const MINUTE = 60_000;

type ReminderToast = Extract<ToastSnapshot, { kind: 'reminder' }>;
type BatchToast = Extract<ToastSnapshot, { kind: 'reminderBatch' }>;

async function start(options: TestWorkspaceOptions = {}): Promise<TestWorkspace> {
  return startWorkspaceWithApi({ now: NOW, ...options });
}

function ok(result: ToolCallResult): string {
  expect(result.isError, result.text).toBe(false);
  return result.text;
}

/**
 * Legt eine Aufgabe über Claude an und liefert ihre Kennung. `termin` geht als Liste mit einem Termin hinaus, `termine`
 * wie angegeben (Ticket 51).
 */
async function add(
  h: TestWorkspace,
  titel: string,
  values: { termin?: string; termine?: string[]; frist?: string; liste?: string } = {},
): Promise<string> {
  const { termin, ...rest } = values;
  const args = { titel, ...rest, ...(termin ? { termine: [termin] } : {}), ...(values.liste ? { neueListe: true } : {}) };
  const text = ok(await h.mcp().callTool('aufgabe_erfassen', args));
  const id = /\bt\d+\b/.exec(text)?.[0];
  if (!id) throw new Error(`Keine Kennung in: ${text}`);
  return id;
}

/** Lässt die Uhr bis zu diesem Zeitpunkt laufen; alle Zeitgeber dazwischen laufen ab. */
function advanceTo(h: TestWorkspace, time: number): void {
  h.clock.advance(time - h.clock.now());
}

function reminders(h: TestWorkspace): ReminderToast[] {
  return h.snapshot().toasts.filter((t): t is ReminderToast => t.kind === 'reminder');
}

function batches(h: TestWorkspace): BatchToast[] {
  return h.snapshot().toasts.filter((t): t is BatchToast => t.kind === 'reminderBatch');
}

function reminderFor(h: TestWorkspace, taskId: string): ReminderToast {
  const found = reminders(h).find((t) => t.taskId === taskId);
  if (!found) throw new Error(`Keine Erinnerung für ${taskId}`);
  return found;
}

/** Wie oft die Aufgaben sofort geschrieben wurden. */
function flushes(h: TestWorkspace): number {
  return (h.taskStorage as MemoryTaskStorage).flushes;
}

function storedTask(h: TestWorkspace, id: string) {
  return h.storedTasks().tasks.find((t) => t.id === id);
}

/** Titel der Benachrichtigungen, die noch offen sind. */
function openNotifications(h: TestWorkspace): string[] {
  return h.notifications.open().map((n) => `${n.title} – ${n.body}`);
}

describe('Erinnerung zum Termin', () => {
  it('mit Uhrzeit: genau zu dieser Minute Hinweis und Windows-Benachrichtigung', async () => {
    const h = await start();
    const id = await add(h, 'Installer testen', { termin: '2026-12-01T10:20' });

    advanceTo(h, at(1, 10, 20) - 1);
    expect(reminders(h)).toEqual([]);
    expect(h.notifications.shown).toEqual([]);

    h.clock.advance(1);
    expect(reminders(h)).toEqual([
      {
        id: expect.any(String),
        kind: 'reminder',
        taskId: id,
        title: 'Installer testen',
        list: { name: 'Allgemein', color: expect.any(String) },
        reminder: 'termin',
      },
    ]);
    expect(openNotifications(h)).toEqual(['Aufgabe fällig – Installer testen · Allgemein']);
  });

  it('ohne Uhrzeit um 09:00 an diesem Tag', async () => {
    const h = await start({ now: at(2, 8, 0) });
    await add(h, 'Formular ausfüllen', { termin: '2026-12-02', liste: 'Post' });

    advanceTo(h, at(2, 8, 59));
    expect(reminders(h)).toEqual([]);

    advanceTo(h, at(2, 9, 0));
    expect(reminders(h).map((t) => [t.title, t.list.name])).toEqual([['Formular ausfüllen', 'Post']]);
    expect(openNotifications(h)).toEqual(['Aufgabe fällig – Formular ausfüllen · Post']);
  });

  it('ohne Uhrzeit mit einer geänderten `reminderTime`', async () => {
    const h = await start({ now: at(2, 7, 0) });
    h.workspace.updateSettings({ reminderTime: '07:30' });
    await add(h, 'Formular ausfüllen', { termin: '2026-12-02' });

    advanceTo(h, at(2, 7, 29));
    expect(reminders(h)).toEqual([]);
    advanceTo(h, at(2, 7, 30));
    expect(reminders(h)).toHaveLength(1);
  });

  it('eine geänderte `reminderTime` prüft sofort neu', async () => {
    const h = await start({ now: at(2, 8, 0) });
    await add(h, 'Formular ausfüllen', { termin: '2026-12-02' });
    expect(reminders(h)).toEqual([]);

    h.workspace.updateSettings({ reminderTime: '07:45' });

    expect(reminders(h)).toHaveLength(1);
  });

  it('ein Termin, der beim Erfassen schon vorbei ist, erinnert sofort', async () => {
    const h = await start();

    await add(h, 'Installer testen', { termin: '2026-12-01' });

    expect(reminders(h)).toHaveLength(1);
  });

  it('kein Countdown: Die Erinnerung steht, bis der Nutzer reagiert', async () => {
    const h = await start();
    await add(h, 'Installer testen', { termin: '2026-12-01T10:16' });
    h.workspace.windowVisible(true);

    h.clock.advance(30 * MINUTE);

    expect(reminders(h)).toHaveLength(1);
    expect(reminders(h)[0]).not.toHaveProperty('countdown');
  });

  it('erscheint auch, wenn „Hinweise im Fenster“ aus ist, und bleibt beim Ausschalten stehen', async () => {
    const h = await start();
    h.workspace.updateSettings({ notifications: false });
    await add(h, 'Installer testen', { termin: '2026-12-01T10:16' });
    await add(h, 'Formular ausfüllen', { termin: '2026-12-01T10:17' });

    h.clock.advance(MINUTE);
    expect(reminders(h)).toHaveLength(1);
    h.workspace.updateSettings({ notifications: true });
    h.workspace.updateSettings({ notifications: false });
    h.clock.advance(MINUTE);

    expect(reminders(h)).toHaveLength(2);
    expect(h.notifications.open()).toHaveLength(2);
  });
});

describe('Erinnerung zur Frist', () => {
  it('zusätzlich zum Termin, orange als „Frist erreicht“', async () => {
    const h = await start();
    const id = await add(h, 'Installer testen', { termin: '2026-12-01T10:20', frist: '2026-12-01T10:40' });

    advanceTo(h, at(1, 10, 20));
    expect(reminders(h).map((t) => t.reminder)).toEqual(['termin']);

    advanceTo(h, at(1, 10, 40));
    expect(reminders(h).map((t) => [t.taskId, t.reminder])).toEqual([
      [id, 'termin'],
      [id, 'frist'],
    ]);
    expect(openNotifications(h)).toEqual([
      'Aufgabe fällig – Installer testen · Allgemein',
      'Frist erreicht – Installer testen · Allgemein',
    ]);
  });

  it('nur eine, wenn Termin und Frist auf denselben Zeitpunkt fallen; Quittieren gilt für beide', async () => {
    const h = await start({ now: at(2, 8, 0) });
    const id = await add(h, 'Installer testen', { termin: '2026-12-02', frist: '2026-12-02T09:00' });

    advanceTo(h, at(2, 9, 0));
    expect(reminders(h).map((t) => t.reminder)).toEqual(['frist']);
    expect(openNotifications(h)).toEqual(['Frist erreicht – Installer testen · Allgemein']);

    h.workspace.reminderAction(reminderFor(h, id).id, 'dismiss');
    expect(storedTask(h, id)?.acknowledged).toEqual({ termine: ['2026-12-02'], frist: '2026-12-02T09:00' });
    h.clock.advance(10 * MINUTE);
    expect(reminders(h)).toEqual([]);
  });

  it('keine für Erledigtes, weder Termin noch Frist', async () => {
    const h = await start();
    const id = await add(h, 'Installer testen', { termin: '2026-12-01T10:20', frist: '2026-12-01T10:30' });
    ok(await h.mcp().callTool('aufgabe_erledigen', { id }));

    advanceTo(h, at(1, 11, 0));

    expect(reminders(h)).toEqual([]);
    expect(h.notifications.shown).toEqual([]);
  });
});

describe('Quittieren', () => {
  /** Eine Aufgabe, deren Erinnerung zum Termin 10:16 gerade steht. */
  async function standing(options: TestWorkspaceOptions = {}) {
    const h = await start(options);
    const id = await add(h, 'Installer testen', { termin: '2026-12-01T10:16', frist: '2026-12-04' });
    advanceTo(h, at(1, 10, 16));
    return { h, id, toast: reminderFor(h, id), flushed: flushes(h) };
  }

  /**
   * Hinweis und Benachrichtigung sind weg, `acknowledged` hält den Termin 10:16 und steht auf der Platte. Hat die Aufgabe
   * den Termin nicht mehr (geändert, verschoben), fällt er auch aus den quittierten (Ticket 51): `termine` ist dann leer.
   */
  function expectAcknowledged(h: TestWorkspace, id: string, flushed: number, termine = ['2026-12-01T10:16']): void {
    expect(reminders(h)).toEqual([]);
    expect(h.notifications.shown).toHaveLength(1);
    expect(h.notifications.shown[0].closed).toBe(true);
    expect(storedTask(h, id)?.acknowledged).toEqual({ termine, frist: null });
    expect(flushes(h)).toBeGreaterThan(flushed);
  }

  it('„Erledigt“ hakt die Aufgabe ab', async () => {
    const { h, id, toast, flushed } = await standing();

    h.workspace.reminderAction(toast.id, 'done');

    expectAcknowledged(h, id, flushed);
    expect(storedTask(h, id)?.doneAt).toBe(at(1, 10, 16));
  });

  it('„Später“ verschiebt den Termin; die Frist bleibt', async () => {
    const { h, id, toast, flushed } = await standing();

    h.workspace.reminderAction(toast.id, 'later', 'hour');

    expectAcknowledged(h, id, flushed, []);
    expect(storedTask(h, id)).toMatchObject({ termine: ['2026-12-01T11:16'], frist: '2026-12-04', doneAt: null });
  });

  it('„Öffnen“ zeigt den Aufgaben-Tab und darin die Aufgabe', async () => {
    const { h, id, toast, flushed } = await standing();

    h.workspace.reminderAction(toast.id, 'open');

    expectAcknowledged(h, id, flushed);
    expect(h.activeTab()?.special).toBe('tasks');
    expect(h.eventsOfType('showTask')).toEqual([{ type: 'showTask', taskId: id }]);
    expect(h.window.fronts).toBe(0);
  });

  it('ein Klick auf den Hinweis wirkt wie „Öffnen“', async () => {
    const { h, id, toast, flushed } = await standing();

    h.workspace.openToast(toast.id);

    expectAcknowledged(h, id, flushed);
    expect(h.eventsOfType('showTask')).toEqual([{ type: 'showTask', taskId: id }]);
  });

  it('Schliessen (×) quittiert nur', async () => {
    const { h, id, toast, flushed } = await standing();

    h.workspace.reminderAction(toast.id, 'dismiss');

    expectAcknowledged(h, id, flushed);
    expect(storedTask(h, id)).toMatchObject({ termine: ['2026-12-01T10:16'], doneAt: null });
    expect(h.tabs().some((t) => t.special === 'tasks')).toBe(false);
  });

  it('Schliessen über `dismissToast` ebenso', async () => {
    const { h, id, toast, flushed } = await standing();

    h.workspace.dismissToast(toast.id);

    expectAcknowledged(h, id, flushed);
  });

  it('Klick auf die Windows-Benachrichtigung: Fenster nach vorne, Aufgaben-Tab offen, Ereignis „Aufgabe zeigen“', async () => {
    const { h, id, flushed } = await standing();

    h.notifications.shown[0].click();

    expectAcknowledged(h, id, flushed);
    expect(h.window.fronts).toBe(1);
    expect(h.activeTab()?.special).toBe('tasks');
    expect(h.eventsOfType('showTask')).toEqual([{ type: 'showTask', taskId: id }]);
  });

  it('ein Klick auf die Benachrichtigung hebt einen Filter auf, der die Aufgabe verbirgt', async () => {
    const { h } = await standing();
    await add(h, 'Formular ausfüllen', { liste: 'Post' });
    h.workspace.tasksViewChange({ filter: 'l2' });

    h.notifications.shown[0].click();

    expect(h.snapshot().tasks.view.filter).toBeNull();
    expect(h.storedState().tasksView.filter).toBeNull();
  });

  it('Erledigen über Claude', async () => {
    const { h, id, flushed } = await standing();

    ok(await h.mcp().callTool('aufgabe_erledigen', { id }));

    expectAcknowledged(h, id, flushed);
  });

  it('Abhaken in der Übersicht', async () => {
    const { h, id, flushed } = await standing();

    h.workspace.taskSetDone(id, true);

    expectAcknowledged(h, id, flushed);
  });

  it('Ändern des Termins über Claude: quittiert; der neue erinnert zu seiner Zeit', async () => {
    const { h, id, flushed } = await standing();

    ok(await h.mcp().callTool('aufgabe_aendern', { id, termine: ['2026-12-01T11:00'] }));

    // Der alte Termin ist weg und damit auch nicht mehr unter den quittierten (Ticket 51).
    expectAcknowledged(h, id, flushed, []);
    expect(storedTask(h, id)?.termine).toEqual(['2026-12-01T11:00']);
    advanceTo(h, at(1, 11, 0));
    expect(reminders(h).map((t) => t.taskId)).toEqual([id]);
    expect(openNotifications(h)).toEqual(['Aufgabe fällig – Installer testen · Allgemein']);
  });

  it('Ändern des Termins von Hand, während die Erinnerung steht: Hinweis und Benachrichtigung schliessen', async () => {
    const { h, id, flushed } = await standing();

    h.workspace.taskUpdate(id, { termine: ['2026-12-01T11:00'] });

    expectAcknowledged(h, id, flushed, []);
    advanceTo(h, at(1, 10, 59));
    expect(reminders(h)).toEqual([]);
    advanceTo(h, at(1, 11, 0));
    expect(reminders(h)).toHaveLength(1);
    // Erst die neue Erinnerung quittiert den neuen Wert.
    expect(storedTask(h, id)?.acknowledged.termine).toEqual([]);
    h.workspace.reminderAction(reminderFor(h, id).id, 'dismiss');
    expect(storedTask(h, id)?.acknowledged.termine).toEqual(['2026-12-01T11:00']);
  });

  it('eine andere Änderung (Frist, Titel) lässt die Erinnerung zum Termin stehen; der Hinweis zeigt den neuen Titel', async () => {
    const { h, id, toast } = await standing();

    h.workspace.taskUpdate(id, { frist: '2026-12-05', title: 'Installer prüfen' });

    expect(reminders(h)).toEqual([{ ...toast, title: 'Installer prüfen' }]);
    expect(h.notifications.open()).toHaveLength(1);
    expect(storedTask(h, id)?.acknowledged).toEqual({ termine: [], frist: null });
  });

  it('Löschen quittiert; „Rückgängig“ löst die quittierte Erinnerung nicht noch einmal aus', async () => {
    const { h, id, flushed } = await standing();

    h.workspace.taskDelete(id);
    expect(reminders(h)).toEqual([]);
    expect(h.notifications.shown[0].closed).toBe(true);
    expect(flushes(h)).toBeGreaterThan(flushed);
    h.workspace.taskRestore(id);
    h.clock.advance(5 * MINUTE);

    expect(storedTask(h, id)?.acknowledged).toEqual({ termine: ['2026-12-01T10:16'], frist: null });
    expect(reminders(h)).toEqual([]);
    expect(h.notifications.shown).toHaveLength(1);
  });

  it('Löschen der Liste nimmt die Erinnerungen ihrer Aufgaben weg', async () => {
    const h = await start();
    await add(h, 'Formular ausfüllen', { termin: '2026-12-01T10:16', liste: 'Post' });
    advanceTo(h, at(1, 10, 16));
    expect(reminders(h)).toHaveLength(1);

    h.workspace.listDelete('l1');

    expect(reminders(h)).toEqual([]);
    expect(h.notifications.open()).toEqual([]);
  });

  it('eine Reaktion auf einen Hinweis, der nicht mehr steht, und unbrauchbare Werte ändern nichts', async () => {
    const { h, id, toast } = await standing();
    const stored = h.storedTasks();

    h.workspace.reminderAction('toast-99', 'dismiss');
    h.workspace.reminderAction(toast.id, 'later');
    h.workspace.reminderAction(toast.id, 'later', 'nie' as never);
    h.workspace.reminderAction(toast.id, 'weg' as never);
    h.workspace.reminderAction(7 as never, 'dismiss');

    expect(h.storedTasks()).toEqual(stored);
    expect(reminders(h).map((t) => t.taskId)).toEqual([id]);
  });

  it('ein neuer Termin nach dem Quittieren ist wieder scharf', async () => {
    const { h, id, toast } = await standing();
    h.workspace.reminderAction(toast.id, 'dismiss');
    h.clock.advance(5 * MINUTE);
    expect(reminders(h)).toEqual([]);

    h.workspace.taskUpdate(id, { termine: ['2026-12-01T10:30'] });
    advanceTo(h, at(1, 10, 30));

    expect(reminders(h).map((t) => t.taskId)).toEqual([id]);
  });
});

describe('„Später“', () => {
  /** Eine Aufgabe ohne Termin, deren Frist gerade erinnert. */
  async function fristReminder(now: number) {
    const h = await start({ now });
    const id = await add(h, 'Installer testen', { frist: '2026-11-01' });
    return { h, id, toast: reminderFor(h, id) };
  }

  it.each([
    ['in 1 Stunde', 'hour', NOW, '2026-12-01T11:15'],
    ['in 3 Stunden', 'threeHours', NOW, '2026-12-01T13:15'],
    ['morgen früh', 'tomorrow', NOW, '2026-12-02T09:00'],
    ['nächsten Montag früh', 'monday', NOW, '2026-12-07T09:00'],
    ['nächsten Montag früh, an einem Montag', 'monday', at(30, 10, 15, 11), '2026-12-07T09:00'],
    ['in 3 Stunden über einen Monatswechsel', 'threeHours', at(30, 22, 30, 11), '2026-12-01T01:30'],
    ['morgen früh über einen Monatswechsel', 'tomorrow', at(30, 22, 30, 11), '2026-12-01T09:00'],
  ] as const)('%s: neuer Termin %s', async (_label, choice, now, termin) => {
    const { h, id, toast } = await fristReminder(now);

    h.workspace.reminderAction(toast.id, 'later', choice);

    // Bei einer Frist-Erinnerung setzt „Später“ einen Termin; die Frist bleibt und ist quittiert.
    expect(storedTask(h, id)).toMatchObject({
      termine: [termin],
      frist: '2026-11-01',
      acknowledged: { termine: [], frist: '2026-11-01' },
    });
    expect(reminders(h)).toEqual([]);
  });

  it('morgen früh mit einer geänderten `reminderTime`', async () => {
    const { h, id, toast } = await fristReminder(NOW);
    h.workspace.updateSettings({ reminderTime: '07:30' });

    h.workspace.reminderAction(toast.id, 'later', 'tomorrow');

    expect(storedTask(h, id)?.termine).toEqual(['2026-12-02T07:30']);
  });

  it('der neue Termin erinnert zu seiner Zeit, als Termin', async () => {
    const { h, id, toast } = await fristReminder(NOW);
    h.workspace.reminderAction(toast.id, 'later', 'hour');

    advanceTo(h, at(1, 11, 14));
    expect(reminders(h)).toEqual([]);
    advanceTo(h, at(1, 11, 15));

    expect(reminders(h).map((t) => [t.taskId, t.reminder])).toEqual([[id, 'termin']]);
  });
});

describe('Bündeln', () => {
  async function dueAt(h: TestWorkspace, count: number, termin: string): Promise<string[]> {
    const ids: string[] = [];
    for (let i = 1; i <= count; i++) ids.push(await add(h, `Aufgabe ${i}`, { termin }));
    return ids;
  }

  it('bis zu drei gleichzeitige Erinnerungen kommen einzeln, jede mit ihrer Benachrichtigung', async () => {
    const h = await start();
    await dueAt(h, 3, '2026-12-01T10:20');

    advanceTo(h, at(1, 10, 20));

    expect(reminders(h).map((t) => t.title)).toEqual(['Aufgabe 1', 'Aufgabe 2', 'Aufgabe 3']);
    expect(batches(h)).toEqual([]);
    expect(h.notifications.open()).toHaveLength(3);
  });

  it('ab vier ein Sammelhinweis mit einer Sammel-Benachrichtigung', async () => {
    const h = await start();
    await dueAt(h, 4, '2026-12-01T10:20');

    advanceTo(h, at(1, 10, 20));

    expect(reminders(h)).toEqual([]);
    expect(batches(h)).toEqual([
      {
        id: expect.any(String),
        kind: 'reminderBatch',
        count: 4,
        titles: ['Aufgabe 1', 'Aufgabe 2', 'Aufgabe 3', 'Aufgabe 4'],
        missed: false,
      },
    ]);
    expect(openNotifications(h)).toEqual(['4 Aufgaben fällig – Aufgabe 1, Aufgabe 2, Aufgabe 3 und 1 weitere']);
  });

  it('kommen weitere dazu, zählt der Sammelhinweis hoch, und eine neue Sammel-Benachrichtigung ersetzt die alte', async () => {
    const h = await start();
    await dueAt(h, 4, '2026-12-01T10:20');
    advanceTo(h, at(1, 10, 20));
    const [batch] = batches(h);
    await add(h, 'Aufgabe 5', { termin: '2026-12-01T10:25' });

    advanceTo(h, at(1, 10, 25));

    expect(batches(h)).toEqual([{ ...batch, count: 5, titles: [...batch.titles, 'Aufgabe 5'] }]);
    expect(reminders(h)).toEqual([]);
    expect(h.notifications.shown.map((n) => [n.title, n.closed])).toEqual([
      ['4 Aufgaben fällig', true],
      ['5 Aufgaben fällig', false],
    ]);
  });

  it('die Frist einer Aufgabe im Sammelhinweis kommt zu ihrer Zeile dazu', async () => {
    const h = await start();
    const [first] = await dueAt(h, 4, '2026-12-01T10:20');
    h.workspace.taskUpdate(first, { frist: '2026-12-01T10:25' });
    advanceTo(h, at(1, 10, 20));

    advanceTo(h, at(1, 10, 25));

    expect(batches(h).map((b) => b.count)).toEqual([4]);
    h.workspace.reminderAction(batches(h)[0].id, 'dismiss');
    expect(storedTask(h, first)?.acknowledged).toEqual({ termine: ['2026-12-01T10:20'], frist: '2026-12-01T10:25' });
  });

  it('„Übersicht öffnen“ quittiert alle darin und öffnet nur die Übersicht', async () => {
    const h = await start();
    const ids = await dueAt(h, 4, '2026-12-01T10:20');
    advanceTo(h, at(1, 10, 20));

    h.workspace.reminderAction(batches(h)[0].id, 'open');

    expect(batches(h)).toEqual([]);
    expect(h.notifications.open()).toEqual([]);
    expect(ids.map((id) => storedTask(h, id)?.acknowledged.termine)).toEqual(Array(4).fill(['2026-12-01T10:20']));
    expect(h.activeTab()?.special).toBe('tasks');
    expect(h.eventsOfType('showTask')).toEqual([]);
  });

  it('Schliessen quittiert alle darin; „Erledigt“ und „Später“ gibt es nicht', async () => {
    const h = await start();
    const ids = await dueAt(h, 4, '2026-12-01T10:20');
    advanceTo(h, at(1, 10, 20));
    const [batch] = batches(h);

    h.workspace.reminderAction(batch.id, 'done');
    h.workspace.reminderAction(batch.id, 'later', 'hour');
    expect(batches(h)).toEqual([batch]);
    h.workspace.reminderAction(batch.id, 'dismiss');

    expect(batches(h)).toEqual([]);
    expect(ids.map((id) => storedTask(h, id)?.acknowledged.termine)).toEqual(Array(4).fill(['2026-12-01T10:20']));
    expect(ids.every((id) => storedTask(h, id)?.doneAt === null)).toBe(true);
  });

  it('Klick auf die Sammel-Benachrichtigung: Fenster nach vorne, nur die Übersicht', async () => {
    const h = await start();
    await dueAt(h, 4, '2026-12-01T10:20');
    advanceTo(h, at(1, 10, 20));

    h.notifications.shown[0].click();

    expect(batches(h)).toEqual([]);
    expect(h.window.fronts).toBe(1);
    expect(h.activeTab()?.special).toBe('tasks');
    expect(h.eventsOfType('showTask')).toEqual([]);
  });

  it('wird eine Aufgabe darin anders erledigt, zählt er herunter; die Sammel-Benachrichtigung bleibt', async () => {
    const h = await start();
    const ids = await dueAt(h, 4, '2026-12-01T10:20');
    advanceTo(h, at(1, 10, 20));

    h.workspace.taskSetDone(ids[1], true);

    expect(batches(h).map((b) => [b.count, b.titles])).toEqual([[3, ['Aufgabe 1', 'Aufgabe 3', 'Aufgabe 4']]]);
    expect(h.notifications.open()).toHaveLength(1);
    expect(storedTask(h, ids[1])?.acknowledged.termine).toEqual(['2026-12-01T10:20']);
  });
});

describe('Neustart', () => {
  it('eine verpasste Erinnerung erscheint einzeln', async () => {
    const h = await start();
    const id = await add(h, 'Installer testen', { termin: '2026-12-01T12:00' });

    await h.restart({ downtimeMs: at(1, 13, 0) - NOW });

    expect(reminders(h).map((t) => [t.taskId, t.reminder])).toEqual([[id, 'termin']]);
    expect(openNotifications(h)).toEqual(['Aufgabe fällig – Installer testen · Allgemein']);
  });

  it('mehrere verpasste als Sammelhinweis „N verpasste Erinnerungen“ mit einer Benachrichtigung desselben Titels', async () => {
    const h = await start();
    await add(h, 'Installer testen', { termin: '2026-12-01T12:00' });
    await add(h, 'Formular ausfüllen', { frist: '2026-12-01T12:30' });

    await h.restart({ downtimeMs: at(1, 13, 0) - NOW });

    expect(batches(h)).toEqual([
      { id: expect.any(String), kind: 'reminderBatch', count: 2, titles: ['Installer testen', 'Formular ausfüllen'], missed: true },
    ]);
    expect(openNotifications(h)).toEqual(['2 verpasste Erinnerungen – Installer testen, Formular ausfüllen']);
  });

  it('kommen danach weitere dazu, zählt der Sammelhinweis hoch und heisst „Aufgaben fällig“', async () => {
    const h = await start();
    await add(h, 'Installer testen', { termin: '2026-12-01T12:00' });
    await add(h, 'Formular ausfüllen', { termin: '2026-12-01T12:30' });
    await add(h, 'Zertifikat erneuern', { termin: '2026-12-01T13:30' });
    await h.restart({ downtimeMs: at(1, 13, 0) - NOW });

    advanceTo(h, at(1, 13, 30));

    expect(batches(h).map((b) => [b.count, b.missed])).toEqual([[3, false]]);
    expect(openNotifications(h)).toEqual(['3 Aufgaben fällig – Installer testen, Formular ausfüllen, Zertifikat erneuern']);
  });

  it('beim Laden schon fällig, auch aus einer Aufgaben-Datei von Hand: verpasst, Termin und Frist einer Aufgabe zusammen', async () => {
    const h = await start({
      tasks: {
        version: 1,
        lists: [{ id: 'l1', name: 'Post', color: 'green', createdAt: 1 }],
        tasks: [
          {
            id: 't1',
            listId: 'l1',
            title: 'Formular ausfüllen',
            note: '',
            termin: '2026-11-30',
            frist: '2026-12-01',
            createdAt: 2,
            doneAt: null,
            acknowledged: { termin: null, frist: null },
          },
        ],
      },
    });

    expect(reminders(h).map((t) => [t.taskId, t.reminder, t.list.name])).toEqual([['t1', 'frist', 'Post']]);
    expect(openNotifications(h)).toEqual(['Frist erreicht – Formular ausfüllen · Post']);
  });

  it('unquittierte kommen nach einem Neustart wieder, quittierte nicht', async () => {
    const h = await start();
    const open = await add(h, 'Installer testen', { termin: '2026-12-01T10:16' });
    const acked = await add(h, 'Formular ausfüllen', { termin: '2026-12-01T10:16' });
    advanceTo(h, at(1, 10, 16));
    h.workspace.reminderAction(reminderFor(h, acked).id, 'dismiss');
    const before = h.notifications;

    await h.restart();

    expect(reminders(h).map((t) => t.taskId)).toEqual([open]);
    expect(openNotifications(h)).toEqual(['Aufgabe fällig – Installer testen · Allgemein']);
    // Beim Beenden gehen die Windows-Benachrichtigungen des alten Laufs; die unquittierte kommt neu.
    expect(before.open()).toEqual([]);
  });

  it('ohne Fälliges kein Hinweis und keine Benachrichtigung', async () => {
    const h = await start();
    await add(h, 'Installer testen', { termin: '2026-12-03' });

    await h.restart();

    expect(h.snapshot().toasts).toEqual([]);
    expect(h.notifications.shown).toEqual([]);
  });
});

describe('Uhr', () => {
  it('springt die Uhr vorwärts (Ruhezustand), holt der Kern spätestens nach der Minutenprüfung nach', async () => {
    const h = await start();
    await add(h, 'Installer testen', { termin: '2026-12-01T10:20' });

    h.clock.jump(at(1, 12, 0) - NOW);
    expect(reminders(h)).toEqual([]);

    h.clock.advance(MINUTE);
    expect(reminders(h)).toHaveLength(1);
  });

  it('ein Termin in 60 Tagen plant keinen Zeitgeber über die nächste Minutenprüfung hinaus und erinnert nicht vorher', async () => {
    const h = await start();
    const due = at(30, 10, 15, 1, 2027);
    await add(h, 'Zertifikat erneuern', { termin: '2027-01-30T10:15' });
    expect(Math.max(...h.clock.pendingDelays())).toBeLessThanOrEqual(MINUTE);

    h.clock.advance(10 * MINUTE);
    expect(Math.max(...h.clock.pendingDelays())).toBeLessThanOrEqual(MINUTE);
    h.clock.jump(due - 2 * MINUTE - h.clock.now());
    h.clock.advance(MINUTE);
    expect(reminders(h)).toEqual([]);
    expect(h.notifications.shown).toEqual([]);

    h.clock.advance(MINUTE);
    expect(reminders(h).map((t) => t.title)).toEqual(['Zertifikat erneuern']);
  });

  it('nach dem Beenden läuft kein Zeitgeber der Erinnerungen mehr (Ticket 47)', async () => {
    const h = await start();
    await add(h, 'Installer testen', { termin: '2026-12-01T10:20' });
    const notifications = h.notifications;

    await h.workspace.shutdown();
    h.clock.advance(10 * MINUTE);

    expect(notifications.shown).toEqual([]);
  });
});

describe('Mehrere Termine (Ticket 51)', () => {
  const FIRST = '2026-12-01T10:20';
  const SECOND = '2026-12-01T10:40';
  const THIRD = '2026-12-03';

  it('zwei Termine erinnern zu ihren Zeiten; jede Erinnerung quittiert nur ihren Termin', async () => {
    const h = await start();
    const id = await add(h, 'Bericht abgeben', { termine: [SECOND, FIRST] });
    expect(storedTask(h, id)?.termine).toEqual([FIRST, SECOND]);

    advanceTo(h, at(1, 10, 19));
    expect(reminders(h)).toEqual([]);
    advanceTo(h, at(1, 10, 20));
    expect(reminders(h).map((t) => [t.taskId, t.reminder])).toEqual([[id, 'termin']]);
    h.workspace.reminderAction(reminderFor(h, id).id, 'dismiss');
    expect(storedTask(h, id)?.acknowledged).toEqual({ termine: [FIRST], frist: null });

    advanceTo(h, at(1, 10, 39));
    expect(reminders(h)).toEqual([]);
    advanceTo(h, at(1, 10, 40));
    expect(reminders(h).map((t) => t.taskId)).toEqual([id]);
    expect(openNotifications(h)).toEqual(['Aufgabe fällig – Bericht abgeben · Allgemein']);
    h.workspace.reminderAction(reminderFor(h, id).id, 'dismiss');
    expect(storedTask(h, id)?.acknowledged).toEqual({ termine: [FIRST, SECOND], frist: null });
    expect(h.notifications.shown.map((n) => n.closed)).toEqual([true, true]);
  });

  it('ein weiterer Termin wird fällig, während die Erinnerung zum früheren steht: keine zweite Karte, Benachrichtigung neu', async () => {
    const h = await start();
    const id = await add(h, 'Bericht abgeben', { termine: [FIRST, SECOND] });
    advanceTo(h, at(1, 10, 20));
    const [toast] = reminders(h);

    advanceTo(h, at(1, 10, 40));

    expect(reminders(h)).toEqual([toast]);
    expect(h.notifications.shown.map((n) => [n.title, n.closed])).toEqual([
      ['Aufgabe fällig', true],
      ['Aufgabe fällig', false],
    ]);
    // Quittieren quittiert beide.
    h.workspace.reminderAction(toast.id, 'dismiss');
    expect(storedTask(h, id)?.acknowledged.termine).toEqual([FIRST, SECOND]);
    expect(h.notifications.open()).toEqual([]);
    h.clock.advance(10 * MINUTE);
    expect(reminders(h)).toEqual([]);
  });

  it('die Frist kommt zusätzlich, wenn eine Erinnerung zu einem Termin steht', async () => {
    const h = await start();
    const id = await add(h, 'Bericht abgeben', { termine: [FIRST], frist: SECOND });
    advanceTo(h, at(1, 10, 20));

    advanceTo(h, at(1, 10, 40));

    expect(reminders(h).map((t) => [t.taskId, t.reminder])).toEqual([
      [id, 'termin'],
      [id, 'frist'],
    ]);
  });

  it('ein Termin wird fällig, während nur die Erinnerung zur Frist steht: eigene Karte „Aufgabe fällig“', async () => {
    const h = await start();
    const id = await add(h, 'Bericht abgeben', { frist: FIRST, termine: [SECOND] });
    advanceTo(h, at(1, 10, 20));
    const [fristToast] = reminders(h);
    expect(fristToast.reminder).toBe('frist');

    advanceTo(h, at(1, 10, 40));

    expect(reminders(h).map((t) => [t.taskId, t.reminder])).toEqual([
      [id, 'frist'],
      [id, 'termin'],
    ]);
    expect(h.notifications.shown.map((n) => [n.title, n.closed])).toEqual([
      ['Frist erreicht', false],
      ['Aufgabe fällig', false],
    ]);
    // Schliessen der Termin-Karte quittiert nur den Termin; die Frist-Erinnerung steht weiter.
    const terminToast = reminders(h).find((t) => t.reminder === 'termin') as ReminderToast;
    h.workspace.reminderAction(terminToast.id, 'dismiss');
    expect(storedTask(h, id)?.acknowledged).toEqual({ termine: [SECOND], frist: null });
    expect(reminders(h)).toEqual([fristToast]);
    expect(openNotifications(h)).toEqual(['Frist erreicht – Bericht abgeben · Allgemein']);
  });

  it('„Später“ an der eigenen Termin-Karte neben einer Frist-Erinnerung ersetzt nur den Termin', async () => {
    const h = await start();
    const id = await add(h, 'Bericht abgeben', { frist: FIRST, termine: [SECOND] });
    advanceTo(h, at(1, 10, 20));
    advanceTo(h, at(1, 10, 40));
    const terminToast = reminders(h).find((t) => t.reminder === 'termin') as ReminderToast;

    h.workspace.reminderAction(terminToast.id, 'later', 'hour');

    expect(storedTask(h, id)).toMatchObject({
      termine: ['2026-12-01T11:40'],
      frist: FIRST,
      acknowledged: { termine: [], frist: null },
    });
    expect(reminders(h).map((t) => t.reminder)).toEqual(['frist']);
  });

  it('ein weiterer Termin kommt zur Frist-Erinnerung, die schon zu einem früheren Termin gehört', async () => {
    const h = await start();
    const id = await add(h, 'Bericht abgeben', { frist: FIRST, termine: [FIRST, SECOND] });
    advanceTo(h, at(1, 10, 20));
    const [toast] = reminders(h);
    expect(toast.reminder).toBe('frist');

    advanceTo(h, at(1, 10, 40));

    expect(reminders(h)).toEqual([toast]);
    expect(h.notifications.shown.map((n) => [n.title, n.closed])).toEqual([
      ['Frist erreicht', true],
      ['Frist erreicht', false],
    ]);
    h.workspace.reminderAction(toast.id, 'dismiss');
    expect(storedTask(h, id)?.acknowledged).toEqual({ termine: [FIRST, SECOND], frist: FIRST });
  });

  it('verpasste Termine nach einem Neustart als eine Erinnerung pro Aufgabe', async () => {
    const h = await start();
    const id = await add(h, 'Bericht abgeben', { termine: [FIRST, SECOND, '2026-12-01T12:00'] });

    await h.restart({ downtimeMs: at(1, 13, 0) - NOW });

    expect(reminders(h).map((t) => [t.taskId, t.reminder])).toEqual([[id, 'termin']]);
    expect(batches(h)).toEqual([]);
    expect(openNotifications(h)).toEqual(['Aufgabe fällig – Bericht abgeben · Allgemein']);
    h.workspace.reminderAction(reminderFor(h, id).id, 'dismiss');
    expect(storedTask(h, id)?.acknowledged.termine).toEqual([FIRST, SECOND, '2026-12-01T12:00']);
  });

  it('Entfernen eines Termins schliesst seine stehende Erinnerung; Hinzufügen lässt sie stehen', async () => {
    const h = await start();
    const id = await add(h, 'Bericht abgeben', { termine: [FIRST, THIRD] });
    advanceTo(h, at(1, 10, 20));
    const [toast] = reminders(h);

    h.workspace.taskUpdate(id, { termine: [FIRST, SECOND, THIRD] });
    expect(reminders(h)).toEqual([toast]);
    expect(h.notifications.open()).toHaveLength(1);

    h.workspace.taskUpdate(id, { termine: [SECOND, THIRD] });
    expect(reminders(h)).toEqual([]);
    expect(h.notifications.open()).toEqual([]);
    expect(storedTask(h, id)?.acknowledged.termine).toEqual([]);
  });

  it('ein entfernter und wieder gesetzter Termin erinnert erneut', async () => {
    const h = await start();
    const id = await add(h, 'Bericht abgeben', { termine: [FIRST, THIRD] });
    advanceTo(h, at(1, 10, 20));
    h.workspace.reminderAction(reminderFor(h, id).id, 'dismiss');
    expect(storedTask(h, id)?.acknowledged.termine).toEqual([FIRST]);

    ok(await h.mcp().callTool('aufgabe_aendern', { id, termine: [THIRD] }));
    expect(storedTask(h, id)?.acknowledged.termine).toEqual([]);
    expect(reminders(h)).toEqual([]);
    ok(await h.mcp().callTool('aufgabe_aendern', { id, termine: [FIRST, THIRD] }));

    expect(reminders(h).map((t) => t.taskId)).toEqual([id]);
  });

  it('„Später“ verschiebt nur den Termin, zu dem die Erinnerung gehört', async () => {
    const h = await start();
    const id = await add(h, 'Bericht abgeben', { termine: [FIRST, THIRD] });
    advanceTo(h, at(1, 10, 20));

    h.workspace.reminderAction(reminderFor(h, id).id, 'later', 'hour');

    expect(storedTask(h, id)).toMatchObject({ termine: ['2026-12-01T11:20', THIRD], acknowledged: { termine: [] } });
    advanceTo(h, at(1, 11, 20));
    expect(reminders(h).map((t) => t.taskId)).toEqual([id]);
  });

  it('„Später“ an einer Frist-Erinnerung fügt einen Termin hinzu', async () => {
    const h = await start({ now: at(1, 10, 15) });
    const id = await add(h, 'Bericht abgeben', { termine: [THIRD], frist: '2026-12-01T10:00' });
    expect(reminders(h).map((t) => t.reminder)).toEqual(['frist']);

    h.workspace.reminderAction(reminderFor(h, id).id, 'later', 'tomorrow');

    expect(storedTask(h, id)).toMatchObject({
      termine: ['2026-12-02T09:00', THIRD],
      acknowledged: { termine: [], frist: '2026-12-01T10:00' },
    });
  });

  it('„Erledigt“ schliesst die Aufgabe samt aller Termine', async () => {
    const h = await start();
    const id = await add(h, 'Bericht abgeben', { termine: [FIRST, SECOND, THIRD] });
    advanceTo(h, at(1, 10, 20));

    h.workspace.reminderAction(reminderFor(h, id).id, 'done');

    expect(storedTask(h, id)?.doneAt).toBe(at(1, 10, 20));
    advanceTo(h, at(3, 10, 0));
    expect(reminders(h)).toEqual([]);
    expect(h.notifications.shown).toHaveLength(1);
  });
});
