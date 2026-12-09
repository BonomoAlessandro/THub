// Protokoll zwischen THub und dem Vermittler (Ticket 62, Spezifikation „Fernsteuerung“, „Vermittler“ und „Verbindung“):
// Adresse, Kopfzeilen der Anmeldung, Lebenszeichen, Pakete, Meldungen des Vermittlers und seine Antwort auf eine
// gewöhnliche Anfrage; dazu die Räume zum Koppeln (Ticket 64). Reines Modul ohne Cloudflare, ohne Node und ohne Electron;
// der Vermittler und THub benutzen es beide, Node lädt es auch direkt (scripts/relayRuntime.mjs), deshalb nur Typen,
// Konstanten und kleine Leser ohne weitere Importe.

/**
 * Version des Vermittlers. Er nennt sie beim Verbinden; braucht THub eine neuere, steht der Vermittler auf „zu alt“
 * (Ticket 63 lädt dann die neue hoch). Bei jeder Änderung am Programm des Vermittlers, die THub braucht, erhöhen.
 */
export const RELAY_VERSION = 1;

/** Die älteste Version des Vermittlers, mit der diese THub arbeitet. */
export const MIN_RELAY_VERSION = 1;

/**
 * Stand der Laufzeit von Cloudflare, für den das Programm geschrieben ist (`compatibility_date`). Dasselbe Datum gilt
 * lokal in `miniflare` (Teststelle 3, `relay:dev`) und beim Hochladen (Ticket 63).
 */
export const RELAY_COMPATIBILITY_DATE = '2026-07-01';

/** Name der Klasse des Durable Object und seiner Bindung im Worker; Ticket 63 legt die Migration damit an. */
export const RELAY_CLASS_NAME = 'Relay';
export const RELAY_BINDING = 'RELAY';
/** Der eine Vermittler eines Kontos ist ein einziges Durable Object mit diesem Namen. */
export const RELAY_OBJECT_NAME = 'relay';

/** Pfad, unter dem sich ein Rechner verbindet (WebSocket) bzw. nach dem Grund einer Ablehnung fragt (gewöhnlich). */
export const CONNECT_PATH = '/connect';

/**
 * Kopfzeilen der Anmeldung, nie in der Adresse: Zugangsschlüssel als `Authorization: Bearer …`, der öffentliche
 * Ed25519-Schlüssel roh in base64url, die Kennung (hex SHA-256 des Schlüssels), die Zeit in ms seit 1970 und die
 * Unterschrift (base64url) über {@link signedText}.
 */
export const LOGIN_HEADERS = {
  accessKey: 'authorization',
  publicKey: 'x-thub-key',
  id: 'x-thub-id',
  time: 'x-thub-time',
  signature: 'x-thub-signature',
} as const;

/** Wie weit die Zeit einer Unterschrift von der des Vermittlers abweichen darf, vor und zurück. */
export const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

/**
 * Das Lebenszeichen: genau dieser Text, nie Teil eines Pakets. Cloudflare beantwortet ihn mit {@link HEARTBEAT_RESPONSE},
 * ohne das Durable Object zu wecken; jeder andere Text weckte es (Ticket 59).
 */
export const HEARTBEAT_REQUEST = 'ping';
export const HEARTBEAT_RESPONSE = 'pong';

/** Länge einer Kennung im Paket: die 32 Bytes des SHA-256, roh. */
export const ID_BYTES = 32;

/** Grösster Inhalt eines Pakets (ohne die 32 Bytes der Kennung); grössere lehnt der Vermittler ab. */
export const MAX_PAYLOAD_BYTES = 4 * 1024 * 1024;

/** Ohne beantwortetes Lebenszeichen gilt ein Rechner nach dieser Zeit als verschwunden. */
export const SILENT_AFTER_MS = 150 * 1000;

/** Abstand des Alarms, der verschwundene Rechner sucht, solange mindestens zwei verbunden sind. */
export const SILENT_CHECK_MS = 120 * 1000;

/**
 * Close-Codes des Vermittlers. WebSocket erlaubt nur 1000 und 3000 bis 4999. „Ersetzt“ hat einen eigenen Code, damit
 * THub daraus keinen Dauerversuch macht: Zwei THub mit derselben Kennung verdrängten sich sonst gegenseitig.
 */
export const CLOSE_CODES = {
  normal: 1000,
  replaced: 4001,
  silent: 4002,
  /** Ticket 64: Die Verbindung zum Raum endet, weil der Raum zu ist (abgelaufen, ersetzt, geschlossen, abgelehnt). */
  roomEnded: 4010,
  /** Ticket 64: Eine Nachricht zum Raum war grösser als {@link ROOM_MAX_MESSAGE_BYTES}. */
  roomTooLarge: 4011,
} as const;

// ---------- Räume zum Koppeln (Ticket 64, Spezifikation „Koppeln“ → „Schutz“) ----------

/**
 * Pfad zum Beitreten, ohne Zugangsschlüssel: Eine solche Verbindung erreicht nur den offenen Raum, mit Nachrichten bis
 * {@link ROOM_MAX_MESSAGE_BYTES}, sieht keine Anwesenheit und endet mit dem Raum.
 */
export const JOIN_PATH = '/join';

/** Kopfzeile beim Beitreten: der Hash des Codes (hex), nie der Code selbst. */
export const ROOM_HEADER = 'x-thub-room';

/** So lange ist ein Raum offen. */
export const ROOM_LIFETIME_MS = 10 * 60 * 1000;

/** Nach so vielen falschen Codes schliesst der Vermittler den Raum. */
export const ROOM_MAX_WRONG = 20;

/** Grösste Nachricht im Raum, in Bytes (UTF-8). */
export const ROOM_MAX_MESSAGE_BYTES = 4 * 1024;

/**
 * Was der Rechner, der den Raum öffnet, dem Vermittler als Text schickt: öffnen (ersetzt jeden offenen Raum), schliessen
 * und eine Nachricht an den Beigetretenen.
 */
export type RoomRequest =
  | { type: 'room'; op: 'open'; codeHash: string }
  | { type: 'room'; op: 'close' }
  | { type: 'room'; op: 'send'; data: string };

/** Warum ein Raum zu ist. */
export type RoomClosedReason = 'expired' | 'replaced' | 'wrongCodes';

/** Was der Vermittler dem Rechner meldet, der den Raum geöffnet hat. */
export type RoomEvent =
  | { type: 'room'; event: 'opened'; expiresAt: number }
  | { type: 'room'; event: 'joined' }
  | { type: 'room'; event: 'data'; data: string }
  | { type: 'room'; event: 'left' }
  | { type: 'room'; event: 'closed'; reason: RoomClosedReason };

/** Warum ein Beitritt scheitert: kein Raum offen (oder abgelaufen), falscher Code, Code schon benutzt. */
export type JoinRefusal = 'noRoom' | 'wrongCode' | 'used';

/** Die erste Nachricht an einen Beitretenden; danach kommen die Nachrichten des Raums als Text. */
export type JoinResult = { type: 'join'; ok: true; expiresAt: number } | { type: 'join'; ok: false; reason: JoinRefusal };

/** Ein Hash eines Codes: 64 Zeichen hex, klein geschrieben (dieselbe Form wie eine Kennung). */
export const isCodeHash = isId;

/** Liest eine Anfrage zum Raum; `null` für alles andere. */
export function parseRoomRequest(text: string): RoomRequest | null {
  const raw = parseRecord(text);
  if (!raw || raw.type !== 'room') return null;
  switch (raw.op) {
    case 'open':
      return isCodeHash(raw.codeHash) ? { type: 'room', op: 'open', codeHash: raw.codeHash } : null;
    case 'close':
      return { type: 'room', op: 'close' };
    case 'send':
      return typeof raw.data === 'string' ? { type: 'room', op: 'send', data: raw.data } : null;
    default:
      return null;
  }
}

/** Liest eine Meldung zum Raum; `null` für alles andere. */
export function parseRoomEvent(text: string): RoomEvent | null {
  const raw = parseRecord(text);
  if (!raw || raw.type !== 'room') return null;
  switch (raw.event) {
    case 'opened':
      return typeof raw.expiresAt === 'number' ? { type: 'room', event: 'opened', expiresAt: raw.expiresAt } : null;
    case 'joined':
    case 'left':
      return { type: 'room', event: raw.event };
    case 'data':
      return typeof raw.data === 'string' ? { type: 'room', event: 'data', data: raw.data } : null;
    case 'closed':
      return raw.reason === 'expired' || raw.reason === 'replaced' || raw.reason === 'wrongCodes'
        ? { type: 'room', event: 'closed', reason: raw.reason }
        : null;
    default:
      return null;
  }
}

/** Liest die erste Nachricht an einen Beitretenden; `null` für alles andere. */
export function parseJoinResult(text: string): JoinResult | null {
  const raw = parseRecord(text);
  if (!raw || raw.type !== 'join') return null;
  if (raw.ok === true) return typeof raw.expiresAt === 'number' ? { type: 'join', ok: true, expiresAt: raw.expiresAt } : null;
  if (raw.reason === 'noRoom' || raw.reason === 'wrongCode' || raw.reason === 'used') {
    return { type: 'join', ok: false, reason: raw.reason };
  }
  return null;
}

/** Länge eines Texts in Bytes (UTF-8). */
export function utf8Length(text: string): number {
  return new TextEncoder().encode(text).length;
}

function parseRecord(text: string): Record<string, unknown> | null {
  try {
    const raw: unknown = JSON.parse(text);
    return isRecord(raw) ? raw : null;
  } catch {
    return null;
  }
}

/**
 * Was der Vermittler einem Rechner meldet, als JSON-Text. `hello` kommt beim Verbinden mit Version, Zeit des Vermittlers
 * und den Anwesenden; danach `joined` und `left` bei jeder Änderung, `absent`, wenn der Empfänger eines Pakets nicht
 * verbunden ist, und `tooLarge` für ein zu grosses Paket.
 */
export type RelayMessage =
  | { type: 'hello'; version: number; time: number; present: string[] }
  | { type: 'joined'; id: string }
  | { type: 'left'; id: string; reason: 'closed' | 'silent' }
  | { type: 'absent'; to: string }
  | { type: 'tooLarge'; to: string; size: number };

/**
 * Grund in der Antwort auf eine gewöhnliche Anfrage: bereit, Zugang abgelehnt, Uhr (mit der Zeit des Vermittlers),
 * Tageslimit, Fehler.
 */
export type RelayReason = 'ready' | 'access' | 'clock' | 'dailyLimit' | 'error';

/**
 * Antwort des Workers als JSON. `thubRelay` kennzeichnet sie als Antwort des Vermittlers, damit sich eine Ablehnung durch
 * einen Proxy (etwa 403 oder 407) nicht als „Zugang abgelehnt“ liest.
 */
export interface RelayReply {
  thubRelay: 1;
  reason: RelayReason;
  version: number;
  /** Zeit des Vermittlers in ms seit 1970; immer bei `clock` und `ready`. */
  time?: number;
}

/** Was unterschrieben wird: Host samt Port und Pfad (ohne Schema, weil der Worker `https` sieht, wo THub `wss` öffnet). */
export function signedText(hostAndPath: string, id: string, time: number): string {
  return `${hostAndPath}\n${id}\n${time}`;
}

const REASONS: readonly RelayReason[] = ['ready', 'access', 'clock', 'dailyLimit', 'error'];

/** Liest eine Antwort des Vermittlers; `null` für alles ohne seine Kennzeichnung oder ohne bekannten Grund. */
export function parseRelayReply(text: string): RelayReply | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(raw) || raw.thubRelay !== 1) return null;
  if (typeof raw.reason !== 'string' || !REASONS.includes(raw.reason as RelayReason)) return null;
  const reply: RelayReply = {
    thubRelay: 1,
    reason: raw.reason as RelayReason,
    version: typeof raw.version === 'number' && Number.isFinite(raw.version) ? raw.version : 0,
  };
  if (typeof raw.time === 'number' && Number.isFinite(raw.time)) reply.time = raw.time;
  return reply;
}

/** Liest eine Meldung des Vermittlers; `null` für Unbekanntes, das THub übergeht. */
export function parseRelayMessage(text: string): RelayMessage | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(raw)) return null;
  switch (raw.type) {
    case 'hello':
      if (typeof raw.version !== 'number' || typeof raw.time !== 'number' || !isIdList(raw.present)) return null;
      return { type: 'hello', version: raw.version, time: raw.time, present: raw.present };
    case 'joined':
      return isId(raw.id) ? { type: 'joined', id: raw.id } : null;
    case 'left':
      if (!isId(raw.id)) return null;
      return { type: 'left', id: raw.id, reason: raw.reason === 'silent' ? 'silent' : 'closed' };
    case 'absent':
      return isId(raw.to) ? { type: 'absent', to: raw.to } : null;
    case 'tooLarge':
      return isId(raw.to) && typeof raw.size === 'number' ? { type: 'tooLarge', to: raw.to, size: raw.size } : null;
    default:
      return null;
  }
}

/** Eine Kennung: 64 Zeichen hex, klein geschrieben. */
export function isId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

function isIdList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isId);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
