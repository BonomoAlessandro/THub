import * as crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  exportX25519Private,
  generateX25519,
  HandshakeKK,
  hkdf2,
  importX25519,
  NOISE_MAX_PLAINTEXT,
  NOISE_PROTOCOL_NAME,
  x25519FromPrivate,
} from '../../src/main/remote/noise';

// Verschlüsselung der Sitzungen (Ticket 64): `Noise_KK_25519_AESGCM_SHA256` gegen die drei veröffentlichten Testvektoren
// (cacophony, snow, noise-c; unverändert übernommen aus Ticket 59, Quellen und Lizenzen in der Datei), dazu veränderte,
// wiederholte, vertauschte und ausgelassene Nachrichten, ein falscher Schlüssel und ein anderer Prologue.

interface Vector {
  init_prologue: string;
  init_static: string;
  init_ephemeral: string;
  init_remote_static: string;
  resp_prologue: string;
  resp_static: string;
  resp_ephemeral: string;
  resp_remote_static: string;
  handshake_hash?: string;
  messages: { payload: string; ciphertext: string }[];
}

const hex = (s: string) => Buffer.from(s, 'hex');
const vectors = JSON.parse(readFileSync(new URL('./fixtures/noise-kk-vektoren.json', import.meta.url), 'utf8')) as {
  protocol_name: string;
  quellen: { name: string; vektoren: Vector[] }[];
};

function pair(options: { prologueI?: string; prologueR?: string; wrongKey?: boolean } = {}) {
  const i = generateX25519();
  const r = generateX25519();
  const other = generateX25519();
  const init = new HandshakeKK({ initiator: true, prologue: Buffer.from(options.prologueI ?? 'p'), s: i, rs: r.publicKey });
  const resp = new HandshakeKK({
    initiator: false,
    prologue: Buffer.from(options.prologueR ?? 'p'),
    s: r,
    rs: (options.wrongKey ? other : i).publicKey,
  });
  return { init, resp };
}

function handshake() {
  const { init, resp } = pair();
  resp.readMessage(init.writeMessage(Buffer.from('eins')));
  init.readMessage(resp.writeMessage(Buffer.from('zwei')));
  return { init, resp };
}

describe('Noise KK gegen die veröffentlichten Testvektoren', () => {
  it('nennt dasselbe Protokoll wie die Vektoren', () => {
    expect(vectors.protocol_name).toBe(NOISE_PROTOCOL_NAME);
    expect(vectors.quellen.map((q) => q.name)).toEqual(['cacophony', 'snow', 'noise-c']);
  });

  for (const source of vectors.quellen) {
    for (const [index, v] of source.vektoren.entries()) {
      it(`${source.name}, Vektor ${index + 1}: jedes Chiffrat, jeder Klartext und der Handshake-Hash stimmen`, () => {
        const iS = x25519FromPrivate(hex(v.init_static));
        const rS = x25519FromPrivate(hex(v.resp_static));
        expect(Buffer.from(rS.publicKey).toString('hex')).toBe(v.init_remote_static);
        expect(Buffer.from(iS.publicKey).toString('hex')).toBe(v.resp_remote_static);
        const init = new HandshakeKK({
          initiator: true,
          prologue: hex(v.init_prologue),
          s: iS,
          rs: hex(v.init_remote_static),
          e: x25519FromPrivate(hex(v.init_ephemeral)),
        });
        const resp = new HandshakeKK({
          initiator: false,
          prologue: hex(v.resp_prologue),
          s: rS,
          rs: hex(v.resp_remote_static),
          e: x25519FromPrivate(hex(v.resp_ephemeral)),
        });
        v.messages.forEach((m, i) => {
          const [sender, receiver] = i % 2 === 0 ? [init, resp] : [resp, init];
          let ciphertext: Buffer;
          let plaintext: Buffer;
          if (!sender.finished) {
            ciphertext = sender.writeMessage(hex(m.payload));
            plaintext = receiver.readMessage(ciphertext);
          } else {
            ciphertext = sender.send!.encrypt(hex(m.payload));
            plaintext = receiver.receive!.decrypt(ciphertext);
          }
          expect([i, ciphertext.toString('hex')]).toEqual([i, m.ciphertext]);
          expect([i, plaintext.toString('hex')]).toEqual([i, m.payload]);
        });
        if (v.handshake_hash) {
          expect(init.handshakeHash?.toString('hex')).toBe(v.handshake_hash);
          expect(resp.handshakeHash?.toString('hex')).toBe(v.handshake_hash);
        }
      });
    }
  }

  it('die HKDF von Noise ist die nach RFC 5869 mit dem Salz ck und leerer info', () => {
    const ck = crypto.randomBytes(32);
    const ikm = crypto.randomBytes(32);
    expect(Buffer.concat(hkdf2(ck, ikm)).equals(Buffer.from(crypto.hkdfSync('sha256', ikm, ck, Buffer.alloc(0), 64)))).toBe(true);
  });
});

describe('Noise KK: was nicht passt', () => {
  it('ein falscher Schlüssel kommt nie zustande', () => {
    const { init, resp } = pair({ wrongKey: true });
    expect(() => resp.readMessage(init.writeMessage(Buffer.from('hallo')))).toThrow();
  });

  it('ein anderer Prologue (andere Sitzung oder Richtung) kommt nie zustande', () => {
    const { init, resp } = pair({ prologueI: 'sitzung-1|gast=A', prologueR: 'sitzung-1|gast=B' });
    expect(() => resp.readMessage(init.writeMessage(Buffer.from('hallo')))).toThrow();
  });

  it('eine veränderte Antwort lehnt der Initiator ab', () => {
    const { init, resp } = pair();
    resp.readMessage(init.writeMessage());
    const reply = resp.writeMessage(Buffer.from('antwort'));
    reply[reply.length - 1] ^= 1;
    expect(() => init.readMessage(reply)).toThrow();
  });

  it('verändert, vertauscht, wiederholt und ausgelassen: abgelehnt; die Nonce bleibt dabei stehen', () => {
    const { init, resp } = handshake();
    const a = init.send!.encrypt(Buffer.from('a'));
    const b = init.send!.encrypt(Buffer.from('b'));
    const c = init.send!.encrypt(Buffer.from('c'));
    const changed = Buffer.from(a);
    changed[0] ^= 1;
    expect(() => resp.receive!.decrypt(changed)).toThrow();
    expect(() => resp.receive!.decrypt(b)).toThrow();
    expect(resp.receive!.decrypt(a).toString()).toBe('a');
    expect(() => resp.receive!.decrypt(a)).toThrow();
    expect(() => resp.receive!.decrypt(c)).toThrow();
    expect(resp.receive!.decrypt(b).toString()).toBe('b');
    expect(resp.receive!.decrypt(c).toString()).toBe('c');
  });

  it('die erste Nachricht lässt sich wiederholen (Spezifikation 7.7); die Antwort darauf nützt ohne Schlüssel nichts', () => {
    const i = generateX25519();
    const r = generateX25519();
    const init = new HandshakeKK({ initiator: true, prologue: Buffer.alloc(0), s: i, rs: r.publicKey });
    const first = init.writeMessage(Buffer.from('erste'));
    const r1 = new HandshakeKK({ initiator: false, prologue: Buffer.alloc(0), s: r, rs: i.publicKey });
    const r2 = new HandshakeKK({ initiator: false, prologue: Buffer.alloc(0), s: r, rs: i.publicKey });
    r1.readMessage(first);
    expect(r2.readMessage(first).toString()).toBe('erste');
    // Der echte Initiator nimmt nur eine Antwort an; die zweite passt nicht mehr zu seinem Stand.
    init.readMessage(r1.writeMessage());
    expect(() => init.readMessage(r2.writeMessage())).toThrow();
  });

  it('nimmt höchstens 65’519 Bytes Klartext je Nachricht', () => {
    const { init } = handshake();
    expect(init.send!.encrypt(Buffer.alloc(NOISE_MAX_PLAINTEXT)).length).toBe(65535);
    expect(() => init.send!.encrypt(Buffer.alloc(NOISE_MAX_PLAINTEXT + 1))).toThrow();
  });
});

describe('X25519-Schlüssel der Sitzungen', () => {
  it('lassen sich als Text speichern und wieder lesen; ein fremder öffentlicher Schlüssel passt nicht', () => {
    const pairA = generateX25519();
    const other = generateX25519();
    const text = exportX25519Private(pairA);
    const publicText = Buffer.from(pairA.publicKey).toString('base64url');
    const back = importX25519(text, publicText);
    expect(back && Buffer.from(back.publicKey).equals(Buffer.from(pairA.publicKey))).toBe(true);
    expect(importX25519(text, Buffer.from(other.publicKey).toString('base64url'))).toBeNull();
    expect(importX25519('kaputt', publicText)).toBeNull();
    // Ein Ed25519-Schlüssel ist kein X25519-Schlüssel.
    const ed = crypto.generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
    expect(importX25519(ed, publicText)).toBeNull();
  });
});
