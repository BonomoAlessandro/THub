// Schlüssel des Rechners für die Anmeldung beim Vermittler (Ticket 62, Spezifikation „Koppeln“ → „Identität“): ein
// Ed25519-Paar, erzeugt beim ersten Gebrauch; die Kennung des Rechners ist der SHA-256 des öffentlichen Schlüssels (hex).
// Das zweite Paar für die Sitzungen (X25519) kommt mit Ticket 64. Nur `node:crypto`, ohne Electron.

import * as crypto from 'node:crypto';
import { LOGIN_HEADERS, signedText } from '../../relay/protocol';

/** Das Schlüsselpaar mit Kennung. */
export interface Identity {
  /** Kennung: hex SHA-256 des öffentlichen Schlüssels. */
  id: string;
  /** Öffentlicher Schlüssel, roh (32 Bytes). */
  publicKey: Uint8Array;
  privateKey: crypto.KeyObject;
}

/** Erzeugt ein neues Paar. */
export function newIdentity(): Identity {
  const { privateKey } = crypto.generateKeyPairSync('ed25519');
  return identityOf(privateKey);
}

/** Das Paar zu einem privaten Schlüssel. */
export function identityOf(privateKey: crypto.KeyObject): Identity {
  const jwk = crypto.createPublicKey(privateKey).export({ format: 'jwk' });
  const publicKey = new Uint8Array(Buffer.from(String(jwk.x), 'base64url'));
  return { id: identityId(publicKey), publicKey, privateKey };
}

/** Die Kennung zu einem öffentlichen Schlüssel. */
export function identityId(publicKey: Uint8Array): string {
  return crypto.createHash('sha256').update(publicKey).digest('hex');
}

/** Der private Schlüssel als Text (PKCS #8, base64), wie ihn der Port Geheimnisse verschlüsselt. */
export function exportPrivateKey(identity: Identity): string {
  return identity.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
}

/**
 * Das Paar aus dem gespeicherten privaten Schlüssel; `null`, wenn er sich nicht lesen lässt oder nicht zum gespeicherten
 * öffentlichen passt.
 */
export function importIdentity(privateKeyText: string, publicKeyText: string): Identity | null {
  try {
    const privateKey = crypto.createPrivateKey({ key: Buffer.from(privateKeyText, 'base64'), format: 'der', type: 'pkcs8' });
    if (privateKey.asymmetricKeyType !== 'ed25519') return null;
    const identity = identityOf(privateKey);
    return Buffer.from(identity.publicKey).toString('base64url') === publicKeyText ? identity : null;
  } catch {
    return null;
  }
}

/**
 * Die Kopfzeilen der Anmeldung für eine Adresse: Zugangsschlüssel, öffentlicher Schlüssel, Kennung, Zeit und die
 * Unterschrift über Host samt Port und Pfad, Kennung und Zeit.
 * @param now die Zeit, die THub nennt: die eigene Uhr samt eingerechneter Abweichung zum Vermittler
 */
export function loginHeaders(identity: Identity, accessKey: string, wsUrl: string, now: number): Record<string, string> {
  const url = new URL(wsUrl);
  const time = Math.round(now);
  const signature = crypto.sign(null, Buffer.from(signedText(`${url.host}${url.pathname}`, identity.id, time)), identity.privateKey);
  return {
    [LOGIN_HEADERS.accessKey]: `Bearer ${accessKey}`,
    [LOGIN_HEADERS.publicKey]: Buffer.from(identity.publicKey).toString('base64url'),
    [LOGIN_HEADERS.id]: identity.id,
    [LOGIN_HEADERS.time]: String(time),
    [LOGIN_HEADERS.signature]: signature.toString('base64url'),
  };
}
