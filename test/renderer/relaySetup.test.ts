import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { RelaySetupFailure, RelaySetupPhase, RelaySetupStep, RelaySetupView } from '../../src/shared/relaySetup';
import type { THubApi } from '../../src/shared/types';

// Einrichten bei Cloudflare im Bereich „Fernsteuerung“ (Ticket 63), als Markup ohne Fenster: das Formular mit den zwei
// Schritten, jeder Schritt laufend, gelungen und gescheitert, jede Wahl, jeder Fehler, „eingerichtet“, „Erneut
// hochladen“ und „Vermittler aktualisieren“, der fremde Vermittler mit Rückfrage. Dialoge zeichnen an Ort und Stelle.

vi.mock('react-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-dom')>();
  return { ...actual, createPortal: (node: ReactNode) => node };
});

vi.stubGlobal('document', { body: {} });
vi.stubGlobal('window', {
  thub: {
    send: () => {},
    sendRemote: () => {},
    sendRelaySetup: () => {},
    writeClipboard: () => Promise.resolve(),
  } satisfies Partial<THubApi>,
});

const { RelaySetup } = await import('../../src/renderer/settings/RelaySetup');
const { RemoteSettings } = await import('../../src/renderer/settings/RemoteSettings');
const text = await import('../../src/renderer/settings/relaySetupText');

const STEPS: RelaySetupStep[] = ['verify', 'subdomain', 'createSubdomain', 'inspect', 'upload', 'enable', 'wait', 'save'];
const ADDRESS = 'https://thub-k3x9qa.beispiel.workers.dev';

function view(phase: RelaySetupPhase, done: RelaySetupStep[] = [], mode: RelaySetupView['mode'] = 'setup'): RelaySetupView {
  return { mode, phase, done };
}

function render(
  v: RelaySetupView,
  options: { configured?: boolean; tooOld?: boolean; initialOpen?: boolean; initialQuestion?: boolean } = {},
): string {
  return renderToStaticMarkup(
    createElement(RelaySetup, {
      view: v,
      configured: options.configured ?? false,
      tooOld: options.tooOld ?? false,
      send: vi.fn(),
      initialOpen: options.initialOpen,
      initialQuestion: options.initialQuestion,
    }),
  );
}

/** Text, wie er im Markup steht. */
function escaped(value: string): string {
  return value.replace(/&/g, '&amp;');
}

/** Die Schritte in der Anzeige: Zustand und Text. */
function progress(html: string): [string, string][] {
  return [...html.matchAll(/<li class="relay-step" data-step="[^"]+" data-state="([^"]+)">([^<]+)<\/li>/g)].map((m) => [m[1], m[2]]);
}

describe('Ohne Vermittler: die zwei Schritte', () => {
  it('Schlüssel bei Cloudflare erstellen, Schlüssel einfügen, Einrichten (gesperrt, solange das Feld leer ist)', () => {
    const html = render(view({ kind: 'idle' }));
    expect(html).toContain('<div class="relay-setup" data-phase="idle">');
    expect(html).toContain(`<p class="set-desc relay-intro">${text.keyFormIntro('setup')}</p>`);
    expect(html).toContain('<button type="button" class="btn sm">Schlüssel bei Cloudflare erstellen</button>');
    expect(html).toContain('öffnet den Browser mit einem ausgefüllten Formular');
    expect(html).toMatch(/<label for="[^"]+">Schlüssel einfügen<\/label><input id="[^"]+" type="password" class="relay-input relay-key" autoComplete="off" spellCheck="false" data-setup-focus="true" value=""\/>/);
    expect(html).toContain('<button type="button" class="btn sm primary" disabled="">Einrichten</button>');
    // Nichts zu schliessen: Ohne Vermittler ist das Formular der Bereich.
    expect(html).not.toContain('Abbrechen');
    expect(progress(html)).toEqual([]);
  });

  it('steht im Bereich „Fernsteuerung“ unter „noch nicht eingerichtet“', () => {
    const html = renderToStaticMarkup(
      createElement(RemoteSettings, {
        view: { address: null, status: { kind: 'notConfigured', unreadable: false } },
        send: vi.fn(),
        copy: () => Promise.resolve(),
      }),
    );
    expect(html.indexOf('noch nicht eingerichtet')).toBeLessThan(html.indexOf('Schlüssel bei Cloudflare erstellen'));
    expect(html).toContain('>Einrichten</button>');
  });
});

describe('Mit Vermittler: erneut hochladen und aktualisieren', () => {
  it('„Erneut hochladen …“, geöffnet mit „Hochladen“ und „Abbrechen“', () => {
    expect(render(view({ kind: 'idle' }), { configured: true })).toBe(
      '<button type="button" class="btn sm relay-again">Erneut hochladen …</button>',
    );
    const html = render(view({ kind: 'idle' }), { configured: true, initialOpen: true });
    expect(html).toContain(text.keyFormIntro('again'));
    expect(html).toContain('>Hochladen</button>');
    expect(html).toContain('<button type="button" class="btn sm">Abbrechen</button>');
  });

  it('braucht THub einen neueren: „Vermittler aktualisieren …“ hervorgehoben, „Aktualisieren“', () => {
    expect(render(view({ kind: 'idle' }), { configured: true, tooOld: true })).toBe(
      '<button type="button" class="btn sm primary relay-again">Vermittler aktualisieren …</button>',
    );
    const html = render(view({ kind: 'idle' }), { configured: true, tooOld: true, initialOpen: true });
    expect(html).toContain(text.keyFormIntro('tooOld'));
    expect(html).toContain('>Aktualisieren</button>');
  });

  it('im Bereich neben „Vermittler vergessen …“, je nach Zustand', () => {
    const area = (kind: 'connected' | 'relayTooOld') =>
      renderToStaticMarkup(
        createElement(RemoteSettings, {
          view: { address: ADDRESS, status: kind === 'connected' ? { kind } : { kind, version: 0, required: 1 } },
          send: vi.fn(),
          copy: () => Promise.resolve(),
        }),
      );
    expect(area('connected')).toContain('Erneut hochladen …</button><button type="button" class="btn sm remote-forget">');
    expect(area('relayTooOld')).toContain('Vermittler aktualisieren …</button>');
  });
});

describe('Jeder Schritt', () => {
  it.each(STEPS)('%s: laufend (bis zum Speichern mit „Abbrechen“), danach gelungen, gescheitert mit Namen', (step) => {
    const before = STEPS.slice(0, STEPS.indexOf(step)).filter((s) => s !== 'createSubdomain');
    const html = render(view({ kind: 'running', step }, before));
    expect(progress(html)).toEqual([
      ...before.map((s): [string, string] => ['done', text.stepText(s, 'done')]),
      ['running', text.stepText(step, 'running')],
    ]);
    // Ab dem Speichern lässt sich nicht mehr abbrechen.
    if (step === 'save') expect(html).not.toContain('Abbrechen');
    else expect(html).toContain('<button type="button" class="btn sm" data-setup-focus="true">Abbrechen</button>');
    expect(text.stepText(step, 'running')).toMatch(/ …$/);
    const failed = render(view({ kind: 'failed', step, failure: { kind: 'unreachable' } }, before));
    expect(progress(failed).at(-1)).toEqual(['failed', text.stepText(step, 'failed')]);
  });

  it('alle Texte sind verschieden', () => {
    for (const state of ['running', 'done', 'failed'] as const) {
      expect(new Set(STEPS.map((s) => text.stepText(s, state))).size).toBe(STEPS.length);
    }
  });

  it('wie in der Skizze: ✓ Schlüssel geprüft, ◌ Vermittler wird hochgeladen …', () => {
    const html = render(view({ kind: 'running', step: 'upload' }, ['verify']));
    expect(progress(html)).toEqual([
      ['done', 'Schlüssel geprüft'],
      ['running', 'Vermittler wird hochgeladen …'],
    ]);
  });
});

describe('Jede Wahl', () => {
  it('mehrere Konten: eines wählen, das erste vorgewählt', () => {
    const html = render(
      view({
        kind: 'chooseAccount',
        accounts: [
          { id: 'a'.repeat(32), name: 'Privat' },
          { id: 'b'.repeat(32), name: 'Firma' },
        ],
      }),
    );
    expect(html).toContain(text.CHOOSE_ACCOUNT_TEXT);
    expect(html).toContain('role="radiogroup" aria-label="Cloudflare-Konto"');
    expect(html).toMatch(/<input type="radio" data-setup-focus="true" name="[^"]+" checked="" value="a{32}"\/><span>Privat<\/span>/);
    expect(html).toMatch(/<input type="radio" name="[^"]+" value="b{32}"\/><span>Firma<\/span>/);
    expect(html).toContain('<button type="button" class="btn sm primary">Weiter</button>');
    expect(html).toContain('>Abbrechen</button>');
  });

  it.each(['refused', 'none'] as const)('Kontokennung eingeben (%s), mit dem Hinweis, wo sie steht', (reason) => {
    const html = render(view({ kind: 'enterAccountId', reason, invalid: false }, []));
    const { intro, hint } = text.accountIdText(reason);
    expect(html).toContain(intro);
    expect(html).toContain(escaped(hint));
    expect(hint).toContain('Account ID');
    expect(html).toContain('>Kontokennung</label>');
    expect(html).toContain('aria-invalid="false"');
    expect(html).not.toContain(text.ACCOUNT_ID_INVALID);
    const invalid = render(view({ kind: 'enterAccountId', reason, invalid: true }));
    expect(invalid).toContain(`<p class="relay-invalid">${text.ACCOUNT_ID_INVALID}</p>`);
    expect(invalid).toContain('aria-invalid="true"');
  });

  it('workers.dev-Adresse: Vorschlag im Feld, „Anlegen“; ungültig mit Erklärung', () => {
    const html = render(view({ kind: 'nameSubdomain', proposal: 'thub-vorschlg', invalid: false }, ['verify']));
    expect(html).toContain(text.SUBDOMAIN_TEXT);
    expect(html).toContain('value="thub-vorschlg"');
    expect(html).toContain('<span class="relay-suffix">.workers.dev</span>');
    expect(html).toContain('>Anlegen</button>');
    expect(render(view({ kind: 'nameSubdomain', proposal: '-x', invalid: true }))).toContain(text.SUBDOMAIN_INVALID);
  });

  it('Cloudflare lehnt das Anlegen ab: Link dorthin und „Weiter“, mit der Meldung; noch keine nach „Weiter“', () => {
    const html = render(view({ kind: 'subdomainByHand', message: 'Subdomain unavailable (10032)', stillMissing: false }));
    expect(html).toContain(escaped(text.subdomainByHandText(false)));
    expect(html).toContain('<p class="set-desc relay-message">Cloudflare meldet: Subdomain unavailable (10032)</p>');
    expect(html).toContain('>Bei Cloudflare öffnen</button>');
    expect(html).toContain('<button type="button" class="btn sm primary">Weiter</button>');
    const again = render(view({ kind: 'subdomainByHand', message: null, stillMissing: true }));
    expect(again).toContain(escaped(text.subdomainByHandText(true)));
    expect(again).not.toContain('Cloudflare meldet');
  });
});

describe('Fremder Vermittler', () => {
  it('erklärt Koppeln und Ersetzen, „Ersetzen …“ und „Abbrechen“', () => {
    const html = render(view({ kind: 'foreignRelay', name: 'thub-zzz999' }, ['verify', 'subdomain', 'inspect']));
    for (const line of text.foreignRelayText('thub-zzz999')) expect(html).toContain(line);
    expect(html).toContain('Mit Code koppeln');
    expect(html).toContain('<button type="button" class="btn sm danger">Ersetzen …</button>');
    expect(html).toContain('<button type="button" class="btn sm" data-setup-focus="true">Abbrechen</button>');
    expect(html).not.toContain('Vermittler ersetzen?');
  });

  it('mit Rückfrage: was ein Ersetzen trennt und was dieser Rechner vergisst', () => {
    const html = render(view({ kind: 'foreignRelay', name: 'thub-zzz999' }), { initialQuestion: true });
    const { title, text: lines } = text.replaceQuestion('thub-zzz999');
    expect(html).toContain(title);
    for (const line of lines) expect(html).toContain(`<p>${line}</p>`);
    expect(lines.join(' ')).toContain('neu gekoppelt');
    expect(lines.join(' ')).toContain('Vermittler vergessen');
    expect(html).toContain('<button type="button" class="btn" data-autofocus="true">Abbrechen</button>');
    expect(html).toContain('<button type="button" class="btn danger">Ersetzen</button>');
  });
});

describe('Eigener Vermittler mit unlesbarem Zugangsschlüssel', () => {
  it('erklärt es statt „fremd“, mit „Neu einrichten …“ und Rückfrage', () => {
    const html = render(view({ kind: 'ownUnreadable', name: 'thub-abc123' }, ['verify', 'subdomain', 'inspect']));
    for (const line of text.ownUnreadableText('thub-abc123')) expect(html).toContain(line);
    expect(html).not.toContain(text.foreignRelayText('thub-abc123')[0]);
    expect(html).toContain('<button type="button" class="btn sm danger">Neu einrichten …</button>');
    expect(html).not.toContain('Ersetzen');
    const asking = render(view({ kind: 'ownUnreadable', name: 'thub-abc123' }), { initialQuestion: true });
    const { title, text: lines } = text.renewQuestion('thub-abc123');
    expect(asking).toContain(title);
    for (const line of lines) expect(asking).toContain(`<p>${line}</p>`);
    expect(asking).toContain('<button type="button" class="btn danger">Neu einrichten</button>');
  });
});

describe('Jeder Fehler', () => {
  const failures: RelaySetupFailure[] = [
    { kind: 'invalidKey' },
    { kind: 'permission', message: 'Authentication error (10000)' },
    { kind: 'unreachable' },
    { kind: 'relayNotResponding' },
    { kind: 'unexpected', message: 'Boom (10013)' },
    { kind: 'unknownAccount', message: 'Unauthorized to access requested resource (9109)' },
    { kind: 'relayAccessDenied' },
    { kind: 'dailyLimit' },
  ];

  it.each(failures)('$kind: eigener Titel und Text, das Formular zum erneuten Versuch', (failure) => {
    const html = render(view({ kind: 'failed', step: 'upload', failure }, ['verify', 'subdomain', 'inspect']));
    const { title, text: body, message } = text.failureText(failure);
    expect(html).toContain(`<div class="relay-error" role="alert" data-failure="${failure.kind}"><div class="relay-error-title">${title}</div>`);
    expect(html).toContain(body);
    if (message) expect(html).toContain(`<p class="set-desc relay-message">${message}</p>`);
    expect(html).toContain('>Einrichten</button>');
    expect(html).toContain('<button type="button" class="btn sm">Schliessen</button>');
  });

  it('Titel und Texte sind je Grund verschieden; die Meldung von Cloudflare steht dabei', () => {
    const texts = failures.map((f) => text.failureText(f));
    expect(new Set(texts.map((t) => t.title)).size).toBe(failures.length);
    expect(new Set(texts.map((t) => t.text)).size).toBe(failures.length);
    expect(texts.map((t) => t.title)).toEqual([
      'Schlüssel ungültig',
      'Berechtigung fehlt',
      'Cloudflare nicht erreichbar',
      'Vermittler antwortet nicht',
      'Unerwartete Antwort',
      'Konto unbekannt',
      'Zugang abgelehnt',
      'Tageslimit erreicht',
    ]);
    expect(text.failureText({ kind: 'unknownAccount', message: 'Z' }).message).toBe('Cloudflare meldet: Z');
    expect(text.failureText({ kind: 'permission', message: 'X' }).message).toBe('Cloudflare meldet: X');
    expect(text.failureText({ kind: 'permission', message: null }).message).toBeNull();
    expect(text.failureText({ kind: 'unexpected', message: 'Y' }).message).toBe('Y');
  });

  it('beim Aktualisieren steht der erneute Versuch als „Hochladen“ bzw. „Aktualisieren“ da', () => {
    const failed = view({ kind: 'failed', step: 'wait', failure: { kind: 'relayNotResponding' } }, [], 'update');
    expect(render(failed, { configured: true })).toContain('>Hochladen</button>');
    expect(render(failed, { configured: true, tooOld: true })).toContain('>Aktualisieren</button>');
  });
});

describe('Eingerichtet', () => {
  it('mit dem Rat, den Schlüssel bei Cloudflare zu löschen', () => {
    const html = render(view({ kind: 'done', address: ADDRESS }, ['verify', 'subdomain', 'inspect', 'upload', 'enable', 'wait', 'save']));
    expect(html).toContain('<div class="relay-done" role="status"><div class="relay-done-title">Vermittler eingerichtet</div>');
    expect(html).toContain(text.doneText('setup').text);
    expect(text.doneText('setup').text).toContain('Lösche ihn');
    expect(html).toContain('>Schlüssel bei Cloudflare löschen</button>');
    expect(html).toContain('<button type="button" class="btn sm primary" data-setup-focus="true">Fertig</button>');
    expect(progress(html).every(([state]) => state === 'done')).toBe(true);
  });

  it('aktualisiert', () => {
    expect(render(view({ kind: 'done', address: ADDRESS }, [], 'update'), { configured: true })).toContain('Vermittler aktualisiert');
  });
});
