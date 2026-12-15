import * as crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { generateX25519 } from '../../src/main/remote/noise';
import {
  decodeJson,
  encodeJson,
  parsePacket,
  Session,
  sharedNotice,
  unknownNotice,
  type ParsedPacket,
} from '../../src/main/remote/session';
import { MAX_PAYLOAD_BYTES } from '../../src/relay/protocol';

// Eine Sitzung (Ticket 64): Aufbau mit Noise KK, das Format der Pakete, viele Nachrichten und grosse Inhalte in einem
// Paket, und was nicht passt. Wann eine Sitzung gilt und was sie ersetzt, prüfen die Tests mit zwei Rechnern.

const GUEST = crypto.randomBytes(32).toString('hex');
const HOST = crypto.randomBytes(32).toString('hex');

function keys() {
  const guest = generateX25519();
  const host = generateX25519();
  return {
    guestKeys: { local: guest, remote: host.publicKey, guestId: GUEST, hostId: HOST },
    hostKeys: { local: host, remote: guest.publicKey, guestId: GUEST, hostId: HOST },
  };
}

function parse(bytes: Uint8Array): ParsedPacket {
  const packet = parsePacket(bytes);
  if (!packet) throw new Error('Kein Paket');
  return packet;
}

/** Gast und Gastgeber mit fertigem Handshake. */
function open() {
  const k = keys();
  const { session: guest, packet: init } = Session.initiate(k.guestKeys, encodeJson({ type: 'hello', name: 'Notebook' }));
  const { session: host, hello } = Session.respond(k.hostKeys, parse(init));
  expect(decodeJson(hello)).toEqual({ type: 'hello', name: 'Notebook' });
  const reply = host.reply(encodeJson({ type: 'hello', name: 'Zuhause' }));
  expect(decodeJson(guest.complete(parse(reply)))).toEqual({ type: 'hello', name: 'Zuhause' });
  return { guest, host, k, init };
}

describe('Sitzung: Aufbau und Pakete', () => {
  it('trägt aussen Art, Sitzungskennung und Absender; innen alles verschlüsselt', () => {
    const k = keys();
    const { session, packet } = Session.initiate(k.guestKeys, encodeJson({ type: 'hello', name: 'Notebook-Geheimname' }));
    const parsed = parse(packet);
    expect(parsed).toMatchObject({ kind: 'init', sender: 'guest' });
    expect(parsed.kind === 'init' && Buffer.from(parsed.sessionId).equals(Buffer.from(session.id))).toBe(true);
    expect(Buffer.from(packet).toString('latin1')).not.toContain('Notebook-Geheimname');
  });

  it('viele Nachrichten in einem Paket, in ihrer Reihenfolge, in beiden Richtungen', () => {
    const { guest, host } = open();
    const messages = ['eins', 'zwei', 'drei'].map((t) => encodeJson({ t }));
    const got = host.openPacket(parse(guest.seal(messages)));
    expect(got.map((m) => decodeJson(m))).toEqual([{ t: 'eins' }, { t: 'zwei' }, { t: 'drei' }]);
    const back = guest.openPacket(parse(host.seal([encodeJson({ t: 'zurück' })])));
    expect(back.map((m) => decodeJson(m))).toEqual([{ t: 'zurück' }]);
  });

  it('ein Inhalt von 1 MB geht in einem Paket, zerlegt in Noise-Nachrichten zu höchstens 65’535 Bytes', () => {
    const { guest, host } = open();
    const big = crypto.randomBytes(1024 * 1024);
    const packet = guest.seal([big, encodeJson({ t: 'danach' })]);
    expect(packet.length).toBeLessThanOrEqual(MAX_PAYLOAD_BYTES);
    const parsed = parse(packet);
    expect(parsed.kind === 'data' && parsed.messages.every((m) => m.length <= 65535)).toBe(true);
    expect(parsed.kind === 'data' && parsed.messages.length).toBeGreaterThan(16);
    const [first, second] = host.openPacket(parsed);
    expect(Buffer.from(first).equals(big)).toBe(true);
    expect(decodeJson(second)).toEqual({ t: 'danach' });
  });

  it('wird ein Paket grösser als 4 MiB, verschlüsselt es nichts und wirft', () => {
    const { guest, host } = open();
    expect(() => guest.seal([new Uint8Array(MAX_PAYLOAD_BYTES)])).toThrow();
    // Die Nonces sind unberührt: Das nächste Paket lässt sich lesen.
    expect(host.openPacket(parse(guest.seal([encodeJson({ t: 'ok' })]))).map(decodeJson)).toEqual([{ t: 'ok' }]);
  });

  it('Hinweise ohne Verschlüsselung: „unbekannt“ mit der Sitzungskennung, „freigegeben“', () => {
    const id = crypto.randomBytes(16);
    expect(parsePacket(unknownNotice(id))).toEqual({ kind: 'unknown', sessionId: new Uint8Array(id) });
    expect(parsePacket(sharedNotice())).toEqual({ kind: 'shared' });
    expect(parsePacket(new Uint8Array([0x77, 1, 2]))).toBeNull();
    expect(parsePacket(new Uint8Array(0))).toBeNull();
  });
});

describe('Sitzung: was nicht passt, beendet sie', () => {
  for (const [name, mangle] of [
    ['verändert', (packets: Uint8Array[]) => [Uint8Array.from(packets[0], (b, i) => (i === packets[0].length - 1 ? b ^ 1 : b))]],
    ['wiederholt', (packets: Uint8Array[]) => [packets[0], packets[0]]],
    ['vertauscht', (packets: Uint8Array[]) => [packets[1], packets[0]]],
    ['ausgelassen', (packets: Uint8Array[]) => [packets[1]]],
  ] as const) {
    it(`${name}: wirft, und die Sitzung ist danach unbrauchbar`, () => {
      const { guest, host } = open();
      const packets = [guest.seal([encodeJson({ n: 1 })]), guest.seal([encodeJson({ n: 2 })])];
      const delivered = mangle(packets);
      expect(() => delivered.forEach((p) => host.openPacket(parse(p)))).toThrow();
      expect(host.open).toBe(false);
      expect(() => host.openPacket(parse(guest.seal([encodeJson({ n: 3 })])))).toThrow();
    });
  }

  it('ein Paket der Gegenrichtung oder einer anderen Sitzung lässt sich nie entschlüsseln', () => {
    const one = open();
    const two = open();
    // Eigenes Paket zurückgespielt (Absender „Gast“ an den Gast): falsche Richtung.
    expect(() => one.guest.openPacket(parse(one.guest.seal([encodeJson({ n: 1 })])))).toThrow();
    // Paket einer anderen Sitzung zwischen denselben Kennungen.
    expect(() => one.host.openPacket(parse(two.guest.seal([encodeJson({ n: 1 })])))).toThrow();
  });

  it('ein falscher Schlüssel kommt nie zustande', () => {
    const k = keys();
    const { packet } = Session.initiate(k.guestKeys, encodeJson({}));
    const stranger = { ...k.hostKeys, remote: generateX25519().publicKey };
    expect(() => Session.respond(stranger, parse(packet))).toThrow();
  });

  it('Gast und Gastgeber vertauscht (eine Sitzung der Gegenrichtung) kommt nie zustande', () => {
    const k = keys();
    const { packet } = Session.initiate(k.guestKeys, encodeJson({}));
    const swapped = { ...k.hostKeys, guestId: HOST, hostId: GUEST };
    expect(() => Session.respond(swapped, parse(packet))).toThrow();
  });
});
