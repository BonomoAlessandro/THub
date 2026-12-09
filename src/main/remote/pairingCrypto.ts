// Koppeln, der kryptografische Teil (Ticket 64, Spezifikation „Koppeln“ → „Ablauf“ und „Schutz“): Code, Festlegung,
// Aufdeckung und Prüfzahl. Reines Modul mit `node:crypto`, ohne Electron. Den Ablauf mit Raum, Dialogen und Speichern
// führt pairing.ts.
//
// Warum so: Beim Koppeln kennen sich die Schlüssel noch nicht, und der Vermittler sitzt dazwischen. Der Code schützt
// nicht vor ihm, denn er sieht dessen Hash. Dagegen schützt die sechsstellige Prüfzahl, die beide Rechner aus dem ganzen
// Austausch berechnen und die der Nutzer vergleicht. Das Verfahren ist der bekannte Vergleich einer kurzen Zahl mit
// vorheriger Festlegung (wie bei Bluetooth „Numeric Comparison“ oder ZRTP), kein eigenes:
//
//   1. Der zu steuernde Rechner (Gastgeber) legt sich fest: Er schickt nur den Hash über Raum, seine beiden öffentlichen
//      Schlüssel und 32 frische Zufallsbytes.
//   2. Der andere (Gast) schickt seine Schlüssel und seinen Zufall offen.
//   3. Der Gastgeber deckt Schlüssel und Zufall auf; der Gast prüft sie gegen die Festlegung und bricht sonst ab.
//   4. Beide berechnen die Prüfzahl aus dem Hash über den ganzen Austausch.
//
// Wer dazwischen sitzt, muss seine falschen Schlüssel und seinen Zufall gegenüber jeder Seite festlegen, bevor er den
// Zufall der jeweils anderen kennt: gegenüber dem Gast mit der Festlegung, gegenüber dem Gastgeber, bevor dieser
// aufdeckt. Zwei gleiche Prüfzahlen gelingen ihm so nur mit Wahrscheinlichkeit 1 zu 1 Million je Versuch. Ohne den
// frischen Zufall hinge die Zahl nur an den dauerhaften Schlüsseln, und ein Vermittler, der sie kennt, fände in Minuten
// eigene mit derselben Zahl. Danach läuft über den Raum ein Noise-Handshake KK mit den eben getauschten Schlüsseln und
// dem Hash des Austauschs als Prologue (noise.ts); erst über diesen verschlüsselten Weg gehen nach „Erlauben“ Name und
// Zugangsschlüssel.

import * as crypto from 'node:crypto';

/** Die Zeichen eines Codes: Grossbuchstaben und Ziffern ohne die verwechselbaren `0`, `O`, `1` und `I`; genau 32. */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Länge eines Codes; 32^8 ist rund eine Billion. */
export const CODE_LENGTH = 8;
/** Länge des frischen Zufalls je Seite. */
export const PAIRING_NONCE_BYTES = 32;

/** Ein neuer Code aus acht zufälligen Zeichen (ohne Formatierung). */
export function newPairingCode(): string {
  const bytes = crypto.randomBytes(CODE_LENGTH);
  // 32 Zeichen: Die unteren fünf Bits eines Bytes treffen jedes Zeichen gleich oft.
  return Array.from(bytes, (b) => CODE_ALPHABET[b & 31]).join('');
}

/** Der Code zum Anzeigen: `XXXX-XXXX`. */
export function formatCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/**
 * Eine Eingabe als Code: Gross- und Kleinschreibung, Leerzeichen und Bindestriche zählen nicht. `null`, wenn danach
 * nicht genau acht Zeichen aus dem Alphabet bleiben.
 */
export function normalizeCode(input: string): string | null {
  const code = input.replace(/[\s-]/g, '').toUpperCase();
  if (code.length !== CODE_LENGTH) return null;
  return [...code].every((c) => CODE_ALPHABET.includes(c)) ? code : null;
}

/** Der Hash des Codes (hex), den Gastgeber und Gast dem Vermittler nennen; der Code selbst verlässt den Rechner nie. */
export function codeHash(code: string): string {
  return crypto.createHash('sha256').update(`THub Koppeln Code 1\n${code}`, 'utf8').digest('hex');
}

/** Die öffentlichen Schlüssel einer Seite: Ed25519 für die Anmeldung (Kennung) und X25519 für die Sitzungen. */
export interface PairingKeys {
  /** Ed25519, roh (32 Bytes); die Kennung ist sein SHA-256. */
  ed: Uint8Array;
  /** X25519, roh (32 Bytes). */
  x: Uint8Array;
}

/** Die frischen Zufallsbytes einer Seite. */
export function newPairingNonce(): Uint8Array {
  return new Uint8Array(crypto.randomBytes(PAIRING_NONCE_BYTES));
}

/** Die Festlegung des Gastgebers: Hash über Raum (Hash des Codes), seine Schlüssel und seinen Zufall. */
export function commitment(room: string, keys: PairingKeys, nonce: Uint8Array): Buffer {
  return digest('THub Koppeln Festlegung 1', Buffer.from(room, 'hex'), keys.ed, keys.x, nonce);
}

/** Ob die Aufdeckung zur Festlegung passt; ein Vergleich in gleichbleibender Zeit. */
export function revealMatches(commit: Uint8Array, room: string, keys: PairingKeys, nonce: Uint8Array): boolean {
  if (!validKeys(keys) || nonce.length !== PAIRING_NONCE_BYTES || commit.length !== 32) return false;
  return crypto.timingSafeEqual(commitment(room, keys, nonce), commit);
}

/** Ob Schlüssel und Zufall die richtige Länge haben. */
export function validKeys(keys: PairingKeys): boolean {
  return keys.ed.length === 32 && keys.x.length === 32;
}

/**
 * Der Hash über den ganzen Austausch: Raum, Festlegung, Schlüssel und Zufall des Gastgebers, Schlüssel und Zufall des
 * Gasts. Daraus entstehen die Prüfzahl und der Prologue des verschlüsselten Wegs.
 */
export function transcript(
  room: string,
  commit: Uint8Array,
  host: { keys: PairingKeys; nonce: Uint8Array },
  guest: { keys: PairingKeys; nonce: Uint8Array },
): Buffer {
  return digest(
    'THub Koppeln Austausch 1',
    Buffer.from(room, 'hex'),
    commit,
    host.keys.ed,
    host.keys.x,
    host.nonce,
    guest.keys.ed,
    guest.keys.x,
    guest.nonce,
  );
}

/** Die sechsstellige Prüfzahl aus dem Hash des Austauschs, mit führenden Nullen. */
export function checkNumber(exchange: Uint8Array): string {
  const h = digest('THub Koppeln Prüfzahl 1', exchange);
  // 64 Bit statt 32: Der Rest durch eine Million ist dann so gut wie gleich verteilt.
  return (h.readBigUInt64BE(0) % 1_000_000n).toString().padStart(6, '0');
}

/** Die Prüfzahl zum Anzeigen: `482 913`. */
export function formatCheckNumber(number: string): string {
  return `${number.slice(0, 3)} ${number.slice(3)}`;
}

/** Der Prologue des verschlüsselten Wegs beim Koppeln. */
export function pairingPrologue(exchange: Uint8Array): Buffer {
  return Buffer.concat([Buffer.from('THub Koppeln Noise 1\n', 'utf8'), exchange]);
}

/** SHA-256 über eine Bezeichnung und Felder fester Länge. */
function digest(label: string, ...parts: Uint8Array[]): Buffer {
  const h = crypto.createHash('sha256').update(`${label}\n`, 'utf8');
  for (const part of parts) h.update(part);
  return h.digest();
}
