// Eine verschlüsselte Sitzung zwischen zwei gekoppelten Rechnern (Ticket 64, Spezifikation „Verschlüsselte Sitzung“):
// Aufbau mit Noise KK (noise.ts), das Format der Pakete und das Zerlegen grosser Inhalte. Reines Modul ohne Electron;
// wann eine Sitzung entsteht, gilt und endet, regelt sessions.ts.
//
// Ein Paket (der Inhalt nach den 32 Bytes Kennung, die der Vermittler braucht):
//
//   Art (1 Byte) | Sitzungskennung (16 Bytes) | Absender (1 Byte: „G“ Gast, „H“ Gastgeber) | Noise-Nachrichten
//
// - Art: Aufbau (erste Handshake-Nachricht des Gasts), Antwort (zweite, vom Gastgeber), Daten (Transport). Dazu zwei
//   Hinweise ohne Verschlüsselung, die nur etwas anstossen und nie etwas entscheiden: „unbekannt“ (der Gastgeber kennt
//   den Gast nicht) und „freigegeben“ (der Gastgeber hat die Freigabe eingeschaltet; der Gast baut dann eine Sitzung auf).
// - Sitzungskennung und Absender stehen aussen, damit THub Pakete einer unbekannten oder alten Sitzung übergehen kann, und
//   gehen zusammen mit den Kennungen beider Rechner über den Prologue in die Schlüssel ein: Ein Paket mit vertauschter
//   Richtung oder aus einer anderen Sitzung lässt sich nie entschlüsseln.
// - Noise-Nachrichten: beliebig viele zu höchstens 65'535 Bytes hintereinander, je mit zwei Bytes Länge davor; das Paket
//   ist höchstens 4 MiB gross (die Grenze des Vermittlers). Ein Inhalt (eine Nachricht der Sitzung) liegt in einer oder
//   mehreren Noise-Nachrichten; das erste Byte jedes Klartexts sagt, ob noch ein Stück folgt. So geht auch 1 MB in einem
//   Paket.
// - Jede Nachricht der eigenen Sitzung muss sich in ihrer Reihenfolge entschlüsseln lassen (zählende Nonces): Ein
//   verändertes, wiederholtes, vertauschtes oder ausgelassenes Paket wirft, und die Sitzung ist danach unbrauchbar.

import * as crypto from 'node:crypto';
import { MAX_PAYLOAD_BYTES } from '../../relay/protocol';
import { HandshakeKK, NOISE_MAX_MESSAGE, NOISE_MAX_PLAINTEXT, type CipherState, type X25519KeyPair } from './noise';

/** Länge der Sitzungskennung. */
export const SESSION_ID_BYTES = 16;

/** Wer in einer Sitzung was ist: Der Gast zeigt und steuert, der Gastgeber führt die Shells. */
export type SessionRole = 'guest' | 'host';

/** Arten von Paketen (erstes Byte). */
export const PACKET_KIND = { init: 0x01, reply: 0x02, data: 0x03, unknown: 0x10, shared: 0x11 } as const;

const ROLE_BYTE: Record<SessionRole, number> = { guest: 0x47, host: 0x48 };
const HEADER_BYTES = 1 + SESSION_ID_BYTES + 1;
/** Klartext eines Stücks: ein Byte „es folgt noch etwas“ und der Inhalt. */
const CHUNK_BYTES = NOISE_MAX_PLAINTEXT - 1;
const MORE = 0x01;
const LAST = 0x00;

/** Ein gelesenes Paket. */
export type ParsedPacket =
  | { kind: 'init' | 'reply' | 'data'; sessionId: Uint8Array; sender: SessionRole; messages: Uint8Array[] }
  | { kind: 'unknown'; sessionId: Uint8Array }
  | { kind: 'shared' };

/** Liest ein Paket; `null` für alles, was nicht in dieses Format passt (das Paket wird dann übergangen). */
export function parsePacket(bytes: Uint8Array): ParsedPacket | null {
  if (bytes.length < 1 || bytes.length > MAX_PAYLOAD_BYTES) return null;
  const kind = bytes[0];
  if (kind === PACKET_KIND.shared) return bytes.length === 1 ? { kind: 'shared' } : null;
  if (kind === PACKET_KIND.unknown) {
    return bytes.length === 1 + SESSION_ID_BYTES ? { kind: 'unknown', sessionId: bytes.slice(1) } : null;
  }
  const name = kind === PACKET_KIND.init ? 'init' : kind === PACKET_KIND.reply ? 'reply' : kind === PACKET_KIND.data ? 'data' : null;
  if (!name || bytes.length < HEADER_BYTES + 2) return null;
  const roleByte = bytes[1 + SESSION_ID_BYTES];
  const sender: SessionRole | null = roleByte === ROLE_BYTE.guest ? 'guest' : roleByte === ROLE_BYTE.host ? 'host' : null;
  if (!sender) return null;
  const messages: Uint8Array[] = [];
  let offset = HEADER_BYTES;
  while (offset < bytes.length) {
    if (offset + 2 > bytes.length) return null;
    const length = (bytes[offset] << 8) | bytes[offset + 1];
    offset += 2;
    if (length === 0 || offset + length > bytes.length) return null;
    messages.push(bytes.subarray(offset, offset + length));
    offset += length;
  }
  return { kind: name, sessionId: bytes.slice(1, 1 + SESSION_ID_BYTES), sender, messages };
}

/** Der Hinweis „unbekannt“ als Antwort auf einen Aufbau, mit dessen Sitzungskennung. */
export function unknownNotice(sessionId: Uint8Array): Uint8Array {
  const out = new Uint8Array(1 + SESSION_ID_BYTES);
  out[0] = PACKET_KIND.unknown;
  out.set(sessionId, 1);
  return out;
}

/** Der Hinweis „freigegeben“. */
export function sharedNotice(): Uint8Array {
  return Uint8Array.of(PACKET_KIND.shared);
}

/** Eine neue zufällige Sitzungskennung. */
export function newSessionId(): Uint8Array {
  return new Uint8Array(crypto.randomBytes(SESSION_ID_BYTES));
}

/** Gleiche Bytes? */
export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && Buffer.from(a).equals(Buffer.from(b));
}

/**
 * Der Prologue einer Sitzung: Sitzungskennung und die Kennungen von Gast und Gastgeber (in dieser Reihenfolge, also mit
 * der Richtung).
 */
export function sessionPrologue(sessionId: Uint8Array, guestId: string, hostId: string): Buffer {
  return Buffer.concat([
    Buffer.from('THub Sitzung 1\n', 'utf8'),
    sessionId,
    Buffer.from(guestId, 'hex'),
    Buffer.from(hostId, 'hex'),
  ]);
}

/** Inhalt einer Nachricht der Sitzung als JSON (UTF-8). */
export function encodeJson(value: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(value));
}

/** JSON-Objekt aus einer Nachricht; `null` für alles andere. */
export function decodeJson(bytes: Uint8Array): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Was eine Seite zum Aufbau braucht. */
export interface SessionKeys {
  /** Eigenes dauerhaftes X25519-Paar. */
  local: X25519KeyPair;
  /** Dauerhafter öffentlicher X25519-Schlüssel der Gegenseite, aus der Kopplung. */
  remote: Uint8Array;
  /** Kennungen beider Rechner (hex), für den Prologue. */
  guestId: string;
  hostId: string;
}

/** Eine Sitzung aus Sicht einer Seite. */
export class Session {
  private handshake: HandshakeKK | null;
  private sender: CipherState | null = null;
  private receiver: CipherState | null = null;
  private broken = false;

  private constructor(
    readonly id: Uint8Array,
    /** Die eigene Rolle. */
    readonly role: SessionRole,
    keys: SessionKeys,
  ) {
    this.handshake = new HandshakeKK({
      initiator: role === 'guest',
      prologue: sessionPrologue(id, keys.guestId, keys.hostId),
      s: keys.local,
      rs: keys.remote,
    });
  }

  /** Der Gast beginnt: Sitzung und das Paket „Aufbau“ mit seiner ersten Nachricht. */
  static initiate(keys: SessionKeys, hello: Uint8Array, id = newSessionId()): { session: Session; packet: Uint8Array } {
    const session = new Session(id, 'guest', keys);
    const message = session.handshake!.writeMessage(hello);
    return { session, packet: encodePacket('init', id, 'guest', [message]) };
  }

  /**
   * Der Gastgeber liest einen Aufbau; wirft, wenn er sich mit diesen Schlüsseln nicht lesen lässt (falscher Schlüssel,
   * verändert, kein Aufbau). Danach antwortet er mit {@link reply}.
   */
  static respond(keys: SessionKeys, init: ParsedPacket): { session: Session; hello: Uint8Array } {
    if (init.kind !== 'init' || init.sender !== 'guest' || init.messages.length !== 1) throw new Error('Kein Aufbau.');
    const session = new Session(init.sessionId, 'host', keys);
    const hello = session.handshake!.readMessage(init.messages[0]);
    return { session, hello };
  }

  /** Der Gastgeber antwortet auf den Aufbau; danach ist die Sitzung bei ihm bereit für Daten. */
  reply(hello: Uint8Array): Uint8Array {
    if (this.role !== 'host' || !this.handshake) throw new Error('Nicht an der Reihe.');
    const message = this.handshake.writeMessage(hello);
    this.finishHandshake();
    return encodePacket('reply', this.id, 'host', [message]);
  }

  /** Der Gast liest die Antwort; liefert die Nutzlast des Gastgebers und wirft, wenn sie nicht passt. */
  complete(reply: ParsedPacket): Uint8Array {
    if (this.role !== 'guest' || !this.handshake) throw new Error('Nicht an der Reihe.');
    if (reply.kind !== 'reply' || reply.sender !== 'host' || reply.messages.length !== 1) throw new Error('Keine Antwort.');
    if (!sameBytes(reply.sessionId, this.id)) throw new Error('Andere Sitzung.');
    try {
      const hello = this.handshake.readMessage(reply.messages[0]);
      this.finishHandshake();
      return hello;
    } catch (err) {
      this.broken = true;
      this.handshake = null;
      throw err;
    }
  }

  /** Ob Daten gehen (der Handshake ist durch, und kein empfangenes Paket passte nicht). */
  get open(): boolean {
    return this.sender !== null && !this.broken;
  }

  /**
   * Verschlüsselt Nachrichten der Sitzung in ein Paket; wirft, wenn es grösser als 4 MiB würde. Geht auch, nachdem ein
   * empfangenes Paket nicht passte: So kann die Seite, die die Sitzung beendet, das noch sagen.
   */
  seal(messages: Uint8Array[]): Uint8Array {
    if (!this.sender) throw new Error('Die Sitzung ist nicht offen.');
    const noise: Uint8Array[] = [];
    let size = HEADER_BYTES;
    for (const message of messages) {
      // Grösse vorher prüfen: Jede Noise-Nachricht zählt eine Nonce weiter.
      const chunks = Math.max(1, Math.ceil(message.length / CHUNK_BYTES));
      size += message.length + chunks * (2 + 1 + 16);
    }
    if (size > MAX_PAYLOAD_BYTES) throw new Error('Das Paket wäre grösser als 4 MiB.');
    for (const message of messages) {
      let offset = 0;
      do {
        const end = Math.min(offset + CHUNK_BYTES, message.length);
        const plaintext = new Uint8Array(1 + end - offset);
        plaintext[0] = end < message.length ? MORE : LAST;
        plaintext.set(message.subarray(offset, end), 1);
        noise.push(this.sender.encrypt(plaintext));
        offset = end;
      } while (offset < message.length);
    }
    return encodePacket('data', this.id, this.role, noise);
  }

  /**
   * Entschlüsselt ein Paket „Daten“ dieser Sitzung und liefert seine Nachrichten. Wirft bei allem, was nicht passt; die
   * Sitzung ist danach unbrauchbar und endet.
   */
  openPacket(packet: ParsedPacket): Uint8Array[] {
    if (!this.receiver || this.broken) throw new Error('Die Sitzung ist nicht offen.');
    try {
      if (packet.kind !== 'data' || !sameBytes(packet.sessionId, this.id)) throw new Error('Kein Paket dieser Sitzung.');
      if (packet.sender === this.role) throw new Error('Falsche Richtung.');
      const out: Uint8Array[] = [];
      let pending: Buffer[] = [];
      for (const message of packet.messages) {
        if (message.length > NOISE_MAX_MESSAGE) throw new Error('Zu gross.');
        const plaintext = this.receiver.decrypt(message);
        if (plaintext.length < 1 || (plaintext[0] !== MORE && plaintext[0] !== LAST)) throw new Error('Unbrauchbar.');
        pending.push(plaintext.subarray(1));
        if (plaintext[0] === LAST) {
          out.push(new Uint8Array(Buffer.concat(pending)));
          pending = [];
        }
      }
      if (pending.length > 0) throw new Error('Unvollständige Nachricht.');
      return out;
    } catch (err) {
      this.broken = true;
      throw err;
    }
  }

  private finishHandshake(): void {
    const hs = this.handshake;
    if (!hs?.finished || !hs.send || !hs.receive) throw new Error('Handshake nicht fertig.');
    this.sender = hs.send;
    this.receiver = hs.receive;
    this.handshake = null;
  }
}

function encodePacket(kind: 'init' | 'reply' | 'data', sessionId: Uint8Array, sender: SessionRole, messages: Uint8Array[]): Uint8Array {
  const size = HEADER_BYTES + messages.reduce((sum, m) => sum + 2 + m.length, 0);
  const out = new Uint8Array(size);
  out[0] = PACKET_KIND[kind];
  out.set(sessionId, 1);
  out[1 + SESSION_ID_BYTES] = ROLE_BYTE[sender];
  let offset = HEADER_BYTES;
  for (const message of messages) {
    if (message.length === 0 || message.length > NOISE_MAX_MESSAGE) throw new Error('Unbrauchbare Noise-Nachricht.');
    out[offset] = message.length >> 8;
    out[offset + 1] = message.length & 0xff;
    out.set(message, offset + 2);
    offset += 2 + message.length;
  }
  return out;
}
