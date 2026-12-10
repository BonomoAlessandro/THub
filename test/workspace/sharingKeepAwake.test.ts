import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { INPUT_CHECK_MS } from '../../src/main/workspace/keepAwakeReasons';
import { KeepAwakeError, type KeepAwakeLevel, type PowerSource } from '../../src/main/workspace/ports';
import { FakeEnergy } from '../remote/remoteFakes';
import { MemoryStorage, MemoryTaskStorage } from '../support/fakes';
import { settle, startWorkspace, type TestWorkspace } from '../support/harness';

// Wachhalten aus zwei Gründen (Ticket 70): von Hand wie bisher und durch die Freigabe („nur Rechner“, wenn Freigabe und
// ihre Einstellung an sind und der Rechner am Netzteil hängt oder keinen Akku hat). Der Kern meldet dem Port Wachhalten
// die höhere Stufe; die Tests machen die Ports Wachhalten und Energie nach. Mit zwei Rechnern über den Vermittler prüft
// test/remote/keepAwake.test.ts das Aussetzen durch einen Gast.

const GUEST = 'gast';

/** Ein gespeicherter Zustand der Version 2 mit dieser eigenen Wahl. */
function stateWith(hand: KeepAwakeLevel) {
  return {
    version: 2,
    settings: { defaultCwd: '', keepAwake: hand !== 'off', keepAwakeMode: hand === 'off' ? 'system' : hand },
    tabs: [{ id: 'a', name: 'A', nameIsManual: true, shellId: 'cmd', startCwd: 'C:\\Users\\tester' }],
    activeTabId: 'a',
  };
}

interface Scene {
  h: TestWorkspace;
  energy: FakeEnergy;
}

function start(options: { hand?: KeepAwakeLevel; power?: PowerSource } = {}): Scene {
  const energy = new FakeEnergy();
  energy.source = options.power ?? 'ac';
  const h = startWorkspace({ state: stateWith(options.hand ?? 'off'), energy });
  return { h, energy };
}

/** Freigabe an mit eingeschalteter Einstellung, wie die Fernsteuerung sie meldet. */
function share(h: TestWorkspace, sharing = true, keepAwake = true): void {
  h.workspace.sharingKeepAwake({ sharing, keepAwake });
}

/** Ein verbundener Gast, ohne zu steuern. */
function connectGuest(h: TestWorkspace, id = GUEST, name = 'Notebook'): void {
  h.workspace.connectGuest({ id, name }, () => undefined);
}

/** Der Speicher im Arbeitsspeicher, mit Zählern für Speichern und Schreiben. */
function memory(h: TestWorkspace): MemoryStorage {
  return h.storage as MemoryStorage;
}

/** Die Stufe, die der Port zuletzt gemeldet bekam. */
function portLevel(h: TestWorkspace): KeepAwakeLevel | undefined {
  return h.keepAwake.levels.at(-1);
}

describe('Wachhalten durch die Freigabe: wirksame Stufe', () => {
  const HANDS: KeepAwakeLevel[] = ['off', 'system', 'display'];
  const POWERS: PowerSource[] = ['ac', 'battery', 'none'];
  const cases = HANDS.flatMap((hand) =>
    [false, true].flatMap((sharing) =>
      [false, true].flatMap((setting) => POWERS.map((power) => ({ hand, sharing, setting, power }))),
    ),
  );

  it.each(cases)('von Hand $hand, Freigabe $sharing, Einstellung $setting, Strom $power', ({ hand, sharing, setting, power }) => {
    const { h } = start({ hand, power });
    share(h, sharing, setting);

    const bySharing = sharing && setting && power !== 'battery';
    const expected: KeepAwakeLevel = hand !== 'off' ? hand : bySharing ? 'system' : 'off';
    expect(portLevel(h)).toBe(expected);
    expect(h.snapshot().keepAwake).toEqual({
      level: expected,
      sharing: !sharing || !setting ? 'off' : power === 'battery' ? 'battery' : 'awake',
      pausedBy: null,
    });
    // Die eigene Wahl bleibt, wie sie war.
    expect(h.snapshot().settings.keepAwake).toBe(hand !== 'off');
    expect(h.storedState().settings.keepAwake).toBe(hand !== 'off');
  });

  it('Wechsel des Netzteils: auf Akku nicht mehr, am Netzteil wieder; ohne Akku wie am Netzteil', () => {
    const { h, energy } = start();
    share(h);
    expect(h.keepAwake.levels).toEqual(['off', 'system']);

    energy.setPower('battery');
    expect(h.snapshot().keepAwake).toMatchObject({ level: 'off', sharing: 'battery' });
    energy.setPower('ac');
    energy.setPower('none');
    expect(h.keepAwake.levels).toEqual(['off', 'system', 'off', 'system']);
    expect(h.snapshot().keepAwake).toMatchObject({ level: 'system', sharing: 'awake' });
  });

  it('jede Änderung kommt als Ereignis „keepAwake“ an den eigenen Rechner, nie an einen Gast', () => {
    const { h, energy } = start();
    const guestEvents: string[] = [];
    h.workspace.connectGuest({ id: GUEST, name: 'Notebook' }, (event) => guestEvents.push(event.type));
    share(h);
    energy.setPower('battery');

    expect(h.eventsOfType('keepAwake').map((e) => e.state)).toEqual([
      { level: 'system', sharing: 'awake', pausedBy: null },
      { level: 'off', sharing: 'battery', pausedBy: null },
    ]);
    expect(guestEvents).not.toContain('keepAwake');
  });

  it('auf Akku bleibt die eigene Wahl wirksam', () => {
    const { h, energy } = start({ hand: 'display', power: 'battery' });
    share(h);
    energy.setPower('ac');
    energy.setPower('battery');
    expect(h.keepAwake.levels).toEqual(['display']);
  });
});

describe('Wachhalten durch die Freigabe: keine Lücke beim Wechsel des Grunds', () => {
  it('von Hand aus, während die Freigabe hält: keine Meldung, nie kurz „aus“', () => {
    const { h } = start({ hand: 'system' });
    share(h);
    h.workspace.updateSettings({ keepAwake: false });
    h.workspace.updateSettings({ keepAwake: true });
    h.workspace.updateSettings({ keepAwake: false });

    expect(h.keepAwake.levels).toEqual(['system']);
  });

  it('Freigabe aus, während von Hand an ist: keine Meldung', () => {
    const { h, energy } = start({ hand: 'system' });
    share(h);
    share(h, false);
    share(h);
    energy.setPower('battery');

    expect(h.keepAwake.levels).toEqual(['system']);
  });

  it('„Rechner und Bildschirm“ aus, während die Freigabe hält: direkt auf „nur Rechner“', () => {
    const { h } = start({ hand: 'display' });
    share(h);
    h.workspace.updateSettings({ keepAwake: false });
    h.workspace.updateSettings({ keepAwake: true, keepAwakeMode: 'display' });

    expect(h.keepAwake.levels).toEqual(['display', 'system', 'display']);
  });

  it('die Einstellung der Freigabe aus und wieder an, ohne eigene Wahl: aus und wieder „nur Rechner“', () => {
    const { h } = start();
    share(h);
    share(h, true, false);
    share(h, true, true);

    expect(h.keepAwake.levels).toEqual(['off', 'system', 'off', 'system']);
  });
});

describe('Wachhalten durch die Freigabe: ohne Freigabe unverändert', () => {
  it('ohne Freigabe zählt nur die eigene Wahl, auch wenn sich das Netzteil ändert', () => {
    const { h, energy } = start();
    h.workspace.updateSettings({ keepAwake: true });
    energy.setPower('battery');
    h.workspace.updateSettings({ keepAwakeMode: 'display' });
    energy.setPower('ac');
    h.workspace.updateSettings({ keepAwake: false });

    expect(h.keepAwake.levels).toEqual(['off', 'system', 'display', 'off']);
    expect(h.eventsOfType('keepAwake').map((e) => e.state.sharing)).toEqual(['off', 'off', 'off']);
  });

  it('ohne Port Energie gilt der Rechner als am Netzteil', () => {
    const h = startWorkspace();
    h.workspace.sharingKeepAwake({ sharing: true, keepAwake: true });
    expect(h.keepAwake.levels).toEqual(['off', 'system']);
  });

  it('unbrauchbare Werte ändern nichts', () => {
    const { h } = start();
    h.workspace.sharingKeepAwake({ sharing: 'ja', keepAwake: true } as never);
    h.workspace.sharingKeepAwake(null as never);
    expect(h.keepAwake.levels).toEqual(['off']);
  });
});

describe('Wachhalten aussetzen (im Kern)', () => {
  it('ein verbundener Gast setzt beide Gründe aus, nur im Arbeitsspeicher; die Einstellungen bleiben', () => {
    const { h } = start({ hand: 'display' });
    share(h);
    connectGuest(h);
    const stored = JSON.stringify(h.storedState());
    const saves = memory(h).saves;

    h.workspace.pauseKeepAwake(true, GUEST);

    expect(portLevel(h)).toBe('off');
    expect(h.snapshot().keepAwake).toEqual({ level: 'off', sharing: 'awake', pausedBy: 'Notebook' });
    expect(h.snapshot().settings).toMatchObject({ keepAwake: true, keepAwakeMode: 'display' });
    expect(JSON.stringify(h.storedState())).toBe(stored);
    expect(memory(h).saves).toBe(saves);

    h.workspace.pauseKeepAwake(false, GUEST);
    expect(h.keepAwake.levels).toEqual(['display', 'off', 'display']);
  });

  it('vom eigenen Rechner, von einem unbekannten oder getrennten Gast und mit unbrauchbaren Werten ohne Wirkung', () => {
    const { h } = start();
    share(h);
    h.workspace.pauseKeepAwake(true);
    h.workspace.pauseKeepAwake(true, 'fremd');
    connectGuest(h);
    h.workspace.pauseKeepAwake('ja' as never, GUEST);
    h.workspace.disconnectGuest(GUEST);
    h.workspace.pauseKeepAwake(true, GUEST);

    expect(h.keepAwake.levels).toEqual(['off', 'system']);
  });

  it('ohne Steuerung, und ein Abbruch der Verbindung ändert es nicht', () => {
    const { h } = start();
    share(h);
    connectGuest(h);
    h.workspace.pauseKeepAwake(true, GUEST);
    h.workspace.disconnectGuest(GUEST);

    expect(h.workspace.controller()).toEqual({ side: 'local' });
    expect(h.snapshot().keepAwake.pausedBy).toBe('Notebook');
    expect(portLevel(h)).toBe('off');
  });

  it('endet, wenn jemand am Rechner von Hand einschaltet (aus und wieder ein, falls es an ist)', () => {
    const { h } = start({ hand: 'system' });
    share(h);
    connectGuest(h);
    h.workspace.pauseKeepAwake(true, GUEST);
    // Eine andere Stufe zu wählen, während es an ist, schaltet nicht ein.
    h.workspace.updateSettings({ keepAwakeMode: 'display' });
    expect(h.snapshot().keepAwake.pausedBy).toBe('Notebook');
    h.workspace.updateSettings({ keepAwake: false });
    expect(h.snapshot().keepAwake.pausedBy).toBe('Notebook');
    h.workspace.updateSettings({ keepAwake: true });

    expect(h.snapshot().keepAwake).toEqual({ level: 'display', sharing: 'awake', pausedBy: null });
    expect(h.keepAwake.levels).toEqual(['system', 'off', 'display']);
  });

  it('endet, wenn jemand am Rechner die Steuerung zurückholt; Übernehmen durch einen Gast beendet es nicht', () => {
    const { h } = start();
    share(h);
    connectGuest(h);
    h.workspace.pauseKeepAwake(true, GUEST);
    h.workspace.takeControl(GUEST);
    expect(h.snapshot().keepAwake.pausedBy).toBe('Notebook');
    // Steuert der eigene Rechner schon, gibt es nichts zurückzuholen.
    h.workspace.reclaimControl();

    expect(h.snapshot().keepAwake.pausedBy).toBeNull();
    expect(h.keepAwake.levels).toEqual(['off', 'system', 'off', 'system']);
  });

  it('endet, wenn die Freigabe ausgeht; wieder an hält sie wieder wach', () => {
    const { h } = start();
    share(h);
    connectGuest(h);
    h.workspace.pauseKeepAwake(true, GUEST);
    share(h, false);
    expect(h.snapshot().keepAwake.pausedBy).toBeNull();
    share(h);

    expect(h.keepAwake.levels).toEqual(['off', 'system', 'off', 'system']);
  });

  it('endet, wenn nach dem nächsten Aufwachen jemand den Rechner benutzt; ein Aufwachen ohne Eingabe zählt nicht', () => {
    const { h, energy } = start();
    share(h);
    connectGuest(h);
    h.workspace.pauseKeepAwake(true, GUEST);
    // Eingaben vor dem Aufwachen zählen nicht: Erst nach einem Aufwachen fragt der Kern überhaupt.
    energy.used = true;
    h.clock.advance(10 * INPUT_CHECK_MS);
    expect(energy.inputChecks).toBe(0);

    // Windows weckt ihn für Updates; niemand benutzt ihn, und er schläft wieder ein.
    energy.suspend();
    energy.resume();
    h.clock.advance(20 * INPUT_CHECK_MS);
    expect(energy.inputChecks).toBeGreaterThan(1);
    expect(h.snapshot().keepAwake.pausedBy).toBe('Notebook');
    energy.suspend();

    // Beim nächsten Aufwachen benutzt ihn jemand.
    energy.resume();
    h.clock.advance(INPUT_CHECK_MS);
    expect(h.snapshot().keepAwake.pausedBy).toBe('Notebook');
    energy.used = true;
    h.clock.advance(INPUT_CHECK_MS);

    expect(h.snapshot().keepAwake.pausedBy).toBeNull();
    expect(h.keepAwake.levels).toEqual(['off', 'system', 'off', 'system']);
    // Danach fragt der Kern nicht mehr.
    const checks = energy.inputChecks;
    h.clock.advance(10 * INPUT_CHECK_MS);
    expect(energy.inputChecks).toBe(checks);
  });

  it('endet mit THub: Nach einem Neustart hält die Freigabe wieder wach', async () => {
    const { h } = start();
    share(h);
    connectGuest(h);
    h.workspace.pauseKeepAwake(true, GUEST);

    await h.restart();
    share(h);

    expect(h.snapshot().keepAwake).toEqual({ level: 'system', sharing: 'awake', pausedBy: null });
    expect(h.keepAwake.levels).toEqual(['off', 'system']);
  });

  it('ein Gast schaltet wieder ein, auch ein anderer als der, der ausgesetzt hat', () => {
    const { h } = start();
    share(h);
    connectGuest(h);
    connectGuest(h, 'zweiter', 'Laptop');
    h.workspace.pauseKeepAwake(true, GUEST);
    h.workspace.pauseKeepAwake(false, 'zweiter');

    expect(h.snapshot().keepAwake.pausedBy).toBeNull();
    expect(portLevel(h)).toBe('system');
  });
});

// Ticket 31 und 70: Fehler des Ports, von Hand und durch die Freigabe.
describe('Wachhalten durch die Freigabe: Fehler', () => {
  const denied = (level: KeepAwakeLevel): KeepAwakeError =>
    new KeepAwakeError(`PowerSetRequest(${level}): Windows-Fehler 5`, 'set', 'windows', 5);
  const failOn = (level: KeepAwakeLevel) => (level === 'off' ? undefined : denied(level));
  const errorToasts = (h: TestWorkspace) => h.snapshot().toasts.filter((t) => t.kind === 'keepAwakeError');

  let logged: MockInstance;
  beforeEach(() => {
    logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => logged.mockRestore());

  it('durch die Freigabe ausgelöst: Hinweis zur Freigabe, Freigabe und Einstellungen bleiben, kein neuer Versuch ohne Wechsel', async () => {
    const { h, energy } = start();
    h.keepAwakeFail = failOn;
    share(h);
    await settle();

    expect(errorToasts(h).map((t) => t.failure)).toEqual([{ action: 'on', reason: 'windows', code: 5, sharing: true }]);
    expect(h.snapshot().settings.keepAwake).toBe(false);
    expect(h.snapshot().keepAwake).toEqual({ level: 'off', sharing: 'failed', pausedBy: null });
    expect(h.eventsOfType('settings')).toEqual([]);
    expect(h.keepAwake.levels).toEqual(['off', 'system']);
    // Ohne Wechsel des Grunds kein neuer Versuch, auch nicht durch andere Einstellungen.
    h.workspace.updateSettings({ fontSize: 20 });
    share(h);
    await settle();
    expect(h.keepAwake.levels).toEqual(['off', 'system']);

    // Netzteil ab und wieder an: der nächste Versuch, diesmal mit Erfolg.
    h.keepAwakeFail = null;
    energy.setPower('battery');
    energy.setPower('ac');
    await settle();
    expect(h.keepAwake.levels).toEqual(['off', 'system', 'system']);
    expect(h.snapshot().keepAwake).toEqual({ level: 'system', sharing: 'awake', pausedBy: null });
  });

  it('auch Freigabe aus und wieder an versucht es erneut', async () => {
    const { h } = start();
    h.keepAwakeFail = failOn;
    share(h);
    await settle();
    h.keepAwakeFail = null;
    share(h, false);
    share(h);
    await settle();

    expect(h.keepAwake.levels).toEqual(['off', 'system', 'system']);
    expect(portLevel(h)).toBe('system');
  });

  it('von Hand ausgelöst bei eingeschalteter Freigabe: wie bisher aus und gespeichert, ohne Satz zur Freigabe', async () => {
    const { h } = start();
    share(h);
    await settle();
    h.keepAwakeFail = (level) => (level === 'display' ? denied(level) : undefined);
    h.workspace.updateSettings({ keepAwake: true, keepAwakeMode: 'display' });
    await settle();

    expect(errorToasts(h).map((t) => t.failure)).toEqual([{ action: 'on', reason: 'windows', code: 5 }]);
    expect(h.snapshot().settings).toMatchObject({ keepAwake: false, keepAwakeMode: 'display' });
    expect(h.storedState().settings).toMatchObject({ keepAwake: false, keepAwakeMode: 'display' });
    // Der Port hält nichts mehr wach; auch die Freigabe versucht es erst beim nächsten Wechsel wieder.
    expect(h.keepAwake.levels).toEqual(['off', 'system', 'display']);
    expect(h.snapshot().keepAwake).toEqual({ level: 'off', sharing: 'failed', pausedBy: null });
  });

  it('Aufheben durch die Freigabe gescheitert: Hinweis zur Freigabe; durch die eigene Wahl: wie bisher', async () => {
    const { h, energy } = start();
    share(h);
    await settle();
    h.keepAwakeFail = (level) =>
      level === 'off' ? new KeepAwakeError('PowerClearRequest(system): Windows-Fehler 6', 'clear', 'windows', 6) : undefined;
    energy.setPower('battery');
    await settle();
    expect(errorToasts(h).map((t) => t.failure)).toEqual([{ action: 'off', reason: 'windows', code: 6, sharing: true }]);

    energy.setPower('ac');
    h.workspace.updateSettings({ keepAwake: true });
    share(h, false);
    await settle();
    h.workspace.updateSettings({ keepAwake: false });
    await settle();
    expect(errorToasts(h).map((t) => t.failure)).toEqual([{ action: 'off', reason: 'windows', code: 6 }]);
    expect(h.snapshot().settings.keepAwake).toBe(false);
  });
});

describe('Sichern vor der Rückfrage beim Schliessen', () => {
  it('Zustand und Verlauf aus dem Spiegel, auch wenn die Oberfläche nicht antwortet; danach läuft alles weiter', async () => {
    const { h } = start();
    h.workspace.mirrorTerminals(true);
    h.showAllViews();
    const tab = h.activeTab()!.id;
    h.terminal.output(tab, 'Zeile aus der Shell\r\n');
    h.renderer.answersHistory = false;
    const flushes = memory(h).flushes;

    // Erfüllt sich erst, wenn der Verlauf geschrieben ist (Nacharbeit nach dem Review).
    const saved = await h.workspace.saveNow();
    expect(saved).toBe(true);
    expect(h.storedHistory(tab)?.content).toContain('Zeile aus der Shell');

    expect(memory(h).flushes).toBe(flushes + 1);
    // Nichts ist eingefroren: Befehle wirken weiter.
    const next = h.workspace.createTab();
    expect(h.tabs().map((t) => t.id)).toContain(next);
    h.workspace.renameTab(next, 'Weiter');
    expect(h.storedTab(next)?.name).toBe('Weiter');
  });
});

// Nacharbeit nach dem Review: `saveNow` läuft synchron im Ereignis `close`; es darf nie werfen, sonst käme keine Rückfrage.
describe('Sichern vor der Rückfrage: Fehler und Ablauf', () => {
  let logged: MockInstance;
  beforeEach(() => {
    logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => logged.mockRestore());

  class FailingStorage extends MemoryStorage {
    flush(): void {
      super.flush();
      throw new Error('Platte voll');
    }
  }
  class FailingTasks extends MemoryTaskStorage {
    flush(): void {
      super.flush();
      throw new Error('aufgaben.json gesperrt');
    }
  }

  it('scheitert das Schreiben von Zustand und Aufgaben, wirft es nicht, sichert den Verlauf trotzdem und meldet „nicht gesichert“', async () => {
    const storage = new FailingStorage(stateWith('off'));
    const taskStorage = new FailingTasks();
    const h = startWorkspace({ storage, taskStorage, energy: new FakeEnergy() });
    h.workspace.mirrorTerminals(true);
    h.showAllViews();
    const tab = h.activeTab()!.id;
    h.terminal.output(tab, 'Trotzdem gesichert\r\n');

    let done: Promise<boolean> | undefined;
    expect(() => (done = h.workspace.saveNow())).not.toThrow();
    expect(await done).toBe(false);
    expect(storage.flushes).toBe(1);
    expect(taskStorage.flushes).toBe(1);
    expect(h.storedHistory(tab)?.content).toContain('Trotzdem gesichert');
    expect(logged).toHaveBeenCalledTimes(2);
  });

  it('kommt der Verlauf nicht (Oberfläche antwortet nicht, kein Spiegel), erfüllt es sich nach 2 Sekunden mit „nicht gesichert“', async () => {
    const { h } = start();
    h.showAllViews();
    const tab = h.activeTab()!.id;
    h.terminal.output(tab, 'Ohne Spiegel\r\n');
    h.renderer.answersHistory = false;
    let result: boolean | null = null;
    void h.workspace.saveNow().then((saved) => (result = saved));
    await settle();
    h.clock.advance(1999);
    await settle();
    expect(result).toBeNull();
    h.clock.advance(1);
    await settle();
    expect(result).toBe(false);
  });

  it('ohne geänderten Verlauf sofort fertig; eingefroren nichts', async () => {
    const { h } = start();
    expect(await h.workspace.saveNow()).toBe(true);
    h.workspace.freeze();
    const flushes = memory(h).flushes;
    expect(await h.workspace.saveNow()).toBe(false);
    expect(memory(h).flushes).toBe(flushes);
  });
});
