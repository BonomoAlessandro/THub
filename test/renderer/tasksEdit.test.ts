import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { MenuEntry } from '../../src/renderer/popup/Menu';
import type { Task, TaskList } from '../../src/shared/tasks';
import { timeline, type TimelineEntry } from '../../src/shared/timeline';
import type { THubApi, ToastSnapshot, WorkspaceCommand } from '../../src/shared/types';
import { fakeComputer } from '../support/fakeComputer';

// Bearbeiten von Hand und Listen verwalten (Ticket 46): Gruppen nach Liste, Filter und Erledigte als reine Funktionen,
// die Texte der Rückfrage und des Hinweises „gelöscht“, dazu als Markup die aufgeklappte Aufgabe, die erledigte Zeile
// und der Kopf einer Liste mit Menü. Ohne Fenster: `window.thub` ist nachgemacht und zeichnet die Befehle auf. Die
// Zeiten stehen in der Zeit des Rechners, auf dem die Tests laufen; die Woche geht von Montag 30.11. bis Sonntag 06.12.

const sent: WorkspaceCommand[] = [];
vi.stubGlobal('window', { thub: { send: (command) => void sent.push(command) } satisfies Partial<THubApi> });
/** Der Rechner, von dem der Hinweis „gelöscht“ stammt (Ticket 60). */
const computer = fakeComputer('own', { onSend: (command) => void sent.push(command) });

// Erst jetzt laden; `window.thub` ist ab hier nachgemacht.
const { activeFilter, listView, sortedLists, timeView } = await import('../../src/renderer/tasks/overviewGroups');
const { doneDayText, filterLabel, LIST_COLOR_NAMES, listDeleteQuestion, listRenameMessage } = await import(
  '../../src/renderer/tasks/tasksOverview'
);
const { DoneTaskRow, TaskRow, TasksTimeline } = await import('../../src/renderer/tasks/TasksTimeline');
const { ListHead, listMenuEntries, TasksByList } = await import('../../src/renderer/tasks/TasksByList');
const { TasksToolbar } = await import('../../src/renderer/tasks/TasksToolbar');
const { taskDeletedText } = await import('../../src/renderer/toasts/taskDeletedText');
const { TaskDeletedToastCard } = await import('../../src/renderer/toasts/Toasts');

/** Lokaler Zeitpunkt im Dezember 2026 (oder November). */
const at = (day: number, hours = 0, minutes = 0, month = 12) => new Date(2026, month - 1, day, hours, minutes).getTime();

/** Dienstag, 1. Dezember 2026, 10:15 Uhr. */
const NOW = at(1, 10, 15);

const LISTS: TaskList[] = [
  { id: 'l1', name: 'THub', folder: 'C:\\dev\\thub', color: 'blue', createdAt: 1 },
  { id: 'l2', name: 'post', color: 'amber', createdAt: 2 },
  { id: 'l3', name: 'Allgemein', folder: 'D:\\THub\\aufgaben', color: 'slate', createdAt: 3 },
  { id: 'l4', name: 'Admin', color: 'red', createdAt: 4 },
];
const GENERAL = 'l3';

let created = 0;

function task(id: string, title: string, values: Partial<Omit<Task, 'id' | 'title'>> = {}): Task {
  return {
    id,
    listId: 'l3',
    title,
    note: '',
    termine: [],
    frist: null,
    createdAt: ++created,
    doneAt: null,
    acknowledged: { termine: [], frist: null },
    ...values,
  };
}

const TASKS: Task[] = [
  task('t1', 'Zertifikat erneuern', { listId: 'l2', frist: '2026-11-30' }),
  task('t2', 'Installer testen', { listId: 'l1', termine: ['2026-12-02T09:00'], frist: '2026-12-04' }),
  task('t3', 'Doku lesen'),
  task('t4', 'Formular ausfüllen', { listId: 'l2', termine: ['2026-12-01T14:00'] }),
  task('t5', 'Marken kaufen', { listId: 'l2', doneAt: at(30, 18, 0, 11) }),
  task('t6', 'Review', { listId: 'l1', doneAt: at(1, 8) }),
  task('t7', 'Altes', { listId: 'l3', doneAt: at(20, 9, 0, 11) }),
];

const TL = timeline(TASKS, '09:00', NOW);

/** Text ohne Tags, wie man ihn liest. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function entryOf(id: string): TimelineEntry {
  const found = TL.groups.flatMap((g) => g.entries).find((e) => e.task.id === id);
  if (!found) throw new Error(`${id} steht in keiner Gruppe`);
  return found;
}

function menuLabels(entries: MenuEntry[]): string[] {
  return entries.map((e) => (e.kind === 'item' ? e.label : e.kind === 'separator' ? '—' : `[${e.label}]`));
}

const edit = { lists: sortedLists(LISTS, GENERAL), onUpdate: vi.fn(), onDelete: vi.fn() };

describe('Reihenfolge der Listen', () => {
  it('„Allgemein“ zuerst, dann alphabetisch ohne Gross und Klein', () => {
    expect(sortedLists(LISTS, GENERAL).map((l) => l.name)).toEqual(['Allgemein', 'Admin', 'post', 'THub']);
  });

  it('„Allgemein“ ist die Liste mit dem Aufgaben-Ordner, auch umbenannt; ohne sie nur alphabetisch', () => {
    const renamed = LISTS.map((l) => (l.id === GENERAL ? { ...l, name: 'Zuletzt' } : l));
    expect(sortedLists(renamed, GENERAL).map((l) => l.name)).toEqual(['Zuletzt', 'Admin', 'post', 'THub']);
    expect(sortedLists(LISTS, null).map((l) => l.name)).toEqual(['Admin', 'Allgemein', 'post', 'THub']);
  });
});

describe('Nach Liste', () => {
  it('jede Liste ist eine Gruppe, „Allgemein“ zuerst; darin die offenen in der Reihenfolge der Zeitleiste', () => {
    const groups = listView(TL, LISTS, GENERAL, null, false);

    expect(groups.map((g) => [g.list.name, g.entries.map((e) => e.task.id), g.done.map((t) => t.id)])).toEqual([
      ['Allgemein', ['t3'], []],
      ['Admin', [], []],
      ['post', ['t1', 't4'], []],
      ['THub', ['t2'], []],
    ]);
  });

  it('auch Listen ohne offene Aufgaben stehen da', () => {
    const groups = listView(timeline([], '09:00', NOW), LISTS, GENERAL, null, false);

    expect(groups.map((g) => g.list.name)).toEqual(['Allgemein', 'Admin', 'post', 'THub']);
    expect(groups.every((g) => g.entries.length === 0)).toBe(true);
  });

  it('mit Erledigten: am Ende jeder Liste, die neuesten zuerst', () => {
    const extra = [...TASKS, task('t8', 'Paket', { listId: 'l2', doneAt: at(1, 9) })];
    const groups = listView(timeline(extra, '09:00', NOW), LISTS, GENERAL, null, true);

    expect(groups.map((g) => [g.list.name, g.done.map((t) => t.id)])).toEqual([
      ['Allgemein', ['t7']],
      ['Admin', []],
      ['post', ['t8', 't5']],
      ['THub', ['t6']],
    ]);
  });

  it('mit Filter nur diese Liste', () => {
    const groups = listView(TL, LISTS, GENERAL, 'l2', true);

    expect(groups.map((g) => [g.list.name, g.entries.map((e) => e.task.id), g.done.map((t) => t.id)])).toEqual([
      ['post', ['t1', 't4'], ['t5']],
    ]);
  });
});

describe('Nach Zeit', () => {
  it('ohne Filter die Zeitleiste, wie sie ist; ohne Erledigte', () => {
    const view = timeView(TL, null, false);

    expect(view.groups).toEqual(TL.groups);
    expect(view.done).toEqual([]);
  });

  it('mit Filter nur die Aufgaben dieser Liste, leere Gruppen fallen weg', () => {
    const view = timeView(TL, 'l2', false);

    expect(view.groups.map((g) => [g.id, g.entries.map((e) => e.task.id)])).toEqual([
      ['overdue', ['t1']],
      ['today', ['t4']],
    ]);
  });

  it('Erledigte eingeblendet: alle erledigten, die neuesten zuerst; mit Filter nur die der Liste', () => {
    expect(timeView(TL, null, true).done.map((t) => t.id)).toEqual(['t6', 't5', 't7']);
    expect(timeView(TL, 'l1', true).done.map((t) => t.id)).toEqual(['t6']);
  });
});

describe('Filter', () => {
  it('eine Liste, die es nicht gibt, gilt als „alle“', () => {
    expect(activeFilter('l2', LISTS)).toBe('l2');
    expect(activeFilter('l9', LISTS)).toBeNull();
    expect(activeFilter(null, LISTS)).toBeNull();
  });

  it('Beschriftung „Liste: alle ▾“ bzw. mit dem Namen der Liste', () => {
    expect(filterLabel(null, LISTS)).toBe('Liste: alle');
    expect(filterLabel('l2', LISTS)).toBe('Liste: post');
    expect(filterLabel('l9', LISTS)).toBe('Liste: alle');
  });
});

describe('Texte', () => {
  it.each([
    ['Post', 4, 'Liste „Post“ mit 4 Aufgaben löschen?'],
    ['Post', 1, 'Liste „Post“ mit 1 Aufgabe löschen?'],
    ['Post', 0, null],
  ])('Rückfrage zum Löschen der Liste %s mit %i Aufgaben', (name, count, expected) => {
    expect(listDeleteQuestion(name, count)).toBe(expected);
  });

  it('Umbenennen: ein Name einer anderen Liste ist nicht erlaubt, das Feld sagt es; Ähnliches und die eigene Schreibweise gehen', () => {
    expect(listRenameMessage(LISTS, 'l1', 'POST')).toBe('Eine Liste „post“ gibt es schon.');
    expect(listRenameMessage(LISTS, 'l1', ' admin ')).toBe('Eine Liste „Admin“ gibt es schon.');
    expect(listRenameMessage(LISTS, 'l1', '')).toBe('Der Name darf nicht leer sein.');
    expect(listRenameMessage(LISTS, 'l1', 'Posts')).toBeNull();
    expect(listRenameMessage(LISTS, 'l2', 'Post')).toBeNull();
  });

  it.each([
    ['heute', at(1, 8), 'erledigt heute'],
    ['gestern', at(30, 18, 0, 11), 'erledigt Mo 30.11.'],
    ['im Vorjahr', new Date(2025, 11, 31, 12).getTime(), 'erledigt Mi 31.12.2025'],
  ])('Tag der Erledigung: %s', (_label, doneAt, expected) => {
    expect(doneDayText(doneAt, NOW)).toBe(expected);
  });

  it('die acht Farben haben deutsche Namen', () => {
    expect(Object.values(LIST_COLOR_NAMES)).toEqual(['Blau', 'Grün', 'Gelb', 'Rot', 'Violett', 'Türkis', 'Pink', 'Grau']);
  });
});

describe('Hinweis „gelöscht“', () => {
  const toast: Extract<ToastSnapshot, { kind: 'taskDeleted' }> = {
    id: 'toast-3',
    kind: 'taskDeleted',
    taskId: 't2',
    title: 'Installer testen',
    countdown: { totalMs: 8000, remainingMs: 4000, running: true },
  };

  it('Text', () => {
    expect(taskDeletedText('Installer testen')).toEqual({ title: '„Installer testen“ gelöscht', action: 'Rückgängig' });
  });

  it('Karte mit „Rückgängig“, × und dem Countdown als Linie', () => {
    const html = renderToStaticMarkup(createElement(TaskDeletedToastCard, { computer, toast, leaving: false, onLeft: vi.fn() }));

    expect(html).toMatch(/^<div class="toast deleted" role="status" data-toast-kind="taskDeleted"/);
    expect(text(html)).toBe('„Installer testen“ gelöscht Rückgängig');
    expect(html).toMatch(/<button type="button" class="t-action"[^>]*>Rückgängig<\/button>/);
    expect(html).toContain('aria-label="Hinweis schliessen"');
    // Die Linie schrumpft von der Hälfte in den übrigen 4 Sekunden auf null.
    expect(html).toContain('<div class="t-progress" style="--p:0.5;--d:4000ms;animation-play-state:running"></div>');
  });

  it('angehalten steht die Linie still', () => {
    const held = { ...toast, countdown: { totalMs: 8000, remainingMs: 8000, running: false } };
    const html = renderToStaticMarkup(createElement(TaskDeletedToastCard, { computer, toast: held, leaving: false, onLeft: vi.fn() }));

    expect(html).toContain('style="--p:1;--d:8000ms;animation-play-state:paused"');
  });
});

describe('aufgeklappte Aufgabe', () => {
  const t2 = { ...entryOf('t2'), task: { ...entryOf('t2').task, note: 'Zuerst x64\nDann ARM', createdAt: at(1, 8, 5) } };

  function expandedHtml(entry: TimelineEntry): string {
    return renderToStaticMarkup(
      createElement(TaskRow, {
        entry,
        list: LISTS.find((l) => l.id === entry.task.listId),
        now: NOW,
        onSetDone: vi.fn(),
        expanded: true,
        onToggle: vi.fn(),
        edit,
      }),
    );
  }

  it('zeigt alle Angaben zum Bearbeiten: Titel, Notiz, Termin, Frist, Liste, Erfasst am und das Symbol zum Löschen', () => {
    const html = expandedHtml(t2);

    expect(html).toMatch(/^<li class="task-row expanded" data-task-id="t2">/);
    expect(html).toMatch(/<button type="button" class="task-title" aria-expanded="true" aria-controls="task-details-t2"/);
    expect(html).toContain('<div class="task-details" id="task-details-t2">');
    expect(html).toMatch(/<input[^>]* class="task-input" aria-label="Titel"[^>]* value="Installer testen"/);
    expect(html).toMatch(/<textarea[^>]* class="task-input task-note" aria-label="Notiz"[^>]*>Zuerst x64\nDann ARM<\/textarea>/);
    // Termin mit Uhrzeit, Frist ohne; je mit „Entfernen“.
    expect(html).toMatch(/<input type="date"[^>]* aria-label="Termin, Datum"[^>]* value="2026-12-02"/);
    expect(html).toMatch(/<input type="time"[^>]* aria-label="Termin, Uhrzeit"[^>]* value="09:00"/);
    expect(html).toMatch(/<input type="date"[^>]* aria-label="Frist, Datum"[^>]* value="2026-12-04"/);
    expect(html).toMatch(/<input type="time"[^>]* aria-label="Frist, Uhrzeit"[^>]* value=""/);
    expect(html.match(/>Entfernen<\/button>/g)).toHaveLength(2);
    // Liste als Auswahl der bestehenden Listen, in der Reihenfolge der Übersicht.
    expect(html).toMatch(/<select[^>]* aria-label="Liste"/);
    expect([...html.matchAll(/<option value="(l\d)"( selected="")?>([^<]+)<\/option>/g)].map((m) => [m[1], m[3], !!m[2]])).toEqual([
      ['l3', 'Allgemein', false],
      ['l4', 'Admin', false],
      ['l2', 'post', false],
      ['l1', 'THub', true],
    ]);
    expect(text(html)).toContain('Erfasst am Di 01.12.2026 08:05');
    expect(html).not.toContain('Erledigt am');
    expect(html).toMatch(/<button type="button" class="icon-btn task-delete" aria-label="Aufgabe löschen" title="Aufgabe löschen"/);
  });

  it('ohne Termin: Datum leer, Uhrzeit gesperrt, kein „Entfernen“', () => {
    const html = expandedHtml(entryOf('t3'));

    expect(html).toMatch(/<input type="date"[^>]* aria-label="Termin, Datum"[^>]* value=""/);
    expect(html).toMatch(/<input type="time"[^>]* aria-label="Termin, Uhrzeit"[^>]* disabled=""/);
    expect(html.match(/>Entfernen<\/button>/g)).toBeNull();
    // Die leere Zeile steht schon da; „+ Termin“ gibt es erst mit einem Termin (Ticket 51).
    expect(html).toContain('<span class="task-field-label">Termin</span>');
    expect(html).not.toContain('task-add');
  });

  /** Die aufgeklappte Aufgabe t2 mit diesen Terminen, davon `acked` quittiert. */
  function withTermine(termine: string[], acked: string[] = []): string {
    const task = { ...t2.task, termine, acknowledged: { termine: acked, frist: null } };
    return renderToStaticMarkup(
      createElement(TaskRow, {
        entry: { ...t2, task },
        list: LISTS[0],
        now: NOW,
        onSetDone: vi.fn(),
        expanded: true,
        onToggle: vi.fn(),
        edit: { ...edit, now: NOW, reminderTime: '09:00' },
      }),
    );
  }

  /** Die Zeilen der Termine: Datum, Uhrzeit, gedämpft. */
  function termineRows(html: string): [string, string, string, boolean][] {
    const block = html.match(/<div class="task-termine">(.*?)<\/div><span class="task-field-label">Frist/)?.[1] ?? '';
    return [...block.matchAll(/<div class="task-field task-date( past)?"[^>]*><input type="date"[^>]* aria-label="([^"]+), Datum" value="([^"]*)"\/><input type="time"[^>]* value="([^"]*)"/g)].map(
      (m) => [m[2], m[3], m[4], !!m[1]],
    );
  }

  it('ein Termin (Ticket 51): Beschriftung „Termin“, eine Zeile mit „Entfernen“, darunter „+ Termin“', () => {
    const html = withTermine(['2026-12-02T09:00']);

    expect(html).toContain('<span class="task-field-label">Termin</span>');
    expect(termineRows(html)).toEqual([['Termin', '2026-12-02', '09:00', false]]);
    expect(html).toContain('<button type="button" class="task-remove" aria-label="Termin entfernen">Entfernen</button>');
    expect(html).toContain('<button type="button" class="task-add">+ Termin</button>');
  });

  it('mehrere Termine: Beschriftung „Termine“, eine Zeile pro Termin, je mit „Entfernen“', () => {
    const html = withTermine(['2026-12-07', '2026-12-09T09:00']);

    expect(html).toContain('<span class="task-field-label">Termine</span>');
    expect(termineRows(html)).toEqual([
      ['Termin 1', '2026-12-07', '', false],
      ['Termin 2', '2026-12-09', '09:00', false],
    ]);
    expect(html).toContain('aria-label="Termin 2 entfernen"');
    expect(html).toContain('>+ Termin</button>');
  });

  it('ein quittierter vergangener Termin ist gedämpft, ein quittierter künftiger und ein offener vergangener nicht', () => {
    const html = withTermine(['2026-11-30', '2026-12-01T08:00', '2026-12-01T12:00'], ['2026-11-30', '2026-12-01T12:00']);

    expect(termineRows(html)).toEqual([
      ['Termin 1', '2026-11-30', '', true],
      ['Termin 2', '2026-12-01', '08:00', false],
      ['Termin 3', '2026-12-01', '12:00', false],
    ]);
  });

  it('ab zehn Terminen fehlt „+ Termin“', () => {
    const ten = Array.from({ length: 10 }, (_, i) => `2026-12-${String(i + 10).padStart(2, '0')}`);

    expect(termineRows(withTermine(ten))).toHaveLength(10);
    expect(withTermine(ten)).not.toContain('task-add');
    expect(withTermine(ten.slice(1))).toContain('task-add');
  });

  it('zugeklappt ist der Titel der Knopf zum Aufklappen, ohne Angaben darunter', () => {
    const html = renderToStaticMarkup(
      createElement(TaskRow, { entry: t2, list: LISTS[0], now: NOW, onSetDone: vi.fn(), expanded: false, onToggle: vi.fn(), edit }),
    );

    expect(html).toMatch(/^<li class="task-row" data-task-id="t2">/);
    expect(html).toMatch(/<button type="button" class="task-title" aria-expanded="false" aria-controls="task-details-t2"[^>]*>Installer testen<\/button>/);
    expect(html).not.toContain('class="task-details"');
  });
});

describe('erledigte Zeile', () => {
  const done = TASKS.find((t) => t.id === 't5')!;

  function doneHtml(expanded: boolean): string {
    return renderToStaticMarkup(
      createElement(DoneTaskRow, {
        task: done,
        list: LISTS[1],
        now: NOW,
        onSetDone: vi.fn(),
        expanded,
        onToggle: vi.fn(),
        edit,
      }),
    );
  }

  it('abgehakt, durchgestrichen, mit dem Tag der Erledigung; der Kreis öffnet sie wieder', () => {
    const html = doneHtml(false);

    expect(html).toMatch(/^<li class="task-row done" data-task-id="t5">/);
    expect(html).toMatch(/<button[^>]* class="task-check" role="checkbox" aria-checked="true" aria-label="Wieder öffnen: Marken kaufen"/);
    expect(html).toContain('<span class="task-done-day">erledigt Mo 30.11.</span>');
    expect(text(html)).toBe('Marken kaufen post erledigt Mo 30.11.');
  });

  it('aufgeklappt mit „Erledigt am“', () => {
    expect(text(doneHtml(true))).toContain('Erledigt am Mo 30.11.2026 18:00');
  });
});

describe('Zeitleiste mit Erledigten und Filter', () => {
  it('„Erledigt“ steht als letzte Gruppe, die neuesten zuerst', () => {
    const html = renderToStaticMarkup(
      createElement(TasksTimeline, { timeline: TL, lists: LISTS, onSetDone: vi.fn(), showDone: true, now: NOW }),
    );

    const groups = [...html.matchAll(/data-group="(\w+)"/g)].map((m) => m[1]);
    expect(groups).toEqual(['overdue', 'today', 'tomorrow', 'noDate', 'done']);
    expect(html).toMatch(/<section class="task-group" data-group="done"[^>]*><h3[^>]*>Erledigt<\/h3>/);
    const doneIds = html.slice(html.indexOf('data-group="done"')).match(/data-task-id="(t\d)"/g);
    expect(doneIds).toEqual(['data-task-id="t6"', 'data-task-id="t5"', 'data-task-id="t7"']);
  });

  it('gefiltert auf eine Liste ohne offene Aufgaben: ein Hinweis mit ihrem Namen', () => {
    const html = renderToStaticMarkup(
      createElement(TasksTimeline, { timeline: TL, lists: LISTS, onSetDone: vi.fn(), filter: 'l4', now: NOW }),
    );

    expect(text(html)).toBe('Keine offenen Aufgaben in „Admin“. Erfasse neue rechts mit Claude, etwa: „Für Admin: …“');
  });
});

describe('Kopf einer Liste mit Menü', () => {
  const post = LISTS[1];

  it('Punkt in ihrer Farbe, Name, Zahl der offenen Aufgaben und der Knopf für das Menü', () => {
    const html = renderToStaticMarkup(
      createElement(ListHead, { list: post, openCount: 2, menuOpen: false, onMenu: vi.fn(), renaming: null }),
    );

    expect(html).toMatch(/^<div class="list-head">/);
    expect(html).toContain('<span class="task-dot" style="background:var(--list-amber)"></span>');
    expect(html).toMatch(/<h3 class="list-name"[^>]*>post<\/h3>/);
    expect(html).toContain('<span class="list-count">2</span>');
    expect(html).toMatch(
      /<button type="button" class="icon-btn list-menu-btn" aria-label="Liste „post“ verwalten" title="Liste verwalten" aria-haspopup="menu" aria-expanded="false"/,
    );
  });

  it('beim Umbenennen ein Feld im Kopf; ein vergebener Name steht als Fehler darunter', () => {
    const html = renderToStaticMarkup(
      createElement(ListHead, {
        list: LISTS[0],
        openCount: 1,
        menuOpen: false,
        onMenu: vi.fn(),
        renaming: { name: 'Post', message: 'Eine Liste „post“ gibt es schon.', onChange: vi.fn(), onDone: vi.fn() },
      }),
    );

    expect(html).toMatch(/<input[^>]* class="task-input list-name-input" aria-label="Name der Liste"[^>]* aria-invalid="true"[^>]* value="Post"/);
    expect(html).toMatch(/<span class="list-name-error"[^>]*>Eine Liste „post“ gibt es schon.<\/span>/);
    expect(html).not.toContain('list-menu-btn');
  });

  it('das Menü: Umbenennen, die acht Farben mit der gewählten, Löschen…', () => {
    const run = { rename: vi.fn(), recolor: vi.fn(), remove: vi.fn() };
    const entries = listMenuEntries(post, run);

    expect(menuLabels(entries)).toEqual([
      'Umbenennen',
      '—',
      '[Farbe]',
      'Blau',
      'Grün',
      'Gelb',
      'Rot',
      'Violett',
      'Türkis',
      'Pink',
      'Grau',
      '—',
      'Löschen…',
    ]);
    const colors = entries.filter((e): e is Extract<MenuEntry, { kind: 'item' }> => e.kind === 'item').slice(1, 9);
    expect(colors.map((e) => e.checked)).toEqual([false, false, true, false, false, false, false, false]);
    colors[6].run();
    expect(run.recolor).toHaveBeenCalledWith('pink');
  });
});

describe('Nach Liste als Markup', () => {
  it('die Listen in ihrer Reihenfolge, leere mit Hinweis, Erledigte am Ende jeder Liste', () => {
    const html = renderToStaticMarkup(
      createElement(TasksByList, {
        groups: listView(TL, LISTS, GENERAL, null, true),
        lists: LISTS,
        tasks: TASKS,
        now: NOW,
        onSetDone: vi.fn(),
        expandedTaskId: null,
        onToggle: vi.fn(),
        edit,
        manage: { renameList: vi.fn(), recolorList: vi.fn(), deleteList: vi.fn() },
      }),
    );

    expect([...html.matchAll(/data-list-id="(l\d)"/g)].map((m) => m[1])).toEqual(['l3', 'l4', 'l2', 'l1']);
    const admin = html.slice(html.indexOf('data-list-id="l4"'), html.indexOf('data-list-id="l2"'));
    expect(text(admin)).toContain('Keine offenen Aufgaben');
    const post = html.slice(html.indexOf('data-list-id="l2"'), html.indexOf('data-list-id="l1"'));
    expect([...post.matchAll(/data-task-id="(t\d)"/g)].map((m) => m[1])).toEqual(['t1', 't4', 't5']);
    expect(post).toMatch(/<h4 class="task-done-title">Erledigt<\/h4>/);
    // Die Liste steht im Kopf, nicht noch einmal in jeder Zeile.
    expect(post).not.toContain('task-list-name');
  });
});

describe('Kopfzeile der Übersicht', () => {
  it('Filter „Liste: alle“, Umschalter „Nach Zeit | Nach Liste“ und Schalter „Erledigte“', () => {
    const html = renderToStaticMarkup(
      createElement(TasksToolbar, {
        view: { groupBy: 'list', filter: null, showDone: true, claudeWidth: 0.4, claudeCollapsed: false },
        lists: LISTS,
        generalListId: GENERAL,
        onChange: vi.fn(),
      }),
    );

    expect(html).toMatch(/<button type="button" class="tasks-filter"[^>]* aria-haspopup="menu" aria-expanded="false"[^>]*>.*Liste: alle/);
    expect(html).toMatch(/<div class="seg tasks-groupby" role="group" aria-label="Ansicht">/);
    expect(html).toMatch(/<button type="button" aria-pressed="false">Nach Zeit<\/button>/);
    expect(html).toMatch(/<button type="button" class="on" aria-pressed="true">Nach Liste<\/button>/);
    expect(html).toMatch(/<button type="button" class="tasks-done" role="switch" aria-checked="true"[^>]*><span class="switch sm on"/);
    expect(text(html)).toBe('Liste: alle Nach Zeit Nach Liste Erledigte');
  });
});
