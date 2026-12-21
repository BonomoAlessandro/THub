import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ENTER_LIMIT_MS, KEY_REPEAT_MS, PROBLEM_MS, VoiceKeys, type OverlayContent } from '../../src/main/voiceKeys';
import { createGlobalKeys, followTestFile, TestModeKeys } from '../../src/main/voiceKeysPort';
import {
  createVoiceOverlay,
  OVERLAY_SIZE,
  overlayHash,
  overlayPosition,
  overlayWindowOptions,
} from '../../src/main/voiceOverlay';
import type { DictationEnd, DictationState, SubmitResult } from '../../src/shared/types';
import { FakeClock } from '../support/fakes';

// Die Taste für die Sprachaufnahme in ganz Windows (Ticket 83): wann welche Taste angemeldet ist, was das Anzeigefenster
// zeigt, und der Riegel für den Testmodus. Hier und in Test-Apps wird nie eine echte Taste angemeldet.

const SETTINGS = { voiceButton: true, voiceKey: 'F9', voiceKeyGlobal: true };

/** THub im Hintergrund, mit gewählter Taste. */
function setup(settings: Partial<typeof SETTINGS> = {}) {
  const clock = new FakeClock();
  const keys = new TestModeKeys(() => undefined);
  const shown: (OverlayContent | null)[] = [];
  const calls: string[] = [];
  const voice = new VoiceKeys({
    keys,
    overlay: { show: (content) => shown.push(content) },
    clock,
    press: () => calls.push('press'),
    submit: () => {
      // Beim Abschicken ist Enter schon wieder frei.
      calls.push(`submit ${keys.registered.has('Enter') ? 'angemeldet' : 'frei'}`);
    },
    tabName: (tabId) => `Tab ${tabId}`,
  });
  voice.settingsChanged({ ...SETTINGS, ...settings });
  const start = (tabId = 'a'): void => voice.dictation({ phase: 'starting', run: 1, tabId });
  const end = (reason: DictationEnd): void =>
    voice.dictation({ phase: 'ended', run: 1, tabId: 'a', reason, recorded: true, sent: 9 });
  const submitted = (result: SubmitResult): void => voice.dictation({ phase: 'submitted', run: 1, tabId: 'a', result });
  return {
    clock,
    keys,
    voice,
    calls,
    start,
    end,
    submitted,
    registered: () => [...keys.registered.keys()],
    overlay: () => shown.at(-1) ?? null,
  };
}

describe('Taste anmelden', () => {
  it('nur im Hintergrund, mit gewählter Taste und eingeschaltetem Knopf', () => {
    const s = setup();
    expect(s.registered()).toEqual(['F9']);
    s.voice.foregroundChanged(true);
    expect(s.registered()).toEqual([]);
    s.voice.foregroundChanged(false);
    expect(s.registered()).toEqual(['F9']);
    s.voice.settingsChanged({ ...SETTINGS, voiceKey: 'Ctrl+Alt+M' });
    expect(s.registered()).toEqual(['Ctrl+Alt+M']);
    for (const off of [{ voiceKey: '' }, { voiceKeyGlobal: false }, { voiceButton: false }, { voiceKey: 'Pause' }]) {
      s.voice.settingsChanged({ ...SETTINGS, ...off });
      expect(s.registered(), JSON.stringify(off)).toEqual([]);
    }
    s.voice.settingsChanged(SETTINGS);
    s.start();
    s.voice.stop();
    expect(s.registered()).toEqual([]);
    expect(s.overlay()).toBeNull();
    // Nach dem Beenden meldet nichts mehr eine an.
    s.voice.settingsChanged(SETTINGS);
    s.start();
    s.voice.foregroundChanged(false);
    expect(s.registered()).toEqual([]);
  });

  it('gehalten zählt sie einmal, ein neuer Druck nach einer Pause wieder', () => {
    const s = setup();
    s.keys.press('F9');
    s.clock.advance(1000);
    for (let i = 0; i < 50; i++) {
      s.keys.press('F9');
      s.clock.advance(33);
    }
    expect(s.calls).toEqual(['press']);
    s.clock.advance(KEY_REPEAT_MS);
    s.keys.press('F9');
    expect(s.calls).toEqual(['press', 'press']);
  });

  it('gehört sie einem anderen Programm, sagt es der Stand; im Hintergrund versucht es THub später wieder', () => {
    const s = setup({ voiceKey: '' });
    expect(s.voice.status()).toBe('none');
    s.keys.taken.add('F9');
    s.voice.settingsChanged(SETTINGS);
    expect(s.voice.status()).toBe('taken');
    s.voice.foregroundChanged(true);
    expect(s.voice.status()).toBe('taken');
    s.keys.taken.clear();
    // Im Vordergrund meldet THub sie nur für einen Augenblick an, um es zu erfahren.
    expect(s.voice.status()).toBe('free');
    expect(s.registered()).toEqual([]);
    s.voice.foregroundChanged(false);
    expect(s.registered()).toEqual(['F9']);
    expect(s.voice.status()).toBe('free');
    s.voice.settingsChanged({ ...SETTINGS, voiceKey: 'Pause' });
    expect(s.voice.status()).toBe('windowOnly');
  });
});

describe('Enter gehört nur während einer Aufnahme THub', () => {
  it('im Hintergrund vom Beginn bis zum ersten Druck, dann sofort wieder den anderen', () => {
    const s = setup();
    expect(s.registered()).not.toContain('Enter');
    s.start();
    expect(s.registered()).toContain('Enter');
    s.voice.dictation({ phase: 'recording', run: 1, tabId: 'a' });
    expect(s.registered()).toContain('Enter');
    expect(s.keys.press('Enter')).toBe(true);
    expect(s.calls).toEqual(['submit frei']);
    expect(s.registered()).not.toContain('Enter');
    expect(s.keys.press('Enter')).toBe(false);
    // Auch nicht, solange der Kern das Ende noch nicht gemeldet hat.
    s.voice.dictation({ phase: 'recording', run: 1, tabId: 'a' });
    expect(s.registered()).not.toContain('Enter');
    s.end('enter');
    s.submitted('sent');
    expect(s.registered()).toEqual(['F9']);
    // Die nächste Aufnahme bekommt es wieder.
    s.start();
    expect(s.registered()).toContain('Enter');
  });

  it('nach jedem Ende ist es frei, auch nach Fehler, Absturz der Oberfläche, Tabwechsel und Beenden', () => {
    const reasons: DictationEnd[] = [
      'stopped', 'input', 'tab', 'waiting', 'claude', 'closed', 'control', 'setting', 'enter', 'limit', 'notStarted', 'lost', 'reload',
    ];
    for (const reason of reasons) {
      const s = setup();
      s.start();
      s.end(reason);
      expect(s.registered(), reason).toEqual(['F9']);
    }
  });

  it('kommt THub nach vorne, ist es frei; geht es zurück in den Hintergrund, gehört es wieder THub', () => {
    const s = setup();
    s.start();
    s.voice.foregroundChanged(true);
    expect(s.registered()).toEqual([]);
    s.voice.foregroundChanged(false);
    expect(s.registered().sort()).toEqual(['Enter', 'F9']);
  });

  it('die Grenze im Hauptprozess gibt es frei, auch wenn das Ende nie gemeldet wird', () => {
    const s = setup();
    s.start();
    s.clock.advance(ENTER_LIMIT_MS - 1);
    expect(s.registered()).toContain('Enter');
    s.clock.advance(1);
    expect(s.registered()).not.toContain('Enter');
    s.voice.foregroundChanged(true);
    s.voice.foregroundChanged(false);
    expect(s.registered()).not.toContain('Enter');
  });

  it('wirkt die Taste nicht in anderen Programmen, bleibt ihnen auch Enter; zu sehen ist die Aufnahme trotzdem', () => {
    for (const off of [{ voiceKey: '' }, { voiceKeyGlobal: false }, { voiceKey: 'Pause' }]) {
      const s = setup(off);
      s.start();
      expect(s.registered(), JSON.stringify(off)).toEqual([]);
      expect(s.overlay()).toMatchObject({ kind: 'starting' });
      // Schaltet der Nutzer es während der Aufnahme ein oder aus, gilt es sofort.
      s.voice.settingsChanged(SETTINGS);
      expect(s.registered().sort()).toEqual(['Enter', 'F9']);
      s.voice.settingsChanged({ ...SETTINGS, ...off });
      expect(s.registered()).toEqual([]);
    }
    const other = setup({ voiceKey: '' });
    other.keys.taken.add('F9');
    other.voice.settingsChanged(SETTINGS);
    other.start();
    expect(other.registered(), 'gehört einem anderen Programm').toEqual([]);
  });
});

describe('Anzeigefenster', () => {
  it('zeigt den Verlauf mit dem Namen des Tabs und verschwindet am Ende', () => {
    const s = setup();
    expect(s.overlay()).toBeNull();
    s.start();
    expect(s.overlay()).toEqual({ kind: 'starting', text: 'Aufnahme beginnt', tab: 'Tab a' });
    s.voice.dictation({ phase: 'recording', run: 1, tabId: 'a' });
    expect(s.overlay()).toEqual({ kind: 'recording', text: 'Claude hört zu', tab: 'Tab a' });
    s.end('enter');
    expect(s.overlay()).toMatchObject({ kind: 'sending', text: 'Wird abgeschickt' });
    s.submitted('sent');
    expect(s.overlay()).toBeNull();
    s.start();
    s.end('stopped');
    expect(s.overlay()).toBeNull();
  });

  it('im Vordergrund nie, auch keinen Grund', () => {
    const s = setup();
    s.voice.foregroundChanged(true);
    s.start();
    s.end('lost');
    expect(s.overlay()).toBeNull();
    s.voice.missed('noTab');
    expect(s.overlay()).toBeNull();
    s.voice.foregroundChanged(false);
    expect(s.overlay()).toBeNull();
  });

  it('nennt für ein paar Sekunden, warum es nicht geht', () => {
    const cases: [(s: ReturnType<typeof setup>) => void, RegExp][] = [
      [(s) => s.voice.missed('noTab'), /kein Claude-Tab/],
      [(s) => s.voice.missed('waiting'), /wartet auf eine Antwort/],
      [(s) => s.voice.missed('notNow'), /keine Eingabe an/],
      [(s) => s.voice.dictation({ phase: 'refused', tabId: 'a', reason: 'notReady' }), /nicht bereit/],
      [(s) => s.voice.dictation({ phase: 'refused', tabId: 'a', reason: 'blocked' }), /keine Eingabe an/],
      [(s) => (s.start(), s.end('waiting')), /wartet/],
      [(s) => (s.start(), s.end('notStarted')), /nicht zu hören begonnen/],
      [(s) => (s.start(), s.end('enter'), s.submitted('late')), /nicht fertig, nichts abgeschickt/],
      [(s) => (s.start(), s.end('enter'), s.submitted('empty')), /^Kein neuer Text, THub hat nichts abgeschickt$/],
    ];
    for (const [way, text] of cases) {
      const s = setup();
      way(s);
      expect(s.overlay()).toMatchObject({ kind: 'problem', text: expect.stringMatching(text) });
      s.clock.advance(PROBLEM_MS);
      expect(s.overlay()).toBeNull();
      expect(s.clock.pendingTimers()).toBe(0);
    }
  });

  it('hat Claude den Text mit `autoSubmit` selbst abgeschickt, steht kein Grund da', () => {
    const s = setup();
    s.start();
    s.end('enter');
    s.submitted('taken');
    expect(s.overlay()).toBeNull();
  });

  it('eine neue Aufnahme löst den Grund ab', () => {
    const s = setup();
    s.voice.missed('noTab');
    s.start();
    s.clock.advance(PROBLEM_MS);
    expect(s.overlay()).toMatchObject({ kind: 'starting' });
  });

  it('nimmt nie den Fokus, steht in keiner Taskleiste und ist abgeschottet', () => {
    expect(overlayWindowOptions()).toMatchObject({
      show: false,
      focusable: false,
      skipTaskbar: true,
      type: 'toolbar',
      alwaysOnTop: true,
      frame: false,
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    expect(overlayWindowOptions().webPreferences).not.toHaveProperty('preload');
    expect(overlayPosition({ x: 1920, y: 0, width: 1920, height: 1040 })).toEqual({
      x: 1920 + (1920 - OVERLAY_SIZE.width) / 2,
      y: 1040 - OVERLAY_SIZE.height - 24,
    });
    const hash = overlayHash({ kind: 'recording', text: 'Claude hört zu', tab: '<b>#&' }, 'dark');
    expect(JSON.parse(decodeURIComponent(hash))).toEqual({ kind: 'recording', text: 'Claude hört zu', tab: '<b>#&', theme: 'dark' });
  });

  it('wird ohne Fokus gezeigt, lässt Klicks durch und lädt nur die eigene Seite', () => {
    const calls: string[] = [];
    const win = {
      isDestroyed: () => false,
      isVisible: () => calls.includes('showInactive') && !calls.includes('hide'),
      hide: () => calls.push('hide'),
      showInactive: () => calls.push('showInactive'),
      show: () => calls.push('show'),
      focus: () => calls.push('focus'),
      setBounds: () => calls.push('setBounds'),
      setIgnoreMouseEvents: (on: boolean) => calls.push(`ignoreMouse ${on}`),
      setAlwaysOnTop: () => undefined,
      loadFile: (page: string) => (calls.push(`load ${page}`), Promise.resolve()),
      webContents: { on: (name: string) => calls.push(`on ${name}`), setWindowOpenHandler: () => calls.push('windowOpen') },
    };
    const overlay = createVoiceOverlay({
      testMode: false,
      createWindow: () => win as never,
      screen: () => ({
        getCursorScreenPoint: () => ({ x: 5, y: 5 }),
        getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 1000, height: 800 } }) as never,
      }),
      page: 'voice.html',
      theme: () => 'dark',
    });
    overlay.show({ kind: 'recording', text: 'Claude hört zu', tab: 'a' });
    overlay.show({ kind: 'sending', text: 'Wird abgeschickt', tab: 'a' });
    expect(calls).toEqual([
      'ignoreMouse true', 'on will-navigate', 'on will-redirect', 'windowOpen',
      'load voice.html', 'setBounds', 'showInactive', 'load voice.html',
    ]);
    overlay.show(null);
    expect(calls.at(-1)).toBe('hide');
  });
});

describe('Riegel für den Testmodus', () => {
  /** Jeder Zugriff scheitert: So fiele auch ein blosses Nachsehen auf. */
  const forbidden = <T extends object>(name: string): T =>
    new Proxy({} as T, {
      get: (_target, key) => {
        throw new Error(`Testmodus: ${name}.${String(key)} darf nie benutzt werden.`);
      },
    });

  it('meldet nie eine Taste bei Windows an und zeigt nie ein Fenster', () => {
    const lines: string[] = [];
    const log = (line: string): void => void lines.push(line);
    const keys = createGlobalKeys({ testMode: true, globalShortcut: forbidden('globalShortcut'), log });
    const createWindow = vi.fn();
    const overlay = createVoiceOverlay({
      testMode: true,
      createWindow,
      screen: () => forbidden('screen'),
      page: 'voice.html',
      theme: () => 'dark',
      log,
    });
    const voice = new VoiceKeys({
      keys,
      overlay,
      clock: new FakeClock(),
      press: () => undefined,
      submit: () => undefined,
      tabName: () => 'proj',
    });
    voice.settingsChanged(SETTINGS);
    const steps: DictationState[] = [
      { phase: 'starting', run: 1, tabId: 'a' },
      { phase: 'recording', run: 1, tabId: 'a' },
      { phase: 'ended', run: 1, tabId: 'a', reason: 'stopped', recorded: true, sent: 1 },
    ];
    for (const state of steps) voice.dictation(state);
    voice.status();
    voice.foregroundChanged(true);
    voice.status();
    voice.stop();
    expect(createWindow).not.toHaveBeenCalled();
    expect(lines).toContain('Testmodus: Taste F9 wäre jetzt angemeldet.');
    expect(lines).toContain('Testmodus: Taste Enter wäre jetzt angemeldet.');
    expect(lines).toContain('Testmodus: Anzeigefenster (recording) „Claude hört zu“ · proj');
    expect(lines.filter((line) => line.endsWith('angemeldet.'))).toHaveLength(lines.filter((line) => line.endsWith('frei.')).length);
  });

  it('im Betrieb gehen sie an Electron; wirft es, gilt die Taste als nicht angemeldet', () => {
    const globalShortcut = { register: vi.fn(() => true), unregister: vi.fn() };
    const keys = createGlobalKeys({ testMode: false, globalShortcut });
    const pressed = (): void => undefined;
    expect(keys.register('F9', pressed)).toBe(true);
    expect(globalShortcut.register).toHaveBeenCalledWith('F9', pressed);
    keys.unregister('F9');
    expect(globalShortcut.unregister).toHaveBeenCalledWith('F9');
    const logError = vi.fn();
    const broken = createGlobalKeys({
      testMode: false,
      globalShortcut: {
        register: () => {
          throw new TypeError('kaputt');
        },
        unregister: () => {
          throw new TypeError('kaputt');
        },
      },
      logError,
    });
    expect(broken.register('F9', pressed)).toBe(false);
    broken.unregister('F9');
    expect(logError).toHaveBeenCalledTimes(2);
  });

  it('gedrückt wird im Testmodus über eine Datei', async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'thub-keys-')), 'keys.txt');
    const keys = new TestModeKeys(() => undefined);
    const seen: string[] = [];
    keys.register('F9', () => seen.push('F9'));
    const stop = followTestFile(file, keys, (front) => seen.push(front ? 'vorne' : 'hinten'));
    fs.writeFileSync(file, 'F9\nvorne\nbelegt F10\n');
    await vi.waitFor(() => expect(seen).toEqual(['F9', 'vorne']));
    expect(keys.register('F10', () => undefined)).toBe(false);
    fs.appendFileSync(file, 'hinten\nF9\nF9');
    await vi.waitFor(() => expect(seen).toEqual(['F9', 'vorne', 'hinten', 'F9']));
    stop();
    fs.rmSync(path.dirname(file), { recursive: true });
  });
});
