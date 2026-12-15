import { describe, expect, it } from 'vitest';
import { CLOUDFLARE_API, createCloudflarePort, DNS_OVER_HTTPS, multipart } from '../../src/main/cloudflare';
import { CloudflareError, type CloudflareFailure } from '../../src/main/remote/cloudflarePort';
import { relayMetadata, relayMigration } from '../../src/main/remote/relayDeployment';
import { cfError, cfOk, json, parseMultipart, RecordingFetch, type Responder } from './cloudflareSupport';

// Port Cloudflare (Ticket 63) mit nachgemachten Antworten nach der Doku von Cloudflare: Pfade, Methoden, Kopfzeilen und
// Teile des Uploads jeder Anfrage, die Antworten je Fall und jeder Fehler mit seiner Art. Der Schlüssel steht nur in
// `Authorization`, nie in der Adresse und nie in einem Fehler. Seit Ticket 72 die Frage an den Vermittler mit ihrem Grund
// und DNS über HTTPS.

const KEY = 'cfat_Schluessel0123456789abcdefABCDEF';
const ACCOUNT = '0123456789abcdef0123456789abcdef';
const OTHER = 'fedcba9876543210fedcba9876543210';

function port(responder: Responder, options: { requestTimeoutMs?: number } = {}) {
  const recorder = new RecordingFetch(responder);
  const abort = new AbortController();
  const cloudflare = createCloudflarePort({ fetch: recorder.fetch, ...options });
  return { recorder, abort, cloudflare, session: cloudflare.open(KEY, abort.signal) };
}

async function failureOf(promise: Promise<unknown>): Promise<CloudflareFailure> {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(CloudflareError);
    expect(String((err as Error).message)).not.toContain(KEY);
    return (err as CloudflareError).failure;
  }
  throw new Error('kein Fehler');
}

describe('Port Cloudflare: Anfragen nach der Doku', () => {
  it('jede Anfrage geht an die API mit dem Schlüssel nur in Authorization', async () => {
    const t = port(() => cfOk([{ id: ACCOUNT, name: 'Konto' }]));
    await t.session.listAccounts();
    const [request] = t.recorder.requests;
    expect(request.url.startsWith(`${CLOUDFLARE_API}/`)).toBe(true);
    expect(request.url).not.toContain(KEY);
    expect(request.headers.Authorization).toBe(`Bearer ${KEY}`);
    expect(request.method).toBe('GET');
  });

  it('Konten: GET /accounts mit 50 pro Seite, weitere Seiten, solange eine voll ist', async () => {
    const full = Array.from({ length: 50 }, (_, i) => ({ id: i.toString(16).padStart(32, '0'), name: `Konto ${i}` }));
    const t = port((r) => (r.path.includes('page=1&') ? cfOk(full) : cfOk([{ id: OTHER, name: 'Letztes' }, { id: 'kaputt' }])));
    const accounts = await t.session.listAccounts();
    expect(t.recorder.requests.map((r) => r.path)).toEqual(['/accounts?page=1&per_page=50', '/accounts?page=2&per_page=50']);
    expect(accounts).toHaveLength(51);
    expect(accounts.at(-1)).toEqual({ id: OTHER, name: 'Letztes' });
  });

  it('Konten: keines, eines, ohne Namen', async () => {
    expect(await port(() => cfOk([])).session.listAccounts()).toEqual([]);
    expect(await port(() => cfOk([{ id: ACCOUNT, name: 'Konto' }])).session.listAccounts()).toEqual([{ id: ACCOUNT, name: 'Konto' }]);
    expect(await port(() => cfOk([{ id: ACCOUNT }])).session.listAccounts()).toEqual([{ id: ACCOUNT, name: ACCOUNT }]);
  });

  it('Konten: Auflisten abgelehnt ist „Berechtigung fehlt“ mit der Meldung von Cloudflare', async () => {
    const t = port(() => cfError(403, [{ code: 9109, message: 'Unauthorized to access requested resource' }]));
    expect(await failureOf(t.session.listAccounts())).toEqual({
      kind: 'permission',
      message: 'Unauthorized to access requested resource (9109)',
    });
  });

  it('Schlüssel prüfen: Kontoschlüssel über das Konto, gültig nur „active“', async () => {
    const t = port(() => cfOk({ id: 'abc', status: 'active' }));
    await t.session.verifyKey(ACCOUNT);
    expect(t.recorder.routes()).toEqual([`GET /accounts/${ACCOUNT}/tokens/verify`]);

    const disabled = port(() => cfOk({ id: 'abc', status: 'disabled' }));
    expect(await failureOf(disabled.session.verifyKey(ACCOUNT))).toEqual({ kind: 'invalidKey' });
  });

  it('Schlüssel prüfen: ein Benutzerschlüssel über /user/tokens/verify, danach das Konto', async () => {
    const t = port((r) =>
      r.path.startsWith('/user/')
        ? cfOk({ id: 'abc', status: 'active' })
        : r.path === `/accounts/${ACCOUNT}`
          ? cfOk({ id: ACCOUNT, name: 'Konto', type: 'standard' })
          : cfError(401, [{ code: 1000, message: 'Invalid API Token' }]),
    );
    await t.session.verifyKey(ACCOUNT);
    expect(t.recorder.routes()).toEqual([`GET /accounts/${ACCOUNT}/tokens/verify`, 'GET /user/tokens/verify', `GET /accounts/${ACCOUNT}`]);
  });

  it('Schlüssel prüfen: ein Benutzerschlüssel ohne dieses Konto ist „Konto unbekannt“, mit der Meldung', async () => {
    const answers = [
      () => cfError(404, [{ code: 7003, message: 'Could not route to /accounts/x' }]),
      () => cfError(403, [{ code: 9109, message: 'Unauthorized to access requested resource' }]),
    ];
    const messages = ['Could not route to /accounts/x (7003)', 'Unauthorized to access requested resource (9109)'];
    for (const [i, answer] of answers.entries()) {
      const t = port((r) =>
        r.path.startsWith('/user/')
          ? cfOk({ id: 'abc', status: 'active' })
          : r.path === `/accounts/${ACCOUNT}`
            ? answer()
            : cfError(401, [{ code: 1000, message: 'Invalid API Token' }]),
      );
      expect(await failureOf(t.session.verifyKey(ACCOUNT))).toEqual({ kind: 'unknownAccount', message: messages[i] });
    }
    // Ein Fehler bei Cloudflare bleibt einer.
    const broken = port((r) =>
      r.path.startsWith('/user/')
        ? cfOk({ id: 'abc', status: 'active' })
        : r.path === `/accounts/${ACCOUNT}`
          ? cfError(500, [{ code: 10013, message: 'Boom' }])
          : cfError(401, []),
    );
    expect(await failureOf(broken.session.verifyKey(ACCOUNT))).toEqual({ kind: 'unexpected', message: 'Boom (10013)' });
  });

  it('Schlüssel prüfen: weder Konto- noch Benutzerschlüssel ist „Schlüssel ungültig“; ein Fehler bei Cloudflare bleibt einer', async () => {
    const neither = port((r) =>
      r.path.startsWith('/user/') ? cfError(401, [{ code: 1000, message: 'Invalid API Token' }]) : cfError(404, [{ code: 7003, message: 'No route for the URI' }]),
    );
    expect(await failureOf(neither.session.verifyKey(ACCOUNT))).toEqual({ kind: 'invalidKey' });
    const broken = port(() => cfError(500, [{ code: 10013, message: 'An unknown error has occurred' }]));
    expect(await failureOf(broken.session.verifyKey(ACCOUNT))).toEqual({
      kind: 'unexpected',
      message: 'An unknown error has occurred (10013)',
    });
    expect(broken.recorder.requests).toHaveLength(1);
  });

  it('workers.dev-Adresse lesen: vorhanden, fehlt (404 oder leer)', async () => {
    const t = port(() => cfOk({ subdomain: 'beispiel' }));
    expect(await t.session.readSubdomain(ACCOUNT)).toBe('beispiel');
    expect(t.recorder.routes()).toEqual([`GET /accounts/${ACCOUNT}/workers/subdomain`]);
    expect(await port(() => cfError(404, [{ code: 10007, message: 'not found' }])).session.readSubdomain(ACCOUNT)).toBeNull();
    expect(await port(() => cfOk({ subdomain: '' })).session.readSubdomain(ACCOUNT)).toBeNull();
    expect(await port(() => cfOk(null)).session.readSubdomain(ACCOUNT)).toBeNull();
  });

  it('workers.dev-Adresse anlegen: PUT mit { subdomain } als JSON', async () => {
    const t = port(() => cfOk({ subdomain: 'meinkonto' }));
    expect(await t.session.createSubdomain(ACCOUNT, 'meinkonto')).toBe('meinkonto');
    const [request] = t.recorder.requests;
    expect(`${request.method} ${request.path}`).toBe(`PUT /accounts/${ACCOUNT}/workers/subdomain`);
    expect(request.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(String(request.body))).toEqual({ subdomain: 'meinkonto' });
  });

  it('workers.dev-Adresse anlegen abgelehnt: die Meldung von Cloudflare', async () => {
    const t = port(() => cfError(409, [{ code: 10032, message: 'Subdomain unavailable' }]));
    expect(await failureOf(t.session.createSubdomain(ACCOUNT, 'vergeben'))).toEqual({
      kind: 'unexpected',
      message: 'Subdomain unavailable (10032)',
    });
  });

  it('Vermittler suchen: nur Worker `thub-` mit sechs Zeichen, samt Stand der Migration', async () => {
    const t = port(() =>
      cfOk([
        { id: 'thub-abc123', migration_tag: 'v1', modified_on: '2026-12-01T10:00:00Z' },
        { id: 'thub-zz9zz9', modified_on: '2026-12-02T10:00:00Z' },
        { id: 'mein-worker', migration_tag: 'v3' },
        { id: 'thub-zu-lang1' },
        { id: 'THUB-ABC123' },
      ]),
    );
    expect(await t.session.listRelays(ACCOUNT)).toEqual([
      { name: 'thub-abc123', migrationTag: 'v1', modifiedOn: '2026-12-01T10:00:00Z' },
      { name: 'thub-zz9zz9', migrationTag: null, modifiedOn: '2026-12-02T10:00:00Z' },
    ]);
    expect(t.recorder.routes()).toEqual([`GET /accounts/${ACCOUNT}/workers/scripts`]);
  });

  it('Hochladen: PUT auf den Worker, multipart mit `metadata` (JSON) und dem Modul', async () => {
    const t = port(() => cfOk({ id: 'thub-abc123' }));
    const source = 'export default { fetch() { return new Response("ok"); } };\n// \r\n am Ende\r\n';
    const metadata = relayMetadata('zugang-123', relayMigration(null));
    await t.session.uploadRelay(ACCOUNT, { scriptName: 'thub-abc123', source, metadata });
    const [request] = t.recorder.requests;
    expect(`${request.method} ${request.path}`).toBe(`PUT /accounts/${ACCOUNT}/workers/scripts/thub-abc123`);
    expect(request.headers['Content-Type']).toMatch(/^multipart\/form-data; boundary=----THubFormBoundary[0-9a-f]{32}$/);
    const parts = parseMultipart(request.body, request.headers['Content-Type']);
    expect(parts.map(({ name, filename, contentType }) => ({ name, filename, contentType }))).toEqual([
      { name: 'metadata', filename: null, contentType: 'application/json' },
      { name: 'worker.js', filename: 'worker.js', contentType: 'application/javascript+module' },
    ]);
    expect(JSON.parse(parts[0].content)).toEqual(metadata);
    expect(parts[1].content).toBe(source);
  });

  it('Hochladen: nur Namen eines Vermittlers', async () => {
    const t = port(() => cfOk({}));
    await expect(
      t.session.uploadRelay(ACCOUNT, { scriptName: '../anderer', source: '', metadata: relayMetadata('k', null) }),
    ).rejects.toThrow(/Kein Name eines Vermittlers/);
    expect(t.recorder.requests).toEqual([]);
  });

  it('Freischalten: POST auf workers.dev des Workers mit { enabled: true }', async () => {
    const t = port(() => cfOk({ enabled: true, previews_enabled: false }));
    await t.session.enableWorkersDev(ACCOUNT, 'thub-abc123');
    const [request] = t.recorder.requests;
    expect(`${request.method} ${request.path}`).toBe(`POST /accounts/${ACCOUNT}/workers/scripts/thub-abc123/subdomain`);
    expect(JSON.parse(String(request.body))).toEqual({ enabled: true, previews_enabled: false });
  });

  it('Adresse auf workers.dev', () => {
    expect(port(() => cfOk(null)).cloudflare.workersDevAddress('thub-abc123', 'beispiel')).toBe(
      'https://thub-abc123.beispiel.workers.dev',
    );
  });
});

describe('Port Cloudflare: Fehler', () => {
  it('401 und die Codes eines ungültigen Schlüssels: „Schlüssel ungültig“', async () => {
    for (const response of [
      () => cfError(401, [{ code: 1000, message: 'Invalid API Token' }]),
      () => cfError(400, [{ code: 6111, message: 'Invalid format for Authorization header' }]),
      () => cfError(401, []),
    ]) {
      expect(await failureOf(port(response).session.listRelays(ACCOUNT))).toEqual({ kind: 'invalidKey' });
    }
  });

  it('6003 nur beim Prüfen des Schlüssels und beim Auflisten der Konten „Schlüssel ungültig“, sonst unerwartet', async () => {
    const headers = () => cfError(400, [{ code: 6003, message: 'Invalid request headers' }]);
    expect(await failureOf(port(headers).session.listAccounts())).toEqual({ kind: 'invalidKey' });
    expect(await failureOf(port(headers).session.verifyKey(ACCOUNT))).toEqual({ kind: 'invalidKey' });
    expect(await failureOf(port(headers).session.listRelays(ACCOUNT))).toEqual({
      kind: 'unexpected',
      message: 'Invalid request headers (6003)',
    });
    expect(await failureOf(port(headers).session.createSubdomain(ACCOUNT, 'x'))).toEqual({
      kind: 'unexpected',
      message: 'Invalid request headers (6003)',
    });
  });

  it('403: „Berechtigung fehlt“, mit der Meldung von Cloudflare, auch ohne', async () => {
    expect(await failureOf(port(() => cfError(403, [{ code: 10000, message: 'Authentication error' }])).session.listRelays(ACCOUNT))).toEqual({
      kind: 'permission',
      message: 'Authentication error (10000)',
    });
    expect(await failureOf(port(() => cfError(403, [])).session.listRelays(ACCOUNT))).toEqual({ kind: 'permission', message: null });
  });

  it('keine Antwort: „nicht erreichbar“ mit dem Grund, ohne den Schlüssel', async () => {
    const t = port(() => {
      throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } });
    });
    expect(await failureOf(t.session.listAccounts())).toEqual({ kind: 'unreachable', detail: 'fetch failed (ENOTFOUND)' });
    const leaky = port(() => {
      throw new TypeError(`Ungültige Kopfzeile: Bearer ${KEY}`);
    });
    const failure = await failureOf(leaky.session.listAccounts());
    expect(failure).toEqual({ kind: 'unreachable', detail: 'Ungültige Kopfzeile: Bearer …' });
  });

  it('Zeitgrenze: „nicht erreichbar“', async () => {
    const t = port(
      (_r, init) => new Promise<Response>((_resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason))),
      { requestTimeoutMs: 20 },
    );
    expect(await failureOf(t.session.listAccounts())).toEqual({ kind: 'unreachable', detail: 'keine Antwort nach 0 s' });
  });

  it('Abbrechen: ein AbortError, kein Fehler von Cloudflare', async () => {
    const t = port((_r, init) => new Promise<Response>((_resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason))));
    const pending = t.session.listAccounts();
    t.abort.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('andere Fehler: „unerwartete Antwort“ mit der Meldung von Cloudflare, gekürzt und ohne den Schlüssel', async () => {
    expect(
      await failureOf(port(() => cfError(500, [{ code: 10013, message: 'Boom' }, { code: 10014, message: 'Noch was' }])).session.listRelays(ACCOUNT)),
    ).toEqual({ kind: 'unexpected', message: 'Boom (10013); Noch was (10014)' });
    expect(
      await failureOf(port(() => new Response('<html>Bad Gateway</html>', { status: 502 })).session.listRelays(ACCOUNT)),
    ).toEqual({ kind: 'unexpected', message: 'HTTP 502 ohne Antwort von Cloudflare' });
    expect(await failureOf(port(() => json(200, { success: false, errors: [] })).session.listRelays(ACCOUNT))).toEqual({
      kind: 'unexpected',
      message: 'HTTP 200',
    });
    const echoed = await failureOf(port(() => cfError(400, [{ code: 1, message: `Token ${KEY} kaputt` }])).session.listRelays(ACCOUNT));
    expect(echoed).toEqual({ kind: 'unexpected', message: 'Token … kaputt (1)' });
    const long = await failureOf(port(() => cfError(500, [{ code: 2, message: 'x'.repeat(1000) }])).session.listRelays(ACCOUNT));
    expect(long.kind === 'unexpected' && long.message.length).toBe(300);
  });

  it('eine Liste, wo eine erwartet wird, fehlt: „unerwartete Antwort“', async () => {
    expect(await failureOf(port(() => cfOk({})).session.listAccounts())).toEqual({
      kind: 'unexpected',
      message: 'Die Liste der Konten fehlt.',
    });
    expect(await failureOf(port(() => cfOk(null)).session.listRelays(ACCOUNT))).toEqual({
      kind: 'unexpected',
      message: 'Die Liste der Worker fehlt.',
    });
  });
});

describe('Port Cloudflare: Frage an den Vermittler', () => {
  it('liest die Antwort des Vermittlers mit seiner Kennzeichnung; sonst den Status der Antwort (Ticket 72)', async () => {
    const replies = [
      json(200, { thubRelay: 1, reason: 'ready', version: 1, time: 5 }),
      new Response('There is nothing here yet', { status: 404 }),
      new Response('<html>Bad Gateway</html>', { status: 502 }),
    ];
    const t = port(() => replies.shift()!);
    const signal = new AbortController().signal;
    expect(await t.cloudflare.askRelay('https://thub-abc123.beispiel.workers.dev/connect', { a: 'b' }, signal)).toEqual({
      kind: 'reply',
      reply: { thubRelay: 1, reason: 'ready', version: 1, time: 5 },
    });
    expect(await t.cloudflare.askRelay('https://thub-abc123.beispiel.workers.dev/connect', {}, signal)).toEqual({ kind: 'http', status: 404 });
    expect(await t.cloudflare.askRelay('https://thub-abc123.beispiel.workers.dev/connect', {}, signal)).toEqual({ kind: 'http', status: 502 });
    expect(t.recorder.requests[0]).toMatchObject({ method: 'GET', headers: { a: 'b' } });
  });

  it.each([
    // Chromium (session.fetch von Electron)
    ['net::ERR_NAME_NOT_RESOLVED', 'dns'],
    ['net::ERR_NAME_RESOLUTION_FAILED', 'dns'],
    ['net::ERR_CERT_COMMON_NAME_INVALID', 'tls'],
    ['net::ERR_SSL_PROTOCOL_ERROR', 'tls'],
    ['net::ERR_CONNECTION_REFUSED', 'connection'],
    ['net::ERR_INTERNET_DISCONNECTED', 'connection'],
    ['net::ERR_PROXY_CONNECTION_FAILED', 'connection'],
    ['net::ERR_PROXY_CERTIFICATE_INVALID', 'connection'],
  ] as const)('ein Fehler des Netzes %s heisst „%s“, mit dem Fehler als Einzelheit', async (message, kind) => {
    const t = port(() => {
      throw new Error(message);
    });
    expect(await t.cloudflare.askRelay('https://thub-abc123.beispiel.workers.dev/connect', {}, new AbortController().signal)).toEqual({
      kind,
      detail: message,
    });
  });

  it('Node: Name nicht gefunden, Zertifikat, abgewiesen; die Zeitgrenze ist „keine Verbindung“', async () => {
    const signal = new AbortController().signal;
    const failing = (code: string) =>
      port(() => {
        throw new TypeError('fetch failed', { cause: { code } });
      }).cloudflare.askRelay('https://x.workers.dev/connect', {}, signal);
    expect(await failing('ENOTFOUND')).toEqual({ kind: 'dns', detail: 'fetch failed (ENOTFOUND)' });
    expect(await failing('UNABLE_TO_VERIFY_LEAF_SIGNATURE')).toEqual({ kind: 'tls', detail: 'fetch failed (UNABLE_TO_VERIFY_LEAF_SIGNATURE)' });
    expect(await failing('ECONNREFUSED')).toEqual({ kind: 'connection', detail: 'fetch failed (ECONNREFUSED)' });
    const slow = createCloudflarePort({
      fetch: (_url, init) => new Promise<Response>((_resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason))),
      askRelayTimeoutMs: 20,
    });
    expect(await slow.askRelay('https://x.workers.dev/connect', {}, signal)).toEqual({ kind: 'connection', detail: 'keine Antwort nach 0 s' });
  });

  it('der Fehler kommt ohne die Werte der Kopfzeilen (Zugangsschlüssel) zurück', async () => {
    const access = 'zugang-geheim-0123456789';
    const t = port(() => {
      throw new Error(`net::ERR_CONNECTION_RESET bei Bearer ${access}`);
    });
    const ask = await t.cloudflare.askRelay('https://x.workers.dev/connect', { Authorization: `Bearer ${access}`, kurz: 'ab' }, new AbortController().signal);
    expect(ask).toEqual({ kind: 'connection', detail: 'net::ERR_CONNECTION_RESET bei …' });
  });
});

describe('Port Cloudflare: DNS über HTTPS (Ticket 72)', () => {
  const NAME = 'thub-abc123.beispiel.workers.dev';
  const found = (extra: unknown[] = []) =>
    json(200, { Status: 0, Answer: [...extra, { name: `${NAME}.`, type: 1, TTL: 300, data: '192.0.2.1' }] });

  it('fragt cloudflare-dns.com im JSON-Format nach A-Einträgen, ohne Schlüssel', async () => {
    const t = port(() => found());
    expect(await t.cloudflare.lookupName(NAME, new AbortController().signal)).toEqual({ kind: 'found' });
    const [request] = t.recorder.requests;
    expect(request.url).toBe(`${DNS_OVER_HTTPS}?name=${NAME}&type=A`);
    expect(DNS_OVER_HTTPS).toBe('https://cloudflare-dns.com/dns-query');
    expect(request.method).toBe('GET');
    expect(request.headers).toEqual({ accept: 'application/dns-json' });
  });

  it('gefunden nur mit Status 0 und einem A-Eintrag; NXDOMAIN, SERVFAIL und nur CNAME heissen „noch nicht“', async () => {
    const signal = new AbortController().signal;
    const lookup = (response: Response) => port(() => response).cloudflare.lookupName(NAME, signal);
    expect(await lookup(found([{ name: `${NAME}.`, type: 5, TTL: 300, data: 'anders.example.' }]))).toEqual({ kind: 'found' });
    expect(await lookup(json(200, { Status: 3, Authority: [{ name: 'workers.dev.', type: 6, TTL: 1800 }] }))).toEqual({ kind: 'missing', status: 3 });
    expect(await lookup(json(200, { Status: 2 }))).toEqual({ kind: 'missing', status: 2 });
    expect(await lookup(json(200, { Status: 0, Answer: [{ name: `${NAME}.`, type: 5, data: 'anders.example.' }] }))).toEqual({
      kind: 'missing',
      status: 0,
    });
    expect(await lookup(json(200, { Status: 0 }))).toEqual({ kind: 'missing', status: 0 });
  });

  it('keine oder eine unbrauchbare Antwort: „nicht erreichbar“, mit dem Grund', async () => {
    const signal = new AbortController().signal;
    const lookup = (responder: Responder) => port(responder).cloudflare.lookupName(NAME, signal);
    expect(await lookup(() => new Response('kaputt', { status: 500 }))).toEqual({ kind: 'unreachable', detail: 'HTTP 500' });
    expect(await lookup(() => new Response('<html>', { status: 200 }))).toEqual({ kind: 'unreachable', detail: 'Antwort ist kein JSON' });
    expect(await lookup(() => json(200, { Answer: [] }))).toEqual({ kind: 'unreachable', detail: 'Antwort ohne Status' });
    expect(
      await lookup(() => {
        throw new Error('net::ERR_PROXY_CONNECTION_FAILED');
      }),
    ).toEqual({ kind: 'unreachable', detail: 'net::ERR_PROXY_CONNECTION_FAILED' });
    const slow = createCloudflarePort({
      fetch: (_url, init) => new Promise<Response>((_resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason))),
      dnsTimeoutMs: 20,
    });
    expect(await slow.lookupName(NAME, signal)).toEqual({ kind: 'unreachable', detail: 'keine Antwort nach 0 s' });
  });
});

describe('multipart/form-data', () => {
  it('Grenze kommt in keinem Teil vor, Teile unverändert', () => {
    const { body, contentType } = multipart([
      { name: 'a', contentType: 'text/plain', content: 'eins\r\nzwei' },
      { name: 'b', filename: 'b.js', contentType: 'application/javascript+module', content: '' },
    ]);
    expect(parseMultipart(body, contentType)).toEqual([
      { name: 'a', filename: null, contentType: 'text/plain', content: 'eins\r\nzwei' },
      { name: 'b', filename: 'b.js', contentType: 'application/javascript+module', content: '' },
    ]);
  });
});
