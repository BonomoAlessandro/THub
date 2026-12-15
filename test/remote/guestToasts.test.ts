import { describe, expect, it } from 'vitest';
import { GuestSide } from '../../src/main/remote/guestSide';
import { readGuestToasts, remoteToasts, toastsForGuest } from '../../src/main/remote/guestToasts';
import { guestState, type GuestState } from '../../src/main/remote/guestState';
import type { SessionListener } from '../../src/main/remote/machines';
import type { Controller, TabSnapshot, ToastSnapshot } from '../../src/shared/types';
import { FakeClock } from '../support/fakes';
import { startWorkspace } from '../support/harness';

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

describe('Gastgeber: freie Texte gekürzt (Nacharbeit nach dem Review)', () => {
  it('Claudes Text, offene Punkte und Namen so lang, wie der Gast sie liest; der Hinweis kommt an', () => {
    const long = 'x'.repeat(20_000);
    const sent = toastsForGuest([
      { id: 'c', tabId: 'a', kind: 'claudeError', error: { kind: 'other', message: long } },
      { id: 'p', tabId: 'a', kind: 'openPoints', points: Array.from({ length: 60 }, () => long) },
      { id: 'n', kind: 'accountNotice', notice: { kind: 'switchFailed', account: long, current: long, tab: `${'y'.repeat(8191)}😀` } },
    ]);
    const read = readGuestToasts(JSON.parse(JSON.stringify(sent)));
    expect(read?.map((t) => t.id)).toEqual(['c', 'p', 'n']);
    expect(read?.[0]).toMatchObject({ error: { message: 'x'.repeat(8192) } });
    expect(read?.[1]).toMatchObject({ points: Array.from({ length: 50 }, () => 'x'.repeat(8192)) });
    // Kein halbes Surrogat-Paar am Ende.
    expect(read?.[2]).toMatchObject({ notice: { account: 'x'.repeat(8192), tab: 'y'.repeat(8191) } });
  });
});

describe('Gast: Kurzmeldung nur, solange er steuert (Nacharbeit nach dem Review)', () => {
  it('ein `captured` eines Gastgebers, den er laut Stand nicht steuert, zeigt er nicht', () => {
    let listener: SessionListener | null = null;
    const guest = new GuestSide({
      sessions: {
        subscribeSessions: (l) => {
          listener = l;
          return () => undefined;
        },
        sendSession: () => true,
      },
      hosts: () => [{ id: 'zuhause', name: 'Zuhause', pairedAt: 0, lastConnectedAt: null, state: { kind: 'reachable' } }],
      subscribeHosts: () => () => undefined,
      clock: new FakeClock(),
      selfId: () => 'ich',
    });
    guest.start();
    const titles: string[] = [];
    guest.subscribe({ event: (_id, e) => (e.type === 'guestTaskCaptured' ? titles.push(e.title) : undefined) });
    const l = listener as SessionListener | null;
    l?.opened?.('zuhause', 'guest');
    const snapshot = startWorkspace().snapshot();
    const send = (msg: Record<string, unknown>) =>
      l?.message?.('zuhause', 'guest', new TextEncoder().encode(JSON.stringify(msg)));
    const state = (controller: Controller) => send({ type: 'state', state: guestState({ ...snapshot, controller }) });
    const captured = (title: string) => send({ type: 'event', event: { type: 'captured', title } });

    state({ side: 'local' });
    captured('Zuhause steuert');
    state({ side: 'guest', guestId: 'jemand', name: 'Büro' });
    captured('Büro steuert');
    state({ side: 'guest', guestId: 'ich', name: 'Notebook' });
    captured('Ich steuere');
    expect(titles).toEqual(['Ich steuere']);
    guest.stop();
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
