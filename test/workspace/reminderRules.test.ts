import { describe, expect, it } from 'vitest';
import {
  dueReminders,
  LATER_CHOICES,
  laterTermin,
  mergeReminderValues,
  nextReminderAt,
  postponed,
  reminderAt,
  reminderBatchBody,
  reminderBatchTitle,
  reminderOutdated,
  reminderTitle,
  remindersBundled,
  type DueReminder,
  type ReminderKind,
} from '../../src/shared/reminders';
import type { Task } from '../../src/shared/tasks';

// Reine Regeln der Erinnerungen (Ticket 47), ohne Kern: Zeitpunkt eines Werts, Fälligkeit, wann eine Erinnerung als
// quittiert gilt, „Später“ und Bündeln. Die Zeiten stehen in der Zeit des Rechners, auf dem die Tests laufen; deshalb
// entstehen sie aus lokalen Kalenderangaben. Ticket 51: mehrere Termine pro Aufgabe.

/** Lokaler Zeitpunkt im Dezember 2026 (oder im angegebenen Monat, 1 bis 12, und Jahr). */
const at = (day: number, hours = 0, minutes = 0, month = 12, year = 2026) =>
  new Date(year, month - 1, day, hours, minutes).getTime();

/** Dienstag, 1. Dezember 2026, 10:15 Uhr. */
const NOW = at(1, 10, 15);

let created = 0;

/** Werte einer Aufgabe im Test; `termin` ist kurz für einen einzigen Termin, `acked` für quittierte Termine. */
type Values = Partial<Pick<Task, 'termine' | 'frist' | 'doneAt' | 'createdAt'>> & {
  termin?: string | null;
  acked?: string[];
  ackedFrist?: string | null;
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
    acknowledged: { termine: values.acked ?? [], frist: values.ackedFrist ?? null },
  };
}

/** Die fälligen Erinnerungen kurz: Kennung, Art und die Werte, die sie quittiert. */
function due(
  tasks: Task[],
  now = NOW,
  reminderTime = '09:00',
  open?: (taskId: string, kind: ReminderKind, value: string) => boolean,
) {
  return dueReminders(tasks, reminderTime, now, open).map((r: DueReminder) => ({ id: r.taskId, kind: r.kind, values: r.values }));
}

describe('Zeitpunkt eines Werts', () => {
  it('mit Uhrzeit genau diese, ohne Uhrzeit `reminderTime` an diesem Tag', () => {
    expect(reminderAt('2026-12-03T14:30', '09:00')).toBe(at(3, 14, 30));
    expect(reminderAt('2026-12-03', '09:00')).toBe(at(3, 9, 0));
    expect(reminderAt('2026-12-03', '07:45')).toBe(at(3, 7, 45));
  });

  it('ohne Wert oder mit einem ungültigen gibt es keinen', () => {
    expect(reminderAt(null, '09:00')).toBeNull();
    expect(reminderAt('2026-02-30', '09:00')).toBeNull();
  });

  it('eine ungültige `reminderTime` gilt als 09:00', () => {
    expect(reminderAt('2026-12-03', '25:00')).toBe(at(3, 9, 0));
  });
});

describe('Fälligkeit', () => {
  it('Termin mit Uhrzeit: ab genau dieser Minute', () => {
    const t = task('t1', { termin: '2026-12-01T10:16' });

    expect(due([t], at(1, 10, 15))).toEqual([]);
    expect(due([t], at(1, 10, 16))).toEqual([{ id: 't1', kind: 'termin', values: { termine: ['2026-12-01T10:16'] } }]);
  });

  it('Termin ohne Uhrzeit: ab `reminderTime` an diesem Tag', () => {
    const t = task('t1', { termin: '2026-12-02' });

    expect(due([t], at(2, 8, 59))).toEqual([]);
    expect(due([t], at(2, 9, 0))).toHaveLength(1);
    expect(due([t], at(2, 7, 30), '07:30')).toHaveLength(1);
    expect(due([t], at(2, 9, 0), '10:00')).toEqual([]);
  });

  it('Frist: eine eigene Erinnerung der Art `frist`, zusätzlich zum Termin', () => {
    const t = task('t1', { termin: '2026-12-01T08:00', frist: '2026-12-02T12:00', acked: ['2026-12-01T08:00'] });

    expect(due([t], at(2, 12, 0))).toEqual([{ id: 't1', kind: 'frist', values: { frist: '2026-12-02T12:00' } }]);
  });

  it('fallen Termin und Frist auf denselben Zeitpunkt, gibt es nur die Frist-Erinnerung; sie gehört zu beiden Werten', () => {
    const t = task('t1', { termin: '2026-12-01', frist: '2026-12-01T09:00' });

    expect(due([t])).toEqual([{ id: 't1', kind: 'frist', values: { termine: ['2026-12-01'], frist: '2026-12-01T09:00' } }]);
  });

  it('werden Termin und Frist in derselben Prüfung fällig (verpasst, Ruhezustand), gibt es ebenso nur die Frist-Erinnerung', () => {
    const t = task('t1', { termin: '2026-11-30', frist: '2026-12-01' });

    expect(due([t])).toEqual([{ id: 't1', kind: 'frist', values: { termine: ['2026-11-30'], frist: '2026-12-01' } }]);
  });

  it('eine schon offene Erinnerung zählt nicht noch einmal: Die Frist kommt zusätzlich zum offenen Termin', () => {
    const t = task('t1', { termin: '2026-11-30', frist: '2026-12-01' });

    expect(due([t], NOW, '09:00', (_id, kind) => kind === 'termin')).toEqual([
      { id: 't1', kind: 'frist', values: { frist: '2026-12-01' } },
    ]);
    expect(due([t], NOW, '09:00', () => true)).toEqual([]);
  });

  it('keine Erinnerung für Erledigtes', () => {
    expect(due([task('t1', { termin: '2026-12-01T08:00', doneAt: at(1, 9) })])).toEqual([]);
  });

  it('keine Erinnerung ohne Termin und Frist', () => {
    expect(due([task('t1')])).toEqual([]);
  });

  it('quittiert ist sie nur für genau diesen Wert; ein neuer Wert ist wieder scharf', () => {
    const acked = task('t1', { termin: '2026-12-01T08:00', acked: ['2026-12-01T08:00'] });
    // Ein verschobener Termin ist nicht mehr unter den quittierten (die halten nur Werte, die die Aufgabe hat).
    const moved = task('t2', { termin: '2026-12-01T10:00' });
    const newFrist = task('t3', { frist: '2026-12-01T10:00', ackedFrist: '2026-12-01T08:00' });

    expect(due([acked, moved, newFrist])).toEqual([
      { id: 't2', kind: 'termin', values: { termine: ['2026-12-01T10:00'] } },
      { id: 't3', kind: 'frist', values: { frist: '2026-12-01T10:00' } },
    ]);
  });

  it('der Reihe nach: der frühere Zeitpunkt zuerst, bei Gleichstand nach Erfassung', () => {
    const tasks = [
      task('t1', { termin: '2026-12-01T10:00', createdAt: 3 }),
      task('t2', { termin: '2026-12-01T08:00', createdAt: 2 }),
      task('t3', { termin: '2026-12-01T10:00', createdAt: 1 }),
    ];

    expect(due(tasks).map((r) => r.id)).toEqual(['t2', 't3', 't1']);
  });
});

describe('Fälligkeit mit mehreren Terminen (Ticket 51)', () => {
  const termine = ['2026-12-01T08:00', '2026-12-01T12:00', '2026-12-03'];

  it('jeder Termin ist zu seiner Zeit für sich fällig', () => {
    expect(due([task('t1', { termine })], at(1, 7, 59))).toEqual([]);
    expect(due([task('t1', { termine })], at(1, 8, 0))).toEqual([
      { id: 't1', kind: 'termin', values: { termine: ['2026-12-01T08:00'] } },
    ]);
    expect(due([task('t1', { termine, acked: ['2026-12-01T08:00'] })], at(1, 11, 59))).toEqual([]);
    expect(due([task('t1', { termine, acked: ['2026-12-01T08:00'] })], at(1, 12, 0))).toEqual([
      { id: 't1', kind: 'termin', values: { termine: ['2026-12-01T12:00'] } },
    ]);
    expect(due([task('t1', { termine, acked: ['2026-12-01T08:00', '2026-12-01T12:00'] })], at(3, 9, 0))).toEqual([
      { id: 't1', kind: 'termin', values: { termine: ['2026-12-03'] } },
    ]);
  });

  it('mehrere Termine und die Frist in einer Prüfung ergeben eine Erinnerung, die zu allen gehört', () => {
    expect(due([task('t1', { termine, frist: '2026-12-02T18:00' })], at(3, 10, 0))).toEqual([
      { id: 't1', kind: 'frist', values: { termine, frist: '2026-12-02T18:00' } },
    ]);
    expect(due([task('t1', { termine })], at(3, 10, 0))).toEqual([{ id: 't1', kind: 'termin', values: { termine } }]);
    // Ihr Zeitpunkt ist der späteste.
    expect(dueReminders([task('t1', { termine })], '09:00', at(3, 10, 0))[0].at).toBe(at(3, 9, 0));
  });

  it('ein Termin, zu dem schon eine Erinnerung steht, zählt nicht noch einmal; die übrigen schon', () => {
    const open = (_id: string, kind: ReminderKind, value: string) => kind === 'termin' && value === '2026-12-01T08:00';

    expect(due([task('t1', { termine })], at(1, 12, 0), '09:00', open)).toEqual([
      { id: 't1', kind: 'termin', values: { termine: ['2026-12-01T12:00'] } },
    ]);
  });

  it('nächster Zeitpunkt: der früheste nicht quittierte Termin nach jetzt', () => {
    expect(nextReminderAt([task('t1', { termine })], '09:00', at(1, 8, 0))).toBe(at(1, 12, 0));
    expect(nextReminderAt([task('t1', { termine, acked: ['2026-12-01T12:00'] })], '09:00', at(1, 8, 0))).toBe(at(3, 9, 0));
    expect(nextReminderAt([task('t1', { termine, acked: termine })], '09:00', at(1, 7, 0))).toBeNull();
  });
});

describe('nächster Zeitpunkt', () => {
  it('der früheste Wert nach jetzt, der noch nicht quittiert ist; nichts ohne', () => {
    const tasks = [
      task('t1', { termin: '2026-12-03' }),
      task('t2', { frist: '2026-12-01T16:00' }),
      task('t3', { termin: '2026-12-01T11:00', acked: ['2026-12-01T11:00'] }),
      task('t4', { termin: '2026-12-01T12:00', doneAt: at(1, 9) }),
      task('t5', { termin: '2026-12-01T08:00' }),
    ];

    expect(nextReminderAt(tasks, '09:00', NOW)).toBe(at(1, 16, 0));
    expect(nextReminderAt([task('t1')], '09:00', NOW)).toBeNull();
  });
});

describe('Quittieren', () => {
  it('eine Erinnerung gilt, solange die Aufgabe offen ist und ihre Werte gleich sind', () => {
    const values = { termine: ['2026-12-01T08:00'] };

    expect(reminderOutdated(values, task('t1', { termin: '2026-12-01T08:00' }))).toBe(false);
    // Eine Frist dazu ändert an der Erinnerung zum Termin nichts.
    expect(reminderOutdated(values, task('t1', { termin: '2026-12-01T08:00', frist: '2026-12-04' }))).toBe(false);
  });

  it('erledigt, gelöscht oder mit geändertem Wert ist sie überholt', () => {
    const values = { termine: ['2026-12-01T08:00'], frist: '2026-12-01T08:00' };

    expect(reminderOutdated(values, task('t1', { termin: '2026-12-01T08:00', frist: '2026-12-01T08:00', doneAt: NOW }))).toBe(true);
    expect(reminderOutdated(values, undefined)).toBe(true);
    expect(reminderOutdated(values, task('t1', { termin: '2026-12-02T08:00', frist: '2026-12-01T08:00' }))).toBe(true);
    expect(reminderOutdated(values, task('t1', { termin: '2026-12-01T08:00', frist: null }))).toBe(true);
  });

  it('mehrere Termine (Ticket 51): überholt, sobald einer ihrer Termine wegfällt; weitere Termine dazu ändern nichts', () => {
    const values = { termine: ['2026-12-01T08:00', '2026-12-01T12:00'] };

    expect(reminderOutdated(values, task('t1', { termine: ['2026-12-01T08:00', '2026-12-01T12:00', '2026-12-05'] }))).toBe(false);
    expect(reminderOutdated(values, task('t1', { termine: ['2026-12-01T08:00'] }))).toBe(true);
    expect(reminderOutdated(values, task('t1', { termine: ['2026-12-01T08:00', '2026-12-01T13:00'] }))).toBe(true);
  });

  it('die Werte zweier Erinnerungen an dieselbe Aufgabe kommen zusammen, ohne Doppelte und sortiert', () => {
    expect(mergeReminderValues({ termine: ['2026-12-01T12:00'] }, { termine: ['2026-12-01T08:00', '2026-12-01T12:00'] })).toEqual({
      termine: ['2026-12-01T08:00', '2026-12-01T12:00'],
    });
    expect(mergeReminderValues({ termine: ['2026-12-01T08:00'] }, { frist: '2026-12-02' })).toEqual({
      termine: ['2026-12-01T08:00'],
      frist: '2026-12-02',
    });
  });
});

describe('„Später“', () => {
  it('die vier Zeiten in dieser Reihenfolge', () => {
    expect(LATER_CHOICES.map((c) => [c.choice, c.label])).toEqual([
      ['hour', 'In 1 Stunde'],
      ['threeHours', 'In 3 Stunden'],
      ['tomorrow', 'Morgen früh'],
      ['monday', 'Nächsten Montag früh'],
    ]);
  });

  it('in 1 und in 3 Stunden: ab jetzt auf die Minute, immer mit Uhrzeit', () => {
    const now = at(1, 10, 15) + 42_000;

    expect(laterTermin('hour', now, '09:00')).toBe('2026-12-01T11:15');
    expect(laterTermin('threeHours', now, '09:00')).toBe('2026-12-01T13:15');
  });

  it('über Mitternacht und einen Monatswechsel', () => {
    const now = at(30, 22, 30, 11);

    expect(laterTermin('hour', now, '09:00')).toBe('2026-11-30T23:30');
    expect(laterTermin('threeHours', now, '09:00')).toBe('2026-12-01T01:30');
    expect(laterTermin('tomorrow', now, '09:00')).toBe('2026-12-01T09:00');
    expect(laterTermin('threeHours', at(31, 23, 0), '09:00')).toBe('2027-01-01T02:00');
  });

  it('morgen früh: morgen um `reminderTime`', () => {
    expect(laterTermin('tomorrow', NOW, '09:00')).toBe('2026-12-02T09:00');
    expect(laterTermin('tomorrow', NOW, '07:30')).toBe('2026-12-02T07:30');
    // Auch kurz nach Mitternacht ist „morgen“ der nächste Kalendertag.
    expect(laterTermin('tomorrow', at(2, 0, 10), '09:00')).toBe('2026-12-03T09:00');
    // Eine ungültige `reminderTime` gilt als 09:00.
    expect(laterTermin('tomorrow', NOW, '25:00')).toBe('2026-12-02T09:00');
  });

  it('nächsten Montag früh: der nächste Montag nach heute, an einem Montag eine Woche später', () => {
    // Dienstag 01.12. → Montag 07.12.
    expect(laterTermin('monday', NOW, '09:00')).toBe('2026-12-07T09:00');
    // Sonntag 06.12. → Montag 07.12.
    expect(laterTermin('monday', at(6, 20, 0), '09:00')).toBe('2026-12-07T09:00');
    // Montag 30.11., auch vor 09:00 → Montag 07.12.
    expect(laterTermin('monday', at(30, 7, 0, 11), '08:15')).toBe('2026-12-07T08:15');
    // Über einen Jahreswechsel: Donnerstag 31.12.2026 → Montag 04.01.2027.
    expect(laterTermin('monday', at(31, 12, 0), '09:00')).toBe('2027-01-04T09:00');
  });
});

describe('„Später“ mit mehreren Terminen (Ticket 51)', () => {
  const NEW = '2026-12-01T11:15';

  it('an einer Termin-Erinnerung ersetzt der neue Termin die Termine, zu denen sie gehört; die übrigen bleiben', () => {
    const t = task('t1', {
      termine: ['2026-12-01T08:00', '2026-12-01T09:00', '2026-12-05'],
      acked: ['2026-12-01T08:00', '2026-12-01T09:00'],
    });

    expect(postponed(t, { termine: ['2026-12-01T08:00', '2026-12-01T09:00'] }, NEW)).toEqual({
      termine: ['2026-12-01T11:15', '2026-12-05'],
      acknowledged: { termine: [], frist: null },
    });
    expect(postponed(t, { termine: ['2026-12-01T09:00'] }, NEW)).toEqual({
      termine: ['2026-12-01T08:00', '2026-12-01T11:15', '2026-12-05'],
      acknowledged: { termine: ['2026-12-01T08:00'], frist: null },
    });
  });

  it('an einer Frist-Erinnerung ohne Termine kommt der neue Termin dazu; die Frist bleibt quittiert', () => {
    const t = task('t1', { termine: ['2026-12-05'], frist: '2026-12-01', ackedFrist: '2026-12-01' });

    expect(postponed(t, { frist: '2026-12-01' }, NEW)).toEqual({
      termine: ['2026-12-01T11:15', '2026-12-05'],
      acknowledged: { termine: [], frist: '2026-12-01' },
    });
    expect(postponed(task('t2', { frist: '2026-12-01' }), { frist: '2026-12-01' }, NEW).termine).toEqual([NEW]);
  });

  it('an einer Frist-Erinnerung, die zugleich zu Terminen gehört, ersetzt er diese', () => {
    const t = task('t1', { termine: ['2026-12-01', '2026-12-05'], frist: '2026-12-01', acked: ['2026-12-01'] });

    expect(postponed(t, { termine: ['2026-12-01'], frist: '2026-12-01' }, NEW).termine).toEqual([NEW, '2026-12-05']);
  });

  it('gibt es den neuen Wert schon, steht er einmal da und ist scharf', () => {
    const t = task('t1', { termine: ['2026-12-01T08:00', NEW], acked: ['2026-12-01T08:00', NEW] });
    const after = postponed(t, { termine: ['2026-12-01T08:00'] }, NEW);

    expect(after).toEqual({ termine: [NEW], acknowledged: { termine: [], frist: null } });
    expect(due([{ ...t, ...after }], at(1, 11, 15))).toEqual([{ id: 't1', kind: 'termin', values: { termine: [NEW] } }]);
  });
});

describe('Bündeln', () => {
  it('bis zu drei einzeln, ab vier gesammelt', () => {
    expect([1, 2, 3, 4, 7].map((n) => remindersBundled(n, false))).toEqual([false, false, false, true, true]);
  });

  it('beim Start (verpasst): eine einzeln, ab zwei gesammelt', () => {
    expect([1, 2, 3].map((n) => remindersBundled(n, true))).toEqual([false, true, true]);
  });
});

describe('Texte', () => {
  it('Titel je Art', () => {
    expect(reminderTitle('termin')).toBe('Aufgabe fällig');
    expect(reminderTitle('frist')).toBe('Frist erreicht');
  });

  it('Titel des Sammelhinweises, auch in der Einzahl', () => {
    expect(reminderBatchTitle(5, false)).toBe('5 Aufgaben fällig');
    expect(reminderBatchTitle(1, false)).toBe('1 Aufgabe fällig');
    expect(reminderBatchTitle(3, true)).toBe('3 verpasste Erinnerungen');
    expect(reminderBatchTitle(1, true)).toBe('1 verpasste Erinnerung');
  });

  it('Text der Sammel-Benachrichtigung: die ersten drei Titel, dann wie viele weitere', () => {
    expect(reminderBatchBody(['A', 'B'])).toBe('A, B');
    expect(reminderBatchBody(['A', 'B', 'C'])).toBe('A, B, C');
    expect(reminderBatchBody(['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C und 2 weitere');
    expect(reminderBatchBody(['A', 'B', 'C', 'D'])).toBe('A, B, C und 1 weitere');
  });
});
