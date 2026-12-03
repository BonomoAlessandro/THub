import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { TasksButton } from '../../src/renderer/tasks/TasksButton';
import { TaskRow, TasksTimeline } from '../../src/renderer/tasks/TasksTimeline';
import {
  fristTooltip,
  listColorVar,
  tasksButtonTooltip,
  tasksDue,
  terminTooltip,
} from '../../src/renderer/tasks/tasksOverview';
import { LIST_COLORS, type Task, type TaskList } from '../../src/shared/tasks';
import { timeline, type Timeline, type TimelineEntry } from '../../src/shared/timeline';

// Übersicht im Aufgaben-Tab und Zahl am Knopf „Aufgaben“ (Ticket 45): der Tooltip des Knopfs als reiner Text, Knopf,
// Zeilen und Zeitleiste als Markup wie Gruppen-Tab und Verbrauchsbalken. Die Zeitleiste kommt aus der gemeinsamen
// Funktion (Ticket 42); die Zeiten stehen in der Zeit des Rechners, auf dem die Tests laufen. Die Woche geht von Montag
// 30.11. bis Sonntag 06.12.2026.

/** Lokaler Zeitpunkt im Dezember 2026. */
const at = (day: number, hours = 0, minutes = 0) => new Date(2026, 11, day, hours, minutes).getTime();

/** Dienstag, 1. Dezember 2026, 10:15 Uhr. */
const NOW = at(1, 10, 15);

const LISTS: TaskList[] = [
  { id: 'l1', name: 'Allgemein', folder: 'D:\\THub\\aufgaben', color: 'slate', createdAt: 1 },
  { id: 'l2', name: 'Post', color: 'amber', createdAt: 2 },
  { id: 'l3', name: 'THub', folder: 'C:\\dev\\thub', color: 'blue', createdAt: 3 },
];

let created = 0;

/** Werte im Test; `termin` ist kurz für einen einzigen Termin, `acked` für quittierte Termine (Ticket 51). */
type Values = Partial<Pick<Task, 'listId' | 'termine' | 'frist' | 'doneAt'>> & { termin?: string; acked?: string[] };

function task(id: string, title: string, values: Values = {}): Task {
  return {
    id,
    listId: values.listId ?? 'l1',
    title,
    note: '',
    termine: values.termine ?? (values.termin ? [values.termin] : []),
    frist: values.frist ?? null,
    createdAt: ++created,
    doneAt: values.doneAt ?? null,
    acknowledged: { termine: values.acked ?? [], frist: null },
  };
}

function entryOf(tl: Timeline, id: string): TimelineEntry {
  const found = tl.groups.flatMap((g) => g.entries).find((e) => e.task.id === id);
  if (!found) throw new Error(`${id} steht in keiner Gruppe`);
  return found;
}

/** Text ohne Tags, wie man ihn liest. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Die Pfade von Glocke und Fähnchen (`BellIcon`, `FlagIcon`). */
const ICON_PATHS = { bell: 'M6 8a6 6 0 0 1 12 0', flag: 'M4 22V4' } as const;

/** Ein Feld für Termin oder Frist: Tooltip, Symbol und Text, wie man ihn liest. */
function dateCell(html: string, cls: 'task-termin' | 'task-frist') {
  const start = html.indexOf(`<span class="${cls}"`);
  const next = html.indexOf(cls === 'task-termin' ? '<span class="task-frist"' : '</li>', start);
  const cell = html.slice(start, next);
  const icon = (Object.keys(ICON_PATHS) as (keyof typeof ICON_PATHS)[]).find((k) => cell.includes(ICON_PATHS[k]));
  return { title: cell.match(/^<span[^>]* title="([^"]*)"/)?.[1], icon, text: text(cell) };
}

function buttonHtml(overdue: number, today: number, active = false): string {
  return renderToStaticMarkup(
    createElement(TasksButton, { active, due: { overdue, today }, onClick: vi.fn(), onHover: vi.fn() }),
  );
}

function rowHtml(entry: TimelineEntry): string {
  return renderToStaticMarkup(
    createElement(TaskRow, { entry, list: LISTS.find((l) => l.id === entry.task.listId), now: NOW, onSetDone: vi.fn() }),
  );
}

function timelineHtml(tasks: Task[]): string {
  return renderToStaticMarkup(
    createElement(TasksTimeline, { timeline: timeline(tasks, '09:00', NOW), lists: LISTS, now: NOW, onSetDone: vi.fn() }),
  );
}

describe('Zahl am Knopf „Aufgaben“', () => {
  it('überfällig und heute zählen getrennt; Erledigtes und Späteres nicht', () => {
    const tl = timeline(
      [
        task('t1', 'Zertifikat erneuern', { frist: '2026-11-30' }),
        task('t2', 'Formular ausfüllen', { termin: '2026-12-01T14:00' }),
        task('t3', 'Review lesen', { termin: '2026-11-30' }),
        task('t4', 'Installer testen', { termin: '2026-12-02T09:00' }),
        task('t5', 'Doku aufräumen'),
        task('t6', 'Längst erledigt', { frist: '2026-11-20', doneAt: at(1, 8) }),
      ],
      '09:00',
      NOW,
    );

    expect(tasksDue(tl)).toEqual({ overdue: 1, today: 2 });
  });

  describe('Tooltip', () => {
    it.each([
      ['überfällig', 1, 0, 'Aufgaben (Ctrl+Shift+A) – 1 überfällig'],
      ['heute', 0, 2, 'Aufgaben (Ctrl+Shift+A) – 2 heute'],
      ['beides', 1, 2, 'Aufgaben (Ctrl+Shift+A) – 1 überfällig, 2 heute'],
      ['keines', 0, 0, 'Aufgaben (Ctrl+Shift+A)'],
    ])('%s', (_label, overdue, today, expected) => {
      expect(tasksButtonTooltip({ overdue, today })).toBe(expected);
    });
  });

  it('der Knopf zeigt die Zahl, neutral ohne Überfälliges', () => {
    const html = buttonHtml(0, 3);

    expect(html).toMatch(/^<button[^>]* aria-label="Aufgaben"/);
    expect(html).toContain('<circle');
    expect(html).toMatch(/<span class="tasks-count">3<\/span>/);
    expect(html).not.toContain('data-overdue');
  });

  it('rot, sobald eine Aufgabe überfällig ist; gezählt werden Überfällig und Heute', () => {
    const html = buttonHtml(1, 2);

    expect(html).toMatch(/<span class="tasks-count" data-overdue="true">3<\/span>/);
  });

  it('ohne Zahl, wenn nichts ansteht', () => {
    const html = buttonHtml(0, 0);

    expect(html).not.toContain('tasks-count');
    expect(html).not.toMatch(/>\d+</);
    expect(html).toContain('class="icon-btn tasks-btn"');
  });

  it('mit Zahl bleibt der Knopf hervorgehoben, solange der Aufgaben-Tab angezeigt wird', () => {
    const html = buttonHtml(1, 0, true);

    expect(html).toContain('class="icon-btn tasks-btn on counted"');
    expect(html).toContain('aria-current="page"');
  });
});

describe('Tooltips von Termin und Frist', () => {
  it('Termin: „Erinnerung“ mit allen Terminen, heute ohne Datum, in einem anderen Jahr mit Jahr', () => {
    expect(terminTooltip([], NOW)).toBeUndefined();
    expect(terminTooltip(['2026-12-04'], NOW)).toBe('Erinnerung am Fr 04.12.');
    expect(terminTooltip(['2026-12-01'], NOW)).toBe('Erinnerung heute');
    expect(terminTooltip(['2026-12-01T14:00'], NOW)).toBe('Erinnerung heute um 14:00');
    expect(terminTooltip(['2027-01-05'], NOW)).toBe('Erinnerung am Di 05.01.2027');
  });

  it('mehrere Termine: „Erinnerungen“, der Tag mehrerer am selben Tag nur einmal', () => {
    expect(terminTooltip(['2026-12-07', '2026-12-09T09:00'], NOW)).toBe(
      'Erinnerungen am Mo 07.12. und am Mi 09.12. um 09:00',
    );
    expect(terminTooltip(['2026-12-01', '2026-12-01T14:00'], NOW)).toBe('Erinnerungen heute und um 14:00');
    expect(terminTooltip(['2026-12-07', '2026-12-07T14:00'], NOW)).toBe('Erinnerungen am Mo 07.12. und um 14:00');
    expect(terminTooltip(['2026-12-07T08:00', '2026-12-07T12:00', '2026-12-07T14:00', '2026-12-08'], NOW)).toBe(
      'Erinnerungen am Mo 07.12. um 08:00, um 12:00, um 14:00 und am Di 08.12.',
    );
    // Ungültige Werte zählen nicht.
    expect(terminTooltip(['kaputt', '2026-12-04'], NOW)).toBe('Erinnerung am Fr 04.12.');
  });

  it('Frist: „erledigt sein bis“, überfällig „vorbei: sollte bis … erledigt sein“', () => {
    expect(fristTooltip(null, false, NOW)).toBeUndefined();
    expect(fristTooltip('2026-12-11', false, NOW)).toBe('Frist: erledigt sein bis Fr 11.12.');
    expect(fristTooltip('2026-12-11T17:00', false, NOW)).toBe('Frist: erledigt sein bis Fr 11.12. um 17:00');
    expect(fristTooltip('2026-12-01', false, NOW)).toBe('Frist: erledigt sein bis heute');
    expect(fristTooltip('2026-11-30', true, NOW)).toBe('Frist vorbei: sollte bis Mo 30.11. erledigt sein');
    expect(fristTooltip('2026-12-01T09:00', true, NOW)).toBe('Frist vorbei: sollte bis heute um 09:00 erledigt sein');
  });
});

describe('Zeile der Zeitleiste', () => {
  it('Kreis zum Abhaken, Titel, Liste als farbiger Punkt mit Name, Termin mit Glocke und Frist mit Fähnchen', () => {
    const tl = timeline([task('t4', 'Installer testen', { listId: 'l3', termin: '2026-12-02T09:00', frist: '2026-12-04' })], '09:00', NOW);
    const html = rowHtml(entryOf(tl, 't4'));

    expect(html).toMatch(/^<li class="task-row" data-task-id="t4">/);
    expect(html).toMatch(/<button[^>]* class="task-check" role="checkbox" aria-checked="false" aria-label="Abhaken: Installer testen"/);
    expect(html).toContain('<span class="task-title">Installer testen</span>');
    expect(html).toContain(
      '<span class="task-list"><span class="task-dot" style="background:var(--list-blue)"></span><span class="task-list-name">THub</span></span>',
    );
    expect(dateCell(html, 'task-termin')).toEqual({
      title: 'Erinnerung am Mi 02.12. um 09:00',
      icon: 'bell',
      text: 'Mi 02.12. 09:00',
    });
    expect(dateCell(html, 'task-frist')).toEqual({
      title: 'Frist: erledigt sein bis Fr 04.12.',
      icon: 'flag',
      text: 'bis Fr 04.12.',
    });
    expect(text(html)).toBe('Installer testen THub Mi 02.12. 09:00 bis Fr 04.12.');
  });

  it('eine überfällige Frist ist rot markiert, ihr Tooltip sagt „vorbei“', () => {
    const tl = timeline([task('t1', 'Zertifikat erneuern', { listId: 'l2', frist: '2026-11-30' })], '09:00', NOW);
    const html = rowHtml(entryOf(tl, 't1'));

    expect(html).toContain(
      '<span class="task-frist" data-due="overdue" title="Frist vorbei: sollte bis Mo 30.11. erledigt sein">',
    );
    expect(dateCell(html, 'task-frist').text).toBe('bis Mo 30.11.');
    expect(html).toContain('style="background:var(--list-amber)"');
  });

  it('eine Frist heute ist orange markiert', () => {
    const tl = timeline([task('t2', 'Formular ausfüllen', { listId: 'l2', frist: '2026-12-01T14:00' })], '09:00', NOW);
    const html = rowHtml(entryOf(tl, 't2'));

    expect(html).toContain('<span class="task-frist" data-due="today" title="Frist: erledigt sein bis heute um 14:00">');
    expect(dateCell(html, 'task-frist').text).toBe('bis 14:00');
  });

  it('ohne Termin und Frist bleiben deren Felder leer, ohne Symbol und Tooltip', () => {
    const tl = timeline([task('t5', 'Doku aufräumen')], '09:00', NOW);
    const html = rowHtml(entryOf(tl, 't5'));

    expect(html).toContain('<span class="task-termin"></span><span class="task-frist"></span>');
    expect(text(html)).toBe('Doku aufräumen Allgemein');
  });

  it('ein vergangener Termin zeigt unter „Heute“ sein altes Datum', () => {
    const tl = timeline([task('t3', 'Review lesen', { listId: 'l3', termin: '2026-11-30' })], '09:00', NOW);
    const html = rowHtml(entryOf(tl, 't3'));

    expect(dateCell(html, 'task-termin')).toEqual({ title: 'Erinnerung am Mo 30.11.', icon: 'bell', text: 'Mo 30.11.' });
  });

  it('mehrere Termine (Ticket 51): der massgebliche, dahinter gedämpft „+N“; der Tooltip nennt alle', () => {
    const termine = ['2026-12-07', '2026-12-09T09:00', '2026-12-10'];
    const tl = timeline([task('t6', 'Bericht abgeben', { listId: 'l3', termine, frist: '2026-12-11' })], '09:00', NOW);
    const html = rowHtml(entryOf(tl, 't6'));

    expect(html).toContain('<span>Mo 07.12.<span class="task-more"> +2</span></span>');
    expect(dateCell(html, 'task-termin').title).toBe('Erinnerungen am Mo 07.12., am Mi 09.12. um 09:00 und am Do 10.12.');
    expect(text(html)).toBe('Bericht abgeben THub Mo 07.12. +2 bis Fr 11.12.');
  });

  it('ein quittierter Termin zählt nicht in „+N“, steht aber im Tooltip', () => {
    const termine = ['2026-11-30', '2026-12-03'];
    const tl = timeline([task('t6', 'Bericht abgeben', { termine, acked: ['2026-11-30'] })], '09:00', NOW);

    expect(dateCell(rowHtml(entryOf(tl, 't6')), 'task-termin')).toEqual({
      title: 'Erinnerungen am Mo 30.11. und am Do 03.12.',
      icon: 'bell',
      text: 'Do 03.12.',
    });
  });

  it('der massgebliche Termin heute ohne Uhrzeit: „heute“ neben der Glocke, mit „+N“', () => {
    const tl = timeline([task('t6', 'Bericht abgeben', { termine: ['2026-12-01', '2026-12-03'] })], '09:00', NOW);

    expect(dateCell(rowHtml(entryOf(tl, 't6')), 'task-termin')).toEqual({
      title: 'Erinnerungen heute und am Do 03.12.',
      icon: 'bell',
      text: 'heute +1',
    });
  });

  it('„+N“ und die neuen Zeilen der Termine rücken wie Kreis und Punkt nicht aus der Zeile (CSS)', () => {
    const css = readFileSync(new URL('../../src/renderer/styles/app.css', import.meta.url), 'utf8');
    const more = css.match(/\n\.task-more\s*\{([^}]*)\}/)?.[1] ?? '';

    // „+N“ steht als Text auf der Grundlinie des Termins, ohne eigenen Versatz.
    expect(more).toMatch(/color:\s*var\(--text-faint\)/);
    expect(more).not.toMatch(/translate|vertical-align/);
  });
});

describe('Zeitleiste', () => {
  it('die Gruppen in ihrer Reihenfolge, ohne leere Gruppen, „Überfällig“ zuoberst', () => {
    const html = timelineHtml([
      task('t4', 'Installer testen', { listId: 'l3', termin: '2026-12-02T09:00', frist: '2026-12-04' }),
      task('t5', 'Doku aufräumen'),
      task('t2', 'Formular ausfüllen', { listId: 'l2', termin: '2026-12-01T14:00' }),
      task('t1', 'Zertifikat erneuern', { frist: '2026-11-30' }),
      task('t3', 'Review lesen', { listId: 'l3', termin: '2026-11-30' }),
    ]);

    const groups = [...html.matchAll(/<section class="task-group" data-group="(\w+)"[^>]*><h3[^>]*>([^<]+)<\/h3>/g)].map(
      (m) => [m[1], m[2]],
    );
    expect(groups).toEqual([
      ['overdue', 'Überfällig'],
      ['today', 'Heute'],
      ['tomorrow', 'Morgen'],
      ['noDate', 'Ohne Termin'],
    ]);
    // Die Zeilen in der Reihenfolge der Zeitleiste: in „Heute“ zuerst der liegengebliebene Termin von gestern.
    expect([...html.matchAll(/data-task-id="(t\d)"/g)].map((m) => m[1])).toEqual(['t1', 't3', 't2', 't4', 't5']);
    expect(html).not.toContain('Diese Woche');
    expect(html).not.toContain('Später');
    expect(html).not.toContain('tasks-empty');
  });

  it('erledigte Aufgaben stehen nicht in der Zeitleiste', () => {
    const html = timelineHtml([
      task('t1', 'Offen', { termin: '2026-12-01' }),
      task('t2', 'Abgehakt', { termin: '2026-12-01', doneAt: at(1, 10) }),
    ]);

    expect(html).toContain('Offen');
    expect(html).not.toContain('Abgehakt');
  });
});

describe('leere Übersicht', () => {
  it('ohne Aufgaben ein Hinweis, wie man sie erfasst', () => {
    const html = timelineHtml([]);

    expect(html).toContain('class="tasks-empty"');
    expect(text(html)).toBe('Noch keine Aufgaben. Erfasse sie rechts mit Claude, etwa: „Bis Freitag muss ich noch …“');
    expect(html).not.toContain('task-group');
  });

  it('sind alle erledigt, sagt der Hinweis das', () => {
    const html = timelineHtml([task('t1', 'Abgehakt', { doneAt: at(1, 10) })]);

    expect(text(html)).toBe('Keine offenen Aufgaben. Erfasse neue rechts mit Claude, etwa: „Bis Freitag muss ich noch …“');
    expect(html).not.toContain('Abgehakt');
  });
});

describe('Listenfarben', () => {
  it('jede der acht Farben hat eine eigene Design-Variable, hell und dunkel', () => {
    const css = readFileSync(new URL('../../src/renderer/styles/tokens.css', import.meta.url), 'utf8');
    const [, dark, light] = css.split(/:root\[data-theme='(?:dark|light)'\]/);

    for (const block of [dark, light]) {
      const values = LIST_COLORS.map((color) => new RegExp(`--list-${color}: (#[0-9a-f]{6});`).exec(block)?.[1]);
      expect(values.every(Boolean)).toBe(true);
      expect(new Set(values).size).toBe(LIST_COLORS.length);
    }
    expect(listColorVar('teal')).toBe('var(--list-teal)');
  });
});
