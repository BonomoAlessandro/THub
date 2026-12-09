// Hilfen für die Tests der Fernsteuerung (Ticket 62): Kryptografie von Node für die Anmeldung, Kopfzeilen mit echten
// Ed25519-Schlüsseln und eine nachgemachte Laufzeit mit Verbindungen für die Regeln des Vermittlers.

import * as crypto from 'node:crypto';
import { checkLogin, type LoginResult, type RelayCrypto } from '../../src/relay/login';
import type { RelayMessage } from '../../src/relay/protocol';
import type { ConnectionInfo, RelayHost } from '../../src/relay/rules';
import { loginHeaders, type Identity } from '../../src/main/remote/identity';

/** Web Crypto von Node, dazu `timingSafeEqual` aus `node:crypto` (bei Cloudflare eine Erweiterung von Web Crypto). */
export const nodeRelayCrypto: RelayCrypto = {
  sha256: async (data) => new Uint8Array(await crypto.webcrypto.subtle.digest('SHA-256', own(data))),
  async verifyEd25519(publicKey, signature, data) {
    try {
      const key = await crypto.webcrypto.subtle.importKey('raw', own(publicKey), { name: 'Ed25519' }, false, ['verify']);
      return await crypto.webcrypto.subtle.verify('Ed25519', key, own(signature), own(data));
    } catch {
      return false;
    }
  },
  timingSafeEqual: (a, b) => crypto.timingSafeEqual(a, b),
};

/** Die Bytes als eigener `ArrayBuffer`, wie ihn Web Crypto verlangt. */
function own(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer as ArrayBuffer;
}

/** Prüft Kopfzeilen, wie der Worker sie für diese Adresse sähe. */
export function checkHeaders(
  headers: Record<string, string>,
  accessKey: string,
  wsUrl: string,
  now: number,
): Promise<LoginResult> {
  const url = new URL(wsUrl);
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return checkLogin(
    { header: (name) => lower[name.toLowerCase()] ?? null, hostAndPath: `${url.host}${url.pathname}` },
    accessKey,
    now,
    nodeRelayCrypto,
  );
}

export { loginHeaders, type Identity };

/** Eine nachgemachte Verbindung im Durable Object. */
export class FakeSocket {
  readonly sent: (string | Uint8Array)[] = [];
  closed: { code: number; reason: string } | null = null;
  info: ConnectionInfo | null = null;
  heartbeat: number | null = null;
  sendFails = false;

  constructor(readonly tags: string[]) {}

  /** Die Meldungen des Vermittlers an diese Verbindung, in ihrer Reihenfolge. */
  messages(): RelayMessage[] {
    return this.sent.filter((d): d is string => typeof d === 'string').map((d) => JSON.parse(d) as RelayMessage);
  }

  packets(): Uint8Array[] {
    return this.sent.filter((d): d is Uint8Array => typeof d !== 'string');
  }
}

/**
 * Nachgemachte Laufzeit: Verbindungen mit Tag und Anhang, Zeit des letzten Lebenszeichens. Eine geschlossene bleibt wie
 * in workerd in der Liste, bis `drop` sie entfernt (Abbruch von TCP).
 */
export class FakeRelayHost implements RelayHost<FakeSocket> {
  all: FakeSocket[] = [];

  add(id: string): FakeSocket {
    const socket = new FakeSocket([id]);
    this.all.push(socket);
    return socket;
  }

  drop(socket: FakeSocket): void {
    this.all = this.all.filter((s) => s !== socket);
  }

  sockets(id?: string): FakeSocket[] {
    return id === undefined ? [...this.all] : this.all.filter((s) => s.tags.includes(id));
  }

  info(socket: FakeSocket): ConnectionInfo | null {
    return socket.info ? { ...socket.info } : null;
  }

  setInfo(socket: FakeSocket, info: ConnectionInfo): void {
    socket.info = { ...info };
  }

  lastHeartbeat(socket: FakeSocket): number | null {
    return socket.heartbeat;
  }

  send(socket: FakeSocket, data: string | Uint8Array): boolean {
    if (socket.sendFails) return false;
    socket.sent.push(typeof data === 'string' ? data : new Uint8Array(data));
    return true;
  }

  close(socket: FakeSocket, code: number, reason: string): void {
    socket.closed = { code, reason };
  }
}

/** Ein Paket an eine Kennung (hex). */
export function packet(to: string, payload: Uint8Array | string): Uint8Array {
  const body = typeof payload === 'string' ? new TextEncoder().encode(payload) : payload;
  const out = new Uint8Array(32 + body.length);
  out.set(Buffer.from(to, 'hex'), 0);
  out.set(body, 32);
  return out;
}

/** Absender (hex) und Inhalt eines weitergeleiteten Pakets. */
export function unpack(data: Uint8Array): { from: string; payload: Uint8Array } {
  return { from: Buffer.from(data.subarray(0, 32)).toString('hex'), payload: data.subarray(32) };
}
