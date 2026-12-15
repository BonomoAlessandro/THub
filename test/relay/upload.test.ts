import { existsSync, readFileSync } from 'node:fs';
import { Miniflare } from 'miniflare';
import { afterAll, describe, expect, it } from 'vitest';
import { RELAY_SCRIPT } from '../../scripts/relayRuntime.mjs';
import { CLOUDFLARE_API, createCloudflarePort, DNS_OVER_HTTPS, type FetchLike } from '../../src/main/cloudflare';
import { createScenarioFetch, readScenario } from '../../src/main/cloudflareTestMode';
import { loginHeaders, newIdentity } from '../../src/main/remote/identity';
import { createRelaySetup } from '../../src/main/remote/relaySetup';
import type { RelaySetup } from '../../src/main/remote/remoteControl';
import type { Clock } from '../../src/main/workspace/ports';
import { CONNECT_PATH, parseRelayReply } from '../../src/relay/protocol';
import { parseMultipart } from '../remote/cloudflareSupport';

// Teststelle 3 für das Einrichten bei Cloudflare (Ticket 63): Das Einrichten lädt über den echten Port bei einem
// nachgemachten Cloudflare hoch; aus genau dem, was hochgeladen wurde (Modul, Bindungen, Migration, Geheimnis), startet
// der Test den Vermittler in `miniflare` (nur 127.0.0.1, `cf: false`) und lässt das Einrichten ihn fragen. So zeigt sich:
// Das hochgeladene Programm ist das gebündelte aus Ticket 62, und die Angaben dazu passen zu ihm. Kein Cloudflare.

const realClock: Clock = {
  now: () => Date.now(),
  schedule(ms, callback) {
    const timer = setTimeout(callback, ms);
    return () => clearTimeout(timer);
  },
};

interface Uploaded {
  metadata: {
    main_module: string;
    compatibility_date: string;
    bindings: { type: string; name: string; class_name?: string; text?: string }[];
    migrations?: { new_tag: string; new_sqlite_classes?: string[] };
  };
  module: { name: string; filename: string | null; contentType: string | null; content: string };
}

const started: Miniflare[] = [];

afterAll(async () => {
  for (const mf of started) await mf.dispose().catch(() => {});
});

/** Startet den Vermittler aus dem, was hochgeladen wurde, so wie Cloudflare ihn danach laufen liesse. */
function relayFromUpload(upload: Uploaded): Miniflare {
  const { metadata, module } = upload;
  const sqlite = new Set(metadata.migrations?.new_sqlite_classes ?? []);
  const mf = new Miniflare({
    host: '127.0.0.1',
    port: 0,
    cf: false,
    compatibilityDate: metadata.compatibility_date,
    modules: [{ type: 'ESModule', path: module.name, contents: module.content }],
    durableObjects: Object.fromEntries(
      metadata.bindings
        .filter((b) => b.type === 'durable_object_namespace')
        .map((b) => [b.name, { className: b.class_name!, useSQLite: sqlite.has(b.class_name!) }]),
    ),
    bindings: Object.fromEntries(metadata.bindings.filter((b) => b.type === 'secret_text').map((b) => [b.name, b.text!])),
  });
  started.push(mf);
  return mf;
}

describe('Einrichten gegen das hochgeladene Programm', () => {
  it('lädt genau dist/relay/worker.js mit passenden Angaben hoch, und der Vermittler daraus antwortet', async () => {
    expect(existsSync(RELAY_SCRIPT)).toBe(true);
    const bundled = readFileSync(RELAY_SCRIPT, 'utf8');
    const scenario = readScenario({});
    const cloudflare = createScenarioFetch({ scenario: () => scenario, relayFetch: () => Promise.reject(new Error('-')), log: () => {} });
    let uploaded: Uploaded | null = null;
    let relay: Miniflare | null = null;
    const asked: string[] = [];

    const fetch: FetchLike = async (url, init) => {
      if (url.startsWith(`${CLOUDFLARE_API}/`)) {
        if (init.method === 'PUT' && /\/workers\/scripts\/thub-[a-z0-9]{6}$/.test(url)) {
          const parts = parseMultipart(init.body, init.headers['Content-Type']);
          const metadata = JSON.parse(parts.find((p) => p.name === 'metadata')!.content) as Uploaded['metadata'];
          uploaded = { metadata, module: parts.find((p) => p.name === metadata.main_module)! };
          relay = relayFromUpload(uploaded);
        }
        return cloudflare(url, init);
      }
      // Ticket 72: DNS über HTTPS, nachgemacht: Der Name löst auf.
      if (url.startsWith(`${DNS_OVER_HTTPS}?`)) {
        const name = new URL(url).searchParams.get('name');
        return new Response(JSON.stringify({ Status: 0, Answer: [{ name: `${name}.`, type: 1, TTL: 300, data: '192.0.2.1' }] }));
      }
      // Der Vermittler auf workers.dev: die Anfrage mit derselben Adresse direkt an den Worker, damit Host und Pfad der
      // Unterschrift stimmen.
      asked.push(url);
      if (!relay) return new Response('There is nothing here yet', { status: 404 });
      const response = await relay.dispatchFetch(url, { method: 'GET', headers: init.headers });
      return new Response(await response.text(), { status: response.status });
    };

    const configured: RelaySetup[] = [];
    const setup = createRelaySetup({
      cloudflare: createCloudflarePort({ fetch }),
      remote: {
        configuredRelay: async () => null,
        configure: async (s) => {
          configured.push(s);
          return true;
        },
        // Ticket 72: der wartende Vermittler.
        savePendingRelay: async () => true,
        pendingRelay: async () => null,
        setPendingRelayPaused: () => {},
        clearPendingRelay: () => {},
        onRelayChanged: () => () => {},
      },
      workerSource: async () => readFileSync(RELAY_SCRIPT, 'utf8'),
      clock: realClock,
      openBrowser: () => {},
      log: () => {},
      // Ticket 72: DNS über HTTPS in kurzen Abständen, damit der Test nicht 20 s wartet.
      waitTiming: () => ({ dnsPollMs: 20 }),
    });
    setup.command({ type: 'start', key: 'cfat_Schluessel0123456789abcdefABCDEF' });
    for (let i = 0; i < 400 && !['done', 'failed'].includes(setup.view().phase.kind); i++) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    expect(setup.view().phase).toMatchObject({ kind: 'done' });

    // Genau das gebündelte Programm, als ein ES-Modul.
    const upload = uploaded as Uploaded | null;
    expect(upload).not.toBeNull();
    expect(upload!.module).toMatchObject({ name: 'worker.js', filename: 'worker.js', contentType: 'application/javascript+module' });
    expect(upload!.module.content).toBe(bundled);
    // Genau die zwei Bindungen des Betriebs, keine Prüfbindungen.
    expect(upload!.metadata.bindings.map((b) => [b.type, b.name])).toEqual([
      ['durable_object_namespace', 'RELAY'],
      ['secret_text', 'ACCESS_KEY'],
    ]);
    expect(JSON.stringify(upload!.metadata)).not.toMatch(/TEST_/);

    // Gefragt wurde der hochgeladene Vermittler, gespeichert seine Adresse mit dem hochgeladenen Zugangsschlüssel.
    const accessKey = upload!.metadata.bindings[1].text!;
    expect(configured).toEqual([{ address: expect.stringMatching(/^https:\/\/thub-[a-z0-9]{6}\.testkonto\.workers\.dev$/), accessKey, name: expect.any(String), replace: false }]);
    expect(asked.every((url) => url === `${configured[0].address}${CONNECT_PATH}`)).toBe(true);

    // Der Vermittler aus dem Upload prüft den hochgeladenen Zugangsschlüssel.
    const wsUrl = `${configured[0].address.replace(/^https/, 'wss')}${CONNECT_PATH}`;
    const ask = async (key: string) =>
      parseRelayReply(await (await relay!.dispatchFetch(`${configured[0].address}${CONNECT_PATH}`, { headers: loginHeaders(newIdentity(), key, wsUrl, Date.now()) })).text());
    expect((await ask(accessKey))?.reason).toBe('ready');
    expect((await ask('ein-anderer-zugang'))?.reason).toBe('access');
  });
});
