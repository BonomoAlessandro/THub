import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { CLOUDFLARE_API, type FetchInit } from '../../src/main/cloudflare';
import { createScenarioFetch, readScenario, scenarioFromFile } from '../../src/main/cloudflareTestMode';
import { relayWorkerFile, startRelaySetup } from '../../src/main/relaySetupMain';
import type { RemoteControl } from '../../src/main/remote/remoteControl';
import type { Clock } from '../../src/main/workspace/ports';
import { RELAY_SETUP_IDLE, type RelaySetupView } from '../../src/shared/relaySetup';
import { makeTempDir } from '../support/tempDir';

// Testmodus des Einrichtens bei Cloudflare (Ticket 63): Das nachgemachte Cloudflare antwortet nach der Datei aus
// `THUB_TEST_CLOUDFLARE`, ohne je nach aussen zu gehen; nur `relay:dev` auf 127.0.0.1 wird wirklich gefragt. Ohne die
// Datei ist Cloudflare nicht erreichbar, und der Browser öffnet nie.

function init(method = 'GET', body?: string | Uint8Array<ArrayBuffer>): FetchInit {
  return { method, headers: {}, body, signal: new AbortController().signal, cache: 'no-store' };
}

/** Eine Uhr mit echten Zeitgebern, wie `systemClock` im Betrieb. */
const realClock: Clock = {
  now: () => Date.now(),
  schedule(ms, callback) {
    const timer = setTimeout(callback, ms);
    return () => clearTimeout(timer);
  },
};

function fakeRemote(): RemoteControl {
  return {
    configuredRelay: async () => null,
    configure: vi.fn(async () => true),
    forget: vi.fn(),
    // Ticket 72: der wartende Vermittler.
    savePendingRelay: vi.fn(async () => true),
    pendingRelay: async () => null,
    setPendingRelayPaused: vi.fn(),
    clearPendingRelay: vi.fn(),
    onRelayChanged: () => () => {},
  } as unknown as RemoteControl;
}

async function waitFor(check: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !check(); i++) await new Promise((resolve) => setTimeout(resolve, 5));
}

describe('Ablauf aus der Datei', () => {
  it('ohne Angaben: ein Konto mit workers.dev-Adresse, kein Vermittler, kein Fehler', () => {
    expect(readScenario({})).toEqual({
      accounts: [{ id: '0123456789abcdef0123456789abcdef', name: 'Testkonto' }],
      subdomain: 'testkonto',
      createSubdomain: 'ok',
      relays: [],
      fail: null,
      relay: null,
      waitSeconds: null,
    });
    expect(readScenario('kaputt')).toEqual(readScenario({}));
  });

  it('liest alle Felder und übergeht, was nicht taugt', () => {
    expect(
      readScenario({
        accounts: 'refused',
        subdomain: null,
        createSubdomain: 'refused',
        relays: [{ name: 'thub-abc123', migrationTag: 'v1' }, { name: 3 }],
        fail: { step: 'upload', kind: 'permission', message: 'nein' },
        relay: { address: 'http://127.0.0.1:1', accessKey: 'k' },
        waitSeconds: 5,
      }),
    ).toEqual({
      accounts: 'refused',
      subdomain: null,
      createSubdomain: 'refused',
      relays: [{ name: 'thub-abc123', migrationTag: 'v1', modifiedOn: null }],
      fail: { step: 'upload', kind: 'permission', message: 'nein' },
      relay: { address: 'http://127.0.0.1:1', accessKey: 'k' },
      waitSeconds: 5,
    });
    expect(readScenario({ fail: { step: 'irgendwo', kind: 'permission' } }).fail).toBeNull();
    expect(readScenario({ fail: { step: 'upload', kind: 'kaputt' } }).fail).toBeNull();
  });

  it('eine Datei, die fehlt oder kaputt ist, gilt nicht, mit einer Zeile in der Ausgabe', () => {
    const dir = makeTempDir();
    const logs: string[] = [];
    expect(scenarioFromFile(path.join(dir, 'fehlt.json'), (l) => logs.push(l))).toBeNull();
    fs.writeFileSync(path.join(dir, 'kaputt.json'), '{');
    expect(scenarioFromFile(path.join(dir, 'kaputt.json'), (l) => logs.push(l))).toBeNull();
    fs.writeFileSync(path.join(dir, 'gut.json'), '﻿{"subdomain":"aus-datei"}');
    expect(scenarioFromFile(path.join(dir, 'gut.json'), (l) => logs.push(l))?.subdomain).toBe('aus-datei');
    expect(logs).toHaveLength(2);
    expect(logs[0]).toMatch(/^Testmodus: THUB_TEST_CLOUDFLARE/);
  });
});

describe('Nachgemachtes Cloudflare', () => {
  it('ohne Ablauf ist Cloudflare nicht erreichbar, und nichts geht hinaus', async () => {
    const relayFetch = vi.fn();
    const logs: string[] = [];
    const fetch = createScenarioFetch({ scenario: () => null, relayFetch, log: (l) => logs.push(l) });
    await expect(fetch(`${CLOUDFLARE_API}/accounts`, init())).rejects.toThrow(/nicht erreichbar/);
    await expect(fetch('https://thub-abc123.beispiel.workers.dev/connect', init())).rejects.toThrow(/keine Anfrage nach aussen/);
    expect(relayFetch).not.toHaveBeenCalled();
    expect(logs).toEqual(['Testmodus: Cloudflare GET /accounts (nachgemacht).']);
  });

  it('nur relay:dev auf 127.0.0.1 wird wirklich gefragt', async () => {
    const relayFetch = vi.fn(async () => new Response('ok'));
    const scenario = readScenario({ relay: { address: 'http://127.0.0.1:5555', accessKey: 'k' } });
    const fetch = createScenarioFetch({ scenario: () => scenario, relayFetch, log: () => {} });
    await fetch('http://127.0.0.1:5555/connect', init());
    expect(relayFetch).toHaveBeenCalledTimes(1);
    await expect(fetch('http://127.0.0.1:6666/connect', init())).rejects.toThrow();
    await expect(fetch('https://example.com/connect', init())).rejects.toThrow();

    const remote = readScenario({ relay: { address: 'https://thub-abc123.beispiel.workers.dev', accessKey: 'k' } });
    const strict = createScenarioFetch({ scenario: () => remote, relayFetch, log: () => {} });
    await expect(strict('https://thub-abc123.beispiel.workers.dev/connect', init())).rejects.toThrow();
    expect(relayFetch).toHaveBeenCalledTimes(1);
  });

  it('jeder nachgestellte Fehler hat seine Antwort', async () => {
    const statuses: Record<string, number> = { invalidKey: 401, permission: 403, unexpected: 500 };
    for (const [kind, status] of Object.entries(statuses)) {
      const scenario = readScenario({ fail: { step: 'scripts', kind } });
      const fetch = createScenarioFetch({ scenario: () => scenario, relayFetch: vi.fn(), log: () => {} });
      const response = await fetch(`${CLOUDFLARE_API}/accounts/0123456789abcdef0123456789abcdef/workers/scripts`, init());
      expect(response.status).toBe(status);
      expect((await response.json()).success).toBe(false);
    }
    const unreachable = readScenario({ fail: { step: 'scripts', kind: 'unreachable' } });
    const fetch = createScenarioFetch({ scenario: () => unreachable, relayFetch: vi.fn(), log: () => {} });
    await expect(fetch(`${CLOUDFLARE_API}/accounts/0123456789abcdef0123456789abcdef/workers/scripts`, init())).rejects.toThrow(TypeError);
  });

  it('nennt beim Hochladen Bindungen und Migration, nie ihre Werte', async () => {
    const logs: string[] = [];
    const scenario = readScenario({});
    const fetch = createScenarioFetch({ scenario: () => scenario, relayFetch: vi.fn(), log: (l) => logs.push(l) });
    const metadata = {
      main_module: 'worker.js',
      bindings: [
        { type: 'durable_object_namespace', name: 'RELAY', class_name: 'Relay' },
        { type: 'secret_text', name: 'ACCESS_KEY', text: 'geheimer-zugang' },
      ],
      migrations: { new_tag: 'v1', new_sqlite_classes: ['Relay'] },
    };
    const body = new TextEncoder().encode(
      `--B\r\nContent-Disposition: form-data; name="metadata"\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(metadata)}\r\n--B--\r\n`,
    );
    const response = await fetch(`${CLOUDFLARE_API}/accounts/0123456789abcdef0123456789abcdef/workers/scripts/thub-abc123`, init('PUT', body));
    expect(response.status).toBe(200);
    expect(logs).toEqual([
      'Testmodus: Cloudflare PUT /accounts/0123456789abcdef0123456789abcdef/workers/scripts/thub-abc123 (nachgemacht): Bindungen RELAY (durable_object_namespace), ACCESS_KEY (secret_text); Migration v1.',
    ]);
    expect(logs.join('')).not.toContain('geheimer-zugang');
  });

  it('unbekannte Aufrufe: wie Cloudflare „No route for the URI“', async () => {
    const scenario = readScenario({});
    const fetch = createScenarioFetch({ scenario: () => scenario, relayFetch: vi.fn(), log: () => {} });
    const response = await fetch(`${CLOUDFLARE_API}/zones`, init('DELETE'));
    expect(response.status).toBe(404);
    expect((await response.json()).errors[0].code).toBe(7003);
  });
});

describe('Einrichten im Hauptprozess', () => {
  it('das Programm liegt unter dist/relay/worker.js der App', () => {
    expect(relayWorkerFile(path.join('C:', 'app'))).toBe(path.join('C:', 'app', 'dist', 'relay', 'worker.js'));
  });

  it('Testmodus ohne THUB_TEST_CLOUDFLARE: „Cloudflare nicht erreichbar“, kein echtes fetch, kein Browser', async () => {
    const sessionFetch = vi.fn();
    const openExternal = vi.fn(async () => {});
    const views: RelaySetupView[] = [];
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const setup = startRelaySetup({
        remote: fakeRemote(),
        sessionFetch,
        appPath: makeTempDir(),
        clock: realClock,
        testMode: true,
        env: {},
        openExternal,
        send: (view) => views.push(view),
      });
      expect(setup.view()).toEqual(RELAY_SETUP_IDLE);
      setup.command({ type: 'openTokenPage' });
      setup.command({ type: 'start', key: 'cfat_Schluessel0123456789abcdef' });
      await waitFor(() => setup.view().phase.kind === 'failed');
      expect(setup.view().phase).toEqual({ kind: 'failed', step: 'verify', failure: { kind: 'unreachable' } });
      expect(sessionFetch).not.toHaveBeenCalled();
      expect(openExternal).not.toHaveBeenCalled();
      expect(log.mock.calls.map((c) => String(c[0]))).toContainEqual(expect.stringMatching(/^Testmodus: Der Browser würde https:\/\/dash\.cloudflare\.com\/.* öffnen\.$/));
      expect(views.at(-1)?.phase.kind).toBe('failed');
    } finally {
      log.mockRestore();
    }
  });

  it('Testmodus mit Datei: das nachgemachte Cloudflare, relay:dev über das fetch der Session', async () => {
    const dir = makeTempDir();
    const file = path.join(dir, 'cloudflare.json');
    fs.writeFileSync(file, JSON.stringify({ relay: { address: 'http://127.0.0.1:5555', accessKey: 'schluessel-relay-dev' }, waitSeconds: 1 }));
    fs.mkdirSync(path.join(dir, 'dist', 'relay'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'dist', 'relay', 'worker.js'), 'export default {};');
    const asked: string[] = [];
    const sessionFetch = vi.fn(async (url: string) => {
      asked.push(url);
      return new Response(JSON.stringify({ thubRelay: 1, reason: 'ready', version: 1, time: Date.now() }));
    });
    const remote = fakeRemote();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const setup = startRelaySetup({
        remote,
        sessionFetch,
        appPath: dir,
        clock: realClock,
        testMode: true,
        env: { THUB_TEST_CLOUDFLARE: file },
        openExternal: vi.fn(),
        send: () => {},
      });
      setup.command({ type: 'start', key: 'cfat_Schluessel0123456789abcdef' });
      await waitFor(() => setup.view().phase.kind === 'done');
      expect(setup.view().phase).toEqual({ kind: 'done', address: 'http://127.0.0.1:5555' });
      expect(asked).toEqual(['http://127.0.0.1:5555/connect']);
      expect(remote.configure).toHaveBeenCalledWith({
        address: 'http://127.0.0.1:5555',
        accessKey: 'schluessel-relay-dev',
        name: expect.stringMatching(/^thub-[a-z0-9]{6}$/),
        replace: false,
      });
    } finally {
      log.mockRestore();
    }
  });

  it('ohne Testmodus: das fetch der Session für Cloudflare, der Browser öffnet', async () => {
    const sessionFetch = vi.fn(async () => new Response(JSON.stringify({ success: false, errors: [{ code: 1000, message: 'Invalid API Token' }] }), { status: 401 }));
    const openExternal = vi.fn(async () => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const setup = startRelaySetup({
        remote: fakeRemote(),
        sessionFetch,
        appPath: makeTempDir(),
        clock: realClock,
        testMode: false,
        env: { THUB_TEST_CLOUDFLARE: 'wird übergangen' },
        openExternal,
        send: () => {},
      });
      setup.command({ type: 'openTokenPage' });
      expect(openExternal).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/dash\.cloudflare\.com\/\?to=\/:account\/api-tokens&/));
      setup.command({ type: 'start', key: 'cfat_Schluessel0123456789abcdef' });
      await waitFor(() => setup.view().phase.kind === 'failed');
      expect(setup.view().phase).toEqual({ kind: 'failed', step: 'verify', failure: { kind: 'invalidKey' } });
      expect(sessionFetch).toHaveBeenCalledWith(`${CLOUDFLARE_API}/accounts?page=1&per_page=50`, expect.objectContaining({ method: 'GET' }));
    } finally {
      log.mockRestore();
    }
  });
});
