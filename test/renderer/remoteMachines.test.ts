import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { RemoteView } from '../../src/shared/remote';
import type { HostState, MachinesView, PairingFailure, PairingView } from '../../src/shared/remoteMachines';
import type { THubApi } from '../../src/shared/types';
import { fakeComputer } from '../support/fakeComputer';

// Gekoppelte Rechner im Bereich „Fernsteuerung“ und das Symbol der Freigabe (Ticket 64), als Markup ohne Fenster: die
// Dialoge aus der Skizze des Tickets, der Dialog zur Freigabe, beide Listen in jedem Zustand und das Symbol aus, an und
// verbunden. Dialoge hängen sich sonst an `document.body`; hier zeichnen sie an Ort und Stelle.

vi.mock('react-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-dom')>();
  return { ...actual, createPortal: (node: ReactNode) => node };
});

vi.stubGlobal('document', { body: {}, activeElement: null });
vi.stubGlobal('window', {
  thub: { send: () => {}, sendRemote: () => {}, writeClipboard: () => Promise.resolve() } satisfies Partial<THubApi>,
});

const { RemoteMachines } = await import('../../src/renderer/settings/RemoteMachines');
const { RemoteSettings } = await import('../../src/renderer/settings/RemoteSettings');
const { hostStateText, guestStateText, PAIRING_FAILURE, shareQuestion, removeQuestion, switchQuestion, remaining, formatMoment } =
  await import('../../src/renderer/settings/machinesText');
const { SharingButton, sharingIndicator, sharingMenuEntries, sharingTooltip } = await import(
  '../../src/renderer/remote/SharingButton'
);
const { SideTitleBar } = await import('../../src/renderer/tabs/sidebar/SideTitleBar');
const { TabBar } = await import('../../src/renderer/tabs/TabBar');
const { forgetQuestion } = await import('../../src/renderer/settings/remoteText');

const ADDRESS = 'https://thub-k3x9qa.beispiel.workers.dev';
const NOW = Date.UTC(2026, 11, 9, 13, 0, 0);
const NOTEBOOK = 'a'.repeat(64);
const HOME = 'b'.repeat(64);

function machines(overrides: Partial<MachinesView> = {}): MachinesView {
  return { name: 'Zuhause', sharing: true, lost: false, guests: [], hosts: [], pairing: null, ...overrides };
}

function render(view: MachinesView, options: { connected?: boolean; address?: string | null; initial?: object; openAtLogin?: boolean } = {}) {
  return renderToStaticMarkup(
    createElement(RemoteMachines, {
      machines: view,
      address: options.address === undefined ? ADDRESS : options.address,
      connected: options.connected ?? true,
      send: vi.fn(),
      openAtLogin: options.openAtLogin ?? false,
      setOpenAtLogin: vi.fn(),
      now: NOW,
      initial: options.initial,
    }),
  );
}

const withPairing = (pairing: PairingView) => render(machines({ pairing }));

/** Text ohne Tags, Leerraum zusammengezogen. */
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

describe('Dialoge zum Koppeln, wie in der Skizze', () => {
  it('Zuhause, „Rechner koppeln“: Adresse und Code K7PM-4XWD mit der verbleibenden Zeit', () => {
    const html = withPairing({ role: 'host', stage: 'code', code: 'K7PM-4XWD', address: ADDRESS, expiresAt: NOW + 581_000 });
    expect(html).toContain('Rechner koppeln');
    expect(html).toContain(`<dd class="remote-code-address">${ADDRESS}</dd>`);
    expect(html).toContain('<span class="remote-code-value">K7PM-4XWD</span>');
    expect(html).toContain('<span class="remote-code-left">noch 9:41</span>');
    expect(html).toContain('>Abbrechen</button>');
  });

  it('Zuhause: „Notebook“ möchte diesen Rechner steuern, mit der Zahl, „Ablehnen“ und „Erlauben“', () => {
    const html = withPairing({ role: 'host', stage: 'confirm', guestName: 'Notebook', number: '482913' });
    expect(text(html)).toContain('„Notebook“ möchte diesen Rechner steuern. Steht dort dieselbe Zahl?');
    expect(html).toMatch(/<div class="remote-number"[^>]*>482 913<\/div>/);
    expect(html).toContain('<button type="button" class="btn" data-autofocus="true">Ablehnen</button>');
    expect(html).toContain('<button type="button" class="btn primary">Erlauben</button>');
  });

  it('Notebook, „Mit Code koppeln“: Adresse (vorausgefüllt) und Code, „Koppeln“', () => {
    const html = render(machines({ sharing: false }), { initial: { join: true } });
    expect(html).toContain('Mit Code koppeln');
    expect(html).toContain(`value="${ADDRESS}"`);
    expect(html).toContain('placeholder="XXXX-XXXX"');
    expect(html).toMatch(/<button type="button" class="btn primary" disabled="">Koppeln<\/button>/);
    // Ohne eingerichteten Vermittler ist die Adresse leer.
    expect(render(machines({ sharing: false }), { address: null, initial: { join: true } })).toContain('value=""');
  });

  it('Notebook: dieselbe Zahl mit „Zahl stimmt überein“ und „Abbrechen“; danach wartet es auf „Erlauben“', () => {
    const html = withPairing({ role: 'guest', stage: 'compare', number: '482913', confirmed: false });
    expect(text(html)).toContain(
      'Steht auf dem anderen Rechner dieselbe Zahl? Bestätige sie hier und erlaube das Koppeln dort: 482 913',
    );
    expect(html).toContain('<button type="button" class="btn" data-autofocus="true">Abbrechen</button>');
    expect(html).toContain('<button type="button" class="btn primary">Zahl stimmt überein</button>');
    expect(html).not.toContain('Erlauben</button>');
    const confirmed = withPairing({ role: 'guest', stage: 'compare', number: '482913', confirmed: true });
    expect(text(confirmed)).toContain('Bestätigt. Warte, bis der andere Rechner das Koppeln erlaubt: 482 913');
    expect(confirmed).not.toContain('Zahl stimmt überein');
    expect(confirmed).toContain('>Abbrechen</button>');
  });

  it('Zuhause nach „Erlauben“: wartet, bis der andere Rechner die Zahl bestätigt, mit „Abbrechen“', () => {
    const html = withPairing({ role: 'host', stage: 'waiting', guestName: 'Notebook' });
    expect(text(html)).toContain('Warte, bis „Notebook“ die Zahl dort ebenfalls bestätigt …');
    expect(html).toContain('>Abbrechen</button>');
  });

  it('jeder Zwischenschritt und das Ende auf beiden Seiten', () => {
    expect(text(withPairing({ role: 'host', stage: 'opening' }))).toContain('Der Vermittler öffnet einen Raum …');
    expect(text(withPairing({ role: 'host', stage: 'exchanging' }))).toContain('Die Schlüssel werden ausgetauscht …');
    expect(text(withPairing({ role: 'guest', stage: 'joining' }))).toContain('Verbinde mit dem Vermittler …');
    expect(text(withPairing({ role: 'guest', stage: 'exchanging' }))).toContain('Die Schlüssel werden ausgetauscht …');
    expect(text(withPairing({ role: 'host', stage: 'done', guestName: 'Notebook' }))).toContain(
      '„Notebook“ darf diesen Rechner jetzt steuern.',
    );
    expect(text(withPairing({ role: 'guest', stage: 'done', hostName: 'Zuhause' }))).toContain(
      'Gekoppelt: Du kannst „Zuhause“ jetzt steuern.',
    );
  });

  it('jeder Grund, aus dem ein Koppeln scheitert, hat seinen Satz; beim Gast mit dem Formular zum neuen Versuch', () => {
    const reasons = Object.keys(PAIRING_FAILURE) as PairingFailure[];
    expect(new Set(reasons.map((r) => PAIRING_FAILURE[r])).size).toBe(reasons.length);
    for (const reason of reasons.filter((r) => r !== 'needsSwitch')) {
      expect(withPairing({ role: 'host', stage: 'failed', reason })).toContain(PAIRING_FAILURE[reason]);
      const guest = withPairing({ role: 'guest', stage: 'failed', reason });
      expect(guest).toContain(`<p class="remote-failed" role="alert">${PAIRING_FAILURE[reason]}</p>`);
      expect(guest).toContain('placeholder="XXXX-XXXX"');
    }
  });

  it('eine andere Adresse als die eingerichtete: Rückfrage, die nennt, dass alle Kopplungen enden', () => {
    const html = withPairing({ role: 'guest', stage: 'failed', reason: 'needsSwitch' });
    expect(html).toContain('Anderer Vermittler?');
    for (const line of switchQuestion(ADDRESS).text) expect(html).toContain(line);
    expect(switchQuestion(ADDRESS).text.join(' ')).toContain('trennt alle bisherigen Kopplungen');
    expect(html).toContain('<button type="button" class="btn danger">Wechseln und koppeln</button>');
  });

  it('die verbleibende Zeit', () => {
    expect(remaining(NOW + 600_000, NOW)).toBe('10:00');
    expect(remaining(NOW + 1_500, NOW)).toBe('0:02');
    expect(remaining(NOW - 5_000, NOW)).toBe('0:00');
  });
});

describe('Freigabe', () => {
  it('Schalter „Dieser Rechner darf gesteuert werden“: aus, an, ohne Vermittler gesperrt', () => {
    expect(render(machines({ sharing: false }))).toContain(
      '<button type="button" role="switch" class="switch" aria-checked="false" aria-label="Dieser Rechner darf gesteuert werden">',
    );
    expect(render(machines({ sharing: true }))).toContain('class="switch on" aria-checked="true"');
    expect(render(machines({ sharing: false }), { address: null })).toMatch(
      /aria-label="Dieser Rechner darf gesteuert werden" disabled=""/,
    );
  });

  it('Dialog beim Einschalten: voller Zugriff, Firmengerät, Anmeldung nach einem Neustart, „Mit Windows starten“', () => {
    const html = render(machines({ sharing: false }), { initial: { share: true }, openAtLogin: true });
    expect(html).toContain('Freigabe einschalten?');
    for (const line of shareQuestion().text) expect(html).toContain(`<p>${line}</p>`);
    expect(shareQuestion().text.join(' ')).toMatch(/vollen Zugriff.*Firmengerät.*angemeldet/);
    expect(html).toContain('class="switch on" aria-checked="true" aria-label="Mit Windows starten"');
    expect(html).toContain('<button type="button" class="btn primary">Freigeben</button>');
  });

  it('„Rechner koppeln“ geht nur mit eingeschalteter Freigabe und Verbindung zum Vermittler', () => {
    expect(render(machines({ sharing: true }))).toContain('<button type="button" class="btn sm remote-pair">Rechner koppeln</button>');
    const off = render(machines({ sharing: false }));
    expect(off).toContain('<button type="button" class="btn sm remote-pair" disabled="">Rechner koppeln</button>');
    expect(off).toContain('Geht nur mit eingeschalteter Freigabe.');
    expect(render(machines({ sharing: true }), { connected: false })).toContain('Geht, sobald der Vermittler verbunden ist.');
  });

  it('Name dieses Rechners zum Ändern', () => {
    expect(render(machines({ name: 'DESKTOP-4711' }))).toMatch(/aria-label="Name dieses Rechners"[^>]*value="DESKTOP-4711"/);
  });

  it('unlesbare Schlüssel: die Kopplungen gelten als verloren, mit Erklärung', () => {
    expect(text(render(machines({ lost: true })))).toContain('Die Kopplungen gelten deshalb als verloren; kopple die Rechner neu.');
    expect(render(machines())).not.toContain('remote-lost');
  });
});

describe('Beide Listen in jedem Zustand', () => {
  it('„Dürfen diesen Rechner steuern“: verbunden, zuletzt verbunden am …, noch nie verbunden; leer', () => {
    const last = Date.UTC(2026, 11, 8, 9, 5, 0);
    const html = render(
      machines({
        guests: [
          { id: NOTEBOOK, name: 'Notebook', pairedAt: NOW, lastConnectedAt: NOW, connected: true },
          { id: 'c'.repeat(64), name: 'Büro', pairedAt: NOW, lastConnectedAt: last, connected: false },
          { id: 'd'.repeat(64), name: 'Neu', pairedAt: NOW, lastConnectedAt: null, connected: false },
        ],
      }),
    );
    expect(html).toContain('<ul class="remote-list" aria-label="Dürfen diesen Rechner steuern">');
    expect(html).toContain('<span class="remote-machine-state" data-state="connected">verbunden</span>');
    expect(html).toContain(`data-state="idle">zuletzt verbunden am ${formatMoment(last)}</span>`);
    expect(html).toContain('data-state="idle">noch nie verbunden</span>');
    expect(html).toContain('aria-label="Notebook entfernen">Entfernen</button>');
    expect(formatMoment(last)).toMatch(/^\d{2}\.12\.2026, \d{2}:05$/);
    expect(render(machines())).toContain('<p class="set-desc remote-empty">Noch kein Rechner.</p>');
  });

  it('„Diese Rechner kann ich steuern“: erreichbar, nicht erreichbar, nicht freigegeben, Update nötig, nicht mehr gekoppelt', () => {
    const states: [HostState, string, string | null][] = [
      [{ kind: 'reachable' }, 'erreichbar', null],
      [{ kind: 'unreachable' }, 'nicht erreichbar', null],
      [{ kind: 'notShared' }, 'nicht freigegeben', 'Auf Zuhause ist die Freigabe ausgeschaltet.'],
      [
        { kind: 'updateRequired', who: 'self', peerVersion: '0.10.0' },
        'Update nötig',
        'Auf Zuhause läuft eine neuere THub (THub 0.10.0); dieser Rechner braucht ein Update.',
      ],
      [{ kind: 'updateRequired', who: 'peer', peerVersion: '0.9.0' }, 'Update nötig', 'Zuhause (THub 0.9.0) braucht ein Update.'],
      [
        { kind: 'notPaired' },
        'nicht mehr gekoppelt',
        'Zuhause kennt diesen Rechner nicht mehr. Entferne ihn hier, oder kopple die Rechner neu.',
      ],
    ];
    for (const [state, label, detail] of states) {
      const html = render(machines({ hosts: [{ id: HOME, name: 'Zuhause', pairedAt: NOW, lastConnectedAt: null, state }] }));
      expect(html).toContain('<ul class="remote-list" aria-label="Diese Rechner kann ich steuern">');
      expect(html).toContain(`<span class="remote-machine-state" data-state="${state.kind}">${label}</span>`);
      if (detail) expect(html).toContain(`<span class="set-desc remote-machine-detail">${detail}</span>`);
      else expect(html).not.toContain('remote-machine-detail');
      expect(hostStateText(state, 'Zuhause')).toEqual({ label, detail });
    }
  });

  it('„Entfernen“ fragt nach; auf jeder Seite mit eigenem Text', () => {
    const view = machines({
      guests: [{ id: NOTEBOOK, name: 'Notebook', pairedAt: NOW, lastConnectedAt: null, connected: true }],
      hosts: [{ id: HOME, name: 'Zuhause', pairedAt: NOW, lastConnectedAt: null, state: { kind: 'reachable' } }],
    });
    const guests = render(view, { initial: { remove: { list: 'guests', id: NOTEBOOK } } });
    expect(guests).toContain('„Notebook“ entfernen?');
    expect(guests).toContain(removeQuestion('guests', 'Notebook').text);
    expect(guests).toContain('<button type="button" class="btn danger">Entfernen</button>');
    const hosts = render(view, { initial: { remove: { list: 'hosts', id: HOME } } });
    expect(hosts).toContain(removeQuestion('hosts', 'Zuhause').text);
    expect(guestStateText({ id: NOTEBOOK, name: 'N', pairedAt: 0, lastConnectedAt: null, connected: true })).toBe('verbunden');
  });

  it('der Bereich zeigt die Rechner unter dem Vermittler; „Vermittler vergessen“ nennt jetzt auch die Kopplungen', () => {
    const view: RemoteView = { address: ADDRESS, status: { kind: 'connected' }, machines: machines() };
    const html = renderToStaticMarkup(createElement(RemoteSettings, { view, send: vi.fn(), copy: () => Promise.resolve() }));
    expect(html.indexOf('Vermittler vergessen')).toBeLessThan(html.indexOf('Name dieses Rechners'));
    expect(html).toContain('Dürfen diesen Rechner steuern');
    expect(html).toContain('Diese Rechner kann ich steuern');
    expect(html).toContain('Mit Code koppeln');
    expect(forgetQuestion().text.join(' ')).toMatch(/Kopplungen.*Freigabe geht aus/);
  });
});

describe('Symbol der Freigabe', () => {
  /** Die Titelleiste über der Seitenleiste (Ticket 77) mit dem Symbol der Freigabe. */
  function titleBar(sharing: ReturnType<typeof sharingIndicator>) {
    return renderToStaticMarkup(
      createElement(SideTitleBar, {
        computer: fakeComputer('eigener'),
        activeTabId: null,
        collapsed: false,
        onToggleSidebar: vi.fn(),
        onOpenSettings: vi.fn(),
        keepAwake: false,
        keepAwakeMode: 'system',
        tasksActive: false,
        tasksDue: { overdue: 0, today: 0 },
        onOpenTasks: vi.fn(),
        sharing,
      }),
    );
  }

  it('aus: kein Symbol; an: Symbol links neben dem Wachhalten; verbunden: hervorgehoben', () => {
    expect(titleBar(null)).not.toContain('share-btn');
    expect(sharingIndicator(machines({ sharing: false }))).toBeNull();
    const on = titleBar(sharingIndicator(machines()));
    expect(on).toContain('<button class="icon-btn share-btn" aria-label="Freigabe" aria-haspopup="menu" aria-expanded="false">');
    expect(on.indexOf('share-btn')).toBeLessThan(on.indexOf('class="keepawake"'));
    const connected = sharingIndicator(
      machines({ guests: [{ id: NOTEBOOK, name: 'Notebook', pairedAt: NOW, lastConnectedAt: NOW, connected: true }] }),
    );
    expect(titleBar(connected)).toContain('class="icon-btn share-btn on" aria-label="Freigabe"');
    expect(titleBar(connected)).toContain('data-connected="true"');
  });

  it('in der Titelleiste mit der Tab-Leiste dasselbe Symbol an derselben Stelle (Ticket 80)', () => {
    const tabBar = (sharing: ReturnType<typeof sharingIndicator>) =>
      renderToStaticMarkup(
        createElement(TabBar, {
          computer: fakeComputer('eigener'),
          tabs: [],
          groups: [],
          activeTabId: null,
          shells: [],
          defaultShellId: 'cmd',
          renaming: null,
          onStartRename: vi.fn(),
          onFinishRename: vi.fn(),
          onOpenSettings: vi.fn(),
          keepAwake: false,
          keepAwakeMode: 'system',
          tasksActive: false,
          tasksDue: { overdue: 0, today: 0 },
          onOpenTasks: vi.fn(),
          accounts: { defaultAccountId: 'standard', accounts: [], rules: [] } as never,
          sharing,
        }),
      );
    expect(tabBar(null)).not.toContain('share-btn');
    const on = tabBar(sharingIndicator(machines()));
    expect(on).toContain('<button class="icon-btn share-btn" aria-label="Freigabe" aria-haspopup="menu" aria-expanded="false">');
    expect(on.indexOf('share-btn')).toBeLessThan(on.indexOf('class="keepawake"'));
    expect(on.indexOf('role="tablist"')).toBeLessThan(on.indexOf('share-btn'));
  });

  it('Tooltip und Menü: verbundene Rechner, „Freigabe ausschalten“, „Einstellungen …“', () => {
    const actions = { turnOff: vi.fn(), openSettings: vi.fn() };
    expect(sharingTooltip({ connected: [] })).toBe('Freigegeben, kein Rechner verbunden');
    expect(sharingTooltip({ connected: ['Notebook'] })).toBe('Freigegeben, Notebook ist verbunden');
    expect(sharingTooltip({ connected: ['Notebook', 'Büro'] })).toBe('Freigegeben, 2 Rechner verbunden');
    const labels = (connected: string[]) =>
      sharingMenuEntries({ connected }, actions).map((e) => (e.kind === 'separator' ? '—' : `${e.kind}:${e.label}`));
    expect(labels([])).toEqual(['header:Kein Rechner verbunden', '—', 'item:Freigabe ausschalten', 'item:Einstellungen …']);
    expect(labels(['Notebook', 'Büro'])).toEqual([
      'header:Verbunden',
      'header:Notebook',
      'header:Büro',
      '—',
      'item:Freigabe ausschalten',
      'item:Einstellungen …',
    ]);
    const entries = sharingMenuEntries({ connected: [] }, actions);
    for (const e of entries) if (e.kind === 'item') e.run();
    expect(actions.turnOff).toHaveBeenCalledOnce();
    expect(actions.openSettings).toHaveBeenCalledOnce();
    expect(renderToStaticMarkup(createElement(SharingButton, { sharing: { connected: [] }, onTurnOff: vi.fn(), onOpenSettings: vi.fn(), onHover: vi.fn() }))).toContain('share-btn');
  });
});
