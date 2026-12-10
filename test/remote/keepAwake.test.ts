import { describe, expect, it, vi } from 'vitest';
import { guestState, readGuestState } from '../../src/main/remote/guestState';
import { STATE_INTERVAL_MS } from '../../src/main/remote/hostSide';
import { INPUT_CHECK_MS } from '../../src/main/workspace/keepAwakeReasons';
import type { HostKeepAwake } from '../../src/shared/remoteComputers';
import type { KeepAwakeState, WorkspaceSnapshot } from '../../src/shared/types';
import { startWorkspace } from '../support/harness';
import { TestNetwork, type TestMachine } from '../support/remoteNetwork';

// Wachhalten durch die Freigabe und Aussetzen durch einen Gast (Ticket 70) mit zwei Rechnern: Workspace-Kerne mit der
// echten Fernsteuerung, Gastgeber- und Gast-Seite und den Regeln des Vermittlers im Arbeitsspeicher; die Ports
// Wachhalten und Energie sind nachgemacht. Der Gast schickt „Wach halten“ wie der Umschalter (`pauseKeepAwake`) und
// liest Stand und Grund aus seiner Liste der Rechner.

vi.setConfig({ testTimeout: 60_000 });

const SECOND = 1000;

interface Scene {
  net: TestNetwork;
  home: TestMachine;
  notebook: TestMachine;
}

/** Zuhause mit Freigabe, das Notebook damit gekoppelt; beide verbunden, der Stand ist beim Notebook. */
async function scene(): Promise<Scene> {
  const net = new TestNetwork();
  const home = await net.machine('Zuhause', { relay: true });
  const notebook = await net.machine('Notebook');
  home.command({ type: 'setSharing', on: true });
  await net.settle();
  await net.pair(home, notebook);
  await net.advance(STATE_INTERVAL_MS);
  return { net, home, notebook };
}

/** Was der Umschalter des Notebooks über das Wachhalten von Zuhause weiss. */
function seen(s: Scene): HostKeepAwake | undefined {
  return s.notebook.sides.guest.computers().computers.find((c) => c.id === s.home.id)?.awake;
}

/** „Wach halten“ im Umschalter des Notebooks aus (`pause`) oder ein, bis der neue Stand zurück ist. */
async function toggle(s: Scene, pause: boolean): Promise<void> {
  s.notebook.sides.guest.command(s.home.id, { type: 'pauseKeepAwake', pause });
  await s.net.advance(STATE_INTERVAL_MS);
}

function level(s: Scene): string | undefined {
  return s.home.workspace.keepAwake.levels.at(-1);
}

function state(s: Scene): KeepAwakeState {
  return s.home.workspace.snapshot().keepAwake;
}

/** Was von den Einstellungen gespeichert ist: Zustand des Kerns und Datei der Fernsteuerung. */
function stored(s: Scene): string {
  return JSON.stringify({ state: s.home.workspace.storedState().settings, remote: s.home.storage.file });
}

describe('Wachhalten durch die Freigabe mit zwei Rechnern', () => {
  it('die Freigabe hält Zuhause wach; das Notebook sieht Stand und Grund', async () => {
    const s = await scene();
    expect(level(s)).toBe('system');
    expect(seen(s)).toEqual({ kind: 'awake' });

    s.home.energy.setPower('battery');
    await s.net.advance(STATE_INTERVAL_MS);
    expect(level(s)).toBe('off');
    expect(seen(s)).toEqual({ kind: 'idle', why: 'battery' });

    s.home.energy.setPower('ac');
    s.home.command({ type: 'setSharingKeepAwake', on: false });
    await s.net.advance(STATE_INTERVAL_MS);
    expect(level(s)).toBe('off');
    expect(seen(s)).toEqual({ kind: 'idle', why: 'off' });
    expect(s.home.storage.file?.keepAwake).toBe(false);

    s.home.workspace.workspace.updateSettings({ keepAwake: true });
    await s.net.advance(STATE_INTERVAL_MS);
    expect(level(s)).toBe('system');
    expect(seen(s)).toEqual({ kind: 'awake' });

    s.home.command({ type: 'setSharingKeepAwake', on: true });
    await s.net.settle();
    expect(s.home.storage.file?.keepAwake).toBeUndefined();
  });

  it('die Einstellung übersteht einen Neustart', async () => {
    const s = await scene();
    s.home.command({ type: 'setSharingKeepAwake', on: false });
    await s.home.restart();
    await s.net.advance(STATE_INTERVAL_MS);
    expect(s.home.machines.keepAwake).toBe(false);
    expect(level(s)).toBe('off');
  });
});

describe('Aussetzen durch einen Gast', () => {
  it('ohne Steuerung; hebt beide Gründe auf, nur im Arbeitsspeicher; das Notebook sieht es', async () => {
    const s = await scene();
    s.home.workspace.workspace.updateSettings({ keepAwake: true, keepAwakeMode: 'display' });
    await s.net.settle();
    const before = stored(s);
    expect(s.home.workspace.workspace.controller()).toEqual({ side: 'local' });

    await toggle(s, true);

    expect(level(s)).toBe('off');
    expect(state(s)).toEqual({ level: 'off', sharing: 'awake', pausedBy: 'Notebook' });
    expect(seen(s)).toEqual({ kind: 'paused' });
    expect(stored(s)).toBe(before);
    expect(s.home.workspace.snapshot().settings).toMatchObject({ keepAwake: true, keepAwakeMode: 'display' });
    expect(s.home.machines).toMatchObject({ sharing: true, keepAwake: true });
  });

  it('Ende 1: ein Gast schaltet „Wach halten“ wieder ein', async () => {
    const s = await scene();
    await toggle(s, true);
    await toggle(s, false);
    expect(s.home.workspace.keepAwake.levels).toEqual(['off', 'system', 'off', 'system']);
    expect(seen(s)).toEqual({ kind: 'awake' });
  });

  it('Ende 2: nach dem nächsten Aufwachen benutzt jemand den Rechner; ein Aufwachen ohne Eingabe zählt nicht', async () => {
    const s = await scene();
    await toggle(s, true);

    // Windows weckt Zuhause für Updates, niemand benutzt es; danach schläft es wieder ein.
    s.home.energy.suspend();
    s.home.energy.resume();
    await s.net.advance(30 * SECOND);
    expect(state(s).pausedBy).toBe('Notebook');
    expect(level(s)).toBe('off');
    expect(seen(s)).toEqual({ kind: 'paused' });

    // Beim nächsten Aufwachen setzt sich jemand an den Rechner.
    s.home.energy.suspend();
    s.home.energy.resume();
    s.home.energy.used = true;
    await s.net.advance(INPUT_CHECK_MS + STATE_INTERVAL_MS);
    expect(state(s).pausedBy).toBeNull();
    expect(level(s)).toBe('system');
    expect(seen(s)).toEqual({ kind: 'awake' });
  });

  it('Ende 3: jemand am Rechner holt die Steuerung zurück', async () => {
    const s = await scene();
    s.notebook.sides.guest.setShown(s.home.id, true, true);
    s.notebook.sides.guest.command(s.home.id, { type: 'takeControl' });
    await s.net.advance(STATE_INTERVAL_MS);
    await toggle(s, true);
    expect(s.home.workspace.workspace.controller()).toMatchObject({ side: 'guest', name: 'Notebook' });
    expect(level(s)).toBe('off');

    s.home.workspace.workspace.reclaimControl();
    await s.net.advance(STATE_INTERVAL_MS);
    expect(state(s).pausedBy).toBeNull();
    expect(level(s)).toBe('system');
    expect(seen(s)).toEqual({ kind: 'awake' });
  });

  it('Ende 4: jemand schaltet am Rechner das Wachhalten von Hand ein (aus und wieder ein, falls es an ist)', async () => {
    const s = await scene();
    s.home.workspace.workspace.updateSettings({ keepAwake: true });
    await toggle(s, true);
    s.home.workspace.workspace.updateSettings({ keepAwake: false });
    expect(state(s).pausedBy).toBe('Notebook');
    s.home.workspace.workspace.updateSettings({ keepAwake: true });
    await s.net.advance(STATE_INTERVAL_MS);
    expect(state(s).pausedBy).toBeNull();
    expect(level(s)).toBe('system');
    expect(seen(s)).toEqual({ kind: 'awake' });
  });

  it('Ende 5: die Freigabe geht aus; wieder an, hält sie wieder wach', async () => {
    const s = await scene();
    await toggle(s, true);
    s.home.command({ type: 'setSharing', on: false });
    await s.net.settle();
    expect(state(s)).toEqual({ level: 'off', sharing: 'off', pausedBy: null });

    s.home.command({ type: 'setSharing', on: true });
    await s.net.advance(5 * SECOND);
    expect(level(s)).toBe('system');
    expect(seen(s)).toEqual({ kind: 'awake' });
  });

  it('Ende 6: THub startet neu', async () => {
    const s = await scene();
    await toggle(s, true);
    await s.home.restart();
    await s.net.advance(5 * SECOND);
    expect(state(s)).toEqual({ level: 'system', sharing: 'awake', pausedBy: null });
    expect(s.home.workspace.keepAwake.levels).toEqual(['off', 'system']);
    expect(seen(s)).toEqual({ kind: 'awake' });
  });

  it('ein Abbruch der Verbindung ändert das Aussetzen nicht; nach dem Verbinden sieht das Notebook es wieder', async () => {
    const s = await scene();
    await toggle(s, true);
    s.notebook.strand.cut();
    await s.net.advance(10 * SECOND);
    expect(state(s).pausedBy).toBe('Notebook');
    expect(level(s)).toBe('off');
    await s.net.advance(60 * SECOND);
    expect(seen(s)).toEqual({ kind: 'paused' });
    await toggle(s, false);
    expect(level(s)).toBe('system');
  });

  it('auf Akku sieht das Notebook „auf Akku“, auch während ausgesetzt ist; am Netzteil wieder „ausgesetzt“', async () => {
    const s = await scene();
    await toggle(s, true);
    s.home.energy.setPower('battery');
    await s.net.advance(STATE_INTERVAL_MS);
    expect(seen(s)).toEqual({ kind: 'idle', why: 'battery' });
    s.home.energy.setPower('ac');
    await s.net.advance(STATE_INTERVAL_MS);
    expect(seen(s)).toEqual({ kind: 'paused' });
    expect(level(s)).toBe('off');
  });

  it('ein Rechner, den das Notebook nicht erreicht, hat keinen Eintrag „Wach halten“', async () => {
    const s = await scene();
    s.home.stop();
    await s.net.advance(5 * SECOND);
    expect(seen(s)).toBeUndefined();
  });
});

describe('Stand für einen Gast: Wachhalten', () => {
  const base = (): WorkspaceSnapshot => startWorkspace().snapshot();
  const withState = (keepAwake: KeepAwakeState, hand = false): WorkspaceSnapshot => {
    const snapshot = base();
    return { ...snapshot, keepAwake, settings: { ...snapshot.settings, keepAwake: hand } };
  };

  it.each([
    [{ level: 'system', sharing: 'awake', pausedBy: null }, false, { kind: 'awake' }],
    [{ level: 'display', sharing: 'off', pausedBy: null }, true, { kind: 'awake' }],
    [{ level: 'off', sharing: 'awake', pausedBy: 'Notebook' }, false, { kind: 'paused' }],
    [{ level: 'off', sharing: 'off', pausedBy: 'Notebook' }, true, { kind: 'paused' }],
    [{ level: 'off', sharing: 'battery', pausedBy: 'Notebook' }, false, { kind: 'idle', why: 'battery' }],
    [{ level: 'off', sharing: 'battery', pausedBy: null }, false, { kind: 'idle', why: 'battery' }],
    [{ level: 'off', sharing: 'failed', pausedBy: null }, false, { kind: 'idle', why: 'failed' }],
    [{ level: 'off', sharing: 'off', pausedBy: null }, false, { kind: 'idle', why: 'off' }],
  ] as const)('%o, von Hand %s: %o, ohne Namen dessen, der ausgesetzt hat', (keepAwake, hand, expected) => {
    const state = guestState(withState({ ...keepAwake }, hand));
    expect(state.awake).toEqual(expected);
    expect(JSON.stringify(state)).not.toContain('Notebook');
    expect(readGuestState(JSON.parse(JSON.stringify(state)))?.awake).toEqual(expected);
  });

  it('beim Gast gelesen wie Daten von aussen: Unbrauchbares fällt weg, der Rest des Stands bleibt', () => {
    const state = JSON.parse(JSON.stringify(guestState(base()))) as Record<string, unknown>;
    for (const awake of [{ kind: 'wach' }, { kind: 'idle', why: 'müde' }, 'awake', null, { kind: 'idle' }]) {
      const read = readGuestState({ ...state, awake });
      expect(read).not.toBeNull();
      expect(read).not.toHaveProperty('awake');
    }
    expect(readGuestState({ ...state, awake: { kind: 'paused', extra: 'x' } })?.awake).toEqual({ kind: 'paused' });
  });
});
