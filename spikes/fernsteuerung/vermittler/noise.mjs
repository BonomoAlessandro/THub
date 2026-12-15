// Spike zu Ticket 59: Noise_KK_25519_AESGCM_SHA256 nur mit node:crypto, nach der Noise-Spezifikation (Revision 34,
// https://noiseprotocol.org/noise.html), Abschnitte 4 (Bausteine), 5 (CipherState, SymmetricState, HandshakeState),
// 7.4 (KK) und 12 (Namen). Wegwerf-Code: Er zeigt, dass es geht und wie gross es ist, nicht die Form für src/.
//
// KK:
//   -> s
//   <- s
//   ...
//   -> e, es, ss
//   <- e, ee, se
//
// HKDF ist hier ausdrücklich mit HMAC-SHA256 geschrieben wie in Abschnitt 4.3; es ist dasselbe wie HKDF nach RFC 5869
// mit Salz = ck und leerer info (geprüft in noise-pruefen.mjs gegen crypto.hkdfSync).

import crypto from 'node:crypto';

export const PROTOCOL_NAME = 'Noise_KK_25519_AESGCM_SHA256';
const DHLEN = 32;
const HASHLEN = 32;
const TAGLEN = 16;
export const MAX_MESSAGE = 65535;
export const MAX_PLAINTEXT = MAX_MESSAGE - TAGLEN;
const MAX_NONCE = 2n ** 64n - 1n; // reserviert (Abschnitt 5.1)

// X25519-Schlüssel roh hinein und hinaus über die festen DER-Vorspänne (RFC 8410).
const X25519_PKCS8 = Buffer.from('302e020100300506032b656e04220420', 'hex');
const X25519_SPKI = Buffer.from('302a300506032b656e032100', 'hex');

/** Schlüsselpaar aus 32 Bytes privatem Schlüssel (so stehen sie in den Testvektoren). */
export function keyPairFromPrivate(priv) {
  if (priv.length !== DHLEN) throw new Error('privater Schlüssel braucht 32 Bytes');
  const privateKey = crypto.createPrivateKey({ key: Buffer.concat([X25519_PKCS8, priv]), format: 'der', type: 'pkcs8' });
  const spki = crypto.createPublicKey(privateKey).export({ format: 'der', type: 'spki' });
  return { privateKey, publicKey: Buffer.from(spki.subarray(X25519_SPKI.length)) };
}

export function generateKeyPair() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('x25519');
  const spki = publicKey.export({ format: 'der', type: 'spki' });
  return { privateKey, publicKey: Buffer.from(spki.subarray(X25519_SPKI.length)) };
}

function dh(keyPair, publicKeyRaw) {
  if (publicKeyRaw.length !== DHLEN) throw new Error('öffentlicher Schlüssel braucht 32 Bytes');
  const publicKey = crypto.createPublicKey({ key: Buffer.concat([X25519_SPKI, publicKeyRaw]), format: 'der', type: 'spki' });
  return crypto.diffieHellman({ privateKey: keyPair.privateKey, publicKey });
}

const sha256 = (...parts) => {
  const h = crypto.createHash('sha256');
  for (const p of parts) h.update(p);
  return h.digest();
};

const hmac = (key, ...parts) => {
  const h = crypto.createHmac('sha256', key);
  for (const p of parts) h.update(p);
  return h.digest();
};

/** HKDF aus Abschnitt 4.3 (num_outputs 2 oder 3). */
export function hkdf(chainingKey, ikm, numOutputs) {
  const temp = hmac(chainingKey, ikm);
  const out1 = hmac(temp, Buffer.from([0x01]));
  const out2 = hmac(temp, out1, Buffer.from([0x02]));
  if (numOutputs === 2) return [out1, out2];
  return [out1, out2, hmac(temp, out2, Buffer.from([0x03]))];
}

/** 96-Bit-Nonce für AESGCM: 32 Bit null, dann n als 64 Bit big-endian (Abschnitt 12.4). */
function nonceBytes(n) {
  const b = Buffer.alloc(12);
  b.writeBigUInt64BE(n, 4);
  return b;
}

export class CipherState {
  #k = null;
  #n = 0n;

  initializeKey(key) {
    this.#k = key;
    this.#n = 0n;
  }

  hasKey() {
    return this.#k !== null;
  }

  get nonce() {
    return this.#n;
  }

  encryptWithAd(ad, plaintext) {
    if (plaintext.length > MAX_PLAINTEXT) throw new Error('Nachricht zu gross');
    if (this.#k === null) return Buffer.from(plaintext);
    if (this.#n >= MAX_NONCE) throw new Error('Nonce erschöpft');
    const c = crypto.createCipheriv('aes-256-gcm', this.#k, nonceBytes(this.#n));
    c.setAAD(ad);
    const out = Buffer.concat([c.update(plaintext), c.final(), c.getAuthTag()]);
    this.#n += 1n;
    return out;
  }

  /** Wirft bei falschem Tag; dann bleibt n unverändert (Abschnitt 5.1). */
  decryptWithAd(ad, ciphertext) {
    if (this.#k === null) return Buffer.from(ciphertext);
    if (this.#n >= MAX_NONCE) throw new Error('Nonce erschöpft');
    if (ciphertext.length < TAGLEN) throw new Error('Nachricht zu kurz');
    const d = crypto.createDecipheriv('aes-256-gcm', this.#k, nonceBytes(this.#n));
    d.setAAD(ad);
    d.setAuthTag(ciphertext.subarray(ciphertext.length - TAGLEN));
    const out = Buffer.concat([d.update(ciphertext.subarray(0, ciphertext.length - TAGLEN)), d.final()]);
    this.#n += 1n;
    return out;
  }
}

class SymmetricState {
  cs = new CipherState();
  ck;
  h;

  constructor(protocolName) {
    const name = Buffer.from(protocolName, 'ascii');
    this.h = name.length <= HASHLEN ? Buffer.concat([name, Buffer.alloc(HASHLEN - name.length)]) : sha256(name);
    this.ck = Buffer.from(this.h);
  }

  mixKey(ikm) {
    const [ck, tempK] = hkdf(this.ck, ikm, 2);
    this.ck = ck;
    this.cs.initializeKey(tempK); // HASHLEN 32 = Schlüssellänge, nichts abzuschneiden
  }

  mixHash(data) {
    this.h = sha256(this.h, data);
  }

  encryptAndHash(plaintext) {
    const ct = this.cs.encryptWithAd(this.h, plaintext);
    this.mixHash(ct);
    return ct;
  }

  decryptAndHash(ciphertext) {
    const pt = this.cs.decryptWithAd(this.h, ciphertext);
    this.mixHash(ciphertext);
    return pt;
  }

  split() {
    const [k1, k2] = hkdf(this.ck, Buffer.alloc(0), 2);
    const c1 = new CipherState();
    const c2 = new CipherState();
    c1.initializeKey(k1);
    c2.initializeKey(k2);
    return [c1, c2];
  }
}

const KK = {
  preInitiator: ['s'],
  preResponder: ['s'],
  messages: [
    ['e', 'es', 'ss'],
    ['e', 'ee', 'se'],
  ],
};

/**
 * HandshakeState für KK. `s` eigenes statisches Paar, `rs` öffentlicher statischer Schlüssel der Gegenseite, `e` nur
 * für Testvektoren (fester ephemerer Schlüssel). Nach der letzten Nachricht stehen `send`, `receive` und
 * `handshakeHash` bereit.
 */
export class HandshakeKK {
  #ss;
  #initiator;
  #s;
  #e;
  #rs;
  #re = null;
  #index = 0;
  send = null;
  receive = null;
  handshakeHash = null;

  constructor({ initiator, prologue = Buffer.alloc(0), s, rs, e = null }) {
    this.#initiator = initiator;
    this.#s = s;
    this.#rs = Buffer.from(rs);
    this.#e = e;
    this.#ss = new SymmetricState(PROTOCOL_NAME);
    this.#ss.mixHash(prologue);
    // Vor-Nachrichten: zuerst die des Initiators, dann die des Responders (Abschnitt 5.3).
    const initiatorStatic = initiator ? s.publicKey : this.#rs;
    const responderStatic = initiator ? this.#rs : s.publicKey;
    for (const t of KK.preInitiator) if (t === 's') this.#ss.mixHash(initiatorStatic);
    for (const t of KK.preResponder) if (t === 's') this.#ss.mixHash(responderStatic);
  }

  get finished() {
    return this.#index >= KK.messages.length;
  }

  #myTurn() {
    return (this.#index % 2 === 0) === this.#initiator;
  }

  #dhToken(t) {
    const ss = this.#ss;
    switch (t) {
      case 'ee':
        return ss.mixKey(dh(this.#e, this.#re));
      case 'es':
        return ss.mixKey(this.#initiator ? dh(this.#e, this.#rs) : dh(this.#s, this.#re));
      case 'se':
        return ss.mixKey(this.#initiator ? dh(this.#s, this.#re) : dh(this.#e, this.#rs));
      case 'ss':
        return ss.mixKey(dh(this.#s, this.#rs));
      default:
        throw new Error(`unbekanntes Token ${t}`);
    }
  }

  writeMessage(payload = Buffer.alloc(0)) {
    if (this.finished || !this.#myTurn()) throw new Error('nicht an der Reihe');
    // Grösse vorher prüfen: Danach ändern sich Hash, Schlüssel und Stand des Handshakes, und ein Fehler liesse ihn halb
    // fortgeschritten zurück. Jedes „e“ bringt DHLEN Bytes, die Nutzlast ihr Tag, sobald ein Schlüssel da ist (in KK
    // nach dem ersten Token).
    const eCount = KK.messages[this.#index].filter((t) => t === 'e').length;
    if (eCount * DHLEN + payload.length + TAGLEN > MAX_MESSAGE) throw new Error('Nachricht zu gross');
    const parts = [];
    for (const t of KK.messages[this.#index]) {
      if (t === 'e') {
        this.#e ??= generateKeyPair();
        parts.push(this.#e.publicKey);
        this.#ss.mixHash(this.#e.publicKey);
      } else {
        this.#dhToken(t);
      }
    }
    parts.push(this.#ss.encryptAndHash(payload));
    this.#index++;
    this.#finishIfDone();
    const msg = Buffer.concat(parts);
    if (msg.length > MAX_MESSAGE) throw new Error('Nachricht zu gross');
    return msg;
  }

  readMessage(message) {
    if (this.finished || this.#myTurn()) throw new Error('nicht an der Reihe');
    if (message.length > MAX_MESSAGE) throw new Error('Nachricht zu gross');
    let off = 0;
    for (const t of KK.messages[this.#index]) {
      if (t === 'e') {
        if (message.length < off + DHLEN) throw new Error('Nachricht zu kurz');
        this.#re = Buffer.from(message.subarray(off, off + DHLEN));
        off += DHLEN;
        this.#ss.mixHash(this.#re);
      } else {
        this.#dhToken(t);
      }
    }
    const payload = this.#ss.decryptAndHash(message.subarray(off));
    this.#index++;
    this.#finishIfDone();
    return payload;
  }

  #finishIfDone() {
    if (!this.finished) return;
    const [c1, c2] = this.#ss.split();
    this.send = this.#initiator ? c1 : c2;
    this.receive = this.#initiator ? c2 : c1;
    this.handshakeHash = Buffer.from(this.#ss.h);
  }
}

/** Transport: leeres ad (Abschnitt 5.2: EncryptWithAd mit zero-length ad). */
export const encrypt = (cs, plaintext) => cs.encryptWithAd(Buffer.alloc(0), plaintext);
export const decrypt = (cs, ciphertext) => cs.decryptWithAd(Buffer.alloc(0), ciphertext);
