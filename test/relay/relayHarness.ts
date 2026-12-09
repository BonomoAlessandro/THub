// Gerüst für Teststelle 3 (Ticket 62): das gebündelte Programm des Vermittlers in `miniflare` auf 127.0.0.1 (immer mit
// `cf: false`, siehe scripts/relayRuntime.mjs), Rechner als echte WebSocket-Verbindungen von Node mit Anmeldung in
// Kopfzeilen, ein roher Aufbau, um Status und Kopfzeilen einer Antwort zu sehen, und der Zustand des Durable Object über
// die Prüfpfade (nur mit `TEST_HOOKS=1`).

import * as crypto from 'node:crypto';
import * as http from 'node:http';
import { startRelay } from '../../scripts/relayRuntime.mjs';
import { loginHeaders, newIdentity, type Identity } from '../../src/main/remote/identity';
import { CONNECT_PATH, JOIN_PATH, ROOM_HEADER, type RelayMessage } from '../../src/relay/protocol';
import type { JoinerInfo, Room } from '../../src/relay/rooms';
import type { ConnectionInfo } from '../../src/relay/rules';

/** Zustand des Durable Object, wie `/test/state` ihn nennt. */
export interface RelayState {
  constructions: number;
  /** Nachrichten, die das Durable Object erreicht haben; das Lebenszeichen zählt nie. */
  messages: number;
  alarm: number | null;
  now: number;
  /** Der offene Raum zum Koppeln (Ticket 64), wie er in SQLite steht. */
  room: Room | null;
  sockets: {
    info: ConnectionInfo | null;
    joiner: JoinerInfo | null;
    tags: string[];
    lastHeartbeat: number | null;
    readyState: number;
  }[];
}

export type LocalRelay = Awaited<ReturnType<typeof startLocalRelay>>;

/** Startet den Vermittler; `bindings` etwa für kürzere Fristen. */
export async function startLocalRelay(bindings: Record<string, string> = { TEST_HOOKS: '1' }) {
  const relay = await startRelay({ bindings });
  const wsUrl = `${relay.address.replace(/^http/, 'ws')}${CONNECT_PATH}`;
  const httpUrl = `${relay.address}${CONNECT_PATH}`;
  const joinUrl = `${relay.address.replace(/^http/, 'ws')}${JOIN_PATH}`;
  return {
    ...relay,
    wsUrl,
    httpUrl,
    headers(identity: Identity, now = Date.now(), url = wsUrl): Record<string, string> {
      return loginHeaders(identity, relay.accessKey, url, now);
    },
    async state(): Promise<RelayState> {
      return (await (await fetch(`${relay.address}/test/state`)).json()) as RelayState;
    },
    async connect(identity: Identity = newIdentity(), headers?: Record<string, string>): Promise<RelayClient> {
      const client = new RelayClient(wsUrl, headers ?? loginHeaders(identity, relay.accessKey, wsUrl, Date.now()), identity);
      await client.opened;
      client.hello = (await client.next((m) => m.json?.type === 'hello')).json as Extract<RelayMessage, { type: 'hello' }>;
      return client;
    },
    /**
     * Ticket 64: tritt einem Raum bei, ohne Zugangsschlüssel, nur mit dem Hash des Codes; wartet auf das Ergebnis und legt
     * es zurück in den Puffer. Grosszügig gewartet: Nach dem Ruhen weckt erst dieser Aufbau das Durable Object.
     */
    async join(codeHash: string, headers: Record<string, string> = {}): Promise<RelayClient> {
      const client = new RelayClient(joinUrl, { [ROOM_HEADER]: codeHash, ...headers }, newIdentity());
      await client.opened;
      const result = await client.next((m) => (m.json as { type?: string } | undefined)?.type === 'join', 15000);
      client.received.unshift(result);
      return client;
    },
    joinUrl,
  };
}

/** Eine Nachricht, wie ein Rechner sie bekommt. */
export interface Received {
  text?: string;
  json?: RelayMessage;
  bin?: Buffer;
  at: number;
}

/** Ein Rechner: echte WebSocket-Verbindung von Node mit Puffer; `next` wartet auf die nächste passende Nachricht. */
export class RelayClient {
  readonly ws: WebSocket;
  readonly opened: Promise<void>;
  readonly received: Received[] = [];
  closed: { code: number; reason: string; wasClean: boolean } | null = null;
  errored = false;
  hello: Extract<RelayMessage, { type: 'hello' }> | null = null;
  private readonly waiters = new Set<() => void>();

  constructor(
    url: string,
    headers: Record<string, string>,
    readonly identity: Identity,
  ) {
    this.ws = new WebSocket(url, { headers } as unknown as string[]);
    this.ws.binaryType = 'arraybuffer';
    this.opened = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', () => {
        this.errored = true;
        reject(new Error('WebSocket abgelehnt'));
      });
    });
    this.opened.catch(() => {});
    this.ws.addEventListener('message', (event) => {
      const m: Received = { at: Date.now() };
      if (typeof event.data === 'string') {
        m.text = event.data;
        try {
          m.json = JSON.parse(event.data) as RelayMessage;
        } catch {
          // Kein JSON, etwa „pong“.
        }
      } else {
        m.bin = Buffer.from(event.data as ArrayBuffer);
      }
      this.received.push(m);
      this.wake();
    });
    this.ws.addEventListener('close', (event) => {
      this.closed = { code: event.code, reason: event.reason, wasClean: event.wasClean };
      this.wake();
    });
  }

  get id(): string {
    return this.identity.id;
  }

  private wake(): void {
    for (const waiter of [...this.waiters]) waiter();
  }

  /** Wartet auf die nächste passende Nachricht und nimmt sie aus dem Puffer. */
  next(match: (m: Received) => boolean, timeoutMs = 5000): Promise<Received> {
    return new Promise((resolve, reject) => {
      const check = (): void => {
        const i = this.received.findIndex(match);
        if (i >= 0) {
          finish();
          resolve(this.received.splice(i, 1)[0]);
        }
      };
      const timer = setTimeout(() => {
        finish();
        reject(new Error(`Zeitgrenze beim Warten auf eine Nachricht an ${this.id.slice(0, 8)}`));
      }, timeoutMs);
      const finish = (): void => {
        clearTimeout(timer);
        this.waiters.delete(check);
      };
      this.waiters.add(check);
      check();
    });
  }

  /** Wie `next`, aber `null` statt eines Fehlers. */
  maybe(match: (m: Received) => boolean, timeoutMs: number): Promise<Received | null> {
    return this.next(match, timeoutMs).catch(() => null);
  }

  /**
   * Ob der Vermittler die Verbindung geschlossen hat: Der Close-Frame ist angekommen (`CLOSING`). Das Ereignis `close`
   * mit Code und Grund meldet Node erst, wenn auch TCP zu ist; das tut der Durchgang von `miniflare` erst bei seinem
   * Ende (gemessen; Chromium gibt nach dem Close-Frame selbst nach rund 2 Sekunden auf).
   */
  closing(): boolean {
    return this.ws.readyState === WebSocket.CLOSING || this.closed !== null;
  }

  waitClose(timeoutMs = 5000): Promise<{ code: number; reason: string; wasClean: boolean } | null> {
    if (this.closed) return Promise.resolve(this.closed);
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(this.closed), timeoutMs);
      this.ws.addEventListener('close', () => {
        clearTimeout(timer);
        resolve(this.closed);
      });
    });
  }

  /** Ein Paket an eine Kennung (hex). */
  sendTo(to: string, payload: Uint8Array | string): void {
    const body = typeof payload === 'string' ? Buffer.from(payload) : Buffer.from(payload);
    this.ws.send(Buffer.concat([Buffer.from(to, 'hex'), body]));
  }

  close(): void {
    if (this.ws.readyState <= 1) this.ws.close(1000);
  }
}

export const isType =
  (type: RelayMessage['type'], id?: string) =>
  (m: Received): boolean =>
    m.json?.type === type && (id === undefined || ('id' in m.json && m.json.id === id) || ('to' in m.json && m.json.to === id));
export const isPacket = (m: Received): boolean => m.bin !== undefined;
export const isText = (text: string) => (m: Received): boolean => m.text === text;

/** Antwort auf einen rohen WebSocket-Aufbau: Status, Kopfzeilen und Text, wie ein Client sie nie zu sehen bekommt. */
export function rawUpgrade(
  url: string,
  headers: Record<string, string>,
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const u = new URL(url.replace(/^ws/, 'http'));
    const req = http.request({
      host: u.hostname,
      port: u.port,
      path: u.pathname,
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': crypto.randomBytes(16).toString('base64'),
        ...headers,
      },
    });
    req.on('upgrade', (res, socket) => {
      socket.destroy();
      resolve({ status: res.statusCode ?? 0, headers: res.headers, body: '' });
    });
    req.on('response', (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
