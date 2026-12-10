import { describe, expect, it } from 'vitest';
import type { RelayConnector, RelayLinkEvents } from '../../src/main/remote/ports';
import { countingConnector } from '../../src/main/remote/remoteControl';
import { MessageCounter, nextUtcMidnight, readUsageEntry, USAGE_SAVE_MS, utcDay, type UsageEntry } from '../../src/main/remote/usage';
import { roundedUsage, SPARING_FROM } from '../../src/shared/remoteUsage';
import { FakeClock } from '../support/fakes';

// Zählung der Nachrichten an den Vermittler (Ticket 71), rein: Tag in UTC, Speichern höchstens einmal pro Minute, Zahlen
// der anderen Rechner wie Daten von aussen, Sparstufe ab 70 %, Tageswechsel auch ohne Verkehr.

const SELF = 'a'.repeat(64);
const OTHER = 'b'.repeat(64);
const THIRD = 'c'.repeat(64);

function setup(start = Date.UTC(2026, 11, 10, 12, 0, 0), stored?: UsageEntry) {
  const clock = new FakeClock(start);
  const saves: UsageEntry[] = [];
  let changes = 0;
  const counter = new MessageCounter({
    clock,
    selfId: () => SELF,
    save: (entry) => saves.push(structuredClone(entry)),
    changed: () => changes++,
  });
  counter.load(stored);
  counter.start();
  return { clock, counter, saves, changes: () => changes };
}

describe('Zählung der Nachrichten', () => {
  it('Tag in UTC und nächstes 00:00 UTC', () => {
    expect(utcDay(Date.UTC(2026, 11, 10, 23, 59, 59))).toBe('2026-12-10');
    expect(nextUtcMidnight(Date.UTC(2026, 11, 10, 23, 59, 59))).toBe(Date.UTC(2026, 11, 11));
    expect(nextUtcMidnight(Date.UTC(2026, 11, 31, 0, 0, 0))).toBe(Date.UTC(2027, 0, 1));
  });

  it('speichert höchstens einmal pro Minute, das erste Mal frühestens eine Minute nach dem Start; beim Ende, was dazukam', () => {
    const t = setup();
    for (let i = 0; i < 600; i++) {
      t.counter.count();
      t.clock.advance(500);
    }
    // 300 Sekunden: höchstens fünf Mal.
    expect(t.saves.length).toBe(5);
    expect(t.saves.at(-1)?.sent).toBeGreaterThan(500);
    const before = t.saves.length;
    t.counter.count();
    // Beim Beenden liefert die Zählung, was seit dem letzten Speichern dazukam (Nacharbeit nach dem Review) …
    expect(t.counter.stop()).toEqual({ day: '2026-12-10', sent: 601, peers: {} });
    t.clock.advance(USAGE_SAVE_MS * 2);
    expect(t.saves.length).toBe(before);
    // … und nichts, wenn alles gespeichert ist.
    const quiet = setup();
    quiet.counter.count();
    quiet.clock.advance(USAGE_SAVE_MS);
    expect(quiet.saves).toHaveLength(1);
    expect(quiet.counter.stop()).toBeNull();
  });

  it('zählt nur, was Cloudflare erreicht (Nacharbeit nach dem Review)', () => {
    let counted = 0;
    const links: { events: RelayLinkEvents; sent: (string | Uint8Array)[] }[] = [];
    const inner: RelayConnector = {
      online: () => true,
      open: (_target, events) => {
        const record = { events, sent: [] as (string | Uint8Array)[] };
        links.push(record);
        return { send: (d) => record.sent.push(d), bufferedAmount: () => 0, close: () => undefined };
      },
    };
    const connector = countingConnector(inner, (n) => (counted += n));
    const target = { wsUrl: 'ws://127.0.0.1:1/connect', httpUrl: 'http://127.0.0.1:1/connect', headers: {} };
    const noop = { open: () => {}, message: () => {}, closed: () => {} };
    // Ohne Antwort (kein Netz, Proxy, Zeitgrenze): nichts.
    for (const failure of [{ kind: 'offline', detail: 'ERR_NAME_NOT_RESOLVED' }, { kind: 'proxy', detail: 'x' }, { kind: 'timeout' }] as const) {
      const link = connector.open(target, noop);
      link.send('ping');
      links.at(-1)!.events.closed({ code: 1006, reason: '', failure });
    }
    expect(counted).toBe(0);
    // Abgelehnt mit Antwort: der Aufbau und die Frage nach dem Grund.
    connector.open(target, noop);
    links.at(-1)!.events.closed({ code: 1006, reason: '', failure: { kind: 'access' }, asked: true });
    expect(counted).toBe(2);
    // Offen: der Aufbau und jede gesendete Nachricht; nach dem Aufgeben nichts mehr.
    const link = connector.open(target, noop);
    link.send('vorher');
    links.at(-1)!.events.open();
    link.send('ping');
    link.send(new Uint8Array(40));
    link.close(1000, 'Ende');
    link.send('danach');
    expect(counted).toBe(5);
  });

  it('ohne Zählung kein Zeitgeber und keine Datei, auch nicht über Mitternacht', () => {
    const t = setup(Date.UTC(2026, 11, 10, 23, 0, 0));
    expect(t.clock.pendingTimers()).toBe(0);
    t.clock.advance(2 * 60 * 60 * 1000);
    expect(t.saves).toEqual([]);
  });

  it('nach einem Neustart zählt der Tag weiter; eine Zählung von gestern gilt nicht', () => {
    const today = setup(Date.UTC(2026, 11, 10, 12), { day: '2026-12-10', sent: 500, peers: { [OTHER]: 300 } });
    expect(today.counter.own()).toBe(500);
    expect(today.counter.total()).toBe(800);
    today.counter.count(2);
    expect(today.counter.own()).toBe(502);
    const yesterday = setup(Date.UTC(2026, 11, 10, 12), { day: '2026-12-09', sent: 500, peers: { [OTHER]: 300 } });
    expect(yesterday.counter.total()).toBe(0);
  });

  it('um 00:00 UTC beginnt der Tag neu, auch ohne Verkehr; die Sparstufe endet', () => {
    const t = setup(Date.UTC(2026, 11, 10, 23, 59, 0), { day: '2026-12-10', sent: SPARING_FROM, peers: {} });
    expect(t.counter.sparing()).toBe(true);
    const changes = t.changes();
    t.clock.advance(61 * 1000);
    expect(t.counter.sparing()).toBe(false);
    expect(t.counter.total()).toBe(0);
    expect(t.changes()).toBeGreaterThan(changes);
    // Danach braucht es keinen Zeitgeber mehr für den nächsten Tag, bis wieder etwas zählt (gespeichert wird noch).
    t.clock.advance(USAGE_SAVE_MS);
    expect(t.saves.at(-1)).toEqual({ day: '2026-12-11', sent: 0, peers: {} });
    expect(t.clock.pendingTimers()).toBe(0);
  });

  it('Zahlen der anderen: die grösste je Rechner, nur vom selben Tag, nie die eigene, nur gültige', () => {
    const t = setup();
    t.counter.count(10);
    t.counter.merge({ day: '2026-12-10', counts: { [OTHER]: 100, [THIRD]: 50, [SELF]: 999_999 } });
    expect(t.counter.total()).toBe(160);
    // Eine ältere, kleinere Zahl ändert nichts.
    t.counter.merge({ day: '2026-12-10', counts: { [OTHER]: 90 } });
    expect(t.counter.total()).toBe(160);
    for (const raw of [
      { day: '2026-12-09', counts: { [OTHER]: 5000 } },
      { day: '2026-12-10', counts: { kurz: 5000 } },
      { day: '2026-12-10', counts: { [OTHER]: -1 } },
      { day: '2026-12-10', counts: { [OTHER]: 1.5 } },
      { day: '2026-12-10', counts: { [OTHER]: 1e12 } },
      { day: '2026-12-10', counts: [1, 2] },
      { day: '2026-12-10' },
      null,
      'Text',
    ]) {
      t.counter.merge(raw);
    }
    expect(t.counter.total()).toBe(160);
    expect(t.counter.report()).toEqual({ day: '2026-12-10', counts: { [OTHER]: 100, [THIRD]: 50, [SELF]: 10 } });
  });

  it('höchstens 32 andere Rechner', () => {
    const t = setup();
    const counts: Record<string, number> = {};
    for (let i = 0; i < 40; i++) counts[i.toString(16).padStart(64, '0')] = 1;
    t.counter.merge({ day: '2026-12-10', counts });
    expect(t.counter.total()).toBe(32);
  });

  it('Sparstufe ab 70 % des Limits; die Oberfläche hört nur, wenn sich die gerundete Zahl ändert', () => {
    const t = setup(Date.UTC(2026, 11, 10, 12), { day: '2026-12-10', sent: SPARING_FROM - 2, peers: {} });
    expect(t.counter.sparing()).toBe(false);
    const changes = t.changes();
    t.counter.count();
    t.counter.count();
    expect(t.counter.sparing()).toBe(true);
    expect(t.changes()).toBe(changes + 1);
    for (let i = 0; i < 400; i++) t.counter.count();
    expect(t.changes()).toBe(changes + 1);
    for (let i = 0; i < 200; i++) t.counter.count();
    expect(t.changes()).toBe(changes + 2);
  });

  it('gerundet: unter 1000 auf Zehner, unter 10’000 auf Hunderter, sonst auf Tausender', () => {
    expect([0, 4, 5, 994, 995, 1049, 9_949, 9_950, 72_499, 72_500].map(roundedUsage)).toEqual([
      0, 0, 10, 990, 1000, 1000, 9_900, 10_000, 72_000, 73_000,
    ]);
  });

  it('liest die Datei tolerant', () => {
    expect(readUsageEntry({ day: '2026-12-10', sent: 5, peers: { [OTHER]: 3, kurz: 4, [THIRD]: -1 } })).toEqual({
      day: '2026-12-10',
      sent: 5,
      peers: { [OTHER]: 3 },
    });
    expect(readUsageEntry({ day: 'gestern', sent: 5 })).toBeNull();
    expect(readUsageEntry({ day: '2026-12-10', sent: '5' })).toBeNull();
    expect(readUsageEntry([])).toBeNull();
  });
});
