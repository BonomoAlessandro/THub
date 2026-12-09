import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { RemoteStatus, RemoteView } from '../../src/shared/remote';
import type { THubApi } from '../../src/shared/types';

// Bereich „Fernsteuerung“ der Einstellungen (Ticket 62), als Markup ohne Fenster: in jedem Zustand, mit und ohne
// Vermittler, die Rückfrage vor „Vermittler vergessen“, und ohne Freischaltung kein Bereich in der Seitenleiste. Dialoge
// hängen sich sonst an `document.body`; hier zeichnen sie an Ort und Stelle.

vi.mock('react-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-dom')>();
  return { ...actual, createPortal: (node: ReactNode) => node };
});

vi.stubGlobal('document', { body: {} });
vi.stubGlobal('window', {
  thub: {
    send: () => {},
    loadAppInfo: () => new Promise(() => {}),
    pickDirectory: () => Promise.resolve(null),
    sendRemote: () => {},
    writeClipboard: () => Promise.resolve(),
  } satisfies Partial<THubApi>,
});

const { RemoteSettings, copyAddress } = await import('../../src/renderer/settings/RemoteSettings');
const { SettingsDialog } = await import('../../src/renderer/settings/SettingsDialog');
const { REMOTE_SECTION, SETTINGS_SECTIONS, sectionAfterKey, settingsSections } = await import(
  '../../src/renderer/settings/settingsSections'
);
const { remoteStateText, forgetQuestion } = await import('../../src/renderer/settings/remoteText');
const { normalizeSettings } = await import('../../src/main/workspace/schema');

const ADDRESS = 'https://thub-k3x9qa.beispiel.workers.dev';

function section(view: RemoteView, initialQuestion = false): string {
  return renderToStaticMarkup(
    createElement(RemoteSettings, { view, send: vi.fn(), copy: () => Promise.resolve(), initialQuestion }),
  );
}

function dialog(remote: RemoteView | null | undefined, initialSection?: 'remote' | 'shortcuts'): string {
  return renderToStaticMarkup(
    createElement(SettingsDialog, {
      settings: normalizeSettings({}),
      homeDir: 'C:\\Users\\tester',
      shells: [{ id: 'cmd', name: 'cmd' }],
      defaultShellId: 'cmd',
      accountLogins: {},
      tabs: [],
      toasts: [],
      remote,
      initialSection,
      onClose: vi.fn(),
    }),
  );
}

/** Die Namen der Seitenleiste in ihrer Reihenfolge. */
function tabNames(html: string): string[] {
  return [...html.matchAll(/<button type="button" role="tab"[^>]*>([^<]+)<\/button>/g)].map((m) => m[1]);
}

const STATES: [RemoteStatus, string, string | null][] = [
  [{ kind: 'connected' }, 'verbunden', null],
  [{ kind: 'connecting' }, 'wird verbunden …', null],
  [
    { kind: 'interrupted', reason: 'offline', retryAt: 1 },
    'unterbrochen, wird neu aufgebaut',
    'Der Vermittler ist nicht erreichbar, etwa ohne Netz. THub verbindet sich von selbst wieder.',
  ],
  [
    { kind: 'interrupted', reason: 'proxy', retryAt: 1 },
    'unterbrochen, wird neu aufgebaut',
    'Der Proxy dieses Netzes lässt die Verbindung zum Vermittler nicht zu. THub verbindet sich von selbst wieder.',
  ],
  [
    { kind: 'interrupted', reason: 'replaced', retryAt: null },
    'unterbrochen',
    'Eine andere THub mit den Schlüsseln dieses Rechners hat sich mit dem Vermittler verbunden. THub versucht es erst nach dem nächsten Aufwachen oder Start wieder.',
  ],
  [
    { kind: 'accessDenied' },
    'Zugang abgelehnt',
    'Der Vermittler nimmt den Zugangsschlüssel dieses Rechners nicht an. THub versucht es erst wieder, wenn der Vermittler neu eingerichtet ist.',
  ],
  [
    { kind: 'relayTooOld', version: 0, required: 1 },
    'Vermittler zu alt',
    'Der Vermittler hat Version 0, diese THub braucht mindestens Version 1. Er muss aktualisiert werden.',
  ],
];

describe('Bereich „Fernsteuerung“', () => {
  it.each(STATES)('mit Vermittler, Zustand %j: Adresse mit „Kopieren“, Zustand, Erklärung, „vergessen“', (status, label, detail) => {
    const html = section({ address: ADDRESS, status });
    expect(html).toContain(
      `<div class="set-desc remote-state" data-state="${status.kind}" role="status">${label}</div>`,
    );
    expect(html).toContain(`<span class="path-box remote-address" title="${ADDRESS}">${ADDRESS}</span>`);
    expect(html).toContain(`aria-label="Adresse kopieren: ${ADDRESS}">Kopieren</button>`);
    expect(html).toContain('<button type="button" class="btn sm remote-forget">Vermittler vergessen …</button>');
    if (detail) expect(html).toContain(`<p class="set-desc remote-detail">${detail}</p>`);
    else expect(html).not.toContain('remote-detail');
    expect(remoteStateText(status)).toEqual({ label, detail });
  });

  it('ohne Vermittler: „noch nicht eingerichtet“, keine Adresse, nichts zu vergessen', () => {
    const html = section({ address: null, status: { kind: 'notConfigured', unreadable: false } });
    expect(html).toContain('data-state="notConfigured" role="status">noch nicht eingerichtet</div>');
    expect(html).toContain('<span class="path-box placeholder">Keine Adresse</span>');
    expect(html).not.toContain('Kopieren');
    expect(html).not.toContain('Vermittler vergessen');
    expect(html).not.toContain('remote-detail');
  });

  it('mit unlesbaren Schlüsseln: nicht eingerichtet, mit Erklärung', () => {
    const html = section({ address: null, status: { kind: 'notConfigured', unreadable: true } });
    expect(html).toContain('noch nicht eingerichtet');
    expect(html).toContain(
      '<p class="set-desc remote-detail">Die gespeicherten Schlüssel der Fernsteuerung lassen sich mit diesem Windows-Konto nicht lesen',
    );
  });

  it('jeder Grund eines Unterbruchs hat seinen Satz', () => {
    const reasons = ['offline', 'proxy', 'timeout', 'error', 'dailyLimit', 'clock', 'heartbeat', 'closed', 'replaced', 'sleep'] as const;
    const texts = reasons.map((reason) => remoteStateText({ kind: 'interrupted', reason, retryAt: null }).detail);
    expect(new Set(texts).size).toBe(reasons.length);
    expect(remoteStateText({ kind: 'interrupted', reason: 'sleep', retryAt: null })).toEqual({
      label: 'unterbrochen',
      detail: 'Der Rechner schläft.',
    });
  });

  it('fragt vor „Vermittler vergessen“ nach: was verschwindet und dass der Vermittler bei Cloudflare bleibt', () => {
    const html = section({ address: ADDRESS, status: { kind: 'connected' } }, true);
    expect(html).toContain('Vermittler vergessen?');
    for (const line of forgetQuestion().text) expect(html).toContain(`<p>${line}</p>`);
    expect(html).toContain('<button type="button" class="btn" data-autofocus="true">Abbrechen</button>');
    expect(html).toContain('<button type="button" class="btn danger">Vergessen</button>');
    expect(forgetQuestion().text.join(' ')).toContain('bleibt bei Cloudflare');
  });
});

describe('Adresse kopieren', () => {
  it('meldet ein Gelingen; ein Fehler der Zwischenablage wird kein unbehandelter Fehler und kein „Kopiert“', async () => {
    const copied: string[] = [];
    expect(await copyAddress(async (text) => void copied.push(text), ADDRESS)).toBe(true);
    expect(copied).toEqual([ADDRESS]);
    expect(await copyAddress(() => Promise.reject(new Error('Zwischenablage belegt')), ADDRESS)).toBe(false);
    expect(
      await copyAddress(() => {
        throw new Error('sofort');
      }, ADDRESS),
    ).toBe(false);
  });
});

describe('Seitenleiste mit und ohne Fernsteuerung', () => {
  it('ohne Freischaltung gibt es keinen Bereich „Fernsteuerung“', () => {
    for (const remote of [undefined, null]) {
      const html = dialog(remote);
      expect(tabNames(html)).toEqual(SETTINGS_SECTIONS.map((s) => s.name));
      expect(html).not.toContain('Fernsteuerung');
      expect(html).not.toContain('Vermittler');
    }
    expect(settingsSections(false)).toBe(SETTINGS_SECTIONS);
    // Ohne Fernsteuerung öffnet auch eine Angabe „Fernsteuerung“ beim ersten Bereich.
    expect(dialog(null, 'remote')).toMatch(/aria-selected="true"[^>]*>Allgemein</);
  });

  it('mit Fernsteuerung steht ihr Bereich zwischen „Claude-Konten“ und „Tastenkürzel“', () => {
    const html = dialog({ address: null, status: { kind: 'notConfigured', unreadable: false } }, 'remote');
    expect(tabNames(html)).toEqual([
      'Allgemein',
      'Darstellung',
      'Hinweise',
      'Aufgaben',
      'Claude-Konten',
      'Fernsteuerung',
      'Tastenkürzel',
    ]);
    expect(html).toMatch(/aria-selected="true"[^>]*>Fernsteuerung</);
    expect(html).toContain('<h4 class="set-page-title">Fernsteuerung</h4>');
    expect(html).toContain('noch nicht eingerichtet');
    expect(REMOTE_SECTION).toEqual({ id: 'remote', name: 'Fernsteuerung' });
  });

  it('die Pfeiltasten gehen durch die Bereiche samt „Fernsteuerung“', () => {
    const sections = settingsSections(true);
    expect(sectionAfterKey('accounts', { key: 'ArrowDown' }, sections)).toBe('remote');
    expect(sectionAfterKey('remote', { key: 'ArrowDown' }, sections)).toBe('shortcuts');
    expect(sectionAfterKey('shortcuts', { key: 'ArrowUp' }, sections)).toBe('remote');
    expect(sectionAfterKey('remote', { key: 'End' }, sections)).toBe('shortcuts');
    // Ohne Fernsteuerung wie bisher.
    expect(sectionAfterKey('accounts', { key: 'ArrowDown' })).toBe('shortcuts');
  });
});
