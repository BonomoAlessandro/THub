import { describe, expect, it } from 'vitest';
import type { Task } from '../../src/shared/tasks';
import { leadingTermin, taskDateTexts, timeline, type Timeline, type TimelineGroupId } from '../../src/shared/timeline';

// Gemeinsame Zeitleiste der Aufgaben (Ticket 42): Gruppen, Reihenfolge, Zahl für den Knopf und Texte für Termin und
// Frist, als reine Funktion für Kern und Oberfläche. Die Zeiten stehen in der Zeit des Rechners, auf dem die Tests
// laufen; deshalb entstehen sie aus lokalen Kalenderangaben. Die Woche geht von Montag 30.11. bis Sonntag 06.12.2026.

/** Lokaler Zeitpunkt im Dezember 2026 (oder im angegebenen Monat, 1 bis 12, und Jahr). */
const at = (day: number, hours = 0, minutes = 0, month = 12, year = 2026) =>
  new Date(year, month - 1, day, hours, minutes).getTime();

/** Dienstag, 1. Dezember 2026, 10:15 Uhr. */
const NOW = at(1, 10, 15);

let created = 0;

/** Werte einer Aufgabe im Test; `termin` ist kurz für einen einzigen Termin. */
type Values = Partial<Pick<Task, 'termine' | 'frist' | 'createdAt' | 'doneAt'>> & {
  termin?: string;
  /** Die quittierten Termine. */
  acked?: string[];
};

function task(id: string, values: Values = {}): Task {
  return {
    id,
    listId: 'l1',
    title: `Aufgabe ${id}`,
    note: '',
    termine: values.termine ?? (values.termin ? [values.termin] : []),
    frist: values.frist ?? null,
    createdAt: values.createdAt ?? ++created,
    doneAt: values.doneAt ?? null,
    acknowledged: { termine: values.acked ?? [], frist: null },
  };
}

/** Kennungen je Gruppe, in der Reihenfolge der Zeitleiste. */
function groups(tl: Timeline): Partial<Record<TimelineGroupId, string[]>> {
  return Object.fromEntries(tl.groups.map((g) => [g.id, g.entries.map((e) => e.task.id)]));
}

function entry(tl: Timeline, id: string) {
  const found = tl.groups.flatMap((g) => g.entries).find((e) => e.task.id === id);
  if (!found) throw new Error(`${id} steht in keiner Gruppe`);
  return found;
}

describe('Zeitleiste (Ticket 42): Gruppen', () => {
  it('ordnet jede Aufgabe einer Gruppe zu, in der festen Reihenfolge und ohne leere Gruppen', () => {
    const tl = timeline(
      [
        task('später', { termin: '2026-12-07' }),
        task('ohne'),
        task('woche', { termin: '2026-12-03' }),
        task('morgen', { termin: '2026-12-02T08:00' }),
        task('heute', { termin: '2026-12-01' }),
        task('überfällig', { frist: '2026-11-30' }),
      ],
      '09:00',
      NOW,
    );

    expect(tl.groups.map((g) => [g.id, g.title])).toEqual([
      ['overdue', 'Überfällig'],
      ['today', 'Heute'],
      ['tomorrow', 'Morgen'],
      ['thisWeek', 'Diese Woche'],
      ['later', 'Später'],
      ['noDate', 'Ohne Termin'],
    ]);
    expect(groups(tl)).toEqual({
      overdue: ['überfällig'],
      today: ['heute'],
      tomorrow: ['morgen'],
      thisWeek: ['woche'],
      later: ['später'],
      noDate: ['ohne'],
    });
    expect(groups(timeline([task('ohne')], '09:00', NOW))).toEqual({ noDate: ['ohne'] });
  });

  it('Mitternacht: 23:59 ist noch heute, 00:00 schon morgen; ab Mitternacht rutscht „Morgen“ nach „Heute“', () => {
    const tasks = [task('a', { termin: '2026-12-01T23:59' }), task('b', { termin: '2026-12-02T00:00' })];

    expect(groups(timeline(tasks, '09:00', at(1, 23, 59)))).toEqual({ today: ['a'], tomorrow: ['b'] });
    expect(groups(timeline(tasks, '09:00', at(2, 0, 0)))).toEqual({ today: ['a', 'b'] });
  });

  it('Sonntag 23:59 gehört zu „Diese Woche“, Montag 00:00 zu „Später“', () => {
    const tasks = [task('so', { termin: '2026-12-06T23:59' }), task('mo', { termin: '2026-12-07T00:00' })];

    expect(groups(timeline(tasks, '09:00', NOW))).toEqual({ thisWeek: ['so'], later: ['mo'] });
  });

  it('am Samstag ist Sonntag „Morgen“ und Montag schon „Später“; am Sonntag ist Montag „Morgen“', () => {
    const tasks = [task('so', { termin: '2026-12-06' }), task('mo', { termin: '2026-12-07' }), task('di', { termin: '2026-12-08' })];

    expect(groups(timeline(tasks, '09:00', at(5, 12)))).toEqual({ tomorrow: ['so'], later: ['mo', 'di'] });
    expect(groups(timeline(tasks, '09:00', at(6, 12)))).toEqual({ today: ['so'], tomorrow: ['mo'], later: ['di'] });
  });

  it('Frist mit Uhrzeit: überfällig ab genau dieser Minute', () => {
    const tasks = [task('a', { frist: '2026-12-01T14:00' })];

    expect(groups(timeline(tasks, '09:00', at(1, 13, 59)))).toEqual({ today: ['a'] });
    expect(groups(timeline(tasks, '09:00', at(1, 14, 0)))).toEqual({ overdue: ['a'] });
  });

  it('Frist ohne Uhrzeit: überfällig erst ab dem Tag danach', () => {
    const tasks = [task('a', { frist: '2026-12-01' })];

    expect(groups(timeline(tasks, '09:00', at(1, 23, 59)))).toEqual({ today: ['a'] });
    expect(groups(timeline(tasks, '09:00', at(2, 0, 0)))).toEqual({ overdue: ['a'] });
  });

  it('ein vergangener Termin mit offener Frist steht unter „Heute“ und zeigt sein altes Datum', () => {
    const tl = timeline([task('a', { termin: '2026-11-30T09:00', frist: '2026-12-04' })], '09:00', NOW);

    expect(groups(tl)).toEqual({ today: ['a'] });
    expect(entry(tl, 'a')).toMatchObject({ terminText: 'Mo 30.11. 09:00', fristText: 'bis Fr 04.12.', overdue: false });
  });

  it('ein vergangener Termin ohne Frist ist nicht überfällig, sondern „Heute“', () => {
    expect(groups(timeline([task('a', { termin: '2026-11-20' })], '09:00', NOW))).toEqual({ today: ['a'] });
  });

  it('Ordnungswert ist der frühere von Termin und Frist: Termin morgen und Frist heute ergibt „Heute“', () => {
    const tl = timeline(
      [
        task('verschoben', { termin: '2026-12-02T09:00', frist: '2026-12-01' }),
        task('nurFrist', { frist: '2026-12-03' }),
        task('nurTermin', { termin: '2026-12-02' }),
      ],
      '09:00',
      NOW,
    );

    expect(groups(tl)).toEqual({ today: ['verschoben'], tomorrow: ['nurTermin'], thisWeek: ['nurFrist'] });
    expect(entry(tl, 'verschoben').orderAt).toBe(at(1, 9, 0));
    expect(entry(tl, 'nurFrist').orderAt).toBe(at(3, 9, 0));
  });
});

describe('Zeitleiste (Ticket 42): Reihenfolge', () => {
  it('nach dem Ordnungswert, ohne Uhrzeit zur Zeit aus reminderTime, dann nach Erfassung', () => {
    const tasks = [
      task('acht-dreissig', { termin: '2026-12-01T08:30', createdAt: 1 }),
      task('ohneZeit', { termin: '2026-12-01', createdAt: 2 }),
      task('neun-später-erfasst', { termin: '2026-12-01T09:00', createdAt: 3 }),
    ];

    expect(groups(timeline(tasks, '09:00', NOW)).today).toEqual(['acht-dreissig', 'ohneZeit', 'neun-später-erfasst']);
    expect(groups(timeline(tasks, '08:00', NOW)).today).toEqual(['ohneZeit', 'acht-dreissig', 'neun-später-erfasst']);
  });

  it('„Ohne Termin“ nach Erfassung; Erledigte stehen getrennt, die neuesten zuerst', () => {
    const tl = timeline(
      [
        task('zweite', { createdAt: 20 }),
        task('erste', { createdAt: 10 }),
        task('früher erledigt', { termin: '2026-12-01', doneAt: at(1, 8) }),
        task('eben erledigt', { doneAt: at(1, 10) }),
      ],
      '09:00',
      NOW,
    );

    expect(groups(tl)).toEqual({ noDate: ['erste', 'zweite'] });
    expect(tl.done.map((t) => t.id)).toEqual(['eben erledigt', 'früher erledigt']);
  });
});

describe('Zeitleiste (Ticket 42): Texte für Termin und Frist', () => {
  const text = (values: Values, now = NOW) => {
    const { terminText, fristText } = entry(timeline([task('a', values)], '09:00', now), 'a');
    return { terminText, fristText };
  };

  it('heute: nur die Uhrzeit; ohne Uhrzeit beim Termin nichts, bei der Frist „bis heute“', () => {
    expect(text({ termin: '2026-12-01' })).toEqual({ terminText: null, fristText: null });
    expect(text({ frist: '2026-12-01' })).toEqual({ terminText: null, fristText: 'bis heute' });
    expect(text({ termin: '2026-12-01T08:00', frist: '2026-12-01T14:00' })).toEqual({
      terminText: '08:00',
      fristText: 'bis 14:00',
    });
  });

  it('ein Termin heute um 08:00 zeigt um 10:00 weiter „08:00“', () => {
    expect(text({ termin: '2026-12-01T08:00' }, at(1, 10, 0)).terminText).toBe('08:00');
  });

  it('ein anderer Tag, auch ein früherer, mit Wochentag und Datum, mit Uhrzeit falls gesetzt', () => {
    expect(text({ termin: '2026-11-30' })).toEqual({ terminText: 'Mo 30.11.', fristText: null });
    expect(text({ termin: '2026-12-03T09:00', frist: '2026-12-04' })).toEqual({
      terminText: 'Do 03.12. 09:00',
      fristText: 'bis Fr 04.12.',
    });
  });

  it('ein anderes Jahr mit Jahr, auch über den Jahreswechsel', () => {
    expect(text({ termin: '2027-12-01' }).terminText).toBe('Mi 01.12.2027');
    expect(text({ frist: '2027-01-02T10:00' }, at(30, 12)).fristText).toBe('bis Sa 02.01.2027 10:00');
    expect(text({ termin: '2026-12-30' }, at(2, 9, 0, 1, 2027)).terminText).toBe('Mi 30.12.2026');
  });

  it('markiert eine überfällige Frist und eine Frist, die heute endet', () => {
    expect(entry(timeline([task('a', { frist: '2026-11-30' })], '09:00', NOW), 'a')).toMatchObject({
      overdue: true,
      dueToday: false,
      fristText: 'bis Mo 30.11.',
    });
    expect(entry(timeline([task('a', { frist: '2026-12-01T16:00' })], '09:00', NOW), 'a')).toMatchObject({
      overdue: false,
      dueToday: true,
    });
    expect(entry(timeline([task('a', { frist: '2026-12-02' })], '09:00', NOW), 'a')).toMatchObject({
      overdue: false,
      dueToday: false,
    });
  });
});

describe('Zeitleiste (Ticket 42): Zahl für den Knopf', () => {
  it('zählt Überfällig und Heute und sagt, ob etwas überfällig ist', () => {
    const tl = timeline(
      [
        task('überfällig', { frist: '2026-11-30' }),
        task('heute', { termin: '2026-12-01' }),
        task('auch heute', { frist: '2026-12-01T18:00' }),
        task('morgen', { termin: '2026-12-02' }),
        task('ohne'),
      ],
      '09:00',
      NOW,
    );

    expect({ count: tl.count, hasOverdue: tl.hasOverdue }).toEqual({ count: 3, hasOverdue: true });
  });

  it('Erledigte zählen nie, auch überfällige nicht; ohne Fälliges ist die Zahl 0', () => {
    const tl = timeline(
      [
        task('erledigt überfällig', { frist: '2026-11-30', doneAt: at(1, 8) }),
        task('erledigt heute', { termin: '2026-12-01', doneAt: at(1, 8) }),
        task('heute', { termin: '2026-12-01T12:00' }),
      ],
      '09:00',
      NOW,
    );

    expect({ count: tl.count, hasOverdue: tl.hasOverdue }).toEqual({ count: 1, hasOverdue: false });
    expect(timeline([task('morgen', { termin: '2026-12-02' })], '09:00', NOW)).toMatchObject({ count: 0, hasOverdue: false });
  });
});

describe('Zeitleiste (Ticket 51): mehrere Termine', () => {
  it('massgeblicher Termin: keiner ohne Termin, sonst der eine', () => {
    expect(leadingTermin(task('a'), '09:00')).toBeNull();
    expect(leadingTermin(task('a', { termin: '2026-12-07' }), '09:00')).toBe('2026-12-07');
    expect(leadingTermin(task('a', { termin: '2026-12-07', acked: ['2026-12-07'] }), '09:00')).toBe('2026-12-07');
  });

  it('massgeblich ist der früheste nicht quittierte Termin; sind alle quittiert, der späteste', () => {
    const termine = ['2026-11-30', '2026-12-02T14:00', '2026-12-04'];

    expect(leadingTermin(task('a', { termine }), '09:00')).toBe('2026-11-30');
    expect(leadingTermin(task('a', { termine, acked: ['2026-11-30'] }), '09:00')).toBe('2026-12-02T14:00');
    expect(leadingTermin(task('a', { termine, acked: ['2026-12-02T14:00'] }), '09:00')).toBe('2026-11-30');
    expect(leadingTermin(task('a', { termine, acked: termine }), '09:00')).toBe('2026-12-04');
  });

  it('früh und spät nach dem Zeitpunkt: Ohne Uhrzeit zählt `reminderTime`', () => {
    const termine = ['2026-12-07', '2026-12-07T08:00'];

    expect(leadingTermin(task('a', { termine }), '09:00')).toBe('2026-12-07T08:00');
    expect(leadingTermin(task('a', { termine }), '07:30')).toBe('2026-12-07');
    expect(leadingTermin(task('a', { termine, acked: termine }), '09:00')).toBe('2026-12-07');
  });

  it('Ordnungswert: der frühere von massgeblichem Termin und Frist', () => {
    const termine = ['2026-12-03T10:00', '2026-12-05T10:00'];
    const fristDavor = entry(timeline([task('a', { termine, frist: '2026-12-02T12:00' })], '09:00', NOW), 'a');
    const fristDanach = entry(timeline([task('a', { termine, frist: '2026-12-10' })], '09:00', NOW), 'a');
    const quittiert = entry(
      timeline([task('a', { termine, frist: '2026-12-10', acked: ['2026-12-03T10:00'] })], '09:00', NOW),
      'a',
    );

    expect(fristDavor).toMatchObject({ termin: '2026-12-03T10:00', orderAt: at(2, 12, 0) });
    expect(fristDanach).toMatchObject({ termin: '2026-12-03T10:00', orderAt: at(3, 10, 0) });
    expect(quittiert).toMatchObject({ termin: '2026-12-05T10:00', orderAt: at(5, 10, 0) });
  });

  it('Termine Mo und Mi: nach dem Quittieren am Montag steht die Aufgabe am Dienstag unter „Morgen“', () => {
    // Woche vom 7. bis 13.12.2026: Montag 07.12., Dienstag 08.12., Mittwoch 09.12.
    const termine = ['2026-12-07', '2026-12-09'];
    const tuesday = at(8, 10, 0);

    expect(groups(timeline([task('a', { termine })], '09:00', tuesday))).toEqual({ today: ['a'] });
    expect(groups(timeline([task('a', { termine, acked: ['2026-12-07'] })], '09:00', tuesday))).toEqual({
      tomorrow: ['a'],
    });
    expect(entry(timeline([task('a', { termine, acked: ['2026-12-07'] })], '09:00', tuesday), 'a')).toMatchObject({
      terminText: 'Mi 09.12.',
      moreTermine: 0,
    });
  });

  it('`moreTermine` zählt die übrigen nicht quittierten Termine, `termineTexts` nennt alle', () => {
    const termine = ['2026-11-30', '2026-12-01', '2026-12-02T14:00', '2027-01-04'];

    expect(entry(timeline([task('a', { termine })], '09:00', NOW), 'a')).toMatchObject({
      termin: '2026-11-30',
      terminText: 'Mo 30.11.',
      moreTermine: 3,
      termineTexts: ['Mo 30.11.', 'heute', 'Mi 02.12. 14:00', 'Mo 04.01.2027'],
    });
    expect(
      entry(timeline([task('a', { termine, acked: ['2026-11-30', '2026-12-01'] })], '09:00', NOW), 'a'),
    ).toMatchObject({ termin: '2026-12-02T14:00', moreTermine: 1 });
    expect(entry(timeline([task('a', { termine, acked: termine })], '09:00', NOW), 'a')).toMatchObject({
      termin: '2027-01-04',
      moreTermine: 0,
    });
    expect(entry(timeline([task('a', { termin: '2026-12-03' })], '09:00', NOW), 'a')).toMatchObject({
      moreTermine: 0,
      termineTexts: ['Do 03.12.'],
    });
  });

  it('`taskDateTexts` (Kurzmeldung) liefert dieselben Texte; ohne `acknowledged` gilt keiner als quittiert', () => {
    const termine = ['2026-12-07', '2026-12-09T09:00'];

    expect(taskDateTexts({ termine, frist: '2026-12-11' }, '09:00', NOW)).toEqual({
      terminText: 'Mo 07.12.',
      moreTermine: 1,
      termineTexts: ['Mo 07.12.', 'Mi 09.12. 09:00'],
      fristText: 'bis Fr 11.12.',
    });
    expect(taskDateTexts({ termine: [], frist: null }, '09:00', NOW)).toEqual({
      terminText: null,
      moreTermine: 0,
      termineTexts: [],
      fristText: null,
    });
  });

  it('Zahl am Knopf nach dem massgeblichen Termin: Ein quittierter vergangener Termin zählt nicht mehr', () => {
    const termine = ['2026-11-30', '2026-12-03'];

    expect(timeline([task('a', { termine })], '09:00', NOW).count).toBe(1);
    expect(timeline([task('a', { termine, acked: ['2026-11-30'] })], '09:00', NOW).count).toBe(0);
    expect(timeline([task('a', { termine, acked: termine })], '09:00', NOW).count).toBe(0);
    expect(timeline([task('a', { termine: ['2026-12-01T08:00', '2026-12-01T16:00'] })], '09:00', NOW).count).toBe(1);
  });
});
