import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { WAIT_TIMING } from '../../src/main/remote/relayWait';
import { RELAY_VERSION } from '../../src/relay/protocol';
import type { RelayWaitReason } from '../../src/shared/relaySetup';
import { json, settle } from './cloudflareSupport';
import { ACCOUNT, DNS_SETTLE_MS, harness, KEY, NOW } from './relaySetupHarness';
import { FakeSecrets, MemoryRemoteStorage, sharedStorage } from './remoteFakes';

// Warten auf die erste Antwort des Vermittlers nach dem Probelauf mit echtem Cloudflare (Ticket 72): Eine frisch
// angelegte Adresse kannte der DNS erst nach Minuten, und der DNS des lokalen Netzes merkte sich die frühen Fragen von
// THub als „gibt es nicht“ bis rund 30 Minuten nach dem Hochladen. Geprüft mit nachgemachtem Cloudflare, nachgemachtem
// DNS über HTTPS und der steuerbaren Uhr: erst DNS über HTTPS, dann der Vermittler; ohne DNS über HTTPS nur jede Minute;
// jeder Grund in Ausgabe und Ansicht; ab dem Freischalten ohne Cloudflare-Schlüssel, gespeichert als „wartet auf die
// erste Antwort“, über „Abbrechen“, „Weiter warten“ und einen Neustart hinweg; „Vermittler vergessen“ entfernt ihn.
// Dazu die Befunde des Reviews: Ersetzen mit scheiterndem Speichern, ein älterer wartender beim Aktualisieren, ein
// angehaltenes Warten über einen Neustart und ein anderswo eingerichteter Vermittler während des Speicherns.

const ADDRESS = 'https://thub-abc123.testkonto.workers.dev';
const HOST = 'thub-abc123.testkonto.workers.dev';
const ACCESS = 'zugang-eins-0123456789';
const MINUTE = 60 * 1000;

/** Die Gründe in der Ansicht, in ihrer Reihenfolge, ohne Wiederholung. */
function reasons(views: { waiting?: { reason: RelayWaitReason | null } }[]): string[] {
  const kinds = views.map((v) => v.waiting?.reason?.kind).filter((k): k is RelayWaitReason['kind'] => !!k);
  return kinds.filter((k, i) => k !== kinds[i - 1]);
}

/** Die Zeilen der Ausgabe zum Grund des Wartens. */
function reasonLines(logs: string[]): string[] {
  return logs.filter((line) => line.startsWith('Fernsteuerung: Warten auf den Vermittler: '));
}

describe('Erst DNS über HTTPS, dann der Vermittler', () => {
  it('eine neue Adresse: alle 10 s DNS über HTTPS, bis sie drei Mal hintereinander auflöst; vorher fragt THub den Vermittler nicht', async () => {
    const t = await harness();
    const replies = ['nxdomain', 'nxdomain', 'nxdomain', 'nxdomain', 'nxdomain', 'found', 'servfail', 'found', 'found', 'found'] as const;
    t.dns.reply = (ask) => replies[ask - 1] ?? 'found';
    await t.start();
    expect(t.phase()).toEqual({ kind: 'running', step: 'wait' });
    expect(t.dns.asks).toBe(1);
    expect(t.setup.view().waiting).toEqual({ address: ADDRESS, active: true, reason: { kind: 'dnsUnknown' }, stored: true });
    await t.advance(80 * 1000);
    expect(t.dns.asks).toBe(9);
    expect(t.relay.asks).toBe(0);
    expect(t.phase()).toEqual({ kind: 'running', step: 'wait' });
    await t.advance(10 * 1000);
    expect(t.dns.asks).toBe(10);
    expect(t.relay.asks).toBe(1);
    expect(t.phase()).toEqual({ kind: 'done', address: ADDRESS });
    expect(new Set(t.dns.names)).toEqual(new Set([HOST]));
    expect(reasons(t.views)).toEqual(['dnsUnknown', 'dnsSettling', 'dnsUnknown', 'dnsSettling']);
    // Jeder Wechsel einmal, mit dem Status von DNS.
    expect(reasonLines(t.logs)).toEqual([
      'Fernsteuerung: Warten auf den Vermittler: Adresse im DNS noch nicht bekannt (DNS über HTTPS: NXDOMAIN).',
      'Fernsteuerung: Warten auf den Vermittler: Adresse im DNS gefunden, noch nicht mehrmals hintereinander (DNS über HTTPS findet sie).',
      'Fernsteuerung: Warten auf den Vermittler: Adresse im DNS noch nicht bekannt (DNS über HTTPS: SERVFAIL).',
      'Fernsteuerung: Warten auf den Vermittler: Adresse im DNS gefunden, noch nicht mehrmals hintereinander (DNS über HTTPS findet sie).',
    ]);
    expect(t.logs).toContain('Fernsteuerung: Die Adresse ist im DNS bekannt (3 Mal hintereinander); THub fragt jetzt den Vermittler.');
  });

  it('DNS über HTTPS nicht erreichbar: nach zwei Minuten fragt THub den Vermittler direkt, jede Minute', async () => {
    const t = await harness();
    t.dns.reply = (ask) => (ask % 2 ? 'unreachable' : 'http500');
    t.relay.answers = false;
    await t.start();
    expect(t.setup.view().waiting?.reason).toEqual({ kind: 'dnsUnchecked' });
    await t.advance(2 * MINUTE - 1000);
    expect(t.relay.asks).toBe(0);
    await t.advance(1000);
    expect(t.relay.asks).toBe(1);
    const dnsAsks = t.dns.asks;
    await t.advance(MINUTE - 1000);
    expect(t.relay.asks).toBe(1);
    await t.advance(1000);
    expect(t.relay.asks).toBe(2);
    await t.advance(2 * MINUTE);
    expect(t.relay.asks).toBe(4);
    expect(t.dns.asks).toBe(dnsAsks);
    expect(t.logs).toContain('Fernsteuerung: DNS über HTTPS bleibt unerreichbar; THub fragt den Vermittler jetzt direkt, jede Minute.');
    expect(reasonLines(t.logs)[0]).toBe(
      'Fernsteuerung: Warten auf den Vermittler: DNS über HTTPS nicht erreichbar (DNS über HTTPS nicht erreichbar: fetch failed (ECONNREFUSED)).',
    );
    t.relay.answers = true;
    await t.advance(MINUTE);
    expect(t.phase()).toEqual({ kind: 'done', address: ADDRESS });
  });

  it('kennt der DNS dieses Netzes die Adresse noch nicht: eigener Grund, gefragt nur jede Minute', async () => {
    const t = await harness();
    t.relay.answer = (ask) => {
      if (ask <= 2) throw new Error('net::ERR_NAME_NOT_RESOLVED');
      return null;
    };
    await t.start();
    await t.settleDns();
    expect(t.relay.asks).toBe(1);
    expect(t.setup.view().waiting?.reason).toEqual({ kind: 'localDns' });
    await t.advance(MINUTE - 1000);
    expect(t.relay.asks).toBe(1);
    await t.advance(1000);
    expect(t.relay.asks).toBe(2);
    await t.advance(MINUTE);
    expect(t.phase()).toEqual({ kind: 'done', address: ADDRESS });
    expect(reasonLines(t.logs)).toContain(
      'Fernsteuerung: Warten auf den Vermittler: Adresse im DNS dieses Netzes noch nicht bekannt (net::ERR_NAME_NOT_RESOLVED).',
    );
  });

  it('eine Adresse auf 127.0.0.1 fragt THub nicht über DNS', async () => {
    const t = await harness({ testRelay: () => ({ address: 'http://127.0.0.1:5555', accessKey: 'schluessel-von-relay-dev' }) });
    await t.start();
    expect(t.phase()).toEqual({ kind: 'done', address: 'http://127.0.0.1:5555' });
    expect(t.dns.asks).toBe(0);
  });
});

describe('Der Grund in Ausgabe und Ansicht', () => {
  it('jeder neue Grund einmal in der Ausgabe, mit dem Fehler, und in der Ansicht; nie ein Schlüssel', async () => {
    const t = await harness();
    const ready = (version: number) => json(200, { thubRelay: 1, reason: 'ready', version, time: NOW });
    t.relay.answer = (ask) => {
      switch (ask) {
        case 1:
        case 2:
          throw new Error('net::ERR_CERT_COMMON_NAME_INVALID');
        case 3:
          throw new Error('net::ERR_CONNECTION_REFUSED');
        case 4:
          return new Response('There is nothing here yet', { status: 404 });
        case 5:
          return ready(RELAY_VERSION - 1);
        case 6:
          return json(401, { thubRelay: 1, reason: 'access', version: RELAY_VERSION });
        default:
          return null;
      }
    };
    await t.start();
    await t.settleDns();
    await t.advance(6 * WAIT_TIMING.pollMs);
    expect(t.phase()).toEqual({ kind: 'done', address: ADDRESS });
    expect(reasons(t.views)).toEqual(['dnsSettling', 'tls', 'connection', 'http', 'otherVersion', 'access']);
    expect(t.views.map((v) => v.waiting?.reason).filter((r) => r?.kind === 'http' || r?.kind === 'otherVersion')).toContainEqual({
      kind: 'otherVersion',
      version: RELAY_VERSION - 1,
    });
    expect(reasonLines(t.logs)).toEqual([
      'Fernsteuerung: Warten auf den Vermittler: Adresse im DNS gefunden, noch nicht mehrmals hintereinander (DNS über HTTPS findet sie).',
      'Fernsteuerung: Warten auf den Vermittler: TLS scheitert (net::ERR_CERT_COMMON_NAME_INVALID).',
      'Fernsteuerung: Warten auf den Vermittler: keine Verbindung (net::ERR_CONNECTION_REFUSED).',
      'Fernsteuerung: Warten auf den Vermittler: HTTP 404 ohne Antwort des Vermittlers.',
      `Fernsteuerung: Warten auf den Vermittler: Antwort einer anderen Version (${RELAY_VERSION - 1} statt ${RELAY_VERSION}).`,
      'Fernsteuerung: Warten auf den Vermittler: Zugang abgelehnt.',
    ]);
    const seen = [...t.logs, ...t.views.map((v) => JSON.stringify(v)), ...t.remoteViews.map((v) => JSON.stringify(v))].join('\n');
    expect(seen).not.toContain(KEY);
    expect(seen).not.toContain(ACCESS);
  });
});

describe('Ohne Cloudflare-Schlüssel ab dem Freischalten', () => {
  it('der Versuch mit dem Schlüssel endet; THub speichert Adresse und Zugangsschlüssel verschlüsselt als „wartet“', async () => {
    const t = await harness();
    t.dns.reply = () => 'nxdomain';
    await t.start();
    const routes = t.routes();
    expect(routes.at(-1)).toBe(`POST /accounts/${ACCOUNT}/workers/scripts/thub-abc123/subdomain`);
    expect(t.logs).toContain(`Fernsteuerung: Den Schlüssel von Cloudflare braucht THub nicht mehr; es wartet auf die erste Antwort von ${ADDRESS}.`);
    // Was das Einrichten jetzt hält, kennt den Schlüssel nicht mehr.
    expect(inspect(t.setup, { depth: 12, showHidden: true })).not.toContain(KEY);
    const pending = t.file()?.pendingRelay;
    expect(pending).toMatchObject({ address: ADDRESS, name: 'thub-abc123', accountId: ACCOUNT, replacing: false, since: NOW });
    expect(pending?.accessKey).not.toContain(ACCESS);
    expect(await new FakeSecrets().open(pending!.accessKey)).toBe(ACCESS);
    expect(JSON.stringify(t.file())).not.toContain(KEY);
    expect(t.remote.view()).toEqual({ address: null, status: { kind: 'notConfigured', unreadable: false }, waiting: ADDRESS });
    expect(t.setup.view().waiting).toEqual({ address: ADDRESS, active: true, reason: { kind: 'dnsUnknown' }, stored: true });
    // Zehn Minuten Warten: kein Aufruf bei Cloudflare.
    await t.advance(10 * MINUTE);
    expect(t.routes()).toEqual(routes);
  });

  it('Abbrechen beim Warten: Der Vermittler bleibt gespeichert; „Weiter warten“ ohne Schlüssel bis „eingerichtet“', async () => {
    const t = await harness();
    t.dns.reply = () => 'nxdomain';
    await t.start();
    const routes = t.routes();
    await t.send({ type: 'cancel' });
    expect(t.setup.view()).toEqual({
      mode: 'setup',
      phase: { kind: 'idle' },
      done: [],
      waiting: { address: ADDRESS, active: false, reason: { kind: 'dnsUnknown' }, stored: true },
    });
    expect(t.logs).toContain('Fernsteuerung: Warten auf den Vermittler abgebrochen; „Weiter warten“ braucht keinen Schlüssel von Cloudflare.');
    expect(t.clock.pendingTimers()).toBe(0);
    const asks = t.dns.asks;
    await t.advance(10 * MINUTE);
    expect(t.dns.asks).toBe(asks);
    expect(t.file()?.pendingRelay?.address).toBe(ADDRESS);

    t.dns.reply = () => 'found';
    await t.send({ type: 'keepWaiting' });
    expect(t.phase()).toEqual({ kind: 'running', step: 'wait' });
    expect(t.setup.view().waiting).toEqual({ address: ADDRESS, active: true, reason: { kind: 'dnsSettling' }, stored: true });
    await t.settleDns();
    expect(t.phase()).toEqual({ kind: 'done', address: ADDRESS });
    expect(t.setup.view().waiting).toBeUndefined();
    expect(t.routes()).toEqual(routes);
    expect(await t.remote.configuredRelay()).toEqual({ address: ADDRESS, name: 'thub-abc123', accessKey: ACCESS });
    expect(t.file()?.pendingRelay).toBeUndefined();
    expect(t.remote.view().waiting).toBeUndefined();
  });

  it('nach 45 Minuten „Vermittler antwortet nicht“ mit dem Grund; „Weiter warten“ fragt weiter, ohne Schlüssel', async () => {
    const t = await harness();
    t.dns.reply = () => 'nxdomain';
    await t.start();
    const routes = t.routes();
    await t.advance(WAIT_TIMING.limitMs - 20 * 1000);
    expect(t.phase()).toEqual({ kind: 'running', step: 'wait' });
    await t.advance(20 * 1000);
    expect(t.phase()).toEqual({ kind: 'failed', step: 'wait', failure: { kind: 'relayNotResponding', reason: { kind: 'dnsUnknown' } } });
    expect(t.setup.view().waiting).toEqual({ address: ADDRESS, active: false, reason: { kind: 'dnsUnknown' }, stored: true });
    expect(t.logs).toContain('Fernsteuerung: Einrichten gescheitert (Schritt wait): Vermittler antwortet nicht (zuletzt: Adresse im DNS noch nicht bekannt).');
    expect(t.clock.pendingTimers()).toBe(0);
    t.dns.reply = () => 'found';
    await t.send({ type: 'keepWaiting' });
    await t.settleDns();
    expect(t.phase()).toEqual({ kind: 'done', address: ADDRESS });
    expect(t.routes()).toEqual(routes);
  });

  it('Neustart während des Wartens: THub wartet von selbst weiter, ohne Schlüssel und ohne Aufruf bei Cloudflare', async () => {
    const storage = sharedStorage();
    const t = await harness({ storage });
    t.dns.reply = () => 'nxdomain';
    await t.start();
    await t.advance(5 * MINUTE);
    t.setup.shutdown();
    t.remote.shutdown();
    expect(t.clock.pendingTimers()).toBe(0);

    // Inzwischen kennt DNS die Adresse; THub startet neu, mit neuen Geheimnissen desselben Windows-Kontos.
    t.dns.reply = () => 'found';
    const u = await harness({ storage, world: t.world, secrets: new FakeSecrets(), now: t.clock.now() + MINUTE });
    expect(u.phase()).toEqual({ kind: 'running', step: 'wait' });
    expect(u.setup.view().waiting).toEqual({ address: ADDRESS, active: true, reason: { kind: 'dnsSettling' }, stored: true });
    expect(u.logs).toContain(`Fernsteuerung: Der Vermittler ${ADDRESS} hat noch nie geantwortet; THub wartet weiter, ohne Schlüssel von Cloudflare.`);
    await u.settleDns();
    expect(u.phase()).toEqual({ kind: 'done', address: ADDRESS });
    expect(u.routes()).toEqual([]);
    expect(await u.remote.configuredRelay()).toEqual({ address: ADDRESS, name: 'thub-abc123', accessKey: ACCESS });
    expect(storage.file?.pendingRelay).toBeUndefined();
    // „Schlüssel bei Cloudflare löschen“ führt ins Konto des wartenden Vermittlers.
    await u.send({ type: 'openTokenList' });
    expect(u.opened.at(-1)).toContain(ACCOUNT);
  });

  it('nach dem Neustart benutzt ein neuer Versuch mit Schlüssel den wartenden weiter, ohne Rückfrage', async () => {
    const storage = sharedStorage();
    const t = await harness({ storage });
    t.dns.reply = () => 'nxdomain';
    await t.start();
    t.setup.shutdown();
    t.remote.shutdown();

    const u = await harness({
      storage,
      world: t.world,
      secrets: new FakeSecrets(),
      scenario: { relays: [{ name: 'thub-abc123', migrationTag: 'v1' }] },
    });
    await u.send({ type: 'cancel' });
    expect(u.setup.view().waiting?.active).toBe(false);
    t.dns.reply = () => 'found';
    await u.start();
    expect(u.views.some((v) => v.phase.kind === 'foreignRelay')).toBe(false);
    await u.settleDns();
    expect(u.phase()).toEqual({ kind: 'done', address: ADDRESS });
    expect(u.uploads.map((x) => [x.scriptName, x.metadata.bindings[1].text, x.metadata.migrations?.new_tag ?? null])).toEqual([
      ['thub-abc123', ACCESS, 'v1'],
      ['thub-abc123', ACCESS, null],
    ]);
  });

  it('während des Wartens wird ein Start mit Schlüssel übergangen', async () => {
    const t = await harness();
    t.dns.reply = () => 'nxdomain';
    await t.start();
    const routes = t.routes();
    await t.start();
    expect(t.routes()).toEqual(routes);
    expect(t.phase()).toEqual({ kind: 'running', step: 'wait' });
  });

  it('Aktualisieren wartet nur im Arbeitsspeicher: nichts gespeichert, „Weiter warten“ geht trotzdem', async () => {
    const configured = { address: ADDRESS, accessKey: 'bisheriger-zugang-0123', name: 'thub-abc123' };
    const t = await harness({ configured, scenario: { relays: [{ name: 'thub-abc123', migrationTag: 'v1' }] } });
    t.relay.answer = () => json(200, { thubRelay: 1, reason: 'ready', version: RELAY_VERSION - 1, time: NOW });
    await t.start();
    expect(t.phase()).toEqual({ kind: 'running', step: 'wait' });
    expect(t.dns.asks).toBe(0);
    expect(t.file()?.pendingRelay).toBeUndefined();
    expect(t.setup.view().waiting).toEqual({ address: ADDRESS, active: true, reason: { kind: 'otherVersion', version: RELAY_VERSION - 1 }, stored: false });
    await t.send({ type: 'cancel' });
    expect(t.setup.view().waiting?.active).toBe(false);
    t.relay.answer = null;
    await t.send({ type: 'keepWaiting' });
    expect(t.setup.view()).toMatchObject({ mode: 'update', phase: { kind: 'done', address: ADDRESS } });
  });
});

describe('Vergessen und ein anderer Vermittler', () => {
  it('„Vermittler vergessen“ beim Warten: Das Warten endet, der gespeicherte ist weg, auch nach einem Neustart', async () => {
    const storage = sharedStorage();
    const t = await harness({ storage });
    t.dns.reply = () => 'nxdomain';
    await t.start();
    expect(t.remote.view().waiting).toBe(ADDRESS);
    t.remote.command({ type: 'forgetRelay' });
    expect(t.setup.view()).toEqual({ mode: 'setup', phase: { kind: 'idle' }, done: [] });
    expect(t.remote.view().waiting).toBeUndefined();
    expect(storage.file?.pendingRelay).toBeUndefined();
    expect(t.clock.pendingTimers()).toBe(0);
    const asks = t.dns.asks;
    await t.advance(5 * MINUTE);
    expect(t.dns.asks).toBe(asks);
    t.setup.shutdown();
    t.remote.shutdown();
    const u = await harness({ storage, world: t.world, secrets: new FakeSecrets() });
    expect(u.setup.view()).toEqual({ mode: 'setup', phase: { kind: 'idle' }, done: [] });
    expect(u.dns.asks).toBe(asks);
  });

  it('„Vermittler vergessen“ nach „Abbrechen“ und nach einem gescheiterten Warten', async () => {
    const t = await harness();
    t.dns.reply = () => 'nxdomain';
    await t.start();
    await t.send({ type: 'cancel' });
    expect(t.setup.view().waiting?.active).toBe(false);
    t.remote.forget();
    expect(t.setup.view()).toEqual({ mode: 'setup', phase: { kind: 'idle' }, done: [] });
    await t.send({ type: 'keepWaiting' });
    expect(t.phase()).toEqual({ kind: 'idle' });

    await t.start();
    await t.advance(WAIT_TIMING.limitMs);
    expect(t.phase()).toMatchObject({ kind: 'failed', step: 'wait' });
    t.remote.forget();
    expect(t.setup.view()).toEqual({ mode: 'setup', phase: { kind: 'idle' }, done: [] });
    expect(t.file()?.pendingRelay).toBeUndefined();
  });

  it('ein anderswo eingerichteter Vermittler (etwa beim Koppeln übernommen) beendet das Warten', async () => {
    const t = await harness();
    t.dns.reply = () => 'nxdomain';
    await t.start();
    const other = 'https://thub-anders.irgendwo.workers.dev';
    expect(await t.remote.configure({ address: other, accessKey: 'anderer-zugang-0123456', name: null })).toBe(true);
    expect(t.setup.view()).toEqual({ mode: 'setup', phase: { kind: 'idle' }, done: [] });
    expect(t.file()?.pendingRelay).toBeUndefined();
    t.dns.reply = () => 'found';
    await t.advance(10 * MINUTE);
    expect(t.relay.asks).toBe(0);
    expect((await t.remote.configuredRelay())?.address).toBe(other);
  });

  it('ein wartender, dessen Zugangsschlüssel sich nicht lesen lässt, fällt beim Start weg', async () => {
    const storage = new MemoryRemoteStorage({
      version: 1,
      pendingRelay: { address: ADDRESS, name: 'thub-abc123', accountId: ACCOUNT, accessKey: await new FakeSecrets().seal(ACCESS), replacing: false, since: NOW, paused: false },
    });
    const secrets = new FakeSecrets();
    secrets.broken = true;
    const t = await harness({ storage, secrets });
    expect(t.setup.view()).toEqual({ mode: 'setup', phase: { kind: 'idle' }, done: [] });
    expect(t.remote.view().waiting).toBeUndefined();
    expect(storage.file?.pendingRelay).toBeUndefined();
    expect(t.logs).toContain('Fernsteuerung: Der Zugangsschlüssel des wartenden Vermittlers lässt sich nicht lesen; THub vergisst ihn.');
  });
});

describe('Zeiten', () => {
  it('bis zu 45 Minuten; DNS über HTTPS alle 10 s, drei Mal hintereinander; ohne ihn nach zwei Minuten jede Minute', () => {
    expect(WAIT_TIMING).toEqual({
      limitMs: 45 * MINUTE,
      pollMs: 3000,
      dnsPollMs: 10 * 1000,
      dnsStableAnswers: 3,
      dnsGiveUpMs: 2 * MINUTE,
      slowPollMs: MINUTE,
      accessGraceMs: MINUTE,
    });
    expect(DNS_SETTLE_MS).toBe(20 * 1000);
  });
});

describe('Nacharbeit nach dem Review', () => {
  const OLD = { address: 'https://thub-alt111.anders.workers.dev', accessKey: 'alter-zugang-0123456789', name: 'thub-alt111' };
  const NEW = 'https://thub-zzz999.testkonto.workers.dev';
  const FOREIGN = { relays: [{ name: 'thub-zzz999', migrationTag: 'v1' }] };

  it('1. Ersetzen, und das Speichern scheitert: Der bisherige bleibt eingerichtet, der wartende gespeichert und angehalten', async () => {
    const secrets = new FakeSecrets();
    const t = await harness({ configured: OLD, secrets, scenario: FOREIGN });
    await t.start();
    await t.send({ type: 'replaceRelay' });
    expect(t.file()?.pendingRelay).toMatchObject({ address: NEW, replacing: true, paused: false });
    secrets.sealFails = true;
    await t.settleDns();
    expect(t.phase()).toEqual({ kind: 'failed', step: 'save', failure: { kind: 'unexpected', message: 'THub konnte den Vermittler nicht speichern.' } });
    expect(await t.remote.configuredRelay()).toEqual(OLD);
    expect(t.file()?.pendingRelay).toMatchObject({ address: NEW, replacing: true, paused: true });
    expect(t.setup.view().waiting).toMatchObject({ address: NEW, active: false, stored: true });
    expect(t.logs).not.toContain('Fernsteuerung: Vermittler vergessen.');
    // Geht das Verschlüsseln wieder, ersetzt „Weiter warten“ den bisherigen.
    secrets.sealFails = false;
    await t.send({ type: 'keepWaiting' });
    await t.settleDns();
    expect(t.phase()).toEqual({ kind: 'done', address: NEW });
    expect((await t.remote.configuredRelay())?.name).toBe('thub-zzz999');
    expect(t.logs).toContain('Fernsteuerung: Vermittler vergessen.');
  });

  it('2. „Erneut hochladen“ des eingerichteten vergisst einen älteren wartenden aus einem abgebrochenen Ersetzen', async () => {
    const storage = sharedStorage();
    const t = await harness({ storage, configured: OLD, scenario: FOREIGN });
    t.dns.reply = () => 'nxdomain';
    await t.start();
    await t.send({ type: 'replaceRelay' });
    await t.send({ type: 'cancel' });
    expect(storage.file?.pendingRelay?.address).toBe(NEW);
    // Der eingerichtete steht im Konto unter seiner workers.dev-Adresse; seine neue Version antwortet noch nicht.
    t.changeScenario({ subdomain: 'anders', relays: [{ name: 'thub-alt111', migrationTag: 'v1' }] });
    t.relay.answers = false;
    await t.start();
    expect(t.setup.view()).toMatchObject({ mode: 'update', phase: { kind: 'running', step: 'wait' }, waiting: { address: OLD.address, stored: false } });
    expect(storage.file?.pendingRelay).toBeUndefined();
    expect(t.remote.view().waiting).toBeUndefined();
    // THub endet, bevor er antwortet. Nach dem Neustart wartet THub auf nichts und ersetzt nichts, auch wenn jetzt alles
    // antwortet.
    t.setup.shutdown();
    t.remote.shutdown();
    t.dns.reply = () => 'found';
    t.relay.answers = true;
    const u = await harness({ storage, world: t.world, secrets: new FakeSecrets() });
    await u.advance(5 * MINUTE);
    expect(u.setup.view()).toEqual({ mode: 'setup', phase: { kind: 'idle' }, done: [] });
    expect(await u.remote.configuredRelay()).toEqual(OLD);
    expect(u.logs).not.toContain('Fernsteuerung: Vermittler vergessen.');
  });

  it('3a. ein abgebrochenes Warten bleibt nach einem Neustart angehalten, mit „Weiter warten“', async () => {
    const storage = sharedStorage();
    const t = await harness({ storage });
    t.dns.reply = () => 'nxdomain';
    await t.start();
    await t.send({ type: 'cancel' });
    expect(storage.file?.pendingRelay?.paused).toBe(true);
    t.setup.shutdown();
    t.remote.shutdown();
    t.dns.reply = () => 'found';
    const asks = t.dns.asks;
    const u = await harness({ storage, world: t.world, secrets: new FakeSecrets() });
    expect(u.setup.view()).toEqual({
      mode: 'setup',
      phase: { kind: 'idle' },
      done: [],
      waiting: { address: ADDRESS, active: false, reason: null, stored: true },
    });
    expect(u.logs).toContain(`Fernsteuerung: Der Vermittler ${ADDRESS} hat noch nie geantwortet; das Warten ist angehalten („Weiter warten“).`);
    await u.advance(5 * MINUTE);
    expect(u.dns.asks).toBe(asks);
    await u.send({ type: 'keepWaiting' });
    expect(storage.file?.pendingRelay?.paused).toBe(false);
    await u.settleDns();
    expect(u.phase()).toEqual({ kind: 'done', address: ADDRESS });
  });

  it('3b. ein gescheitertes Warten aus „Ersetzen“ ersetzt nach einem Neustart den eingerichteten nicht von selbst', async () => {
    const storage = sharedStorage();
    const t = await harness({ storage, configured: OLD, scenario: FOREIGN });
    t.dns.reply = () => 'nxdomain';
    await t.start();
    await t.send({ type: 'replaceRelay' });
    await t.advance(WAIT_TIMING.limitMs);
    expect(t.phase()).toMatchObject({ kind: 'failed', step: 'wait' });
    expect(storage.file?.pendingRelay).toMatchObject({ address: NEW, replacing: true, paused: true });
    t.setup.shutdown();
    t.remote.shutdown();
    // Inzwischen antwortet der neue; nach dem Neustart fragt THub ihn trotzdem nicht von selbst.
    t.dns.reply = () => 'found';
    const u = await harness({ storage, world: t.world, secrets: new FakeSecrets() });
    await u.advance(10 * MINUTE);
    expect(u.setup.view().waiting).toEqual({ address: NEW, active: false, reason: null, stored: true });
    expect(await u.remote.configuredRelay()).toEqual(OLD);
    expect(u.logs).not.toContain('Fernsteuerung: Vermittler vergessen.');
  });

  it('4. richtet während des Speicherns etwas anderes einen Vermittler ein (Koppeln), gilt dieser, und das Warten endet', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const t = await harness({
      configured: OLD,
      scenario: FOREIGN,
      wrapRemote: (remote) => ({
        configuredRelay: () => remote.configuredRelay(),
        savePendingRelay: async (pending) => {
          await gate;
          return remote.savePendingRelay(pending);
        },
        pendingRelay: () => remote.pendingRelay(),
        setPendingRelayPaused: (address, paused) => remote.setPendingRelayPaused(address, paused),
        clearPendingRelay: () => remote.clearPendingRelay(),
        onRelayChanged: (listener) => remote.onRelayChanged(listener),
        configure: (setup) => remote.configure(setup),
      }),
    });
    await t.start();
    await t.send({ type: 'replaceRelay' });
    await t.settleDns();
    expect(t.phase()).toEqual({ kind: 'running', step: 'save' });
    // Beim Koppeln übernommen (`adoptRelay` → `configure`).
    const other = { address: 'https://thub-koppel.irgendwo.workers.dev', accessKey: 'zugang-vom-koppeln-0123', name: null };
    expect(await t.remote.configure(other)).toBe(true);
    release();
    await settle();
    expect(await t.remote.configuredRelay()).toEqual(other);
    expect(t.setup.view()).toEqual({ mode: 'setup', phase: { kind: 'idle' }, done: [] });
    expect(t.file()?.pendingRelay).toBeUndefined();
    expect(t.logs).not.toContain('Fernsteuerung: Vermittler vergessen.');
    expect(t.logs).toContain(`Fernsteuerung: THub wartet nicht mehr auf ${NEW}; der Vermittler wurde vergessen oder ein anderer eingerichtet.`);
  });
});
