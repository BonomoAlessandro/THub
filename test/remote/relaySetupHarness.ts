// Gerüst für die Tests des Einrichtens bei Cloudflare (Ticket 63): das Einrichten mit dem echten Port Cloudflare über
// dem nachgemachten Cloudflare des Testmodus (Ablauf im Arbeitsspeicher), der echten Fernsteuerung mit nachgemachter
// Verbindung, Speicher und Geheimnissen, der steuerbaren Uhr und einem Vermittler, der erst nach dem Hochladen antwortet
// und die Anmeldung mit dem hochgeladenen Zugangsschlüssel prüft. Seit Ticket 72 dazu ein nachgemachtes DNS über HTTPS
// (Vorgabe: Der Name löst auf) und eine „Welt“ (Hochgeladenes, Vermittler, DNS), die ein zweites Gerüst mit demselben
// Speicher übernimmt: So lässt sich THub neu starten, ohne dass Cloudflare vergisst, was hochgeladen ist.

import * as crypto from 'node:crypto';
import { CLOUDFLARE_API, createCloudflarePort, DNS_OVER_HTTPS } from '../../src/main/cloudflare';
import { createScenarioFetch, readScenario, type CloudflareScenario } from '../../src/main/cloudflareTestMode';
import type { CloudflarePort } from '../../src/main/remote/cloudflarePort';
import { createRelaySetup, type RelaySetupDeps } from '../../src/main/remote/relaySetup';
import { WAIT_TIMING, type RelayWaitTiming } from '../../src/main/remote/relayWait';
import { createRemoteControl, type RelaySetup } from '../../src/main/remote/remoteControl';
import type { RemoteStorage, Secrets } from '../../src/main/remote/ports';
import type { RelaySetupView } from '../../src/shared/relaySetup';
import type { RemoteView } from '../../src/shared/remote';
import { LOGIN_HEADERS, MAX_CLOCK_SKEW_MS, signedText } from '../../src/relay/protocol';
import { FakeClock } from '../support/fakes';
import { json, parseMultipart, RecordingFetch, settle, type RecordedRequest } from './cloudflareSupport';
import { FakeConnector, FakeSecrets, MemoryRemoteStorage, sharedStorage } from './remoteFakes';

export const KEY = 'cfat_Schluessel0123456789abcdefABCDEF';
export const ACCOUNT = '0123456789abcdef0123456789abcdef';
export const NOW = Date.UTC(2026, 11, 9, 10, 0, 0);
/** Das Programm des Vermittlers, wie es `workerSource` liefert. */
export const SOURCE = 'export default {}; export class Relay {}\n';
/**
 * Ticket 72: So lange dauert es mindestens, bis THub einen neuen Namen den Vermittler fragt: Er muss bei DNS über HTTPS
 * mehrmals hintereinander auflösen, im Abstand der Fragen.
 */
export const DNS_SETTLE_MS = (WAIT_TIMING.dnsStableAnswers - 1) * WAIT_TIMING.dnsPollMs;

/** Was DNS über HTTPS zu einer Frage antwortet. */
export type DnsReply = 'found' | 'nxdomain' | 'servfail' | 'unreachable' | 'http500';

/** Was über einen Neustart von THub bleibt: was bei Cloudflare hochgeladen ist, der Vermittler und DNS. */
export interface World {
  uploads: Upload[];
  relay: { answers: boolean; asks: number; answer: ((ask: number) => Response | null) | null };
  dns: { asks: number; names: string[]; reply: (ask: number) => DnsReply };
}

/** Was hochgeladen wurde. */
export interface Upload {
  scriptName: string;
  metadata: {
    main_module: string;
    compatibility_date: string;
    bindings: { type: string; name: string; text?: string; class_name?: string }[];
    migrations?: { new_tag: string; old_tag?: string; new_sqlite_classes?: string[] };
  };
  source: string;
}

export interface HarnessOptions {
  scenario?: Record<string, unknown>;
  storage?: RemoteStorage;
  secrets?: Secrets;
  /** Ein schon eingerichteter Vermittler. */
  configured?: RelaySetup;
  /** Ein eigener Port statt des echten über dem nachgemachten Cloudflare. */
  cloudflare?: (port: CloudflarePort) => CloudflarePort;
  testRelay?: RelaySetupDeps['testRelay'];
  log?: (line: string) => void;
  /**
   * Die Fernsteuerung liest beim Start noch ihre Geheimnisse (mit nachgemachten Geheimnissen angehalten); `release` im
   * Ergebnis gibt das Lesen frei.
   */
  loading?: boolean;
  /** Was das Einrichten von der Fernsteuerung sieht, etwa um das Speichern anzuhalten. */
  wrapRemote?: (remote: RelaySetupDeps['remote']) => RelaySetupDeps['remote'];
  /** Ticket 72: die Welt eines früheren Gerüsts, für einen Neustart von THub. */
  world?: World;
  /** Ticket 72: eigene Zeiten des Wartens. */
  waitTiming?: Partial<RelayWaitTiming>;
  /** Ticket 72: Uhrzeit beim Start (bei einem Neustart später als beim ersten). */
  now?: number;
}

export async function harness(options: HarnessOptions = {}) {
  let scenario: CloudflareScenario = readScenario(options.scenario ?? {});
  const logs: string[] = [];
  const log = (line: string) => {
    logs.push(line);
    options.log?.(line);
  };
  const clock = new FakeClock(options.now ?? NOW);
  const world: World = options.world ?? {
    uploads: [],
    /**
     * Ob der Vermittler schon antwortet (`false`: Cloudflare liefert noch seine eigene Seite) und eine eigene Antwort für
     * die n-te Frage (ab 1), etwa die eines älteren Vermittlers; `null`: die übliche. Wirft sie, scheitert die Frage.
     */
    relay: { answers: true, asks: 0, answer: null },
    dns: { asks: 0, names: [], reply: () => 'found' },
  };
  const { uploads, relay, dns } = world;

  const cloudflareFetch = createScenarioFetch({
    scenario: () => scenario,
    relayFetch: () => Promise.reject(new Error('kein relay:dev')),
    log,
  });
  const recorder = new RecordingFetch(async (request, init) => {
    if (request.url.startsWith(`${CLOUDFLARE_API}/`)) {
      if (request.method === 'PUT' && /\/workers\/scripts\/[^/]+$/.test(request.path)) uploads.push(readUpload(request));
      return cloudflareFetch(request.url, init);
    }
    if (request.url.startsWith(`${DNS_OVER_HTTPS}?`)) return dnsAnswer(request);
    return relayAnswer(request);
  });

  /** DNS über HTTPS bei Cloudflare, wie die Doku es beschreibt (JSON). */
  function dnsAnswer(request: RecordedRequest): Response {
    dns.asks++;
    const name = new URL(request.url).searchParams.get('name') ?? '';
    dns.names.push(name);
    const question = [{ name: `${name}.`, type: 1 }];
    switch (dns.reply(dns.asks)) {
      case 'found':
        return json(200, { Status: 0, Question: question, Answer: [{ name: `${name}.`, type: 1, TTL: 300, data: '192.0.2.1' }] });
      case 'nxdomain':
        return json(200, { Status: 3, Question: question, Authority: [{ name: 'workers.dev.', type: 6, TTL: 1800, data: 'soa' }] });
      case 'servfail':
        return json(200, { Status: 2, Question: question });
      case 'http500':
        return new Response('kaputt', { status: 500 });
      case 'unreachable':
        throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
    }
  }

  /** Der hochgeladene Vermittler: antwortet erst nach dem Hochladen und prüft die Anmeldung. */
  async function relayAnswer(request: RecordedRequest): Promise<Response> {
    relay.asks++;
    const own = relay.answer?.(relay.asks);
    if (own) return own;
    const upload = uploads.at(-1);
    if (!upload || !relay.answers) return new Response('There is nothing here yet', { status: 404 });
    const accessKey = upload.metadata.bindings.find((b) => b.type === 'secret_text')?.text ?? '';
    const url = new URL(request.url);
    const login = checkLoginSync(request.headers, accessKey, `${url.host}${url.pathname}`, clock.now());
    if (login !== 'ok') {
      return json(401, login === 'clock' ? { thubRelay: 1, reason: 'clock', version: 1, time: clock.now() } : { thubRelay: 1, reason: 'access', version: 1 });
    }
    return json(200, { thubRelay: 1, reason: 'ready', version: 1, time: clock.now() });
  }

  const realPort = createCloudflarePort({ fetch: recorder.fetch });
  const timing = options.waitTiming;
  const cloudflare = options.cloudflare ? options.cloudflare(realPort) : realPort;
  const connector = new FakeConnector();
  // Seit Ticket 64 verbindet sich die Fernsteuerung nur mit einem Grund (Freigabe, Kopplung, Koppeln): Die Freigabe ist an.
  const storage = options.storage ?? sharedStorage();
  const secrets = options.secrets ?? new FakeSecrets();
  const remote = createRemoteControl({ connector, clock, storage, secrets, allowLocalRelay: true, log });
  let release: () => void = () => {};
  if (options.loading) {
    release = (secrets as FakeSecrets).hold();
    void remote.start();
  } else {
    await remote.start();
    if (options.configured) await remote.configure(options.configured);
  }
  const remoteViews: RemoteView[] = [];
  remote.subscribe((view) => remoteViews.push(view));

  const opened: string[] = [];
  const names = ['thub-abc123', 'thub-def456', 'thub-ghi789'];
  const accessKeys = ['zugang-eins-0123456789', 'zugang-zwei-0123456789', 'zugang-drei-0123456789'];
  const setup = createRelaySetup({
    cloudflare,
    remote: options.wrapRemote ? options.wrapRemote(remote) : remote,
    workerSource: async () => SOURCE,
    clock,
    openBrowser: (url) => opened.push(url),
    log,
    testRelay: options.testRelay,
    waitTiming: timing ? () => timing : undefined,
    newRelayName: () => names.shift()!,
    newAccessKey: () => accessKeys.shift()!,
    proposeSubdomain: () => 'thub-vorschlg',
  });
  const views: RelaySetupView[] = [];
  setup.subscribe((view) => views.push(view));
  // Ticket 72: wie beim Start von THub; wartet ein gespeicherter Vermittler, wartet THub weiter.
  if (!options.loading) {
    await setup.resume();
    await settle();
  }

  return {
    setup,
    world,
    dns,
    remote,
    secrets,
    release,
    connector,
    storage,
    clock,
    recorder,
    uploads,
    relay,
    logs,
    views,
    remoteViews,
    opened,
    get scenario() {
      return scenario;
    },
    /** Ändert den Ablauf wie eine neu geschriebene Datei im Testmodus. */
    changeScenario(raw: Record<string, unknown>) {
      scenario = readScenario(raw);
    },
    /** Schickt einen Befehl und lässt alle Antworten laufen. */
    async send(command: Parameters<typeof setup.command>[0]) {
      setup.command(command);
      await settle();
    },
    async start(key = KEY) {
      setup.command({ type: 'start', key });
      await settle();
    },
    /** Ticket 72: lässt die Zeit laufen, bis ein neuer Name bei DNS über HTTPS stabil auflöst. */
    async settleDns() {
      await this.advance(DNS_SETTLE_MS);
    },
    /** Lässt die Zeit beim Warten auf den Vermittler laufen. */
    async advance(ms: number) {
      for (let left = ms; left > 0; left -= 1000) {
        clock.advance(Math.min(1000, left));
        await settle();
      }
    },
    phase() {
      return setup.view().phase;
    },
    /** Der Stand von `fernsteuerung.json` im nachgemachten Speicher. */
    file() {
      return storage instanceof MemoryRemoteStorage ? storage.file : null;
    },
    /** Die Aufrufe bei Cloudflare als „Methode Pfad“. */
    routes() {
      return recorder.requests.filter((r) => r.url.startsWith(CLOUDFLARE_API)).map((r) => `${r.method} ${r.path.split('?')[0]}`);
    },
  };
}

function readUpload(request: RecordedRequest): Upload {
  const parts = parseMultipart(request.body, request.headers['Content-Type']);
  const metadata = JSON.parse(parts.find((p) => p.name === 'metadata')!.content) as Upload['metadata'];
  const module = parts.find((p) => p.name === metadata.main_module);
  return { scriptName: request.path.split('/').at(-1)!, metadata, source: module?.content ?? '' };
}

/** DER-Kopf eines öffentlichen Ed25519-Schlüssels (SPKI), vor die 32 Bytes gestellt. */
const ED25519_SPKI = Buffer.from('302a300506032b6570032100', 'hex');

/**
 * Prüft die Anmeldung wie der Vermittler, aber synchron mit `node:crypto`: Web Crypto liefe im Thread-Pool und hielte die
 * steuerbare Uhr der Tests auf. Die echte Prüfung steht in relayRules.test.ts und Teststelle 3.
 */
function checkLoginSync(headers: Record<string, string>, accessKey: string, hostAndPath: string, now: number): 'ok' | 'access' | 'clock' {
  if (headers[LOGIN_HEADERS.accessKey] !== `Bearer ${accessKey}`) return 'access';
  const publicKey = Buffer.from(headers[LOGIN_HEADERS.publicKey] ?? '', 'base64url');
  const id = crypto.createHash('sha256').update(publicKey).digest('hex');
  if (publicKey.length !== 32 || headers[LOGIN_HEADERS.id] !== id) return 'access';
  const time = Number(headers[LOGIN_HEADERS.time]);
  const key = crypto.createPublicKey({ key: Buffer.concat([ED25519_SPKI, publicKey]), format: 'der', type: 'spki' });
  const signature = Buffer.from(headers[LOGIN_HEADERS.signature] ?? '', 'base64url');
  if (!crypto.verify(null, Buffer.from(signedText(hostAndPath, id, time)), key, signature)) return 'access';
  return Math.abs(time - now) > MAX_CLOCK_SKEW_MS ? 'clock' : 'ok';
}
