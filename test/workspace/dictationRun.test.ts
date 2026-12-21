import { describe, expect, it } from 'vitest';
import {
  Dictation,
  ERASE_WINDOW_MS,
  GAP_MS,
  MAX_RECORDING_MS,
  SUBMIT_LIMIT_MS,
} from '../../src/main/workspace/dictation';
import { REPEAT_DELAY_MS, SPACE_INTERVAL_MS } from '../../src/shared/dictation';
import type { DictationEnd, DictationState, DictationText, SubmitResult } from '../../src/shared/types';
import { FakeClock } from '../support/fakes';

// Der Ablauf einer Aufnahme (Ticket 81) als reine Logik: THub hält für den Nutzer die Leertaste, also Leerzeichen im Muster
// der Tastenwiederholung, solange nichts dagegen spricht. Geprüft wird vor jedem Leerzeichen. Was fehlt, beendet nichts.

function setup() {
  const clock = new FakeClock();
  const writes: { tabId: string; data: string }[] = [];
  const states: DictationState[] = [];
  let blocked: DictationEnd | null = null;
  let eraseBlocked = false;
  let changed = false;
  const dictation = new Dictation({
    clock,
    write: (tabId, data) => writes.push({ tabId, data }),
    blocked: () => blocked,
    eraseBlocked: () => eraseBlocked,
    justChanged: () => changed,
    emit: (state) => states.push(state),
  });
  return {
    clock,
    dictation,
    writes,
    states,
    block: (reason: DictationEnd | null) => (blocked = reason),
    blockErase: (on: boolean) => (eraseBlocked = on),
    change: (on: boolean) => (changed = on),
    enters: () => writes.filter((w) => w.data === '\r').length,
    spaces: () => writes.filter((w) => w.data === ' ').length,
    last: () => states.at(-1),
  };
}

/** Eine Aufnahme, die Claude erkannt hat. */
function recording() {
  const s = setup();
  s.dictation.start('a');
  s.clock.advance(REPEAT_DELAY_MS + 150);
  s.dictation.seen(1, 'recording');
  return s;
}

describe('Takt der Aufnahme', () => {
  it('das erste Leerzeichen kommt sofort, nach einer Pause wie bei einer echten Taste folgen die übrigen im Takt', () => {
    const s = setup();
    s.dictation.start('a');
    expect(s.writes).toEqual([{ tabId: 'a', data: ' ' }]);
    expect(s.states).toEqual([{ phase: 'starting', run: 1, tabId: 'a' }]);
    s.clock.advance(REPEAT_DELAY_MS - 1);
    expect(s.spaces()).toBe(1);
    s.clock.advance(1);
    expect(s.spaces()).toBe(2);
    s.clock.advance(10 * SPACE_INTERVAL_MS);
    expect(s.spaces()).toBe(12);
  });

  it('meldet, dass Claude aufnimmt, und läuft weiter; nie etwas anderes als Leerzeichen', () => {
    const s = recording();
    expect(s.last()).toEqual({ phase: 'recording', run: 1, tabId: 'a' });
    s.clock.advance(30_000);
    expect(s.spaces()).toBeGreaterThan(900);
    expect(s.writes.every((w) => w.data === ' ' && w.tabId === 'a')).toBe(true);
    // Eine zweite gleiche Meldung ändert nichts.
    const count = s.states.length;
    s.dictation.seen(1, 'recording');
    expect(s.states).toHaveLength(count);
  });

  it('der zweite Klick beendet sofort; danach kommt kein Leerzeichen mehr', () => {
    const s = recording();
    const sent = s.spaces();
    s.dictation.stop('stopped');
    expect(s.last()).toEqual({ phase: 'ended', run: 1, tabId: 'a', reason: 'stopped', recorded: true, sent });
    s.clock.advance(60_000);
    expect(s.spaces()).toBe(sent);
    expect(s.clock.pendingTimers()).toBe(0);
    // Noch einmal beenden ändert nichts.
    const count = s.states.length;
    s.dictation.stop('stopped');
    expect(s.states).toHaveLength(count);
  });

  it('nach 10 Minuten ist Schluss', () => {
    const s = recording();
    s.clock.advance(MAX_RECORDING_MS - 1000);
    expect(s.dictation.tabId).toBe('a');
    s.clock.advance(1000);
    expect(s.last()).toMatchObject({ phase: 'ended', reason: 'limit', recorded: true });
    const sent = s.spaces();
    s.clock.advance(10_000);
    expect(s.spaces()).toBe(sent);
  });

  it('nach einer langen Lücke (Ruhezustand) fängt THub nicht von selbst wieder an', () => {
    const s = recording();
    const sent = s.spaces();
    s.clock.jump(GAP_MS + 1);
    s.clock.advance(SPACE_INTERVAL_MS);
    expect(s.last()).toMatchObject({ phase: 'ended', reason: 'lost' });
    expect(s.spaces()).toBe(sent);
  });
});

describe('Was im Bild belegt ist', () => {
  it('ohne jede Meldung läuft die Aufnahme weiter, bis jemand sie beendet, spätestens nach 10 Minuten', () => {
    const s = setup();
    s.dictation.start('a');
    s.clock.advance(MAX_RECORDING_MS - 1000);
    expect(s.dictation.tabId).toBe('a');
    expect(s.states).toEqual([{ phase: 'starting', run: 1, tabId: 'a' }]);
    s.clock.advance(1000 + SPACE_INTERVAL_MS);
    expect(s.last()).toMatchObject({ phase: 'ended', reason: 'limit', recorded: false });
  });

  it('sammeln sich die Leerzeichen als Text, hört Claude nicht zu; hörte es schon zu, hat es aufgehört', () => {
    const never = setup();
    never.dictation.start('a');
    never.clock.advance(600);
    never.dictation.seen(1, 'typing');
    const sent = never.spaces();
    expect(never.last()).toEqual({ phase: 'ended', run: 1, tabId: 'a', reason: 'notStarted', recorded: false, sent });
    never.clock.advance(5000);
    expect(never.spaces()).toBe(sent);

    const again = recording();
    again.dictation.seen(1, 'typing');
    expect(again.last()).toMatchObject({ phase: 'ended', reason: 'lost', recorded: true });
  });

  it('zeigt Claude nicht mehr, dass es zuhört, ist Schluss: Sonst begänne vielleicht die nächste Aufnahme', () => {
    const s = recording();
    s.dictation.seen(1, 'ended');
    expect(s.last()).toMatchObject({ phase: 'ended', reason: 'lost', recorded: true });
    const sent = s.spaces();
    s.clock.advance(60_000);
    expect(s.spaces()).toBe(sent);
  });

  it('ist Claudes Eingabe weg, endet sie wie bei einer Rückfrage, und danach wird nichts entfernt', () => {
    const s = recording();
    s.dictation.seen(1, 'gone');
    expect(s.last()).toMatchObject({ phase: 'ended', reason: 'waiting' });
    s.writes.length = 0;
    s.dictation.erase(1, 3);
    expect(s.writes).toEqual([]);
  });

  it('eine Meldung zu einer früheren Aufnahme zählt nicht', () => {
    const s = recording();
    s.dictation.stop('stopped');
    s.dictation.start('a');
    s.dictation.seen(1, 'recording');
    expect(s.last()).toEqual({ phase: 'starting', run: 2, tabId: 'a' });
    s.dictation.seen(2, 'recording');
    s.dictation.seen(1, 'ended');
    s.dictation.seen(1, 'typing');
    s.dictation.seen(1, 'gone');
    expect(s.dictation.tabId).toBe('a');
  });
});

describe('Was die Aufnahme beendet', () => {
  it('geprüft wird vor jedem Leerzeichen: Nach dem Wechsel kommt keines mehr, auch ohne eigene Meldung', () => {
    for (const reason of ['tab', 'waiting', 'claude', 'closed', 'control', 'setting'] as const) {
      const s = recording();
      const sent = s.spaces();
      s.block(reason);
      s.clock.advance(SPACE_INTERVAL_MS);
      expect(s.last()).toMatchObject({ phase: 'ended', reason });
      expect(s.spaces()).toBe(sent);
    }
  });

  it('mit `check` endet sie schon mit dem Wechsel selbst', () => {
    const s = recording();
    s.dictation.check();
    expect(s.dictation.tabId).toBe('a');
    s.block('waiting');
    s.dictation.check();
    expect(s.last()).toMatchObject({ phase: 'ended', reason: 'waiting' });
    expect(s.clock.pendingTimers()).toBe(0);
    expect(s.dictation.busy).toBe(false);
  });

  it('eine Eingabe im Tab beendet sie; eine in einem anderen Tab nicht', () => {
    const s = recording();
    s.dictation.input('b');
    expect(s.dictation.tabId).toBe('a');
    s.dictation.input('a');
    expect(s.last()).toMatchObject({ phase: 'ended', reason: 'input' });
  });

  it('eine neue Aufnahme beendet die laufende zuerst', () => {
    const s = recording();
    s.dictation.start('b');
    expect(s.states.slice(-2)).toEqual([
      expect.objectContaining({ phase: 'ended', run: 1, tabId: 'a' }),
      { phase: 'starting', run: 2, tabId: 'b' },
    ]);
    s.clock.advance(REPEAT_DELAY_MS);
    expect(s.writes.slice(-2).every((w) => w.tabId === 'b')).toBe(true);
  });

  it('ein Empfänger, der beim Melden schon wieder beendet, löst kein Leerzeichen mehr aus', () => {
    const clock = new FakeClock();
    const writes: string[] = [];
    const dictation: Dictation = new Dictation({
      clock,
      write: (_tabId, data) => writes.push(data),
      blocked: () => null,
      eraseBlocked: () => false,
      justChanged: () => false,
      emit: (state) => {
        if (state.phase === 'starting') dictation.stop('stopped');
      },
    });
    dictation.start('a');
    clock.advance(1000);
    expect(writes).toEqual([]);
  });
});

describe('Eigene Leerzeichen entfernen', () => {
  /** Eine Aufnahme, die nie begann. */
  function notStarted() {
    const s = setup();
    s.dictation.start('a');
    s.clock.advance(1000);
    s.dictation.seen(1, 'typing');
    const sent = s.spaces();
    s.writes.length = 0;
    return { ...s, sent };
  }

  it('höchstens so viele, wie THub geschickt hat, auch in mehreren Schritten', () => {
    const s = notStarted();
    s.dictation.erase(1, 3);
    expect(s.writes).toEqual([{ tabId: 'a', data: '\x7f'.repeat(3) }]);
    s.dictation.erase(1, 10_000);
    expect(s.writes.map((w) => w.data.length).reduce((a, b) => a + b, 0)).toBe(s.sent);
    s.dictation.erase(1, 1);
    expect(s.writes).toHaveLength(2);
  });

  it('entfernt er nichts (mehr), sagt er es: Die Oberfläche wartet sonst auf Rücktasten, die nie kommen', () => {
    const closed = { phase: 'closed', run: 1 };
    const typed = notStarted();
    typed.dictation.input('a');
    expect(typed.last()).toEqual(closed);
    typed.states.length = 0;
    typed.dictation.erase(1, 3);
    expect(typed.states).toEqual([closed]);

    const asked = notStarted();
    asked.blockErase(true);
    asked.dictation.erase(1, 3);
    expect(asked.last()).toEqual(closed);

    const done = notStarted();
    done.dictation.erase(1, 10_000);
    expect(done.last()).toMatchObject({ phase: 'ended' });
    done.dictation.erase(1, 1);
    expect(done.last()).toEqual(closed);
    expect(done.writes).toHaveLength(1);

    const late = notStarted();
    expect(late.dictation.busy).toBe(true);
    late.clock.advance(ERASE_WINDOW_MS);
    expect(late.last()).toEqual(closed);
    expect(late.dictation.busy).toBe(false);
    expect(late.clock.pendingTimers()).toBe(0);
  });

  it('nicht nach einer Eingabe des Nutzers, nicht während einer Aufnahme und nicht zu einer anderen', () => {
    const typed = notStarted();
    typed.dictation.input('a');
    typed.dictation.erase(1, 3);
    expect(typed.writes).toEqual([]);

    const other = notStarted();
    other.dictation.erase(7, 3);
    expect(other.writes).toEqual([]);
    other.dictation.start('a');
    other.writes.length = 0;
    other.dictation.erase(1, 3);
    other.dictation.erase(2, 3);
    expect(other.writes).toEqual([]);
  });

  it('nicht, wenn inzwischen eine Rückfrage offen ist oder Claude weg ist', () => {
    const s = notStarted();
    s.blockErase(true);
    s.dictation.erase(1, 3);
    expect(s.writes).toEqual([]);
  });

  it('nur kurz nach dem Ende und nur ganze, positive Zahlen', () => {
    const s = notStarted();
    for (const count of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) s.dictation.erase(1, count);
    expect(s.writes).toEqual([]);
    s.clock.advance(60_000);
    s.dictation.erase(1, 3);
    expect(s.writes).toEqual([]);
  });
});

describe('Enter während der Aufnahme (Ticket 83)', () => {
  /** Enter ist gedrückt und wartet auf Claudes Text. */
  function waiting() {
    const s = recording();
    s.dictation.submit();
    expect(s.last()).toMatchObject({ phase: 'ended', run: 1, reason: 'enter', recorded: true });
    return s;
  }
  const result = (s: ReturnType<typeof setup>): SubmitResult | undefined => {
    const state = s.last();
    return state?.phase === 'submitted' ? state.result : undefined;
  };

  it('beendet sie und schickt nichts, bis der Text dasteht; dann geht genau ein Enter ab', () => {
    const s = waiting();
    const sent = s.writes.length;
    s.clock.advance(5000);
    expect(s.writes).toHaveLength(sent);
    expect(s.dictation.tabId).toBe('a');
    // Ein zweiter Druck, während es wartet, ändert nichts.
    s.dictation.submit();
    s.dictation.text(1, 'ready');
    expect(s.writes.slice(sent)).toEqual([{ tabId: 'a', data: '\r' }]);
    expect(result(s)).toBe('sent');
    s.dictation.text(1, 'ready');
    s.dictation.submit();
    s.clock.advance(60_000);
    expect(s.enters()).toBe(1);
    expect(s.dictation.tabId).toBeNull();
  });

  it('ohne Aufnahme tut es nichts', () => {
    const s = setup();
    s.dictation.submit();
    s.dictation.text(1, 'ready');
    expect(s.writes).toEqual([]);
    expect(s.states).toEqual([]);
  });

  it('kein Text, nicht zugehört, Eingabe weg: Es geht keines ab', () => {
    const cases: [DictationText, SubmitResult][] = [
      ['empty', 'empty'],
      ['cleared', 'empty'],
      ['notHeard', 'notHeard'],
      ['gone', 'waiting'],
    ];
    for (const [text, expected] of cases) {
      const s = waiting();
      s.dictation.text(1, text);
      expect(result(s)).toBe(expected);
      s.dictation.text(1, 'ready');
      expect(s.enters()).toBe(0);
    }
  });

  it('verschwand der Text, hat Claude ihn nur dann selbst abgeschickt, wenn es seither einen Prompt annahm', () => {
    // Auch ein früherer Prompt aus der Warteschlange kann es sein: Dann steht der gesprochene Text noch da und geht ab.
    for (const [text, expected] of [['cleared', 'taken'], ['empty', 'empty'], ['ready', 'sent']] as const) {
      const s = waiting();
      s.dictation.prompted('a');
      s.dictation.text(1, text);
      expect(result(s), text).toBe(expected);
      expect(s.enters(), text).toBe(expected === 'sent' ? 1 : 0);
    }
    const before = recording();
    before.dictation.prompted('a');
    before.dictation.submit();
    before.dictation.prompted('b');
    before.dictation.text(1, 'cleared');
    expect(result(before)).toBe('empty');
  });

  it('geprüft wird im selben Schritt nochmals: Wartet Claude inzwischen oder taugt der Tab nicht mehr, geht keines ab', () => {
    for (const reason of ['waiting', 'tab', 'claude', 'closed', 'control', 'setting'] as const) {
      const s = waiting();
      s.block(reason);
      s.dictation.text(1, 'ready');
      expect(result(s), reason).toBe(reason === 'waiting' ? 'waiting' : 'canceled');
      s.block(null);
      s.dictation.text(1, 'ready');
      expect(s.enters(), reason).toBe(0);
      // Auch ohne Meldung der Oberfläche, sobald sich etwas ändert.
      const checked = waiting();
      checked.block(reason);
      checked.dictation.check();
      expect(result(checked), reason).toBe(reason === 'waiting' ? 'waiting' : 'canceled');
    }
  });

  it('hat sich das Bild eben noch geändert, wartet es auf die nächste Meldung', () => {
    const s = waiting();
    s.change(true);
    s.dictation.text(1, 'ready');
    expect(s.enters()).toBe(0);
    expect(s.dictation.tabId).toBe('a');
    s.change(false);
    s.dictation.text(1, 'ready');
    expect(s.enters()).toBe(1);
  });

  it('eine andere Taste, ein Klick, eine neue Aufnahme, eine Rückfrage und ein Neuladen heben es auf', () => {
    const ways: [string, SubmitResult, (s: ReturnType<typeof setup>) => void][] = [
      ['Taste', 'canceled', (s) => s.dictation.input('a')],
      ['Klick', 'canceled', (s) => s.dictation.stop('stopped')],
      ['Rückfrage', 'waiting', (s) => s.dictation.stop('waiting')],
      ['Neuladen', 'canceled', (s) => s.dictation.stop('reload')],
    ];
    for (const [name, expected, way] of ways) {
      const s = waiting();
      way(s);
      expect(result(s), name).toBe(expected);
      s.dictation.text(1, 'ready');
      s.clock.advance(60_000);
      expect(s.enters(), name).toBe(0);
    }
    const again = waiting();
    again.dictation.start('a');
    again.dictation.text(1, 'ready');
    expect(again.enters()).toBe(0);
    expect(again.last()).toEqual({ phase: 'starting', run: 2, tabId: 'a' });
    // Eine Taste in einem anderen Tab hebt es nicht auf.
    const other = waiting();
    other.dictation.input('b');
    other.dictation.text(1, 'ready');
    expect(other.enters()).toBe(1);
  });

  it('wird Claude nicht fertig, ist nach der Grenze Schluss, ohne Enter', () => {
    const s = waiting();
    s.clock.advance(SUBMIT_LIMIT_MS - 1);
    expect(s.dictation.tabId).toBe('a');
    s.clock.advance(1);
    expect(result(s)).toBe('late');
    s.dictation.text(1, 'ready');
    expect(s.enters()).toBe(0);
    s.clock.advance(60_000);
    expect(s.clock.pendingTimers()).toBe(0);
  });

  it('hörte Claude noch nicht zu, lassen sich die Leerzeichen davor trotzdem entfernen', () => {
    const s = setup();
    s.dictation.start('a');
    s.clock.advance(300);
    s.dictation.submit();
    const sent = s.spaces();
    s.dictation.erase(1, sent);
    expect(s.writes.at(-1)).toEqual({ tabId: 'a', data: '\x7f'.repeat(sent) });
    expect(s.dictation.tabId).toBe('a');
  });
});
