// Verschlüsselung der Sitzungen (Ticket 64, Spezifikation „Verschlüsselte Sitzung“): das Noise-Protokoll mit dem Muster
// KK, X25519, AES-256-GCM und SHA-256, also `Noise_KK_25519_AESGCM_SHA256`. Nur mit `node:crypto`, ohne Electron.
//
// Kein eigenes Verfahren: Das Modul setzt die Noise-Spezifikation (Revision 34, https://noiseprotocol.org/noise.html)
// Schritt für Schritt um, mit ihren Namen: Abschnitt 4 (DH, Cipher, Hash, HKDF), 5.1 CipherState, 5.2 SymmetricState,
// 5.3 HandshakeState, 7.4 das Muster KK und 12 die Namen. Geprüft gegen die drei veröffentlichten Testvektoren für genau
// diese Kombination (cacophony, snow, noise-c; test/remote/noise.test.ts). Vorlage war der Spike aus Ticket 59
// (spikes/fernsteuerung/vermittler/noise.mjs).
//
// Warum KK: Nach dem Koppeln kennen beide Rechner den dauerhaften öffentlichen Schlüssel des anderen. KK meldet beide
// gegenseitig an, und jede Sitzung bekommt neue Schlüssel aus frischen kurzlebigen Schlüsseln. Die Nonces zählen; ein
// verändertes, wiederholtes, vertauschtes oder ausgelassenes Paket lässt sich deshalb nicht entschlüsseln. Die erste
// Nachricht von KK lässt sich wiederholen (Spezifikation 7.7); deshalb zählt der Gastgeber einen Gast erst nach dessen
// zweiter gültiger Nachricht (sessions.ts). Die Kopplung selbst, bei der sich die Schlüssel noch nicht kennen, steht in
// pairingCrypto.ts.
//
//   KK:
//     -> s
//     <- s
//     ...
//     -> e, es, ss
//     <- e, ee, se

import * as crypto from 'node:crypto';

/** Name des Protokolls; geht als erstes in den Hash ein (Abschnitt 5.2). */
export const NOISE_PROTOCOL_NAME = 'Noise_KK_25519_AESGCM_SHA256';
const DHLEN = 32;
const HASHLEN = 32;
const TAGLEN = 16;
/** Grösste Noise-Nachricht (Abschnitt 3). */
export const NOISE_MAX_MESSAGE = 65535;
/** Grösster Klartext einer Transport-Nachricht. */
export const NOISE_MAX_PLAINTEXT = NOISE_MAX_MESSAGE - TAGLEN;
/** 2^64 − 1 ist reserviert (Abschnitt 5.1). */
const MAX_NONCE = 2n ** 64n - 1n;

// X25519-Schlüssel roh hinein und hinaus über die festen DER-Vorspänne (RFC 8410).
const X25519_PKCS8 = Buffer.from('302e020100300506032b656e04220420', 'hex');
const X25519_SPKI = Buffer.from('302a300506032b656e032100', 'hex');

/** Ein X25519-Schlüsselpaar; der öffentliche Schlüssel roh (32 Bytes). */
export interface X25519KeyPair {
  publicKey: Uint8Array;
  privateKey: crypto.KeyObject;
}

/** Ein neues Paar (GENERATE_KEYPAIR). */
export function generateX25519(): X25519KeyPair {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('x25519');
  return { privateKey, publicKey: rawPublic(publicKey) };
}

/** Das Paar zu 32 Bytes privatem Schlüssel, wie in den Testvektoren. */
export function x25519FromPrivate(raw: Uint8Array): X25519KeyPair {
  if (raw.length !== DHLEN) throw new Error('Ein privater X25519-Schlüssel hat 32 Bytes.');
  const privateKey = crypto.createPrivateKey({ key: Buffer.concat([X25519_PKCS8, raw]), format: 'der', type: 'pkcs8' });
  return { privateKey, publicKey: rawPublic(crypto.createPublicKey(privateKey)) };
}

/** Der private Schlüssel als Text (PKCS #8, base64), wie ihn der Port Geheimnisse verschlüsselt. */
export function exportX25519Private(pair: X25519KeyPair): string {
  return pair.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
}

/**
 * Das Paar aus dem gespeicherten privaten Schlüssel; `null`, wenn er sich nicht lesen lässt oder nicht zum gespeicherten
 * öffentlichen (base64url) passt.
 */
export function importX25519(privateText: string, publicText: string): X25519KeyPair | null {
  try {
    const privateKey = crypto.createPrivateKey({ key: Buffer.from(privateText, 'base64'), format: 'der', type: 'pkcs8' });
    if (privateKey.asymmetricKeyType !== 'x25519') return null;
    const publicKey = rawPublic(crypto.createPublicKey(privateKey));
    return Buffer.from(publicKey).toString('base64url') === publicText ? { privateKey, publicKey } : null;
  } catch {
    return null;
  }
}

function rawPublic(key: crypto.KeyObject): Uint8Array {
  const spki = key.export({ format: 'der', type: 'spki' });
  return new Uint8Array(spki.subarray(X25519_SPKI.length));
}

/** DH(key_pair, public_key) aus Abschnitt 4.1. */
function dh(pair: X25519KeyPair, publicKey: Uint8Array): Buffer {
  if (publicKey.length !== DHLEN) throw new Error('Ein öffentlicher X25519-Schlüssel hat 32 Bytes.');
  const key = crypto.createPublicKey({ key: Buffer.concat([X25519_SPKI, publicKey]), format: 'der', type: 'spki' });
  return crypto.diffieHellman({ privateKey: pair.privateKey, publicKey: key });
}

function hash(...parts: Uint8Array[]): Buffer {
  const h = crypto.createHash('sha256');
  for (const part of parts) h.update(part);
  return h.digest();
}

function hmac(key: Uint8Array, ...parts: Uint8Array[]): Buffer {
  const h = crypto.createHmac('sha256', key);
  for (const part of parts) h.update(part);
  return h.digest();
}

/** HKDF aus Abschnitt 4.3 mit zwei Ausgaben; dasselbe wie HKDF nach RFC 5869 mit Salz `ck` und leerer info. */
export function hkdf2(chainingKey: Uint8Array, inputKeyMaterial: Uint8Array): [Buffer, Buffer] {
  const temp = hmac(chainingKey, inputKeyMaterial);
  const out1 = hmac(temp, Buffer.from([0x01]));
  const out2 = hmac(temp, out1, Buffer.from([0x02]));
  return [out1, out2];
}

/** Die 96-Bit-Nonce für AESGCM: 32 Bit null, dann n als 64 Bit big-endian (Abschnitt 12.4). */
function nonceBytes(n: bigint): Buffer {
  const out = Buffer.alloc(12);
  out.writeBigUInt64BE(n, 4);
  return out;
}

/** CipherState (Abschnitt 5.1): Schlüssel und zählende Nonce. */
export class CipherState {
  private k: Buffer | null = null;
  private n = 0n;

  initializeKey(key: Buffer | null): void {
    this.k = key;
    this.n = 0n;
  }

  hasKey(): boolean {
    return this.k !== null;
  }

  encryptWithAd(ad: Uint8Array, plaintext: Uint8Array): Buffer {
    if (this.k === null) return Buffer.from(plaintext);
    if (this.n >= MAX_NONCE) throw new Error('Die Nonces dieser Sitzung sind aufgebraucht.');
    const cipher = crypto.createCipheriv('aes-256-gcm', this.k, nonceBytes(this.n));
    cipher.setAAD(ad);
    const out = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
    this.n += 1n;
    return out;
  }

  /** Wirft, wenn sich der Text nicht prüfen lässt; dann bleibt die Nonce, wie sie war (Abschnitt 5.1). */
  decryptWithAd(ad: Uint8Array, ciphertext: Uint8Array): Buffer {
    if (this.k === null) return Buffer.from(ciphertext);
    if (this.n >= MAX_NONCE) throw new Error('Die Nonces dieser Sitzung sind aufgebraucht.');
    if (ciphertext.length < TAGLEN) throw new Error('Die Nachricht ist zu kurz.');
    const decipher = crypto.createDecipheriv('aes-256-gcm', this.k, nonceBytes(this.n));
    decipher.setAAD(ad);
    decipher.setAuthTag(ciphertext.subarray(ciphertext.length - TAGLEN));
    const out = Buffer.concat([decipher.update(ciphertext.subarray(0, ciphertext.length - TAGLEN)), decipher.final()]);
    this.n += 1n;
    return out;
  }

  /** Transport-Nachricht verschlüsseln; nach dem Handshake ist `ad` leer (Abschnitt 5.2). */
  encrypt(plaintext: Uint8Array): Buffer {
    if (plaintext.length > NOISE_MAX_PLAINTEXT) throw new Error('Die Nachricht ist zu gross.');
    return this.encryptWithAd(new Uint8Array(0), plaintext);
  }

  decrypt(ciphertext: Uint8Array): Buffer {
    if (ciphertext.length > NOISE_MAX_MESSAGE) throw new Error('Die Nachricht ist zu gross.');
    return this.decryptWithAd(new Uint8Array(0), ciphertext);
  }
}

/** SymmetricState (Abschnitt 5.2). */
class SymmetricState {
  readonly cs = new CipherState();
  ck: Buffer;
  h: Buffer;

  constructor(protocolName: string) {
    const name = Buffer.from(protocolName, 'ascii');
    this.h = name.length <= HASHLEN ? Buffer.concat([name, Buffer.alloc(HASHLEN - name.length)]) : hash(name);
    this.ck = Buffer.from(this.h);
  }

  mixKey(inputKeyMaterial: Uint8Array): void {
    const [ck, tempK] = hkdf2(this.ck, inputKeyMaterial);
    this.ck = ck;
    // HASHLEN ist 32, so lang wie der Schlüssel: nichts abzuschneiden.
    this.cs.initializeKey(tempK);
  }

  mixHash(data: Uint8Array): void {
    this.h = hash(this.h, data);
  }

  encryptAndHash(plaintext: Uint8Array): Buffer {
    const ciphertext = this.cs.encryptWithAd(this.h, plaintext);
    this.mixHash(ciphertext);
    return ciphertext;
  }

  decryptAndHash(ciphertext: Uint8Array): Buffer {
    const plaintext = this.cs.decryptWithAd(this.h, ciphertext);
    this.mixHash(ciphertext);
    return plaintext;
  }

  split(): [CipherState, CipherState] {
    const [k1, k2] = hkdf2(this.ck, new Uint8Array(0));
    const c1 = new CipherState();
    const c2 = new CipherState();
    c1.initializeKey(k1);
    c2.initializeKey(k2);
    return [c1, c2];
  }
}

/** Die beiden Nachrichten des Musters KK nach den Vor-Nachrichten `-> s` und `<- s` (Abschnitt 7.4). */
const KK_MESSAGES: readonly (readonly ('e' | 'es' | 'ss' | 'ee' | 'se')[])[] = [
  ['e', 'es', 'ss'],
  ['e', 'ee', 'se'],
];

export interface HandshakeOptions {
  /** Initiator (der Gast bzw. beim Koppeln der zweite Rechner) oder Responder. */
  initiator: boolean;
  /** Geht vor allem anderen in den Hash ein; beide Seiten müssen denselben haben (Abschnitt 6). */
  prologue: Uint8Array;
  /** Eigenes dauerhaftes Paar. */
  s: X25519KeyPair;
  /** Dauerhafter öffentlicher Schlüssel der Gegenseite. */
  rs: Uint8Array;
  /** Nur für die Testvektoren: ein fester kurzlebiger Schlüssel. */
  e?: X25519KeyPair;
}

/**
 * HandshakeState für KK (Abschnitt 5.3). Nach der zweiten Nachricht stehen `send` und `receive` für den Transport
 * bereit. Nach einem Fehler ist der Handshake unbrauchbar; wer ihn benutzt, verwirft ihn dann.
 */
export class HandshakeKK {
  private readonly ss = new SymmetricState(NOISE_PROTOCOL_NAME);
  private readonly initiator: boolean;
  private readonly s: X25519KeyPair;
  private readonly rs: Buffer;
  private e: X25519KeyPair | null;
  private re: Buffer | null = null;
  private index = 0;
  send: CipherState | null = null;
  receive: CipherState | null = null;
  handshakeHash: Buffer | null = null;

  constructor(options: HandshakeOptions) {
    this.initiator = options.initiator;
    this.s = options.s;
    this.rs = Buffer.from(options.rs);
    this.e = options.e ?? null;
    this.ss.mixHash(options.prologue);
    // Vor-Nachrichten: zuerst die des Initiators, dann die des Responders.
    this.ss.mixHash(this.initiator ? this.s.publicKey : this.rs);
    this.ss.mixHash(this.initiator ? this.rs : this.s.publicKey);
  }

  get finished(): boolean {
    return this.index >= KK_MESSAGES.length;
  }

  private myTurn(): boolean {
    return (this.index % 2 === 0) === this.initiator;
  }

  private dhToken(token: 'es' | 'ss' | 'ee' | 'se'): void {
    const e = this.e;
    const re = this.re;
    switch (token) {
      case 'ee':
        if (!e || !re) throw new Error('Kurzlebige Schlüssel fehlen.');
        return this.ss.mixKey(dh(e, re));
      case 'es':
        if (this.initiator) {
          if (!e) throw new Error('Kurzlebiger Schlüssel fehlt.');
          return this.ss.mixKey(dh(e, this.rs));
        }
        if (!re) throw new Error('Kurzlebiger Schlüssel der Gegenseite fehlt.');
        return this.ss.mixKey(dh(this.s, re));
      case 'se':
        if (this.initiator) {
          if (!re) throw new Error('Kurzlebiger Schlüssel der Gegenseite fehlt.');
          return this.ss.mixKey(dh(this.s, re));
        }
        if (!e) throw new Error('Kurzlebiger Schlüssel fehlt.');
        return this.ss.mixKey(dh(e, this.rs));
      case 'ss':
        return this.ss.mixKey(dh(this.s, this.rs));
    }
  }

  /** WriteMessage: die nächste Handshake-Nachricht mit dieser Nutzlast. */
  writeMessage(payload: Uint8Array = new Uint8Array(0)): Buffer {
    if (this.finished || !this.myTurn()) throw new Error('Nicht an der Reihe.');
    const tokens = KK_MESSAGES[this.index];
    // Grösse vorher prüfen: Danach hätten sich Hash und Schlüssel schon geändert. Jedes „e“ bringt DHLEN Bytes, die
    // Nutzlast ihr Tag (in KK gibt es nach dem ersten Token immer einen Schlüssel).
    const eCount = tokens.filter((t) => t === 'e').length;
    if (eCount * DHLEN + payload.length + TAGLEN > NOISE_MAX_MESSAGE) throw new Error('Die Nachricht ist zu gross.');
    const parts: Buffer[] = [];
    for (const token of tokens) {
      if (token === 'e') {
        this.e ??= generateX25519();
        parts.push(Buffer.from(this.e.publicKey));
        this.ss.mixHash(this.e.publicKey);
      } else {
        this.dhToken(token);
      }
    }
    parts.push(this.ss.encryptAndHash(payload));
    this.index++;
    this.finishIfDone();
    return Buffer.concat(parts);
  }

  /** ReadMessage: liest die nächste Handshake-Nachricht und liefert ihre Nutzlast; wirft, wenn sie nicht passt. */
  readMessage(message: Uint8Array): Buffer {
    if (this.finished || this.myTurn()) throw new Error('Nicht an der Reihe.');
    if (message.length > NOISE_MAX_MESSAGE) throw new Error('Die Nachricht ist zu gross.');
    let offset = 0;
    for (const token of KK_MESSAGES[this.index]) {
      if (token === 'e') {
        if (message.length < offset + DHLEN) throw new Error('Die Nachricht ist zu kurz.');
        this.re = Buffer.from(message.subarray(offset, offset + DHLEN));
        offset += DHLEN;
        this.ss.mixHash(this.re);
      } else {
        this.dhToken(token);
      }
    }
    const payload = this.ss.decryptAndHash(message.subarray(offset));
    this.index++;
    this.finishIfDone();
    return payload;
  }

  private finishIfDone(): void {
    if (!this.finished) return;
    const [c1, c2] = this.ss.split();
    this.send = this.initiator ? c1 : c2;
    this.receive = this.initiator ? c2 : c1;
    this.handshakeHash = Buffer.from(this.ss.h);
  }
}
