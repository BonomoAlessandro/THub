import { describe, expect, it, vi } from 'vitest';
import {
  createRelayConnector,
  DIAGNOSE_TIMEOUT_MS,
  isCloudflareDailyLimit,
  MAX_BUFFERED_BYTES,
  readCloseReason,
  SETUP_TIMEOUT_MS,
  validCloseCode,
  type ElectronWebSocketClass,
  type FetchSession,
} from '../../src/main/relayConnection';
import type { RelayEnd, RelayTarget } from '../../src/main/remote/ports';

// Port Vermittler-Verbindung (Ticket 62) mit nachgemachtem `net.WebSocket` und nachgemachter Session: Gründe aus dem
// `close` (Wortlaut von Chromium aus Ticket 59), die Frage nach dem Grund mit `fetch` derselben Session, Zeitgrenzen,
// aufgegebene Verbindungen, Rückstau und Close-Codes. Gegen einen echten Vermittler prüft ihn die Test-App
// (Hinweise aus der Umsetzung im Ticket).

const TARGET: RelayTarget = {
  wsUrl: 'ws://127.0.0.1:5555/connect',
  httpUrl: 'http://127.0.0.1:5555/connect',
  headers: { authorization: 'Bearer geheim', 'x-thub-id': 'a'.repeat(64) },
};

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  binaryType = 'nodebuffer';
  readyState = 0;
  bufferedAmount = 0;
  readonly sent: unknown[] = [];
  readonly closeCalls: { code?: number; reason?: string }[] = [];
  private readonly listeners = new Map<string, ((event: unknown) => void)[]>();

  constructor(
    readonly url: string,
    readonly options: { headers: Record<string, string>; session: unknown },
  ) {
    FakeWebSocket.instances.push(this);
  }

  addEventListener(type: string, listener: (event: never) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener as (event: unknown) => void]);
  }

  send(data: unknown): void {
    if (this.readyState !== 1) throw new Error('InvalidStateError: Still in CONNECTING state.');
    this.sent.push(data);
  }

  close(code?: number, reason?: string): void {
    if (code !== undefined && code !== 1000 && (code < 3000 || code > 4999)) {
      throw new Error('InvalidAccessError: The close code must be either 1000, or between 3000 and 4999.');
    }
    this.closeCalls.push({ code, reason });
    this.readyState = 2;
  }

  emit(type: string, event: unknown = {}): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }

  /** Der Server nimmt an. */
  accept(): void {
    this.readyState = 1;
    this.emit('open');
  }

  /** Ende wie bei Electron: zuerst ein leeres `error`, dann `close`. */
  end(code: number, reason: string): void {
    this.readyState = 3;
    this.emit('error');
    this.emit('close', { code, reason });
  }
}

function reply(status: number, body: unknown): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
}

function setup(answer?: (url: string, init: { headers: Record<string, string> }) => Promise<Response>) {
  FakeWebSocket.instances = [];
  const session: FetchSession & { calls: { url: string; headers: Record<string, string>; cache: string }[] } = {
    calls: [],
    fetch(url, init) {
      this.calls.push({ url, headers: init.headers, cache: init.cache });
      return answer ? answer(url, init) : Promise.reject(new Error('kein fetch erwartet'));
    },
  };
  const connector = createRelayConnector({
    WebSocket: FakeWebSocket as unknown as ElectronWebSocketClass,
    session,
    online: () => true,
    setupTimeoutMs: 60,
    diagnoseTimeoutMs: 60,
    maxBufferedBytes: 1000,
  });
  const record = { opened: 0, messages: [] as (string | Uint8Array)[], ends: [] as RelayEnd[] };
  const link = connector.open(TARGET, {
    open: () => record.opened++,
    message: (data) => record.messages.push(data),
    closed: (end) => record.ends.push(end),
  });
  return { connector, session, link, record, ws: FakeWebSocket.instances[0] };
}

const ended = async (record: { ends: RelayEnd[] }): Promise<RelayEnd> => {
  await vi.waitFor(() => expect(record.ends).toHaveLength(1));
  return record.ends[0];
};

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('Grund des close eines gescheiterten Aufbaus, nur über Muster', () => {
  it.each([
    ['HTTP Authentication failed; no valid credentials available (net::OK)', { kind: 'answered', status: 401 }],
    ['Error during WebSocket handshake: Unexpected response code: 429 (net::ERR_FAILED)', { kind: 'answered', status: 429 }],
    ['Error during WebSocket handshake: Unexpected response code: 500 (net::ERR_FAILED)', { kind: 'answered', status: 500 }],
    [
      "Error during WebSocket handshake: Incorrect 'Sec-WebSocket-Accept' header value (net::ERR_FAILED)",
      { kind: 'answered', status: null },
    ],
    ['Error in connection establishment: net::ERR_CONNECTION_REFUSED', { kind: 'offline', detail: 'ERR_CONNECTION_REFUSED' }],
    ['Error in connection establishment: net::ERR_NAME_NOT_RESOLVED', { kind: 'offline', detail: 'ERR_NAME_NOT_RESOLVED' }],
    [
      'Connection closed before receiving a handshake response (net::ERR_EMPTY_RESPONSE)',
      { kind: 'offline', detail: 'ERR_EMPTY_RESPONSE' },
    ],
    ['Error during WebSocket handshake: net::ERR_CONNECTION_CLOSED', { kind: 'offline', detail: 'ERR_CONNECTION_CLOSED' }],
    ['WebSocket opening handshake timed out (net::ERR_TIMED_OUT)', { kind: 'offline', detail: 'ERR_TIMED_OUT' }],
    [
      'Establishing a tunnel via proxy server failed. (net::ERR_TUNNEL_CONNECTION_FAILED)',
      { kind: 'proxy', detail: 'ERR_TUNNEL_CONNECTION_FAILED' },
    ],
    [
      'Error in connection establishment: net::ERR_PROXY_CONNECTION_FAILED',
      { kind: 'proxy', detail: 'ERR_PROXY_CONNECTION_FAILED' },
    ],
    ['Proxy authentication failed (net::OK)', { kind: 'proxy', detail: 'Proxy verlangt eine Anmeldung' }],
    ['', { kind: 'unknown' }],
  ] as const)('„%s“', (reason, expected) => {
    expect(readCloseReason(reason)).toEqual(expected);
  });
});

describe('Port Vermittler-Verbindung', () => {
  it('öffnet über die hineingereichte Session, mit der Anmeldung nur in den Kopfzeilen', () => {
    const t = setup();
    expect(t.ws.url).toBe(TARGET.wsUrl);
    expect(t.ws.options.headers).toEqual(TARGET.headers);
    expect(t.ws.options.session).toBe(t.session);
    expect(t.ws.binaryType).toBe('arraybuffer');
    expect(t.ws.url).not.toContain('geheim');
  });

  it('meldet offen, Text und Binäres, Rückstau und das Ende einer offenen Verbindung ohne Frage nach dem Grund', async () => {
    const t = setup();
    t.link.send('vor dem Öffnen');
    t.ws.accept();
    expect(t.record.opened).toBe(1);
    t.ws.emit('message', { data: 'pong' });
    t.ws.emit('message', { data: new Uint8Array([1, 2, 3]).buffer });
    expect(t.record.messages).toEqual(['pong', new Uint8Array([1, 2, 3])]);
    t.link.send('ping');
    expect(t.ws.sent).toEqual(['ping']);
    t.ws.bufferedAmount = 512;
    expect(t.link.bufferedAmount()).toBe(512);
    t.ws.end(1006, '');
    expect(await ended(t.record)).toEqual({ code: 1006, reason: '' });
    expect(t.session.calls).toEqual([]);
  });

  it('fragt bei einer Antwort einmal mit fetch derselben Session nach dem Grund: Zugang abgelehnt', async () => {
    const t = setup(async () => reply(401, { thubRelay: 1, reason: 'access', version: 1 }));
    t.ws.end(1006, 'HTTP Authentication failed; no valid credentials available (net::OK)');
    expect((await ended(t.record)).failure).toEqual({ kind: 'access' });
    expect(t.session.calls).toEqual([{ url: TARGET.httpUrl, headers: TARGET.headers, cache: 'no-store' }]);
  });

  it.each([
    [401, { thubRelay: 1, reason: 'clock', version: 1, time: 1796812865436 }, { kind: 'clock', relayTime: 1796812865436 }],
    [429, { thubRelay: 1, reason: 'dailyLimit', version: 1 }, { kind: 'dailyLimit' }],
    [500, { thubRelay: 1, reason: 'error', version: 1 }, { kind: 'error', detail: 'Vermittler meldet einen Fehler (HTTP 500)' }],
    [
      200,
      { thubRelay: 1, reason: 'ready', version: 1, time: 1 },
      { kind: 'error', detail: 'Vermittler bereit, Verbindung trotzdem abgelehnt' },
    ],
    // Ohne Kennzeichnung des Vermittlers ist es nie „Zugang abgelehnt“, auch nicht bei 401 oder 403.
    [403, 'Proxy: verboten', { kind: 'error', detail: 'HTTP 403 ohne Antwort des Vermittlers' }],
    [401, { reason: 'access' }, { kind: 'error', detail: 'HTTP 401 ohne Antwort des Vermittlers' }],
    [407, 'Proxy Authentication Required', { kind: 'proxy', detail: 'Proxy verlangt eine Anmeldung' }],
    [502, '<html>Bad Gateway</html>', { kind: 'error', detail: 'HTTP 502 ohne Antwort des Vermittlers' }],
  ] as const)('Antwort %i %j ergibt %j', async (status, body, failure) => {
    const t = setup(async () => reply(status, body));
    t.ws.end(1006, `Error during WebSocket handshake: Unexpected response code: ${status} (net::ERR_FAILED)`);
    expect((await ended(t.record)).failure).toEqual(failure);
  });

  it('fragt ohne Antwort nicht nach: kein Netz bzw. Proxy', async () => {
    const t = setup();
    t.ws.end(1006, 'Error in connection establishment: net::ERR_CONNECTION_REFUSED');
    expect((await ended(t.record)).failure).toEqual({ kind: 'offline', detail: 'ERR_CONNECTION_REFUSED' });
    const p = setup();
    p.ws.end(1006, 'Establishing a tunnel via proxy server failed. (net::ERR_TUNNEL_CONNECTION_FAILED)');
    expect((await ended(p.record)).failure).toEqual({ kind: 'proxy', detail: 'ERR_TUNNEL_CONNECTION_FAILED' });
    expect([...t.session.calls, ...p.session.calls]).toEqual([]);
  });

  it('liest auch Fehler des fetch nur über Muster', async () => {
    const proxy = setup(async () => {
      throw new Error('net::ERR_PROXY_CONNECTION_FAILED');
    });
    proxy.ws.end(1006, '');
    expect((await ended(proxy.record)).failure).toEqual({ kind: 'proxy', detail: 'ERR_PROXY_CONNECTION_FAILED' });
    const gone = setup(async () => {
      throw new Error('net::ERR_CONNECTION_RESET');
    });
    gone.ws.end(1006, 'Error during WebSocket handshake: Unexpected response code: 503 (net::ERR_FAILED)');
    expect((await ended(gone.record)).failure).toEqual({ kind: 'offline', detail: 'ERR_CONNECTION_RESET' });
  });

  it('gibt die Frage nach dem Grund nach ihrer Zeitgrenze auf', async () => {
    const t = setup(() => new Promise<Response>(() => {}));
    t.ws.end(1006, 'Error during WebSocket handshake: Unexpected response code: 401 (net::ERR_FAILED)');
    expect((await ended(t.record)).failure).toEqual({ kind: 'timeout' });
    expect(DIAGNOSE_TIMEOUT_MS).toBe(10_000);
  });

  it('gibt einen Aufbau ohne Antwort nach der Zeitgrenze auf und übergeht sein spätes Ende', async () => {
    const t = setup();
    await pause(30);
    expect(t.record.ends).toEqual([]);
    const end = await ended(t.record);
    expect(end.failure).toEqual({ kind: 'timeout' });
    expect(t.ws.closeCalls).toEqual([{ code: 1000, reason: 'Zeitgrenze' }]);
    // Das `close` kommt bei Electron sofort danach; es zählt nicht mehr.
    t.ws.end(1006, '');
    t.ws.accept();
    await pause(10);
    expect(t.record.ends).toHaveLength(1);
    expect(t.record.opened).toBe(0);
    expect(SETUP_TIMEOUT_MS).toBe(20_000);
  });

  it('eine aufgegebene Verbindung gilt sofort als beendet; nichts kommt mehr an, auf ihr close wartet niemand', async () => {
    const t = setup();
    t.ws.accept();
    t.link.close(4000, 'aufgegeben');
    expect(t.ws.closeCalls).toEqual([{ code: 4000, reason: 'aufgegeben' }]);
    t.ws.emit('message', { data: 'pong' });
    t.ws.end(1006, '');
    t.link.send('nach dem Ende');
    await pause(80);
    expect(t.record).toEqual({ opened: 1, messages: [], ends: [] });
    expect(t.ws.sent).toEqual([]);
  });

  it('übergeht auch eine Antwort auf die Frage nach dem Grund, wenn die Verbindung inzwischen aufgegeben ist', async () => {
    let answer: (r: Response) => void = () => {};
    const t = setup(() => new Promise<Response>((resolve) => (answer = resolve)));
    t.ws.end(1006, 'Error during WebSocket handshake: Unexpected response code: 401 (net::ERR_FAILED)');
    await vi.waitFor(() => expect(t.session.calls).toHaveLength(1));
    t.link.close(1000, 'vergessen');
    answer(reply(401, { thubRelay: 1, reason: 'access', version: 1 }));
    await pause(80);
    expect(t.record.ends).toEqual([]);
  });

  it('gibt die Verbindung ab der Obergrenze im Rückstau auf, statt weiter anzunehmen', async () => {
    const t = setup();
    t.ws.accept();
    t.ws.bufferedAmount = 1001;
    t.link.send('zu viel');
    expect(t.ws.sent).toEqual([]);
    expect(t.ws.closeCalls).toEqual([{ code: 1000, reason: 'Rückstau' }]);
    expect(await ended(t.record)).toEqual({ code: 1006, reason: 'Rückstau über 8 MiB' });
    expect(MAX_BUFFERED_BYTES).toBe(8 * 1024 * 1024);
  });

  it('schickt nur Close-Codes, die WebSocket erlaubt', () => {
    expect([1000, 3000, 4001, 4999].map(validCloseCode)).toEqual([1000, 3000, 4001, 4999]);
    expect([1001, 1006, 2999, 5000, 0, Number.NaN].map(validCloseCode)).toEqual([1000, 1000, 1000, 1000, 1000, 1000]);
    const t = setup();
    t.ws.accept();
    t.link.close(1001, 'Einschlafen');
    expect(t.ws.closeCalls).toEqual([{ code: 1000, reason: 'Einschlafen' }]);
  });

  it('meldet einen Konstruktor, der wirft, als Fehler nach dem Aufruf', async () => {
    const connector = createRelayConnector({
      WebSocket: class {
        constructor() {
          throw new TypeError('Invalid header name or value');
        }
      } as unknown as ElectronWebSocketClass,
      session: { fetch: () => Promise.reject(new Error('nein')) },
      online: () => false,
    });
    const ends: RelayEnd[] = [];
    connector.open(TARGET, { open: () => {}, message: () => {}, closed: (end) => ends.push(end) });
    expect(ends).toEqual([]);
    await vi.waitFor(() => expect(ends).toHaveLength(1));
    expect(ends[0].failure?.kind).toBe('error');
    expect(connector.online()).toBe(false);
  });
});

describe('Tageslimit bei Cloudflare (Ticket 71)', () => {
  it.each([
    [429, 'error code: 1027'],
    [429, '<!DOCTYPE html><title>Error 1027</title><span class="cf-error-code">1027</span>'],
    [503, 'Error 1027: This website has been temporarily rate limited'],
  ] as const)('Fehler 1027 von Cloudflare (%i %j) gilt als Tageslimit, auch wenn der Worker nicht mehr antwortet', async (status, body) => {
    const t = setup(async () => reply(status, body));
    t.ws.end(1006, `Error during WebSocket handshake: Unexpected response code: ${status} (net::ERR_FAILED)`);
    const end = await ended(t.record);
    expect(end.failure).toEqual({ kind: 'dailyLimit' });
    // Die Frage nach dem Grund zählt wie eine Nachricht.
    expect(end.asked).toBe(true);
  });

  it.each([
    [429, 'Too Many Requests'],
    [429, 'error code: 1015'],
    [200, 'error code: 1027'],
    [500, 'Fehler 10270'],
  ] as const)('ohne die sichere Kennung (%i %j) gilt es als Fehler mit den üblichen Abständen', async (status, body) => {
    const t = setup(async () => reply(status, body));
    t.ws.end(1006, `Error during WebSocket handshake: Unexpected response code: ${status} (net::ERR_FAILED)`);
    expect((await ended(t.record)).failure?.kind).toBe('error');
  });

  it('ohne Frage nach dem Grund (kein Netz) zählt nur der Aufbau', async () => {
    const t = setup();
    t.ws.end(1006, 'Error in connection establishment: net::ERR_CONNECTION_REFUSED');
    expect((await ended(t.record)).asked).toBeUndefined();
  });

  it('erkennt nur die Kennung 1027', () => {
    expect(isCloudflareDailyLimit('error code: 1027')).toBe(true);
    expect(isCloudflareDailyLimit('Error 1027')).toBe(true);
    expect(isCloudflareDailyLimit('error code: 1028')).toBe(false);
    expect(isCloudflareDailyLimit('11027')).toBe(false);
  });
});
