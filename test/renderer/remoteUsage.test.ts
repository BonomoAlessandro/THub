import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { defaultAccountSettings } from '../../src/shared/accounts';
import type { RemoteView } from '../../src/shared/remote';
import type { RemoteComputerEntry } from '../../src/shared/remoteComputers';
import type { THubApi } from '../../src/shared/types';

// Verbrauch und Tageslimit in der Oberfläche (Ticket 71), als Markup ohne Fenster: die Zeile im Bereich „Fernsteuerung“
// (mit der Sparstufe), die Meldung zum Tageslimit an allen drei Stellen (Umschalter, Bereich, über einem angezeigten
// entfernten Rechner) mit der lokalen Uhrzeit von 00:00 UTC im Winter und im Sommer, und „Erneut versuchen“.

vi.mock('react-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-dom')>();
  return { ...actual, createPortal: (node: ReactNode) => node };
});

vi.stubGlobal('document', { body: {}, activeElement: null });
vi.stubGlobal('window', {
  thub: {
    send: () => {},
    sendRemote: () => {},
    writeClipboard: () => Promise.resolve(),
  } satisfies Partial<THubApi>,
});

const { usageLine, limitText, resumeTime, swissNumber, RETRY_LABEL } = await import('../../src/renderer/remote/usageText');
const { RemoteSettings } = await import('../../src/renderer/settings/RemoteSettings');
const { remoteStateText } = await import('../../src/renderer/settings/remoteText');
const { ComputerSwitcher, switcherMenuEntries } = await import('../../src/renderer/remote/ComputerSwitcher');
const { RemoteArea } = await import('../../src/renderer/remote/RemoteArea');
const { remoteShown, switcherEntries, ownEntry, INTERRUPTED_TEXT } = await import('../../src/renderer/remote/switcher');

const ZURICH = 'Europe/Zurich';
/** 00:00 UTC im Winter und im Sommer. */
const WINTER = Date.UTC(2026, 11, 11);
const SUMMER = Date.UTC(2026, 6, 11);
const ADDRESS = 'https://thub-k3x9qa.beispiel.workers.dev';
const HOME = 'a'.repeat(64);

/** Text ohne Markup, mit den Entitäten, die React schreibt. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ');
}

function settings(view: RemoteView, send = vi.fn()): string {
  return renderToStaticMarkup(createElement(RemoteSettings, { view, send, copy: () => Promise.resolve(), timeZone: ZURICH }));
}

describe('Zeile im Bereich „Fernsteuerung“', () => {
  it('ohne Zählung keine Zeile; sonst gerundet mit Tausendertrennzeichen; in der Sparstufe mit dem Hinweis', () => {
    expect(usageLine(undefined)).toBeNull();
    expect(usageLine({ approx: 0, sparing: false })).toBeNull();
    expect(usageLine({ approx: 1_200, sparing: false })).toBe("Heute rund 1'200 von 100'000 Nachrichten");
    expect(usageLine({ approx: 72_000, sparing: true })).toBe("Heute rund 72'000 von 100'000 Nachrichten; THub überträgt sparsamer");
    expect(swissNumber(1_234_567)).toBe("1'234'567");
  });

  it('Markup: die Zeile in der Sparstufe unter dem Zustand', () => {
    const html = settings({ address: ADDRESS, status: { kind: 'connected' }, usage: { approx: 72_000, sparing: true } });
    expect(html).toContain('class="set-desc remote-usage sparing" role="status"');
    expect(text(html)).toContain("Heute rund 72'000 von 100'000 Nachrichten; THub überträgt sparsamer");
    const normal = settings({ address: ADDRESS, status: { kind: 'connected' }, usage: { approx: 3_400, sparing: false } });
    expect(normal).toContain('class="set-desc remote-usage" role="status"');
    expect(text(normal)).toContain("Heute rund 3'400 von 100'000 Nachrichten");
    expect(text(normal)).not.toContain('sparsamer');
    expect(settings({ address: ADDRESS, status: { kind: 'connected' } })).not.toContain('remote-usage');
  });
});

describe('Tageslimit', () => {
  it('die lokale Uhrzeit von 00:00 UTC: im Winter 01:00, im Sommer 02:00', () => {
    expect(resumeTime(WINTER, ZURICH)).toBe('01:00');
    expect(resumeTime(SUMMER, ZURICH)).toBe('02:00');
    expect(resumeTime(WINTER, 'UTC')).toBe('00:00');
    expect(limitText(WINTER, ZURICH)).toBe('Tageslimit bei Cloudflare erreicht, weiter ab 01:00');
    expect(limitText(SUMMER, ZURICH)).toBe('Tageslimit bei Cloudflare erreicht, weiter ab 02:00');
  });

  it('im Bereich „Fernsteuerung“: Meldung, Erklärung und „Erneut versuchen“', () => {
    const send = vi.fn();
    const view: RemoteView = { address: ADDRESS, status: { kind: 'interrupted', reason: 'dailyLimit', retryAt: SUMMER } };
    const html = settings(view, send);
    expect(text(html)).toContain('Tageslimit bei Cloudflare erreicht, weiter ab 02:00');
    expect(text(html)).toContain("100'000 Anfragen pro Tag");
    expect(html).toContain(`class="btn sm remote-retry">${RETRY_LABEL}</button>`);
    expect(remoteStateText(view.status, ZURICH).label).toBe('Tageslimit bei Cloudflare erreicht, weiter ab 02:00');
    // Andere Unterbrüche haben keinen solchen Knopf.
    const other = settings({ address: ADDRESS, status: { kind: 'interrupted', reason: 'offline', retryAt: 1 } });
    expect(other).not.toContain('remote-retry');
  });

  it('am Umschalter: über allen Rechnern im Menü und am Knopf', () => {
    const notice = limitText(WINTER, ZURICH);
    const entry: RemoteComputerEntry = {
      id: HOME,
      name: 'Zuhause',
      state: { kind: 'unreachable' },
      live: false,
      counts: { finished: 0, waiting: 0 },
    };
    const entries = switcherEntries(ownEntry('eigen', 'Notebook', null), { computers: [entry], limit: { resumeAt: WINTER } }, 'eigen');
    const menu = switcherMenuEntries(entries, vi.fn(), undefined, notice);
    expect(menu[0]).toEqual({ kind: 'muted', label: 'Tageslimit bei Cloudflare erreicht, weiter ab 01:00' });
    expect(menu).toHaveLength(3);
    expect(switcherMenuEntries(entries, vi.fn())).toHaveLength(2);
    const button = renderToStaticMarkup(
      createElement(ComputerSwitcher, {
        shownName: 'Notebook',
        entries,
        dot: null,
        menu: null,
        onToggleMenu: vi.fn(),
        onCloseMenu: vi.fn(),
        onChoose: vi.fn(),
        onHover: vi.fn(),
        notice,
      }),
    );
    expect(button).toContain('aria-label="Rechner wählen, angezeigt: Notebook. Tageslimit bei Cloudflare erreicht, weiter ab 01:00"');
    expect(button).toContain('data-notice="Tageslimit bei Cloudflare erreicht, weiter ab 01:00"');
  });

  it('über einem angezeigten entfernten Rechner statt „Verbindung unterbrochen“', () => {
    const entry: RemoteComputerEntry = {
      id: HOME,
      name: 'Zuhause',
      state: { kind: 'unreachable' },
      live: false,
      counts: { finished: 0, waiting: 0 },
    };
    const shown = remoteShown(entry, 'Zuhause', { resumeAt: SUMMER }, ZURICH);
    expect(shown).toEqual({ kind: 'interrupted', text: 'Tageslimit bei Cloudflare erreicht, weiter ab 02:00' });
    expect(remoteShown(entry, 'Zuhause')).toEqual({ kind: 'interrupted', text: INTERRUPTED_TEXT });
    const html = renderToStaticMarkup(
      createElement(RemoteArea, {
        name: 'Zuhause',
        view: {
          tabs: [],
          groups: [],
          activeTabId: null,
          sharedActiveTabId: null,
          controller: { side: 'local' as const },
          settings: { claudeAccounts: defaultAccountSettings() },
          shells: [],
          defaultShellId: 'cmd',
          usage: { tabs: {}, limits: {} },
          accountLogins: {},
        },
        shown,
        onBack: vi.fn(),
      }),
    );
    expect(html).toContain('data-state="interrupted"');
    expect(text(html)).toContain('Tageslimit bei Cloudflare erreicht, weiter ab 02:00');
  });
});
