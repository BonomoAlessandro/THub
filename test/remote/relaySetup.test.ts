import { describe, expect, it } from 'vitest';
import { createScenarioFetch } from '../../src/main/cloudflareTestMode';
import { WAIT_TIMING } from '../../src/main/remote/relayWait';
import { tokenListUrl, tokenTemplateUrl, workersPageUrl } from '../../src/main/remote/relayDeployment';
import type { RelaySetup } from '../../src/main/remote/remoteControl';
import { RELAY_COMPATIBILITY_DATE, RELAY_VERSION } from '../../src/relay/protocol';
import { cfError, json, settle } from './cloudflareSupport';
import { ACCOUNT, harness, KEY, NOW, SOURCE } from './relaySetupHarness';
import { FakeSecrets, MemoryRemoteStorage } from './remoteFakes';

// Einrichten des Vermittlers bei Cloudflare (Ticket 63): der Ablauf mit dem echten Port über dem nachgemachten
// Cloudflare, nach den sechs Schritten der Spezifikation. Erstes Einrichten; fehlende workers.dev-Adresse, anlegbar und
// abgelehnt; kein, ein und mehrere Konten; Auflisten abgelehnt; Aktualisieren ohne zweite Migration; fremder
// Vermittler; halb fertiger Vermittler; jeder Fehler; Abbrechen in jedem Schritt; Warten auf die erste Antwort. Seit
// Ticket 72 fragt THub einen neuen Namen zuerst bei DNS über HTTPS, bis er mehrmals hintereinander auflöst
// (`settleDns`); das Warten selbst prüft relaySetupWait.test.ts.

const WAIT_LIMIT_MS = WAIT_TIMING.limitMs;
const WAIT_POLL_MS = WAIT_TIMING.pollMs;
const ACCESS_GRACE_MS = WAIT_TIMING.accessGraceMs;
const OTHER = 'fedcba9876543210fedcba9876543210';
const ADDRESS = 'https://thub-abc123.testkonto.workers.dev';
const ALL_STEPS = ['verify', 'subdomain', 'inspect', 'upload', 'enable', 'wait', 'save'];

describe('Einrichten: erstes Mal', () => {
  it('ein Konto mit workers.dev-Adresse: prüfen, hochladen, freischalten, warten, speichern, verbinden', async () => {
    const t = await harness();
    await t.start();
    // Ticket 72: Den neuen Namen fragt THub erst bei DNS über HTTPS, den Vermittler noch nicht.
    expect(t.phase()).toEqual({ kind: 'running', step: 'wait' });
    expect(t.relay.asks).toBe(0);
    expect(t.dns.names).toEqual(['thub-abc123.testkonto.workers.dev']);
    await t.settleDns();
    expect(t.phase()).toEqual({ kind: 'done', address: ADDRESS });
    expect(t.setup.view()).toEqual({ mode: 'setup', phase: { kind: 'done', address: ADDRESS }, done: ALL_STEPS });
    expect(t.routes()).toEqual([
      'GET /accounts',
      `GET /accounts/${ACCOUNT}/tokens/verify`,
      `GET /accounts/${ACCOUNT}/workers/subdomain`,
      `GET /accounts/${ACCOUNT}/workers/scripts`,
      `PUT /accounts/${ACCOUNT}/workers/scripts/thub-abc123`,
      `POST /accounts/${ACCOUNT}/workers/scripts/thub-abc123/subdomain`,
    ]);
    expect(t.uploads).toEqual([
      {
        scriptName: 'thub-abc123',
        source: SOURCE,
        metadata: {
          main_module: 'worker.js',
          compatibility_date: RELAY_COMPATIBILITY_DATE,
          bindings: [
            { type: 'durable_object_namespace', name: 'RELAY', class_name: 'Relay' },
            { type: 'secret_text', name: 'ACCESS_KEY', text: 'zugang-eins-0123456789' },
          ],
          migrations: { new_tag: 'v1', new_sqlite_classes: ['Relay'] },
        },
      },
    ]);
    // Gespeichert über die Fernsteuerung, die sich gleich verbindet.
    expect(await t.remote.configuredRelay()).toEqual({ address: ADDRESS, accessKey: 'zugang-eins-0123456789', name: 'thub-abc123' });
    expect(t.file()?.relay).toMatchObject({ address: ADDRESS, name: 'thub-abc123' });
    expect(t.connector.last.target.wsUrl).toBe('wss://thub-abc123.testkonto.workers.dev/connect');
    expect(t.remote.view().status).toEqual({ kind: 'connecting' });
  });

  it('zeigt jeden Schritt, während er läuft, und danach als gelungen', async () => {
    const t = await harness();
    await t.start();
    await t.settleDns();
    const running = t.views.filter((v) => v.phase.kind === 'running').map((v) => (v.phase as { step: string }).step);
    expect([...new Set(running)]).toEqual(ALL_STEPS);
    expect(t.views.at(-1)?.phase.kind).toBe('done');
  });

  it('„Schlüssel bei Cloudflare erstellen“ öffnet die Vorlagen-Adresse; danach die Liste der Schlüssel des Kontos', async () => {
    const t = await harness();
    await t.send({ type: 'openTokenPage' });
    expect(t.opened).toEqual([tokenTemplateUrl()]);
    await t.start();
    await t.settleDns();
    await t.send({ type: 'openTokenList' });
    expect(t.opened.at(-1)).toBe(tokenListUrl(ACCOUNT));
    await t.send({ type: 'dismiss' });
    expect(t.setup.view()).toEqual({ mode: 'setup', phase: { kind: 'idle' }, done: [] });
  });

  it('ein zweiter Start während eines Versuchs wird übergangen', async () => {
    const t = await harness({ scenario: { accounts: [{ id: ACCOUNT, name: 'A' }, { id: OTHER, name: 'B' }] } });
    await t.start();
    expect(t.phase().kind).toBe('chooseAccount');
    await t.start();
    expect(t.routes()).toEqual(['GET /accounts']);
  });

  it('etwas, das kein Schlüssel sein kann, geht nicht an Cloudflare', async () => {
    const t = await harness();
    for (const bad of ['', 'kurz', 'mit leerzeichen drin 0123456789', 'umlaut-ä-0123456789']) {
      await t.start(bad);
      expect(t.phase()).toEqual({ kind: 'failed', step: 'verify', failure: { kind: 'invalidKey' } });
      await t.send({ type: 'dismiss' });
    }
    expect(t.recorder.requests).toEqual([]);
  });
});

describe('Einrichten: Konten', () => {
  it('mehrere Konten: der Nutzer wählt, und das gewählte gilt', async () => {
    const t = await harness({ scenario: { accounts: [{ id: ACCOUNT, name: 'Privat' }, { id: OTHER, name: 'Firma' }] } });
    await t.start();
    expect(t.phase()).toEqual({
      kind: 'chooseAccount',
      accounts: [
        { id: ACCOUNT, name: 'Privat' },
        { id: OTHER, name: 'Firma' },
      ],
    });
    await t.send({ type: 'chooseAccount', accountId: 'gibt-es-nicht' });
    expect(t.phase().kind).toBe('chooseAccount');
    await t.send({ type: 'chooseAccount', accountId: OTHER });
    await t.settleDns();
    expect(t.phase().kind).toBe('done');
    expect(t.routes().slice(1)).toContain(`PUT /accounts/${OTHER}/workers/scripts/thub-abc123`);
    expect(t.routes().some((r) => r.includes(ACCOUNT))).toBe(false);
  });

  it('kein Konto: Kontokennung eingeben; eine falsche Eingabe sagt es', async () => {
    const t = await harness({ scenario: { accounts: [] } });
    await t.start();
    expect(t.phase()).toEqual({ kind: 'enterAccountId', reason: 'none', invalid: false });
    await t.send({ type: 'enterAccountId', accountId: 'nicht-hex' });
    expect(t.phase()).toEqual({ kind: 'enterAccountId', reason: 'none', invalid: true });
    await t.send({ type: 'enterAccountId', accountId: `  ${OTHER.toUpperCase()} ` });
    await t.settleDns();
    expect(t.phase().kind).toBe('done');
    expect(t.routes()[1]).toBe(`GET /accounts/${OTHER}/tokens/verify`);
  });

  it('Auflisten abgelehnt: Kontokennung eingeben, mit eigenem Grund', async () => {
    const t = await harness({ scenario: { accounts: 'refused' } });
    await t.start();
    expect(t.phase()).toEqual({ kind: 'enterAccountId', reason: 'refused', invalid: false });
    await t.send({ type: 'enterAccountId', accountId: ACCOUNT });
    await t.settleDns();
    expect(t.phase().kind).toBe('done');
  });
});

describe('Einrichten: workers.dev-Adresse', () => {
  it('fehlt sie, schlägt THub einen Namen vor und legt den bestätigten an', async () => {
    const t = await harness({ scenario: { subdomain: null } });
    await t.start();
    expect(t.phase()).toEqual({ kind: 'nameSubdomain', proposal: 'thub-vorschlg', invalid: false });
    await t.send({ type: 'createSubdomain', name: '-ungültig' });
    expect(t.phase()).toEqual({ kind: 'nameSubdomain', proposal: '-ungültig', invalid: true });
    expect(t.routes()).not.toContain(`PUT /accounts/${ACCOUNT}/workers/subdomain`);
    await t.send({ type: 'createSubdomain', name: 'Mein-Konto' });
    await t.settleDns();
    expect(t.phase()).toEqual({ kind: 'done', address: 'https://thub-abc123.mein-konto.workers.dev' });
    expect(t.routes()).toContain(`PUT /accounts/${ACCOUNT}/workers/subdomain`);
    expect(t.setup.view().done).toEqual(['verify', 'createSubdomain', 'inspect', 'upload', 'enable', 'wait', 'save']);
  });

  it('lehnt Cloudflare das Anlegen ab: Link dorthin, „Weiter“ liest neu, bis es sie gibt', async () => {
    const t = await harness({ scenario: { subdomain: null, createSubdomain: 'refused' } });
    await t.start();
    await t.send({ type: 'createSubdomain', name: 'vergeben' });
    expect(t.phase()).toEqual({
      kind: 'subdomainByHand',
      message: 'Testmodus: Cloudflare lehnt diese workers.dev-Adresse ab. (10013)',
      stillMissing: false,
    });
    await t.send({ type: 'openSubdomainPage' });
    expect(t.opened).toEqual([workersPageUrl(ACCOUNT)]);
    await t.send({ type: 'continue' });
    expect(t.phase()).toEqual({ kind: 'subdomainByHand', message: null, stillMissing: true });
    t.changeScenario({ subdomain: 'von-hand' });
    await t.send({ type: 'continue' });
    await t.settleDns();
    expect(t.phase()).toEqual({ kind: 'done', address: 'https://thub-abc123.von-hand.workers.dev' });
  });
});

describe('Aktualisieren', () => {
  it('mit demselben Namen und Zugangsschlüssel, ohne zweite Migration; die Adresse bleibt', async () => {
    const t = await harness({
      configured: { address: ADDRESS, accessKey: 'bisheriger-zugang-0123', name: 'thub-abc123' },
      scenario: { relays: [{ name: 'thub-abc123', migrationTag: 'v1' }] },
    });
    await t.start();
    expect(t.setup.view()).toMatchObject({ mode: 'update', phase: { kind: 'done', address: ADDRESS } });
    // Ticket 72: Die eingerichtete Adresse kennt der DNS schon; gespeichert ist alles, nichts wartet.
    expect(t.dns.asks).toBe(0);
    expect(t.file()?.pendingRelay).toBeUndefined();
    expect(t.uploads).toHaveLength(1);
    expect(t.uploads[0].scriptName).toBe('thub-abc123');
    expect(t.uploads[0].metadata).not.toHaveProperty('migrations');
    expect(t.uploads[0].metadata.bindings[1]).toEqual({ type: 'secret_text', name: 'ACCESS_KEY', text: 'bisheriger-zugang-0123' });
    expect(await t.remote.configuredRelay()).toEqual({ address: ADDRESS, accessKey: 'bisheriger-zugang-0123', name: 'thub-abc123' });
  });

  it('fehlt der eigene im Konto (bei Cloudflare gelöscht), entsteht er neu mit Namen, Schlüssel und Migration', async () => {
    const t = await harness({ configured: { address: ADDRESS, accessKey: 'bisheriger-zugang-0123', name: 'thub-abc123' } });
    await t.start();
    expect(t.phase()).toEqual({ kind: 'done', address: ADDRESS });
    expect(t.uploads[0]).toMatchObject({ scriptName: 'thub-abc123', metadata: { migrations: { new_tag: 'v1' } } });
    expect(t.uploads[0].metadata.bindings[1].text).toBe('bisheriger-zugang-0123');
  });

  it('ein unbekannter Stand der Migration wird nicht überschrieben', async () => {
    const t = await harness({
      configured: { address: ADDRESS, accessKey: 'bisheriger-zugang-0123', name: 'thub-abc123' },
      scenario: { relays: [{ name: 'thub-abc123', migrationTag: 'v9' }] },
    });
    await t.start();
    expect(t.phase()).toMatchObject({ kind: 'failed', step: 'upload', failure: { kind: 'unexpected' } });
    expect(t.uploads).toEqual([]);
  });
});

describe('Fremder Vermittler', () => {
  it('fragt nach, statt ihn zu überschreiben; Abbrechen lässt alles stehen', async () => {
    const t = await harness({ scenario: { relays: [{ name: 'thub-zzz999', migrationTag: 'v1' }] } });
    await t.start();
    expect(t.phase()).toEqual({ kind: 'foreignRelay', name: 'thub-zzz999' });
    expect(t.setup.view().done).toEqual(['verify', 'subdomain', 'inspect']);
    await t.send({ type: 'cancel' });
    expect(t.phase()).toEqual({ kind: 'idle' });
    expect(t.uploads).toEqual([]);
  });

  it('ersetzt ihn nach Bestätigung mit neuem Zugangsschlüssel und vergisst den bisherigen dieses Rechners', async () => {
    const t = await harness({
      configured: { address: 'https://thub-alt111.anders.workers.dev', accessKey: 'alter-zugang-0123456789', name: 'thub-alt111' },
      scenario: { relays: [{ name: 'thub-zzz999', migrationTag: 'v1', modifiedOn: '2026-12-01T00:00:00Z' }, { name: 'thub-yyy888', modifiedOn: '2026-11-01T00:00:00Z' }] },
    });
    await t.start();
    expect(t.phase()).toEqual({ kind: 'foreignRelay', name: 'thub-zzz999' });
    await t.send({ type: 'replaceRelay' });
    await t.settleDns();
    expect(t.phase()).toEqual({ kind: 'done', address: 'https://thub-zzz999.testkonto.workers.dev' });
    expect(t.uploads).toHaveLength(1);
    expect(t.uploads[0].scriptName).toBe('thub-zzz999');
    expect(t.uploads[0].metadata).not.toHaveProperty('migrations');
    expect(t.uploads[0].metadata.bindings[1].text).toBe('zugang-eins-0123456789');
    expect(t.logs).toContain('Fernsteuerung: Vermittler vergessen.');
    expect(t.remoteViews.some((v) => v.status.kind === 'notConfigured')).toBe(true);
    expect(await t.remote.configuredRelay()).toEqual({
      address: 'https://thub-zzz999.testkonto.workers.dev',
      accessKey: 'zugang-eins-0123456789',
      name: 'thub-zzz999',
    });
    expect(t.setup.view().mode).toBe('setup');
  });

  it('der eigene neben einem fremden: kein Rückfrage, der eigene wird aktualisiert', async () => {
    const t = await harness({
      configured: { address: ADDRESS, accessKey: 'bisheriger-zugang-0123', name: 'thub-abc123' },
      scenario: { relays: [{ name: 'thub-zzz999', migrationTag: 'v1' }, { name: 'thub-abc123', migrationTag: 'v1' }] },
    });
    await t.start();
    expect(t.phase()).toEqual({ kind: 'done', address: ADDRESS });
    expect(t.uploads.map((u) => u.scriptName)).toEqual(['thub-abc123']);
  });
});

describe('Halb fertiger Vermittler', () => {
  it('scheitert das Freischalten nach dem Hochladen, benutzt der nächste Versuch denselben weiter', async () => {
    const t = await harness({ scenario: { fail: { step: 'enable', kind: 'unexpected', message: 'kaputt' } } });
    await t.start();
    expect(t.phase()).toEqual({ kind: 'failed', step: 'enable', failure: { kind: 'unexpected', message: 'kaputt (10013)' } });
    expect(await t.remote.configuredRelay()).toBeNull();
    // Cloudflare kennt ihn jetzt.
    t.changeScenario({ relays: [{ name: 'thub-abc123', migrationTag: 'v1' }] });
    await t.start();
    await t.settleDns();
    expect(t.phase()).toEqual({ kind: 'done', address: ADDRESS });
    expect(t.uploads.map((u) => u.scriptName)).toEqual(['thub-abc123', 'thub-abc123']);
    expect(t.uploads[1].metadata).not.toHaveProperty('migrations');
    expect(t.uploads[1].metadata.bindings[1].text).toBe(t.uploads[0].metadata.bindings[1].text);
  });

  it('auch nach einem abgebrochenen Hochladen und auch, wenn Cloudflare ihn noch nicht nennt', async () => {
    const t = await harness();
    t.relay.answers = false;
    await t.start();
    expect(t.phase()).toEqual({ kind: 'running', step: 'wait' });
    await t.send({ type: 'cancel' });
    expect(t.phase()).toEqual({ kind: 'idle' });
    t.relay.answers = true;
    await t.start();
    await t.settleDns();
    expect(t.phase()).toEqual({ kind: 'done', address: ADDRESS });
    expect(t.uploads.map((u) => [u.scriptName, u.metadata.bindings[1].text])).toEqual([
      ['thub-abc123', 'zugang-eins-0123456789'],
      ['thub-abc123', 'zugang-eins-0123456789'],
    ]);
  });

  it('in einem anderen Konto entsteht ein neuer', async () => {
    const t = await harness({
      scenario: { accounts: [{ id: ACCOUNT, name: 'A' }, { id: OTHER, name: 'B' }], fail: { step: 'enable', kind: 'unreachable' } },
    });
    await t.start();
    await t.send({ type: 'chooseAccount', accountId: ACCOUNT });
    expect(t.phase()).toMatchObject({ kind: 'failed', failure: { kind: 'unreachable' } });
    t.changeScenario({ accounts: [{ id: ACCOUNT, name: 'A' }, { id: OTHER, name: 'B' }] });
    await t.start();
    await t.send({ type: 'chooseAccount', accountId: OTHER });
    expect(t.uploads.map((u) => u.scriptName)).toEqual(['thub-abc123', 'thub-def456']);
  });
});

describe('Fehler', () => {
  const cases = [
    ['accounts', 'invalidKey', 'verify', { kind: 'invalidKey' }],
    ['verify', 'invalidKey', 'verify', { kind: 'invalidKey' }],
    ['subdomain', 'permission', 'subdomain', { kind: 'permission', message: 'Authentication error (10000)' }],
    ['scripts', 'unreachable', 'inspect', { kind: 'unreachable' }],
    ['upload', 'permission', 'upload', { kind: 'permission', message: 'Authentication error (10000)' }],
    ['upload', 'unexpected', 'upload', { kind: 'unexpected', message: 'Testmodus: nachgestellter Fehler bei Cloudflare (10013)' }],
    ['enable', 'unreachable', 'enable', { kind: 'unreachable' }],
  ] as const;

  it.each(cases)('Aufruf %s scheitert mit %s: Schritt %s, eigener Grund', async (step, kind, failedStep, failure) => {
    const t = await harness({ scenario: { fail: { step, kind } } });
    await t.start();
    expect(t.phase()).toEqual({ kind: 'failed', step: failedStep, failure });
    expect(await t.remote.configuredRelay()).toBeNull();
    // Danach geht es mit einem neuen Versuch.
    t.changeScenario({});
    await t.start();
    await t.settleDns();
    expect(t.phase().kind).toBe('done');
  });

  it('der Vermittler antwortet 45 Minuten nicht: „Vermittler antwortet nicht“ mit dem letzten Grund, alle drei Sekunden gefragt', async () => {
    const t = await harness();
    t.relay.answers = false;
    await t.start();
    await t.settleDns();
    expect(t.phase()).toEqual({ kind: 'running', step: 'wait' });
    expect(t.relay.asks).toBe(1);
    await t.advance(WAIT_POLL_MS);
    expect(t.relay.asks).toBe(2);
    await t.advance(WAIT_LIMIT_MS - 30 * 1000);
    expect(t.phase()).toEqual({ kind: 'running', step: 'wait' });
    await t.advance(30 * 1000);
    expect(t.phase()).toEqual({ kind: 'failed', step: 'wait', failure: { kind: 'relayNotResponding', reason: { kind: 'http', status: 404 } } });
    // Ab der ersten Frage nach 20 s alle 3 s, bis die nächste nach der Frist käme.
    expect(t.relay.asks).toBe(Math.floor((WAIT_LIMIT_MS - 20 * 1000) / WAIT_POLL_MS) + 1);
    expect(await t.remote.configuredRelay()).toBeNull();
  });

  it('antwortet er nach einer Minute, geht es weiter', async () => {
    const t = await harness();
    t.relay.answers = false;
    await t.start();
    await t.settleDns();
    await t.advance(60 * 1000);
    t.relay.answers = true;
    await t.advance(WAIT_POLL_MS);
    expect(t.phase()).toEqual({ kind: 'done', address: ADDRESS });
  });

  it('Speichern scheitert: „unerwartete Antwort“ mit dem Grund von THub', async () => {
    const secrets = new FakeSecrets();
    const t = await harness({ secrets });
    secrets.sealFails = true;
    await t.start();
    await t.settleDns();
    expect(t.phase()).toEqual({
      kind: 'failed',
      step: 'save',
      failure: { kind: 'unexpected', message: 'THub konnte den Vermittler nicht speichern.' },
    });
  });

  it('eine Adresse, die nicht taugt, wird nicht gefragt', async () => {
    const t = await harness({
      cloudflare: (real) => ({ ...real, workersDevAddress: () => 'http://anderswo.example:80' }),
    });
    await t.start();
    expect(t.phase()).toEqual({
      kind: 'failed',
      step: 'wait',
      failure: { kind: 'unexpected', message: 'Die Adresse http://anderswo.example:80 taugt nicht.' },
    });
    expect(t.relay.asks).toBe(0);
    expect(t.dns.asks).toBe(0);
  });
});

describe('Abbrechen', () => {
  it('in jedem laufenden Schritt: sofort zurück, spätere Antworten zählen nicht', async () => {
    for (const step of ['accounts', 'verify', 'subdomain', 'scripts', 'upload', 'enable'] as const) {
      const t = await harness();
      const held: (() => void)[] = [];
      t.recorder.respond(async (request, init) => {
        const route = request.path;
        const stepOf =
          route.startsWith('/accounts?') ? 'accounts'
          : route.includes('/tokens/verify') ? 'verify'
          : route.endsWith('/workers/subdomain') ? 'subdomain'
          : route.endsWith('/workers/scripts') ? 'scripts'
          : route.endsWith('/subdomain') ? 'enable'
          : 'upload';
        if (stepOf === step) await new Promise<void>((resolve) => held.push(resolve));
        const { createScenarioFetch } = await import('../../src/main/cloudflareTestMode');
        return createScenarioFetch({ scenario: () => t.scenario, relayFetch: () => Promise.reject(new Error('-')), log: () => {} })(request.url, init);
      });
      await t.start();
      expect(t.phase().kind, step).toBe('running');
      await t.send({ type: 'cancel' });
      expect(t.phase()).toEqual({ kind: 'idle' });
      const count = t.recorder.requests.length;
      for (const release of held) release();
      await new Promise((resolve) => setTimeout(resolve, 5));
      expect(t.recorder.requests.length, step).toBe(count);
      expect(t.phase()).toEqual({ kind: 'idle' });
      expect(await t.remote.configuredRelay()).toBeNull();
    }
  });

  it('in jeder Wahl und beim Warten auf den Vermittler', async () => {
    const t = await harness({ scenario: { accounts: [{ id: ACCOUNT, name: 'A' }, { id: OTHER, name: 'B' }] } });
    await t.start();
    await t.send({ type: 'cancel' });
    expect(t.phase()).toEqual({ kind: 'idle' });

    t.changeScenario({ accounts: 'refused' });
    await t.start();
    await t.send({ type: 'cancel' });
    expect(t.phase()).toEqual({ kind: 'idle' });

    t.changeScenario({ subdomain: null, createSubdomain: 'refused' });
    await t.start();
    expect(t.phase().kind).toBe('nameSubdomain');
    await t.send({ type: 'cancel' });
    await t.start();
    await t.send({ type: 'createSubdomain', name: 'abgelehnt' });
    expect(t.phase().kind).toBe('subdomainByHand');
    await t.send({ type: 'cancel' });
    expect(t.phase()).toEqual({ kind: 'idle' });

    t.changeScenario({});
    t.relay.answers = false;
    await t.start();
    const asks = t.relay.asks;
    await t.send({ type: 'cancel' });
    await t.advance(30 * 1000);
    expect(t.relay.asks).toBe(asks);
    expect(t.clock.pendingTimers()).toBe(0);
  });

  it('Befehle ohne passenden Schritt bewirken nichts', async () => {
    const t = await harness();
    for (const command of [
      { type: 'chooseAccount', accountId: ACCOUNT },
      { type: 'enterAccountId', accountId: ACCOUNT },
      { type: 'createSubdomain', name: 'x' },
      { type: 'continue' },
      { type: 'replaceRelay' },
      { type: 'cancel' },
      { type: 'keepWaiting' },
      { type: 'dismiss' },
      { type: 'unbekannt' },
      null,
    ] as never[]) {
      await t.send(command);
    }
    expect(t.recorder.requests).toEqual([]);
    expect(t.setup.view()).toEqual({ mode: 'setup', phase: { kind: 'idle' }, done: [] });
  });

  it('Beenden während eines Versuchs bricht ihn ab', async () => {
    const t = await harness();
    t.relay.answers = false;
    await t.start();
    t.setup.shutdown();
    await t.advance(10 * 1000);
    expect(t.clock.pendingTimers()).toBe(0);
  });
});

describe('Testmodus: relay:dev statt des hochgeladenen Workers', () => {
  it('Adresse und Zugangsschlüssel kommen von relay:dev', async () => {
    const t = await harness({ testRelay: () => ({ address: 'http://127.0.0.1:5555', accessKey: 'schluessel-von-relay-dev' }) });
    t.relay.answers = true;
    await t.start();
    expect(t.phase()).toEqual({ kind: 'done', address: 'http://127.0.0.1:5555' });
    expect(t.uploads[0].metadata.bindings[1].text).toBe('schluessel-von-relay-dev');
    expect(await t.remote.configuredRelay()).toEqual({ address: 'http://127.0.0.1:5555', accessKey: 'schluessel-von-relay-dev', name: 'thub-abc123' });
    expect(t.recorder.requests.at(-1)?.url).toBe('http://127.0.0.1:5555/connect');
    expect(KEY).not.toBe('schluessel-von-relay-dev');
  });
});

describe('Nach dem Review', () => {
  const OLD: RelaySetup = { address: 'https://thub-alt111.anders.workers.dev', accessKey: 'alter-zugang-0123456789', name: 'thub-alt111' };
  const ready = (version: number) => json(200, { thubRelay: 1, reason: 'ready', version, time: NOW });

  /** Ein Speicher mit einem eingerichteten Vermittler, dessen Zugangsschlüssel die nachgemachten Geheimnisse lesen. */
  async function storedRelay(): Promise<MemoryRemoteStorage> {
    const storage = new MemoryRemoteStorage();
    storage.file = {
      version: 1,
      relay: { address: ADDRESS, name: 'thub-abc123', version: 1, accessKey: await new FakeSecrets().seal('bisheriger-zugang-0123') },
    };
    return storage;
  }

  it('nur „bereit“ von der Version des mitgelieferten Programms zählt; ein älterer, der zuerst antwortet, nicht', async () => {
    const t = await harness();
    t.relay.answer = (ask) => (ask <= 2 ? ready(RELAY_VERSION - 1) : null);
    await t.start();
    await t.settleDns();
    expect(t.phase()).toEqual({ kind: 'running', step: 'wait' });
    await t.advance(WAIT_POLL_MS);
    expect(t.phase()).toEqual({ kind: 'running', step: 'wait' });
    await t.advance(WAIT_POLL_MS);
    expect(t.phase()).toEqual({ kind: 'done', address: ADDRESS });
    expect(t.relay.asks).toBe(3);
  });

  it('antwortet nur ein älterer, ist es nach 45 Minuten „Vermittler antwortet nicht“', async () => {
    const t = await harness();
    t.relay.answer = () => ready(RELAY_VERSION - 1);
    await t.start();
    await t.advance(WAIT_LIMIT_MS + 1000);
    expect(t.phase()).toEqual({
      kind: 'failed',
      step: 'wait',
      failure: { kind: 'relayNotResponding', reason: { kind: 'otherVersion', version: RELAY_VERSION - 1 } },
    });
    expect(await t.remote.configuredRelay()).toBeNull();
  });

  it('das Tageslimit beendet das Warten sofort', async () => {
    const t = await harness();
    t.relay.answer = () => json(429, { thubRelay: 1, reason: 'dailyLimit', version: RELAY_VERSION });
    await t.start();
    await t.settleDns();
    expect(t.phase()).toEqual({ kind: 'failed', step: 'wait', failure: { kind: 'dailyLimit' } });
    expect(t.relay.asks).toBe(1);
  });

  it('ein abgelehnter Zugang beendet das Warten nach einer Minute; ein kurzer nicht', async () => {
    const denied = () => json(401, { thubRelay: 1, reason: 'access', version: RELAY_VERSION });
    const t = await harness();
    t.relay.answer = denied;
    await t.start();
    await t.settleDns();
    await t.advance(ACCESS_GRACE_MS - WAIT_POLL_MS);
    expect(t.phase()).toEqual({ kind: 'running', step: 'wait' });
    await t.advance(WAIT_POLL_MS);
    expect(t.phase()).toEqual({ kind: 'failed', step: 'wait', failure: { kind: 'relayAccessDenied' } });

    // Erst der bisherige mit seinem Zugangsschlüssel, dann der neue.
    const u = await harness();
    u.relay.answer = (ask) => (ask <= 5 ? denied() : null);
    await u.start();
    await u.settleDns();
    await u.advance(5 * WAIT_POLL_MS);
    expect(u.phase()).toEqual({ kind: 'done', address: ADDRESS });
  });

  it('Ersetzen vergisst den bisherigen erst, wenn der neue antwortet; scheitert es vorher, bleibt er eingerichtet und verbunden', async () => {
    const t = await harness({ configured: OLD, scenario: { relays: [{ name: 'thub-zzz999', migrationTag: 'v1' }] } });
    t.connector.last.accept(t.clock.now());
    t.relay.answers = false;
    await t.start();
    expect(t.phase()).toEqual({ kind: 'foreignRelay', name: 'thub-zzz999' });
    await t.send({ type: 'replaceRelay' });
    expect(t.phase()).toEqual({ kind: 'running', step: 'wait' });
    expect(await t.remote.configuredRelay()).toEqual(OLD);
    expect(t.remote.view().status).toEqual({ kind: 'connected' });
    await t.advance(WAIT_LIMIT_MS + 1000);
    expect(t.phase()).toEqual({ kind: 'failed', step: 'wait', failure: { kind: 'relayNotResponding', reason: { kind: 'http', status: 404 } } });
    expect(await t.remote.configuredRelay()).toEqual(OLD);
    // Ticket 72: Der neue wartet gespeichert weiter, ohne den bisherigen zu stören. In den 45 Minuten hat die nachgemachte
    // Verbindung keine Lebenszeichen beantwortet; die Fernsteuerung verbindet sich deshalb neu, mit dem bisherigen.
    expect(t.remote.view()).toEqual({ address: OLD.address, status: { kind: 'connecting' }, waiting: 'https://thub-zzz999.testkonto.workers.dev' });
    expect(t.connector.last.target.wsUrl).toBe('wss://thub-alt111.anders.workers.dev/connect');
    expect(t.logs).not.toContain('Fernsteuerung: Vermittler vergessen.');

    // Abgebrochen beim Warten ebenso.
    t.relay.answers = true;
    t.relay.answer = () => ready(RELAY_VERSION - 1);
    await t.start();
    await t.send({ type: 'replaceRelay' });
    await t.send({ type: 'cancel' });
    expect(await t.remote.configuredRelay()).toEqual(OLD);

    // Der nächste Versuch benutzt den halb ersetzten ohne neue Rückfrage weiter. Antwortet er, vergisst THub den bisherigen
    // direkt vor dem Speichern.
    t.relay.answer = null;
    await t.start();
    await t.settleDns();
    expect(t.phase()).toEqual({ kind: 'done', address: 'https://thub-zzz999.testkonto.workers.dev' });
    expect(t.uploads.map((u) => u.scriptName)).toEqual(['thub-zzz999', 'thub-zzz999', 'thub-zzz999']);
    expect(t.logs).toContain('Fernsteuerung: Vermittler vergessen.');
    expect((await t.remote.configuredRelay())?.name).toBe('thub-zzz999');
  });

  it('ab dem Speichern kein Abbrechen mehr; gespeichert heisst eingerichtet, und der halb eingerichtete ist vergessen', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const t = await harness({
      wrapRemote: (remote) => ({
        configuredRelay: () => remote.configuredRelay(),
        savePendingRelay: (pending) => remote.savePendingRelay(pending),
        pendingRelay: () => remote.pendingRelay(),
        setPendingRelayPaused: (address, paused) => remote.setPendingRelayPaused(address, paused),
        clearPendingRelay: () => remote.clearPendingRelay(),
        onRelayChanged: (listener) => remote.onRelayChanged(listener),
        configure: async (setup) => {
          await gate;
          return remote.configure(setup);
        },
      }),
    });
    await t.start();
    await t.settleDns();
    expect(t.phase()).toEqual({ kind: 'running', step: 'save' });
    await t.send({ type: 'cancel' });
    expect(t.phase()).toEqual({ kind: 'running', step: 'save' });
    release();
    await settle();
    expect(t.phase()).toEqual({ kind: 'done', address: ADDRESS });
    expect(t.logs).not.toContain('Fernsteuerung: Einrichten abgebrochen.');
    // Nach „Vergessen“ entsteht ein neuer: Der hochgeladene gilt nicht mehr als halb eingerichtet.
    t.remote.forget();
    await t.send({ type: 'dismiss' });
    await t.start();
    expect(t.uploads.map((u) => u.scriptName)).toEqual(['thub-abc123', 'thub-def456']);
  });

  it('der eigene gilt nicht als fremd, solange der Start die Geheimnisse noch liest', async () => {
    const t = await harness({ loading: true, storage: await storedRelay(), scenario: { relays: [{ name: 'thub-abc123', migrationTag: 'v1' }] } });
    await t.start();
    expect(t.phase()).toEqual({ kind: 'running', step: 'verify' });
    t.release();
    await settle();
    expect(t.setup.view()).toMatchObject({ mode: 'update', phase: { kind: 'done', address: ADDRESS } });
    expect(t.views.some((v) => v.phase.kind === 'foreignRelay')).toBe(false);
    expect(t.uploads[0].metadata).not.toHaveProperty('migrations');
    expect(t.uploads[0].metadata.bindings[1].text).toBe('bisheriger-zugang-0123');
  });

  it('der eigene mit unlesbarem Zugangsschlüssel: erklärt, nicht fremd; „Neu einrichten“ mit neuem Zugangsschlüssel', async () => {
    const secrets = new FakeSecrets();
    secrets.broken = true;
    const t = await harness({ storage: await storedRelay(), secrets, scenario: { relays: [{ name: 'thub-abc123', migrationTag: 'v1' }] } });
    expect(t.remote.view().status).toEqual({ kind: 'notConfigured', unreadable: true });
    expect(await t.remote.configuredRelay()).toEqual({ address: ADDRESS, name: 'thub-abc123', accessKey: null });
    await t.start();
    expect(t.phase()).toEqual({ kind: 'ownUnreadable', name: 'thub-abc123' });
    expect(t.views.some((v) => v.phase.kind === 'foreignRelay')).toBe(false);
    expect(t.uploads).toEqual([]);
    await t.send({ type: 'replaceRelay' });
    expect(t.phase()).toEqual({ kind: 'done', address: ADDRESS });
    expect(t.uploads.map((u) => [u.scriptName, u.metadata.bindings[1].text])).toEqual([['thub-abc123', 'zugang-eins-0123456789']]);
    expect(await t.remote.configuredRelay()).toEqual({ address: ADDRESS, name: 'thub-abc123', accessKey: 'zugang-eins-0123456789' });
  });

  it('beim Aktualisieren hat der eingerichtete Vorrang vor einem halb eingerichteten', async () => {
    const t = await harness({ scenario: { fail: { step: 'enable', kind: 'unreachable' } } });
    await t.start();
    expect(t.phase()).toMatchObject({ kind: 'failed', step: 'enable' });
    // Inzwischen ist ein anderer eingerichtet; beide stehen im Konto, der halb eingerichtete zuerst.
    await t.remote.configure({ address: 'https://thub-cfg111.testkonto.workers.dev', accessKey: 'eingerichteter-zugang-01', name: 'thub-cfg111' });
    t.changeScenario({ relays: [{ name: 'thub-abc123', migrationTag: 'v1' }, { name: 'thub-cfg111', migrationTag: 'v1' }] });
    await t.start();
    expect(t.setup.view()).toMatchObject({ mode: 'update', phase: { kind: 'done', address: 'https://thub-cfg111.testkonto.workers.dev' } });
    expect(t.uploads.map((u) => [u.scriptName, u.metadata.bindings[1].text])).toEqual([
      ['thub-abc123', 'zugang-eins-0123456789'],
      ['thub-cfg111', 'eingerichteter-zugang-01'],
    ]);
  });

  it('eine Kontokennung, die ein Benutzerschlüssel nicht kennt: „Konto unbekannt“', async () => {
    const t = await harness({ scenario: { accounts: 'refused' } });
    const cloudflare = createScenarioFetch({ scenario: () => t.scenario, relayFetch: () => Promise.reject(new Error('-')), log: () => {} });
    t.recorder.respond((request, init) => {
      if (request.path === `/accounts/${OTHER}/tokens/verify`) return cfError(401, [{ code: 1000, message: 'Invalid API Token' }]);
      if (request.path === `/accounts/${OTHER}`) return cfError(403, [{ code: 9109, message: 'Unauthorized to access requested resource' }]);
      return cloudflare(request.url, init);
    });
    await t.start();
    await t.send({ type: 'enterAccountId', accountId: OTHER });
    expect(t.phase()).toEqual({
      kind: 'failed',
      step: 'verify',
      failure: { kind: 'unknownAccount', message: 'Unauthorized to access requested resource (9109)' },
    });
    expect(t.routes()).toEqual(['GET /accounts', `GET /accounts/${OTHER}/tokens/verify`, 'GET /user/tokens/verify', `GET /accounts/${OTHER}`]);
  });
});
