import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { TabSnapshot, THubApi } from '../../src/shared/types';
import {
  CURSOR_AWAY_MS,
  SteadyVoice,
  VOICE_MIN_HEIGHT,
  VOICE_SETTLE_MS,
  voicePlace,
  voiceTab,
  type VoiceScope,
} from '../../src/renderer/terminal/voicePlacement';
import { fakeComputer } from '../support/fakeComputer';

// Der Sprach-Knopf (Ticket 81) ohne Fenster: in welchem Tab es ihn gibt, wo er steht und dass er ruhig bleibt. Wie er
// aussieht, trifft und klickt, prüft die Test-App (Hinweise aus der Umsetzung im Ticket).

vi.stubGlobal('window', { thub: {} satisfies Partial<THubApi> });
const { TerminalArea } = await import('../../src/renderer/terminal/TerminalArea');
const { VoiceNotice } = await import('../../src/renderer/terminal/VoiceButton');

function tab(overrides: Partial<TabSnapshot> = {}): TabSnapshot {
  return {
    id: 'a',
    name: 'a',
    shellId: 'cmd',
    shellName: 'cmd',
    cwd: 'C:\\',
    process: 'running',
    kind: 'claude',
    status: 'idle',
    paused: false,
    ...overrides,
  };
}

const HERE: VoiceScope = { enabled: true, remote: false, hidden: false, watched: false };

describe('In welchem Tab es den Knopf gibt', () => {
  it('in jedem eigenen Claude-Tab und beim Claude im Aufgaben-Tab, egal, was Claude gerade tut', () => {
    for (const status of ['idle', 'working', 'waiting', 'finished', 'error'] as const) {
      expect(voiceTab(tab({ status }), HERE)?.id).toBe('a');
    }
    expect(voiceTab(tab({ special: 'tasks' }), HERE)?.id).toBe('a');
  });

  it('nicht im normalen Terminal, pausiert, nach dem Ende der Shell und ohne Tab', () => {
    expect(voiceTab(tab({ kind: 'terminal' }), HERE)).toBeNull();
    expect(voiceTab(tab({ paused: true }), HERE)).toBeNull();
    expect(voiceTab(tab({ process: 'exited' }), HERE)).toBeNull();
    expect(voiceTab(undefined, HERE)).toBeNull();
  });

  it('nicht bei einem entfernten Rechner, ausgeschaltet oder verdeckt', () => {
    for (const scope of [{ remote: true }, { enabled: false }, { hidden: true }]) {
      expect(voiceTab(tab(), { ...HERE, ...scope })).toBeNull();
      expect(voiceTab(tab({ special: 'tasks' }), { ...HERE, ...scope })).toBeNull();
    }
  });

  it('steuert ein Gast, nur noch im Aufgaben-Tab: Der gehört immer dem eigenen Rechner', () => {
    expect(voiceTab(tab(), { ...HERE, watched: true })).toBeNull();
    expect(voiceTab(tab({ special: 'tasks' }), { ...HERE, watched: true })?.id).toBe('a');
  });

  it('bevor eine Eingabe zu sehen war, steht kein Knopf da', () => {
    const html = renderToStaticMarkup(
      createElement(TerminalArea, {
        computer: fakeComputer('own'),
        tabs: [tab()],
        activeTabId: 'a',
        fontSize: 14,
        tasks: null,
        voiceButton: true,
      }),
    );
    expect(html).not.toContain('voice-btn');
  });
});

describe('Lage', () => {
  const measures = { cardTop: 44, cardHeight: 600, terminalTop: 57, rowHeight: 16, promptRow: 20 };

  it('mittig auf der Zeile mit dem Zeichen, höher als die Zeile', () => {
    const place = voicePlace(measures);
    expect(place.height).toBe(VOICE_MIN_HEIGHT);
    expect(place.top + place.height / 2).toBe(13 + 20.5 * 16);
  });

  it('bei grosser Schrift so hoch wie die Zeile', () => {
    expect(voicePlace({ ...measures, rowHeight: 40, promptRow: 3 })).toEqual({ top: 13 + 120, height: 40 });
  });

  it('nie ausserhalb der Karte', () => {
    expect(voicePlace({ ...measures, terminalTop: 46, promptRow: 0 }).top).toBe(0);
    expect(voicePlace({ ...measures, promptRow: 36 }).top).toBe(600 - VOICE_MIN_HEIGHT);
    expect(voicePlace({ ...measures, cardHeight: 20, promptRow: 0 })).toEqual({ top: 0, height: 20 });
  });
});

describe('Ruhig bleiben', () => {
  const at = (top: number) => ({ top, height: 36 });

  it('die erste Lage gilt sofort, eine neue erst, wenn sie bleibt', () => {
    const steady = new SteadyVoice();
    expect(steady.measured(null, null, 0)).toBeNull();
    expect(steady.place).toBeNull();
    expect(steady.measured(at(100), true, 10)).toBeNull();
    expect(steady.place).toEqual(at(100));
    expect(steady.present).toBe(true);

    expect(steady.measured(at(84), true, 1000)).toBe(VOICE_SETTLE_MS);
    expect(steady.measured(at(84), true, 1040)).toBe(VOICE_SETTLE_MS - 40);
    expect(steady.place).toEqual(at(100));
    expect(steady.measured(at(84), true, 1000 + VOICE_SETTLE_MS)).toBeNull();
    expect(steady.place).toEqual(at(84));
  });

  it('springt Claude beim Zeichnen kurz weg und zurück, bewegt sich nichts', () => {
    const steady = new SteadyVoice();
    steady.measured(at(100), true, 0);
    for (let now = 10; now < 5000; now += 60) {
      steady.measured(now % 120 === 10 ? at(40) : null, now % 120 === 10 ? false : null, now);
      steady.measured(at(100), true, now + 30);
      expect(steady.place).toEqual(at(100));
      expect(steady.present).toBe(true);
    }
  });

  it('ohne Eingabe im Bild bleibt er stehen und ist nicht bedienbar, bis sie wieder da ist', () => {
    const steady = new SteadyVoice();
    steady.measured(at(100), true, 0);
    steady.measured(null, null, 1000);
    expect(steady.present).toBe(true);
    steady.measured(null, null, 1000 + VOICE_SETTLE_MS);
    expect([steady.place, steady.present]).toEqual([at(100), false]);
    expect(steady.measured(null, null, 2100)).toBeNull();
    steady.measured(at(100), true, 3000);
    steady.measured(at(100), true, 3000 + VOICE_SETTLE_MS);
    expect(steady.present).toBe(true);
  });

  it('steht der Cursor dauerhaft nicht in der Eingabe, wird er blass; kurz beim Zeichnen nicht', () => {
    const steady = new SteadyVoice();
    steady.measured(at(100), true, 0);
    // Claude zeichnet: Der Cursor ist immer wieder weg, nie länger als eine knappe Sekunde.
    const seen: boolean[] = [];
    for (let now = 1000; now < 20_000; now += 100) {
      steady.measured(at(100), now % 1000 === 0, now);
      seen.push(steady.present);
    }
    expect(seen.every(Boolean)).toBe(true);

    // Dauerhaft weg, etwa in einem Menü, das die Eingabe stehen lässt.
    steady.measured(at(100), true, 19_950);
    expect(steady.measured(at(100), false, 20_000)).toBe(CURSOR_AWAY_MS);
    expect(steady.measured(at(100), false, 20_000 + CURSOR_AWAY_MS - 1)).toBe(1);
    expect(steady.present).toBe(true);
    expect(steady.measured(at(100), false, 20_000 + CURSOR_AWAY_MS)).toBeNull();
    expect([steady.place, steady.present]).toEqual([at(100), false]);

    // Wieder da: nach kurzer Ruhe, nicht bei einem einzelnen Bild.
    steady.measured(at(100), true, 25_000);
    steady.measured(at(100), false, 25_040);
    steady.measured(at(100), true, 25_080);
    expect(steady.present).toBe(false);
    steady.measured(at(100), true, 25_080 + VOICE_SETTLE_MS);
    expect(steady.present).toBe(true);
  });

  it('nach oben gescrollt ist er nicht bedienbar, Claudes Eingabe aber bereit, ausser ein Menü hat den Cursor', () => {
    const steady = new SteadyVoice();
    steady.measured(at(100), true, 0);
    steady.measured(null, true, 1000);
    steady.measured(null, true, 1000 + VOICE_SETTLE_MS);
    expect([steady.present, steady.ready]).toEqual([false, true]);
    steady.measured(null, false, 5000);
    expect(steady.ready).toBe(true);
    steady.measured(null, false, 5000 + CURSOR_AWAY_MS);
    expect([steady.present, steady.ready]).toEqual([false, false]);
    steady.measured(null, true, 8000);
    steady.measured(null, true, 8000 + VOICE_SETTLE_MS);
    expect(steady.ready).toBe(true);
  });

  it('ohne Cursor darin folgt er der Eingabe trotzdem an ihren Platz', () => {
    const steady = new SteadyVoice();
    steady.measured(at(100), false, 0);
    expect([steady.place, steady.present]).toEqual([at(100), true]);
    steady.measured(at(84), false, 100);
    steady.measured(at(84), false, 100 + VOICE_SETTLE_MS);
    expect(steady.place).toEqual(at(84));
  });
});

describe('Hinweis', () => {
  it('nennt den Befehl für Claude', () => {
    const text = (kind: 'notReady' | 'notStarted' | 'notNow') =>
      renderToStaticMarkup(createElement(VoiceNotice, { kind, onClose: vi.fn() })).replace(/<[^>]+>/g, '');
    expect(text('notReady')).toBe('Das Diktat ist in Claude nicht bereit. Gib /voice hold ein.');
    expect(text('notStarted')).toBe('Claude hat nicht zu hören begonnen. Prüfe das Diktat mit /voice hold.');
    expect(text('notNow')).toBe('Claude nimmt gerade keine Eingabe an. Versuch es gleich noch einmal.');
  });
});
