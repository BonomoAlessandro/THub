// Anmeldung beim Vermittler (Ticket 62, Spezifikation „Vermittler“ → „Zugang“ und „Kennung beweisen“): Zugangsschlüssel,
// Kennung und Unterschrift aus den Kopfzeilen prüfen, bevor das Durable Object beteiligt ist. Reines Modul ohne
// Cloudflare und ohne Node: Die Kryptografie kommt hineingereicht, im Worker Web Crypto von Cloudflare, in den Tests die
// von Node.

import { LOGIN_HEADERS, MAX_CLOCK_SKEW_MS, signedText } from './protocol';

/** Was die Prüfung an Kryptografie braucht. */
export interface RelayCrypto {
  sha256(data: Uint8Array): Promise<Uint8Array>;
  /** Prüft eine Ed25519-Unterschrift; ein unbrauchbarer Schlüssel ergibt `false`, keinen Fehler. */
  verifyEd25519(publicKey: Uint8Array, signature: Uint8Array, data: Uint8Array): Promise<boolean>;
  /** Vergleich in gleichbleibender Zeit; nur für gleich lange Werte aufgerufen. */
  timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean;
}

/** Eine Anfrage, soweit die Anmeldung sie braucht. */
export interface LoginRequest {
  header(name: string): string | null;
  /** Host samt Port und Pfad, wie der Worker die Adresse sieht, ohne Schema. */
  hostAndPath: string;
}

/**
 * Ergebnis der Anmeldung: angemeldet mit der Kennung, Zugang abgelehnt, oder die Uhr des Rechners weicht zu weit ab
 * (mit der Zeit des Vermittlers, damit THub die Abweichung einrechnen kann).
 */
export type LoginResult = { ok: true; id: string } | { ok: false; reason: 'access' } | { ok: false; reason: 'clock'; time: number };

/** Kürzester Zugangsschlüssel, den der Vermittler annimmt; ein fehlender oder leerer liesse sonst jeden ein. */
const MIN_ACCESS_KEY_LENGTH = 16;

const encoder = new TextEncoder();

/**
 * Prüft die Anmeldung in dieser Reihenfolge: Zugangsschlüssel (in gleichbleibender Zeit), Form von Schlüssel, Kennung,
 * Zeit und Unterschrift, die Kennung als Hash des Schlüssels, die Unterschrift über Adresse, Kennung und Zeit, zuletzt
 * die Zeit. „Uhr“ erfährt also nur, wer Zugangsschlüssel und Schlüsselpaar hat.
 * @param accessKey der Zugangsschlüssel des Vermittlers (Geheimnis im Worker)
 * @param now die Zeit des Vermittlers
 */
export async function checkLogin(
  request: LoginRequest,
  accessKey: string,
  now: number,
  crypto: RelayCrypto,
): Promise<LoginResult> {
  const denied: LoginResult = { ok: false, reason: 'access' };
  const auth = request.header(LOGIN_HEADERS.accessKey) ?? '';
  const given = encoder.encode(auth.startsWith('Bearer ') ? auth.slice('Bearer '.length) : '');
  const expected = encoder.encode(accessKey);
  if (expected.length < MIN_ACCESS_KEY_LENGTH) return denied;
  // timingSafeEqual verlangt gleich lange Werte; die Länge des Schlüssels ist kein Geheimnis.
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return denied;

  const publicKey = fromBase64Url(request.header(LOGIN_HEADERS.publicKey) ?? '');
  const signature = fromBase64Url(request.header(LOGIN_HEADERS.signature) ?? '');
  const id = request.header(LOGIN_HEADERS.id) ?? '';
  const timeText = request.header(LOGIN_HEADERS.time) ?? '';
  const time = /^\d{1,16}$/.test(timeText) ? Number(timeText) : NaN;
  if (publicKey?.length !== 32 || signature?.length !== 64 || !Number.isSafeInteger(time)) return denied;
  if (toHex(await crypto.sha256(publicKey)) !== id) return denied;
  const data = encoder.encode(signedText(request.hostAndPath, id, time));
  if (!(await crypto.verifyEd25519(publicKey, signature, data))) return denied;
  if (Math.abs(now - time) > MAX_CLOCK_SKEW_MS) return { ok: false, reason: 'clock', time: now };
  return { ok: true, id };
}

/** Bytes als hex, klein geschrieben. */
export function toHex(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

/** hex (gerade Länge, nur 0–9 und a–f) als Bytes; `null` für alles andere. */
export function fromHex(text: string): Uint8Array | null {
  if (!/^(?:[0-9a-f]{2})*$/.test(text)) return null;
  const out = new Uint8Array(text.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(text.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** base64url ohne Auffüllung als Bytes; `null` für alles andere. */
export function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return null;
  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}
