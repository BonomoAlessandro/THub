import { describe, expect, it } from 'vitest';
import { SharedRelease } from '../../src/main/sharedRelease';

// Die Bremse der Oberfläche, die mehrere zugleich gelöst halten (Spiegel, Ticket 66; Aufnahme, Ticket 81).

function setup(window = true) {
  const calls: string[] = [];
  const shared = new SharedRelease(
    () => {
      if (!window) return false;
      calls.push('gelöst');
      return true;
    },
    () => calls.push('gesetzt'),
  );
  return { calls, shared };
}

describe('SharedRelease', () => {
  it('löst mit dem Ersten und setzt erst mit dem Letzten, egal in welcher Reihenfolge', () => {
    for (const order of [
      [0, 1],
      [1, 0],
    ]) {
      const { calls, shared } = setup();
      const restores = [shared.hold(), shared.hold()];
      expect(calls).toEqual(['gelöst']);
      restores[order[0]]();
      expect(calls).toEqual(['gelöst']);
      restores[order[1]]();
      expect(calls).toEqual(['gelöst', 'gesetzt']);
      shared.hold()();
      expect(calls).toEqual(['gelöst', 'gesetzt', 'gelöst', 'gesetzt']);
    }
  });

  it('zweimal zurückgeben zählt einmal und zieht sie einem anderen nicht an', () => {
    const { calls, shared } = setup();
    const first = shared.hold();
    const second = shared.hold();
    first();
    first();
    expect(calls).toEqual(['gelöst']);
    second();
    expect(calls).toEqual(['gelöst', 'gesetzt']);
  });

  it('ohne Fenster gibt es nichts zu lösen und nichts zu setzen', () => {
    const { calls, shared } = setup(false);
    shared.hold()();
    expect(calls).toEqual([]);
  });
});
