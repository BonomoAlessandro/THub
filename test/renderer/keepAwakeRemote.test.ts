import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { HostKeepAwake, RemoteComputerEntry, RemoteComputersView } from '../../src/shared/remoteComputers';
import type { HostState, MachinesView } from '../../src/shared/remoteMachines';
import type { KeepAwakeState, THubApi } from '../../src/shared/types';

// Wachhalten und Schliessen bei der Fernsteuerung (Ticket 70) als Markup ohne Fenster: der Eintrag „Wach halten“ im
// Umschalter in jedem Zustand, die Rückfrage vor dem Aussetzen, die Tooltips des Schalters in der Titelleiste, der
// Fehler-Hinweis zur Freigabe, die Einstellung im Bereich „Fernsteuerung“ und die Rückfrage beim Schliessen mit und ohne
// steuernden Rechner. Dialoge hängen sich sonst an `document.body`; hier zeichnen sie an Ort und Stelle.

vi.mock('react-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-dom')>();
  return { ...actual, createPortal: (node: ReactNode) => node };
});

vi.stubGlobal('document', { body: {}, activeElement: null });
vi.stubGlobal('window', { thub: { send: () => {}, sendRemote: () => {} } satisfies Partial<THubApi> });

const { switcherEntries, ownEntry } = await import('../../src/renderer/remote/switcher');
const { switcherMenuEntries } = await import('../../src/renderer/remote/ComputerSwitcher');
const { SleepDialog, QuitDialog } = await import('../../src/renderer/remote/KeepAwakeDialogs');
const { keepAwakeEntryText, sleepQuestion, quitQuestionText } = await import('../../src/renderer/remote/keepAwakeText');
const { keepAwakeTooltip } = await import('../../src/renderer/tabs/keepAwakeMenu');
const { keepAwakeErrorText } = await import('../../src/renderer/toasts/keepAwakeErrorText');
const { RemoteMachines } = await import('../../src/renderer/settings/RemoteMachines');

const OWN = 'own';
const HOME = 'a'.repeat(64);
const OFFICE = 'b'.repeat(64);
const REACHABLE: HostState = { kind: 'reachable' };

function entry(id: string, name: string, state: HostState, awake?: HostKeepAwake): RemoteComputerEntry {
  return { id, name, state, live: state.kind === 'reachable', counts: { finished: 0, waiting: 0 }, ...(awake ? { awake } : {}) };
}

function view(...computers: RemoteComputerEntry[]): RemoteComputersView {
  return { computers };
}

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

/** Das Menü des Umschalters als Zeilen: „✓“ für ein Häkchen, gedämpfte in Klammern. */
function menuLines(computers: RemoteComputersView, onKeepAwake?: (id: string, keep: boolean) => void): string[] {
  const entries = switcherEntries(ownEntry(OWN, 'Dieser Rechner', null), computers, OWN);
  return switcherMenuEntries(entries, () => undefined, onKeepAwake).map((e) =>
    e.kind === 'item' ? `${e.label}${e.checked ? ' ✓' : ''}` : e.kind === 'muted' ? `(${e.label})` : e.kind,
  );
}

describe('Umschalter: „Wach halten“', () => {
  it('unter jedem erreichbaren Rechner mit aktuellem Stand, Häkchen nach der wirksamen Stufe; gedämpft mit Grund', () => {
    const computers = view(
      entry(HOME, 'Zuhause', REACHABLE, { kind: 'awake' }),
      entry(OFFICE, 'Büro', REACHABLE, { kind: 'paused' }),
      entry('c'.repeat(64), 'Atelier', REACHABLE, { kind: 'idle', why: 'battery' }),
      entry('d'.repeat(64), 'Dachboden', REACHABLE, { kind: 'idle', why: 'off' }),
      entry('e'.repeat(64), 'Estrich', REACHABLE, { kind: 'idle', why: 'failed' }),
      // Ohne aktuellen Stand und nicht erreichbar: kein Eintrag.
      entry('f'.repeat(64), 'Fabrik', REACHABLE),
      entry('g'.repeat(64), 'Garage', { kind: 'unreachable' }, { kind: 'awake' }),
    );
    expect(menuLines(computers, () => undefined)).toEqual([
      'Dieser Rechner ✓',
      'Atelier · erreichbar',
      '(Wach halten · auf Akku)',
      'Büro · erreichbar',
      'Wach halten',
      'Dachboden · erreichbar',
      '(Wach halten · dort ausgeschaltet)',
      'Estrich · erreichbar',
      '(Wach halten · dort gescheitert)',
      'Fabrik · erreichbar',
      '(Garage · nicht erreichbar)',
      'Zuhause · erreichbar',
      'Wach halten ✓',
    ]);
  });

  it('ohne Empfänger (keine Fernsteuerung im Fenster) gibt es den Eintrag nicht', () => {
    expect(menuLines(view(entry(HOME, 'Zuhause', REACHABLE, { kind: 'awake' })))).toEqual([
      'Dieser Rechner ✓',
      'Zuhause · erreichbar',
    ]);
  });

  it('ausschalten meldet „aus“ (das Fenster fragt dann nach), einschalten „ein“; gedämpfte tun nichts', () => {
    const calls: [string, boolean][] = [];
    const entries = switcherEntries(
      ownEntry(OWN, 'Dieser Rechner', null),
      view(entry(HOME, 'Zuhause', REACHABLE, { kind: 'awake' }), entry(OFFICE, 'Büro', REACHABLE, { kind: 'paused' })),
      OWN,
    );
    const menu = switcherMenuEntries(entries, () => undefined, (id, keep) => calls.push([id, keep]));
    for (const item of menu) if (item.kind === 'item' && item.label === 'Wach halten') item.run();
    expect(calls).toEqual([
      [OFFICE, true],
      [HOME, false],
    ]);
  });

  it('Wortlaut je Zustand', () => {
    expect(keepAwakeEntryText({ kind: 'awake' })).toEqual({ label: 'Wach halten', checked: true, enabled: true });
    expect(keepAwakeEntryText({ kind: 'paused' })).toEqual({ label: 'Wach halten', checked: false, enabled: true });
    expect(keepAwakeEntryText({ kind: 'idle', why: 'battery' })).toEqual({
      label: 'Wach halten · auf Akku',
      checked: false,
      enabled: false,
    });
  });
});

describe('Rückfrage vor dem Aussetzen', () => {
  it('wie in der Skizze: Titel, Text, „Abbrechen“ mit dem Fokus und „Einschlafen lassen“', () => {
    const html = renderToStaticMarkup(createElement(SleepDialog, { name: 'Zuhause', onAnswer: vi.fn() }));
    expect(text(html)).toBe(
      'Zuhause einschlafen lassen? Zuhause schläft nach der dort eingestellten Zeit ein, auch wenn Claude noch arbeitet ' +
        'oder du gerade steuerst. Aufwecken geht von hier aus nicht. Abbrechen Einschlafen lassen',
    );
    expect(html).toMatch(/<button[^>]*data-autofocus[^>]*>Abbrechen<\/button>/);
    expect(sleepQuestion('Büro').title).toBe('Büro einschlafen lassen?');
  });
});

describe('Tooltip des Schalters in der Titelleiste', () => {
  const state = (overrides: Partial<KeepAwakeState>): KeepAwakeState => ({
    level: 'off',
    sharing: 'off',
    pausedBy: null,
    ...overrides,
  });

  it('zeigt die eigene Wahl und dahinter, was die Freigabe beiträgt oder wer ausgesetzt hat', () => {
    expect(keepAwakeTooltip(false, 'system', state({ level: 'system', sharing: 'awake' }))).toBe(
      'Rechner wach halten: aus · durch die Freigabe wach gehalten',
    );
    expect(keepAwakeTooltip(false, 'system', state({ sharing: 'battery' }))).toBe(
      'Rechner wach halten: aus · auf Akku nicht durch die Freigabe wach gehalten',
    );
    expect(keepAwakeTooltip(true, 'display', state({ sharing: 'awake', pausedBy: 'Notebook' }))).toBe(
      'Rechner und Bildschirm wach halten: an · von Notebook ausgesetzt',
    );
    expect(keepAwakeTooltip(false, 'system', state({ sharing: 'failed' }))).toBe(
      'Rechner wach halten: aus · durch die Freigabe nicht wach gehalten (Fehler)',
    );
  });

  it('ohne Freigabe wie bisher', () => {
    expect(keepAwakeTooltip(true, 'system', state({ level: 'system' }))).toBe('Rechner wach halten: an');
    expect(keepAwakeTooltip(false, 'system')).toBe('Rechner wach halten: aus');
  });
});

describe('Fehler-Hinweis beim Wachhalten durch die Freigabe', () => {
  it('Einschalten gescheitert: Freigabe und Schalter bleiben, mit einem Satz zur Fernsteuerung', () => {
    expect(keepAwakeErrorText({ action: 'on', reason: 'windows', code: 5, sharing: true })).toEqual({
      title: 'Wachhalten durch die Freigabe gescheitert',
      reason: 'Windows hat die Anforderung abgelehnt (Fehler 5).',
      consequence:
        'Die Freigabe bleibt an, aber der Rechner kann einschlafen. THub versucht es wieder, sobald Freigabe, Netzteil oder Wachhalten wechseln.',
    });
  });

  it('Aufheben gescheitert: wie bisher, mit der Freigabe im Titel', () => {
    expect(keepAwakeErrorText({ action: 'off', reason: 'load', sharing: true })).toEqual({
      title: 'Wachhalten durch die Freigabe liess sich nicht beenden',
      reason: 'Die Verbindung zu Windows liess sich nicht herstellen.',
      consequence: 'Windows hält den Rechner womöglich weiter wach, bis THub beendet wird.',
    });
  });
});

describe('Bereich „Fernsteuerung“: Rechner wach halten, solange die Freigabe an ist', () => {
  const machines = (overrides: Partial<MachinesView> = {}): MachinesView => ({
    name: 'Zuhause',
    sharing: true,
    lost: false,
    guests: [],
    hosts: [],
    pairing: null,
    ...overrides,
  });
  const render = (view: MachinesView, send = vi.fn()) =>
    renderToStaticMarkup(
      createElement(RemoteMachines, {
        machines: view,
        address: 'https://thub-k3x9qa.beispiel.workers.dev',
        connected: true,
        send,
        openAtLogin: false,
        setOpenAtLogin: vi.fn(),
      }),
    );

  it('unter der Freigabe, mit dem Zusatz „Notebooks nur am Netzteil“; Vorgabe an', () => {
    const html = render(machines());
    const row = /<div class="set-row remote-awake-row">(.*?)<\/button><\/div><\/div>/.exec(html)?.[1] ?? '';
    expect(text(row)).toBe('Rechner wach halten, solange die Freigabe an ist Notebooks nur am Netzteil.');
    expect(row).toContain('aria-checked="true"');
    expect(html.indexOf('remote-share-row')).toBeLessThan(html.indexOf('remote-awake-row'));
    expect(html.indexOf('remote-awake-row')).toBeLessThan(html.indexOf('Dürfen diesen Rechner steuern'));
  });

  it('ausgeschaltet ohne Häkchen', () => {
    const html = render(machines({ keepAwake: false }));
    const row = /<div class="set-row remote-awake-row">(.*?)<\/button><\/div><\/div>/.exec(html)?.[1] ?? '';
    expect(row).toContain('aria-checked="false"');
  });
});

describe('Rückfrage beim Schliessen', () => {
  it('ohne steuernden Rechner', () => {
    const html = renderToStaticMarkup(createElement(QuitDialog, { question: { controller: null }, onAnswer: vi.fn() }));
    expect(text(html)).toBe(
      'THub schliessen? Dieser Rechner ist für die Fernsteuerung freigegeben. Nach dem Schliessen ist er nicht mehr ' +
        'erreichbar. Abbrechen THub schliessen',
    );
    expect(html).toMatch(/<button[^>]*data-autofocus[^>]*>Abbrechen<\/button>/);
    expect(html).toMatch(/<button[^>]*class="btn danger"[^>]*>THub schliessen<\/button>/);
  });

  it('steuert gerade ein Rechner, nennt sie ihn', () => {
    expect(quitQuestionText({ controller: 'Notebook' }).lines).toEqual([
      'Dieser Rechner ist für die Fernsteuerung freigegeben. Nach dem Schliessen ist er nicht mehr erreichbar.',
      'Gerade steuert ihn Notebook.',
    ]);
    const html = renderToStaticMarkup(createElement(QuitDialog, { question: { controller: 'Notebook' }, onAnswer: vi.fn() }));
    expect(text(html)).toContain('Gerade steuert ihn Notebook.');
  });
});
