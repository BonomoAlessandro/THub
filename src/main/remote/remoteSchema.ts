// Die Datei der Fernsteuerung `fernsteuerung.json` (Ticket 62, Spezifikation „Datenmodell“), getrennt von state.json,
// mit eigener Schema-Version ab 1. Gelesen wird tolerant: Unbrauchbare Teile fallen weg, unbekannte Felder werden
// übergangen. Geheimnisse (Zugangsschlüssel, privater Schlüssel) stehen darin nur über den Port Geheimnisse
// verschlüsselt. Ticket 64 ergänzt, ohne neue Schema-Version (eine ältere THub übergeht die Felder): Name dieses
// Rechners, Freigabe, das Schlüsselpaar der Sitzungen und die beiden Listen der Kopplungen; Ticket 71 die Zählung der
// Nachrichten des Tages; Ticket 72 einen hochgeladenen Vermittler, der noch auf seine erste Antwort wartet. Lädt nie
// Electron.

import { isId } from '../../relay/protocol';
import { cleanMachineName } from '../../shared/remoteMachines';
import { readUsageEntry, type UsageEntry } from './usage';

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

/**
 * Ticket 72: ein hochgeladener und freigeschalteter Vermittler, der noch nie geantwortet hat. Auf ihn wartet THub ohne den
 * Cloudflare-Schlüssel weiter, auch nach einem Neustart; mit der ersten Antwort wird er zu `relay`.
 */
export interface RemotePendingRelayEntry {
  /** Adresse wie bei `relay`. */
  address: string;
  /** Name des Workers bei Cloudflare. */
  name: string;
  /** Kontokennung bei Cloudflare: Ein neuer Versuch mit Schlüssel im selben Konto benutzt ihn weiter. */
  accountId: string;
  /** Zugangsschlüssel, verschlüsselt. */
  accessKey: string;
  /** Aus „Ersetzen“ bzw. „Neu einrichten“: Mit der ersten Antwort vergisst THub den bisherigen Vermittler. */
  replacing: boolean;
  /** Hochgeladen und freigeschaltet am (ms seit 1970). */
  since: number;
  /**
   * Nacharbeit nach dem Review: Das Warten ist angehalten (abgebrochen oder gescheitert); nach einem Neustart wartet THub
   * dann nicht von selbst weiter; `false`, solange es läuft.
   */
  paused: boolean;
}

/** Das Ed25519-Paar für die Anmeldung beim Vermittler; die Kennung des Rechners ist der Hash des öffentlichen. */
export interface RemoteIdentityEntry {
  /** Öffentlicher Schlüssel, roh (32 Bytes) in base64url. */
  publicKey: string;
  /** Privater Schlüssel (PKCS #8), verschlüsselt. */
  privateKey: string;
}

/** Das X25519-Paar für die Sitzungen (Ticket 64). */
export interface RemoteSessionKeyEntry {
  /** Öffentlicher Schlüssel, roh (32 Bytes) in base64url. */
  publicKey: string;
  /** Privater Schlüssel (PKCS #8), verschlüsselt. */
  privateKey: string;
}

/** Ein gekoppelter Rechner (Ticket 64), in einer der beiden Listen. */
export interface RemotePeerEntry {
  /** Kennung: hex SHA-256 seines Ed25519-Schlüssels, wie der Vermittler sie einsetzt. */
  id: string;
  /** Sein X25519-Schlüssel für die Sitzungen, roh (32 Bytes) in base64url. */
  publicKey: string;
  /** Zuletzt gemeldeter Name. */
  name: string;
  pairedAt: number;
  lastConnectedAt: number | null;
}

/** Inhalt von `fernsteuerung.json`. */
export interface RemoteFile {
  version: typeof REMOTE_FILE_VERSION;
  relay?: RemoteRelayEntry;
  /** Ticket 72: ein hochgeladener Vermittler, der noch auf seine erste Antwort wartet. */
  pendingRelay?: RemotePendingRelayEntry;
  identity?: RemoteIdentityEntry;
  /** Ticket 64: Name dieses Rechners, wenn er geändert wurde; sonst gilt der Windows-Name. */
  name?: string;
  /** Ticket 64: „Dieser Rechner darf gesteuert werden“; fehlt, solange sie nie an war. */
  sharing?: boolean;
  /**
   * Ticket 70: „Rechner wach halten, solange die Freigabe an ist“ (Notebooks nur am Netzteil); fehlt, solange sie nie
   * ausgeschaltet war, und gilt dann als an.
   */
  keepAwake?: boolean;
  /** Ticket 64: Schlüssel für die Sitzungen, erzeugt beim ersten Gebrauch. */
  sessionKey?: RemoteSessionKeyEntry;
  /** Ticket 64: „Dürfen diesen Rechner steuern“. */
  guests?: RemotePeerEntry[];
  /** Ticket 64: „Diese Rechner kann ich steuern“. */
  hosts?: RemotePeerEntry[];
  /**
   * Ticket 71: die Zählung der Nachrichten an den Vermittler für den laufenden Tag (UTC), höchstens einmal pro Minute
   * geschrieben: eigene und zuletzt gemeldete der anderen Rechner.
   */
  usage?: UsageEntry;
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
  // Ticket 72, ohne neue Schema-Version (eine ältere THub übergeht das Feld).
  const pending = raw.pendingRelay;
  if (
    isRecord(pending) &&
    nonEmpty(pending.address) &&
    nonEmpty(pending.name) &&
    nonEmpty(pending.accountId) &&
    nonEmpty(pending.accessKey) &&
    typeof pending.since === 'number' &&
    Number.isFinite(pending.since)
  ) {
    file.pendingRelay = {
      address: pending.address,
      name: pending.name,
      accountId: pending.accountId,
      accessKey: pending.accessKey,
      replacing: pending.replacing === true,
      since: pending.since,
      paused: pending.paused === true,
    };
  }
  const identity = raw.identity;
  if (isRecord(identity) && nonEmpty(identity.publicKey) && nonEmpty(identity.privateKey)) {
    file.identity = { publicKey: identity.publicKey, privateKey: identity.privateKey };
  }
  // Ticket 64: Name, Freigabe, Schlüssel der Sitzungen und die beiden Listen.
  const name = cleanMachineName(raw.name);
  if (name) file.name = name;
  if (typeof raw.sharing === 'boolean') file.sharing = raw.sharing;
  // Ticket 70, ebenfalls ohne neue Schema-Version.
  if (typeof raw.keepAwake === 'boolean') file.keepAwake = raw.keepAwake;
  const sessionKey = raw.sessionKey;
  if (isRecord(sessionKey) && isRawKey(sessionKey.publicKey) && nonEmpty(sessionKey.privateKey)) {
    file.sessionKey = { publicKey: sessionKey.publicKey, privateKey: sessionKey.privateKey };
  }
  const guests = readPeers(raw.guests);
  if (guests) file.guests = guests;
  const hosts = readPeers(raw.hosts);
  if (hosts) file.hosts = hosts;
  // Ticket 71, ebenfalls ohne neue Schema-Version.
  const usage = readUsageEntry(raw.usage);
  if (usage) file.usage = usage;
  return file;
}

/** Eine Liste gekoppelter Rechner; Unbrauchbares fällt weg, bei doppelter Kennung gilt der letzte Eintrag. */
function readPeers(raw: unknown): RemotePeerEntry[] | null {
  if (!Array.isArray(raw)) return null;
  const byId = new Map<string, RemotePeerEntry>();
  for (const item of raw) {
    if (!isRecord(item) || !isId(item.id) || !isRawKey(item.publicKey)) continue;
    if (typeof item.pairedAt !== 'number' || !Number.isFinite(item.pairedAt)) continue;
    byId.delete(item.id);
    byId.set(item.id, {
      id: item.id,
      publicKey: item.publicKey,
      name: cleanMachineName(item.name) ?? 'Unbenannter Rechner',
      pairedAt: item.pairedAt,
      lastConnectedAt:
        typeof item.lastConnectedAt === 'number' && Number.isFinite(item.lastConnectedAt) ? item.lastConnectedAt : null,
    });
  }
  return [...byId.values()];
}

/** Ein öffentlicher Schlüssel roh in base64url: genau 32 Bytes. */
function isRawKey(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value) && Buffer.from(value, 'base64url').length === 32;
}

function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
