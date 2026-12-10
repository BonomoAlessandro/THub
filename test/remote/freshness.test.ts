import { describe, expect, it } from 'vitest';
import {
  INPUT_PART_BYTES,
  SILENCE_MS,
  silenceDeadline,
  splitInput,
  STALE_INPUT_MS,
  TRANSIT_WINDOW_MS,
  TransitWindow,
  validSentAt,
} from '../../src/main/remote/freshness';

// Quittungen und alte Eingaben (Ticket 67), rein: Laufzeiten mit nachgemachter Zeit, nie mit echtem Warten. Die Uhren von
// Gast und Gastgeber gehen dabei verschieden: Der Gast zählt ab Beginn der Sitzung, der Gastgeber nach seiner Uhr.

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Eine Uhr des Gasts, die gegenüber der des Gastgebers um `ppm` schneller (positiv) oder langsamer geht. */
function guestClock(start: number, ppm: number): (hostNow: number) => number {
  return (hostNow) => (hostNow - start) * (1 + ppm / 1e6);
}

describe('das schnellste Paket der letzten zehn Minuten', () => {
  it('eine Eingabe, die genau so schnell war, ist 0 länger unterwegs; eine mit 5 s Stau gerade noch nicht zu alt', () => {
    const window = new TransitWindow();
    const start = 1_000_000;
    // Die Uhr des Gastgebers geht 3 Stunden anders; das zählt nicht, nur der Unterschied.
    const offset = 3 * HOUR;
    expect(window.observe(0, start + offset + 40)).toBe(0);
    expect(window.observe(1000, start + offset + 1000 + 45)).toBe(5);
    expect(window.observe(2000, start + offset + 2000 + 40 + STALE_INPUT_MS)).toBe(STALE_INPUT_MS);
    expect(window.observe(3000, start + offset + 3000 + 40 + STALE_INPUT_MS + 1)).toBe(STALE_INPUT_MS + 1);
  });

  it('jede Art zählt, auch die eben angekommene: ohne früheres Paket ist die erste Eingabe nie zu alt', () => {
    const window = new TransitWindow();
    expect(window.observe(500, 1_000_000)).toBe(0);
  });

  it('nach zehn Minuten Ruhe zählt das alte schnellste Paket nicht mehr', () => {
    const window = new TransitWindow();
    window.observe(0, 0);
    // Danach braucht jedes Paket 7 Sekunden länger (etwa eine andere Strecke); in den ersten zehn Minuten zu alt.
    expect(window.observe(MINUTE, MINUTE + 7 * SECOND)).toBe(7 * SECOND);
    expect(window.observe(TRANSIT_WINDOW_MS + MINUTE, TRANSIT_WINDOW_MS + MINUTE + 7 * SECOND + 1)).toBeLessThan(10);
  });

  it('hält über drei Tage mit einem Paket pro Sekunde nie mehr als die Pakete von zehn Minuten', () => {
    for (const ppm of [100, -100]) {
      const window = new TransitWindow() as unknown as { samples: unknown[]; observe(t: number, now: number): number };
      const toGuest = guestClock(0, ppm);
      let most = 0;
      for (let now = 0; now < 3 * DAY; now += SECOND) {
        window.observe(toGuest(now), now + 30);
        most = Math.max(most, window.samples.length);
      }
      // Geht die Uhr des Gasts schneller, ist jedes Paket „schneller“ als die früheren, und nur eines bleibt; geht sie
      // langsamer, bleiben die der letzten zehn Minuten.
      expect(most, `${ppm} ppm`).toBeLessThanOrEqual(ppm > 0 ? 1 : TRANSIT_WINDOW_MS / SECOND + 1);
    }
  });

  it('Uhren, die um 100 ppm auseinanderlaufen, über drei Tage: keine frische Eingabe gilt als alt', () => {
    for (const ppm of [100, -100]) {
      const toGuest = guestClock(0, ppm);
      const window = new TransitWindow();
      let worst = 0;
      // Ein Tag mit Tippen am Morgen, langen Pausen, Tippen am Abend, und alle 5 Sekunden ein Paket während der Arbeit;
      // dazu Laufzeiten zwischen 20 und 400 ms.
      for (let day = 0; day < 3; day++) {
        for (const [from, to] of [
          [8 * HOUR, 12 * HOUR],
          [13 * HOUR, 18 * HOUR],
          [21 * HOUR, 23 * HOUR],
        ]) {
          for (let now = day * DAY + from; now < day * DAY + to; now += 5 * SECOND) {
            const transit = 20 + ((now / SECOND) % 380);
            const arrives = now + transit;
            worst = Math.max(worst, window.observe(toGuest(now), arrives));
          }
        }
      }
      expect(worst, `${ppm} ppm`).toBeLessThan(STALE_INPUT_MS);
      // Zum Vergleich: Über drei Tage läuft die Uhr um 26 Sekunden weg; ein Vergleich mit dem Aufbau der Sitzung hielte
      // jede Eingabe am dritten Tag für alt.
      expect(Math.abs(toGuest(3 * DAY) - 3 * DAY)).toBeGreaterThan(25 * SECOND);
    }
  });

  it('eine Störung, nach der alles auf einmal ankommt: Die erste Eingabe darin ist es, die zu alt ist', () => {
    for (const stall of [3, 5, 6, 7, 10, 20]) {
      const window = new TransitWindow();
      // Getippt wird alle 100 ms; vor der Störung kommt alles nach 50 ms an.
      let late = -1;
      for (let i = 0; i < 100; i++) window.observe(i * 100, i * 100 + 50);
      const stallStart = 10_000;
      const released = stallStart + stall * SECOND;
      // Alles, was während der Störung gesendet wurde, kommt beim Ende an, in seiner Reihenfolge.
      for (let sent = stallStart; sent < released; sent += 100) {
        const lateness = window.observe(sent, released + 50);
        if (late < 0 && lateness > STALE_INPUT_MS) late = sent;
      }
      if (stall <= 5) expect(late, `${stall} s`).toBe(-1);
      else expect(late, `${stall} s`).toBe(stallStart);
    }
  });
});

describe('Zeitangaben und Frist beim Gast', () => {
  it('nur endliche Zahlen ab 0 sind eine Sendezeit', () => {
    for (const value of [0, 1, 1.5, 3 * DAY]) expect(validSentAt(value)).toBe(true);
    for (const value of [-1, Number.NaN, Number.POSITIVE_INFINITY, '5', null, undefined, 400 * DAY]) {
      expect(validSentAt(value)).toBe(false);
    }
  });

  it('5 Sekunden nach der letzten Nachricht, nie früher als 5 Sekunden nach dem ältesten Unbestätigten', () => {
    expect(silenceDeadline(1000, null)).toBeNull();
    expect(silenceDeadline(1000, 3000)).toBe(3000 + SILENCE_MS);
    expect(silenceDeadline(9000, 3000)).toBe(9000 + SILENCE_MS);
  });
});

describe('grosse Eingaben in Teilen', () => {
  it('eine kleine bleibt ganz, eine leere ergibt keinen Teil', () => {
    expect(splitInput('dir\r')).toEqual(['dir\r']);
    expect(splitInput('')).toEqual([]);
  });

  it('jeder Teil ist als JSON höchstens 64 KB gross, zusammen ergeben sie genau die Eingabe', () => {
    const cases = [
      'a'.repeat(1024 * 1024),
      '\x1b[200~' + 'Zeile mit Ümlaut und "Anführung"\r\n'.repeat(40_000) + '\x1b[201~',
      '\u0001\u0002'.repeat(70_000),
      '🎉'.repeat(50_000),
    ];
    for (const data of cases) {
      const parts = splitInput(data);
      expect(parts.length).toBeGreaterThan(1);
      expect(parts.join('')).toBe(data);
      for (const part of parts) {
        expect(Buffer.byteLength(JSON.stringify(part), 'utf8')).toBeLessThanOrEqual(INPUT_PART_BYTES + 2);
        // Kein Teil endet mitten in einem Surrogat-Paar.
        const last = part.charCodeAt(part.length - 1);
        expect(last >= 0xd800 && last <= 0xdbff).toBe(false);
      }
    }
  });
});
