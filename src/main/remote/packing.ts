// Komprimieren der Nachrichten einer Sitzung (Ticket 71, Spezifikation „Übertragung und Limit“ → Komprimieren), rein und
// ohne Electron. Es läuft vor dem Verschlüsseln (session.ts): Verschlüsseltes lässt sich nicht mehr verkleinern.
//
// - Ein Paket trägt eine oder mehrere Nachrichten der Sitzung, etwa Ausgabe, Stand, Hinweise und Quittung zusammen. Sind
//   sie zusammen mindestens 512 Bytes gross, packt sie die Seite hintereinander (je vier Bytes Länge davor) und
//   komprimiert das mit `deflateRaw` Stufe 1; nur wenn es dadurch kleiner wird, geht das Gepackte statt der einzelnen
//   Nachrichten. Stufe 1: Ein Bild aus 1000 Zeilen wird damit drei- bis viermal kleiner in wenigen Millisekunden; Stufe 6
//   spart nur 15 bis 20 % mehr und braucht drei- bis siebenmal so lang (Ticket 59).
// - Eine gepackte Nachricht beginnt mit dem Byte 0x01, eine gewöhnliche ist JSON und beginnt mit `{`. Eine ältere
//   Gegenseite übergeht Gepacktes wie jede unbekannte Nachricht.
// - Gepacktes von der Gegenseite ist Daten von aussen: Entpackt wird höchstens 16 MiB je Paket, und `inflateRawSync` bricht
//   mit `maxOutputLength` ab, sobald es mehr würde, ohne vorher alles in den Speicher zu holen. Zu viel oder ein kaputtes
//   Format wirft; die Sitzung endet dann wie bei einem Paket, das sich nicht entschlüsseln lässt (machines.ts).
// - Die eigene Seite schickt nie, was die Gegenseite nicht entpacken würde: Was gepackt grösser als 16 MiB wäre, wirft
//   schon beim Packen.

import * as zlib from 'node:zlib';

/** Ab so vielen Bytes (alle Nachrichten eines Pakets zusammen) wird komprimiert. */
export const PACK_FROM_BYTES = 512;
/** Höchstens so viel entpackt eine Seite aus einem Paket. */
export const MAX_UNPACKED_BYTES = 16 * 1024 * 1024;
/** Erstes Byte einer gepackten Nachricht. */
const PACKED = 0x01;
/** Länge vor jeder Nachricht im Gepackten. */
const LENGTH_BYTES = 4;

/**
 * Die Nachrichten eines Pakets, wie sie verschlüsselt werden: ab 512 Bytes gepackt und komprimiert, wenn es dadurch
 * kleiner wird, sonst unverändert. Wirft, wenn das Gepackte grösser als 16 MiB wäre.
 */
export function packMessages(messages: readonly Uint8Array[]): Uint8Array[] {
  let raw = 0;
  for (const message of messages) raw += message.length;
  if (raw < PACK_FROM_BYTES) return [...messages];
  const framedSize = raw + messages.length * LENGTH_BYTES;
  if (framedSize > MAX_UNPACKED_BYTES) throw new Error('Das Paket wäre entpackt grösser als 16 MiB.');
  const framed = Buffer.allocUnsafe(framedSize);
  let offset = 0;
  for (const message of messages) {
    framed.writeUInt32BE(message.length, offset);
    framed.set(message, offset + LENGTH_BYTES);
    offset += LENGTH_BYTES + message.length;
  }
  const deflated = zlib.deflateRawSync(framed, { level: 1 });
  if (deflated.length + 1 >= raw) return [...messages];
  const out = new Uint8Array(deflated.length + 1);
  out[0] = PACKED;
  out.set(deflated, 1);
  return [out];
}

/**
 * Die Nachrichten eines empfangenen Pakets: Gepacktes entpackt, alles andere unverändert. Wirft, wenn entpackt mehr als
 * `limit` Bytes zusammenkämen (über alle gepackten Nachrichten des Pakets) oder das Gepackte kaputt ist.
 */
export function unpackMessages(messages: readonly Uint8Array[], limit = MAX_UNPACKED_BYTES): Uint8Array[] {
  let budget = limit;
  const out: Uint8Array[] = [];
  for (const message of messages) {
    if (message.length === 0 || message[0] !== PACKED) {
      out.push(message);
      continue;
    }
    let inflated: Buffer;
    try {
      // Bricht ab, sobald mehr als das Restbudget herauskäme; das Gepackte wird nie ganz entpackt.
      inflated = zlib.inflateRawSync(message.subarray(1), { maxOutputLength: Math.max(1, budget) });
    } catch (err) {
      throw new Error(`Gepacktes liess sich nicht entpacken: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (inflated.length > budget) throw new Error('Entpackt grösser als erlaubt.');
    budget -= inflated.length;
    out.push(...unframe(inflated));
  }
  return out;
}

/** Zerlegt Gepacktes in seine Nachrichten; wirft bei einer Länge, die nicht passt. */
function unframe(framed: Buffer): Uint8Array[] {
  const out: Uint8Array[] = [];
  let offset = 0;
  while (offset < framed.length) {
    if (offset + LENGTH_BYTES > framed.length) throw new Error('Gepacktes endet mitten in einer Länge.');
    const length = framed.readUInt32BE(offset);
    offset += LENGTH_BYTES;
    if (length === 0 || offset + length > framed.length) throw new Error('Gepacktes mit falscher Länge.');
    out.push(new Uint8Array(framed.subarray(offset, offset + length)));
    offset += length;
  }
  return out;
}
