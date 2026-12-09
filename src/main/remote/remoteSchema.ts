// Die Datei der Fernsteuerung `fernsteuerung.json` (Ticket 62, Spezifikation „Datenmodell“), getrennt von state.json,
// mit eigener Schema-Version ab 1. Gelesen wird tolerant: Unbrauchbare Teile fallen weg, unbekannte Felder werden
// übergangen. Geheimnisse (Zugangsschlüssel, privater Schlüssel) stehen darin nur über den Port Geheimnisse
// verschlüsselt. Ticket 64 ergänzt Name dieses Rechners, Freigabe und Kopplungen. Lädt nie Electron.

/** Die Schema-Version, die THub schreibt. */
export const REMOTE_FILE_VERSION = 1;

/** Der eingerichtete Vermittler. */
export interface RemoteRelayEntry {
  /** Adresse wie `https://thub-abc123.konto.workers.dev`, im Testmodus `http://127.0.0.1:…`. */
  address: string;
  /** Name des Workers bei Cloudflare (`thub-` und sechs Zeichen; Ticket 63); aus `THUB_TEST_RELAY` `null`. */
  name: string | null;
  /** Version, die der Vermittler zuletzt beim Verbinden nannte; `null`, solange er noch keine nannte. */
  version: number | null;
  /** Zugangsschlüssel, verschlüsselt. */
  accessKey: string;
}

/** Das Ed25519-Paar für die Anmeldung beim Vermittler; die Kennung des Rechners ist der Hash des öffentlichen. */
export interface RemoteIdentityEntry {
  /** Öffentlicher Schlüssel, roh (32 Bytes) in base64url. */
  publicKey: string;
  /** Privater Schlüssel (PKCS #8), verschlüsselt. */
  privateKey: string;
}

/** Inhalt von `fernsteuerung.json`. */
export interface RemoteFile {
  version: typeof REMOTE_FILE_VERSION;
  relay?: RemoteRelayEntry;
  identity?: RemoteIdentityEntry;
}

export function emptyRemoteFile(): RemoteFile {
  return { version: REMOTE_FILE_VERSION };
}

/** Macht aus dem rohen Inhalt einen gültigen Stand; was sich nicht brauchen lässt, fällt weg. */
export function readRemoteFile(raw: unknown): RemoteFile {
  const file = emptyRemoteFile();
  if (!isRecord(raw)) return file;
  const relay = raw.relay;
  if (isRecord(relay) && nonEmpty(relay.address) && nonEmpty(relay.accessKey)) {
    file.relay = {
      address: relay.address,
      name: nonEmpty(relay.name) ? relay.name : null,
      version: typeof relay.version === 'number' && Number.isInteger(relay.version) ? relay.version : null,
      accessKey: relay.accessKey,
    };
  }
  const identity = raw.identity;
  if (isRecord(identity) && nonEmpty(identity.publicKey) && nonEmpty(identity.privateKey)) {
    file.identity = { publicKey: identity.publicKey, privateKey: identity.privateKey };
  }
  return file;
}

function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
