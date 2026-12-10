import { describe, expect, it } from 'vitest';
import { readGuestToasts, remoteToasts, toastsForGuest } from '../../src/main/remote/guestToasts';
import type { GuestState } from '../../src/main/remote/guestState';
import type { TabSnapshot, ToastSnapshot } from '../../src/shared/types';

// Hinweise beim Gast (Ticket 69), rein: was der Gastgeber Feld für Feld übernimmt (Aufzählung des Erlaubten), wie die
// Gast-Seite liest (Daten von aussen) und wie sie jeden Hinweis mit Tab und Gruppe nennt.

const COUNTDOWN = { totalMs: 6000, remainingMs: 6000, running: true };

/** Jede Art, die ein Gast bekommt. */
const ALLOWED: ToastSnapshot[] = [
  { id: 't1', tabId: 'a', kind: 'waiting' },
  { id: 't2', tabId: 'a', kind: 'finished', countdown: COUNTDOWN },
  { id: 't3', tabId: 'b', kind: 'claudeError', error: { kind: 'overloaded', message: 'API Error: 529' } },
  { id: 't4', tabId: 'b', kind: 'openPoints', points: ['Soll ich deployen?'] },
  { id: 't5', kind: 'keepAwakeError', failure: { action: 'on', reason: 'windows', code: 5 } },
  { id: 't6', kind: 'accountNotice', notice: { kind: 'switchFailed', account: 'Privat', current: 'Standard', tab: 'api' } },
];

/** Jede Art, die ein Gast nie bekommt. */
const NEVER: ToastSnapshot[] = [
  { id: 'n1', kind: 'tasksLoadError', backup: 'C:\\daten\\aufgaben.json.corrupt-1' },
  { id: 'n2', kind: 'taskDeleted', taskId: 'a1', title: 'GEHEIM', countdown: COUNTDOWN },
  { id: 'n3', kind: 'reminder', taskId: 'a1', title: 'GEHEIM', list: { name: 'GEHEIM', color: 'blue' }, reminder: 'termin' },
  { id: 'n4', kind: 'reminderBatch', count: 4, titles: ['GEHEIM'], missed: false },
  { id: 'n5', kind: 'accountNotice', notice: { kind: 'inUse', account: 'Privat', tabs: ['GEHEIM'] } },
];

function tab(id: string, name: string, groupId?: string): TabSnapshot {
  return {
    id,
    name,
    shellId: 'cmd',
    shellName: 'cmd',
    cwd: 'C:\\',
    process: 'running',
    kind: 'claude',
    status: 'idle',
    paused: false,
    ...(groupId ? { groupId } : {}),
  };
}

describe('Gastgeber: was ein Gast bekommt', () => {
  it('jede erlaubte Art Feld für Feld, keine andere; ein unbekanntes Feld fällt weg', () => {
    const withExtra = ALLOWED.map((t) => Object.assign({ geheim: 'GEHEIM' }, t) as ToastSnapshot);
    expect(toastsForGuest([...NEVER, ...withExtra])).toEqual(ALLOWED);
    expect(JSON.stringify(toastsForGuest([...NEVER, ...withExtra]))).not.toContain('GEHEIM');
  });

  it('ein laufender Countdown geht mit der Restzeit beim Senden, ein angehaltener unverändert', () => {
    const running: ToastSnapshot = { id: 'r', tabId: 'a', kind: 'finished', countdown: COUNTDOWN };
    const held: ToastSnapshot = { id: 'h', tabId: 'a', kind: 'finished', countdown: { ...COUNTDOWN, running: false } };
    expect(toastsForGuest([running, held], 1500)).toEqual([
      { ...running, countdown: { ...COUNTDOWN, remainingMs: 4500 } },
      held,
    ]);
    expect(toastsForGuest([running], 9000)[0]).toMatchObject({ countdown: { remainingMs: 0 } });
  });
});

describe('Gast: lesen wie Daten von aussen', () => {
  it('was der Gastgeber schickt, kommt unverändert an', () => {
    expect(readGuestToasts(JSON.parse(JSON.stringify(ALLOWED)))).toEqual(ALLOWED);
  });

  it('nur erlaubte Arten, jedes Feld geprüft; jede Kennung einmal, höchstens 100', () => {
    const long = 'x'.repeat(9000);
    const read = readGuestToasts([
      ...NEVER,
      { id: 'a', kind: 'waiting' },
      { id: 'b', tabId: 'x', kind: 'finished', countdown: { totalMs: 6000, remainingMs: Number.NaN, running: true } },
      { id: 'c', tabId: 'x', kind: 'finished', countdown: { totalMs: 6000, remainingMs: 9000, running: false } },
      { id: 'd', tabId: 'x', kind: 'claudeError', error: { kind: 'unbekannt', message: '' } },
      { id: 'e', tabId: 'x', kind: 'openPoints', points: [long] },
      { id: 'f', kind: 'keepAwakeError', failure: { action: 'on', reason: 'other', code: 1.5 } },
      { id: 'g', kind: 'accountNotice', notice: { kind: 'inUse', account: 'a', tabs: [] } },
      { id: '', tabId: 'x', kind: 'waiting' },
      { id: 'h', tabId: 'x', kind: 'waiting' },
      { id: 'h', tabId: 'y', kind: 'waiting' },
      null,
      'toast',
    ]);
    expect(read).toEqual([
      // Die Restzeit ist nie grösser als die ganze Dauer.
      { id: 'c', tabId: 'x', kind: 'finished', countdown: { totalMs: 6000, remainingMs: 6000, running: false } },
      { id: 'h', tabId: 'x', kind: 'waiting' },
    ]);
    const many = Array.from({ length: 150 }, (_, i) => ({ id: `t${i}`, tabId: 'x', kind: 'waiting' }));
    expect(readGuestToasts(many)).toHaveLength(100);
    expect(readGuestToasts({ toasts: [] })).toBeNull();
  });
});

describe('Gast: mit Tab und Gruppe für den Stapel', () => {
  it('Name und Gruppe aus dem Stand; ohne Tab so; zu einem Tab, den der Stand nicht kennt, keiner', () => {
    const state = {
      tabs: [tab('a', 'web', 'g'), tab('b', 'api')],
      groups: [{ id: 'g', name: 'Kunde', tabIds: ['a'], selectedTabId: 'a', status: 'idle', dot: 'none' }],
    } as unknown as GuestState;
    const unknown: ToastSnapshot = { id: 'u', tabId: 'weg', kind: 'waiting' };
    expect(remoteToasts([ALLOWED[0], ALLOWED[2], ALLOWED[4], unknown], state)).toEqual([
      { toast: ALLOWED[0], tab: { name: 'web', group: 'Kunde' } },
      { toast: ALLOWED[2], tab: { name: 'api' } },
      { toast: ALLOWED[4] },
    ]);
    expect(remoteToasts([ALLOWED[0]], null)).toEqual([]);
  });
});
