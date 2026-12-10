import { randomBytes } from 'node:crypto';
import { createDeflateRaw, deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { MAX_UNPACKED_BYTES, PACK_FROM_BYTES, packMessages, unpackMessages } from '../../src/main/remote/packing';
import { isMouseMove } from '../../src/shared/remoteInput';

// Komprimieren der Nachrichten einer Sitzung (Ticket 71), rein: ab 512 Bytes mit `deflateRaw` Stufe 1, nur wenn es kleiner
// wird; entpackt höchstens 16 MiB je Paket, ohne vorher alles in den Speicher zu holen.

const text = (s: string) => new TextEncoder().encode(s);

/** Gepackt wie in packing.ts, aber mit beliebigem Inhalt: Byte 0x01, dann `deflateRaw` von Nachrichten mit Länge davor. */
function packed(messages: Uint8Array[], level = 9): Uint8Array {
  const framed = Buffer.concat(
    messages.flatMap((m) => {
      const length = Buffer.alloc(4);
      length.writeUInt32BE(m.length, 0);
      return [length, Buffer.from(m)];
    }),
  );
  return new Uint8Array(Buffer.concat([Buffer.of(0x01), deflateRawSync(framed, { level })]));
}

describe('Komprimieren', () => {
  it('unter 512 Bytes unverändert; darüber gepackt, wenn es kleiner wird; zurück dasselbe in derselben Reihenfolge', () => {
    const small = [text('{"type":"ack","ack":3}')];
    expect(packMessages(small)).toEqual(small);
    const messages = [text(`{"type":"state","state":${JSON.stringify({ tabs: 'x'.repeat(2000) })}}`), text('{"type":"ack","ack":4}')];
    const out = packMessages(messages);
    expect(out).toHaveLength(1);
    expect(out[0][0]).toBe(0x01);
    expect(out[0].length).toBeLessThan(messages[0].length / 5);
    expect(unpackMessages(out)).toEqual(messages);
  });

  it('was sich nicht verkleinern lässt, geht unverändert', () => {
    const messages = [new Uint8Array(randomBytes(PACK_FROM_BYTES * 4))];
    expect(packMessages(messages)).toEqual(messages);
  });

  it('wirft schon beim Packen, was entpackt grösser als 16 MiB wäre', () => {
    expect(() => packMessages([new Uint8Array(MAX_UNPACKED_BYTES)])).toThrow();
  });

  it('entpackt höchstens 16 MiB je Paket, auch über mehrere gepackte Nachrichten', () => {
    const nine = packed([new Uint8Array(9 * 1024 * 1024).fill(0x7b)]);
    expect(unpackMessages([nine])).toHaveLength(1);
    expect(() => unpackMessages([nine, nine])).toThrow();
  });

  it('bricht beim Entpacken ab, ohne alles in den Speicher zu holen: 128 MiB aus rund 130 KB', { timeout: 60_000 }, async () => {
    // 128 MiB Nullen, Stück für Stück komprimiert, ohne sie je ganz im Speicher zu haben.
    const deflate = createDeflateRaw({ level: 9 });
    const out: Buffer[] = [];
    deflate.on('data', (d: Buffer) => out.push(d));
    const done = new Promise((resolve) => deflate.on('end', resolve));
    const zero = Buffer.alloc(16 * 1024 * 1024);
    for (let i = 0; i < 8; i++) deflate.write(zero);
    deflate.end();
    await done;
    const message = new Uint8Array(Buffer.concat([Buffer.of(0x01), ...out]));
    expect(message.length).toBeLessThan(256 * 1024);
    const before = process.memoryUsage().arrayBuffers;
    let peak = before;
    const watch = setInterval(() => (peak = Math.max(peak, process.memoryUsage().arrayBuffers)), 1);
    expect(() => unpackMessages([message])).toThrow();
    clearInterval(watch);
    peak = Math.max(peak, process.memoryUsage().arrayBuffers);
    // Höchstens die 16 MiB, die erlaubt sind, und etwas für die Stücke von zlib.
    expect(peak - before).toBeLessThan(64 * 1024 * 1024);
  });

  it('kaputtes Gepacktes wirft', () => {
    expect(() => unpackMessages([Uint8Array.of(0x01, 1, 2, 3)])).toThrow();
    // Eine Länge, die über das Ende hinausgeht.
    const framed = Buffer.alloc(8);
    framed.writeUInt32BE(100, 0);
    expect(() => unpackMessages([new Uint8Array(Buffer.concat([Buffer.of(0x01), deflateRawSync(framed)]))])).toThrow();
  });
});

describe('Mausbewegungen ohne Taste (Ticket 71)', () => {
  it('erkennt Bewegungen ohne Taste, auch mit Umschalt, Alt, Ctrl und mehrere hintereinander', () => {
    for (const data of ['\x1b[<35;10;5M', '\x1b[<39;1;1M', '\x1b[<43;1;1M', '\x1b[<51;1;1M', '\x1b[<63;200;50M', '\x1b[<35;1;1M\x1b[<35;2;1M']) {
      expect(isMouseMove(data), JSON.stringify(data)).toBe(true);
    }
  });

  it('Klicks, Loslassen, Ziehen, Mausrad und alles andere sind keine', () => {
    for (const data of [
      '\x1b[<0;10;5M',
      '\x1b[<0;10;5m',
      '\x1b[<32;10;5M',
      '\x1b[<34;10;5M',
      '\x1b[<35;10;5m',
      '\x1b[<64;10;5M',
      '\x1b[<65;10;5M',
      '\x1b[<99;10;5M',
      '\x1b[<35;10;5Mx',
      '\x1b[<35;10;5M\r',
      '\x1b[M#!!',
      'a',
      '',
    ]) {
      expect(isMouseMove(data), JSON.stringify(data)).toBe(false);
    }
  });
});
