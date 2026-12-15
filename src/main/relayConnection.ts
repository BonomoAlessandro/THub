// Port Vermittler-Verbindung im Betrieb (Ticket 62, Spezifikation „Verbindung“): `WebSocket` aus `net` von Electron,
// also der Netzwerk-Teil von Chromium mit Proxy und Zertifikaten von Windows. Die Anmeldung steht in Kopfzeilen, nie in
// der Adresse. Der Port entsteht erst nach `app.whenReady()` (vorher werfen `net.WebSocket` und `fetch`) und bekommt
// die Session hineingereicht; die Frage nach dem Grund läuft über `fetch` derselben Session, damit ihr Proxy gilt
// (`net.fetch` liefe an ihm vorbei).
//
// Befunde aus Ticket 59, nach denen er gebaut ist:
// - Scheitert der Aufbau, ist `error` leer; das folgende `close` (1006) trägt im Grund einen Text von Chromium mit dem
//   Status oder einer Kennung wie `net::ERR_CONNECTION_REFUSED`, nie die Antwort selbst. Gelesen wird er nur über
//   Muster. Kam eine Antwort, fragt der Port einmal mit `fetch` nach dem Grund.
// - Chromium gibt einen Aufbau ohne Antwort erst nach 240 Sekunden auf: eigene Zeitgrenze von 20 Sekunden, für den
//   `fetch` eine eigene.
// - Auf `close` wartet er nie; gegen eine stumme Gegenseite kommt es erst nach einer Minute oder nie. Eine aufgegebene
//   Verbindung gilt sofort als beendet, ihre späteren Ereignisse übergeht er.
// - `bufferedAmount` hat keine Grenze und kein Ereignis; ab 8 MiB gibt er die Verbindung auf.
// - Close-Codes nur 1000 und 3000 bis 4999, sonst wirft `close()`.
// - Ticket 71: Läuft schon der Worker nicht mehr, weil das Tageslimit erreicht ist, antwortet Cloudflare selbst mit dem
//   Fehler 1027; auch das gilt als Tageslimit. Eine Frage nach dem Grund meldet der Port (`asked`), weil sie zählt.
//
// Lädt Electron nicht selbst; main.ts reicht `net.WebSocket`, die Session und `net.isOnline` herein.

import { parseRelayReply } from '../relay/protocol';
import type { RelayConnector, RelayEnd, RelayFailure, RelayLink, RelayLinkEvents, RelayTarget } from './remote/ports';

/** Zeitgrenze für den Aufbau. */
export const SETUP_TIMEOUT_MS = 20 * 1000;
/** Zeitgrenze für die Frage nach dem Grund. */
export const DIAGNOSE_TIMEOUT_MS = 10 * 1000;
/** Ab diesem Rückstau gibt der Port die Verbindung auf: Electron hielte ihn ohne Grenze im Hauptprozess. */
export const MAX_BUFFERED_BYTES = 8 * 1024 * 1024;

/** Ein `WebSocket` von Electron, soweit der Port ihn braucht. */
export interface ElectronWebSocket {
  binaryType: string;
  readonly readyState: number;
  readonly bufferedAmount: number;
  send(data: string | ArrayBufferView): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: 'open' | 'error', listener: () => void): void;
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
  addEventListener(type: 'close', listener: (event: { code: number; reason: string }) => void): void;
}

/** `net.WebSocket` mit der Option `session`. */
export type ElectronWebSocketClass = new (
  url: string,
  options: { headers: Record<string, string>; session: unknown },
) => ElectronWebSocket;

/** Die Session von Electron, soweit der Port sie braucht. */
export interface FetchSession {
  fetch(url: string, init: { headers: Record<string, string>; signal: AbortSignal; cache: 'no-store' }): Promise<Response>;
}

export interface RelayConnectorOptions {
  WebSocket: ElectronWebSocketClass;
  session: FetchSession;
  /** `net.isOnline()`. */
  online(): boolean;
  setupTimeoutMs?: number;
  diagnoseTimeoutMs?: number;
  maxBufferedBytes?: number;
}

const OPEN = 1;

export function createRelayConnector(options: RelayConnectorOptions): RelayConnector {
  return {
    open: (target, events) => openLink(target, events, options),
    online: () => {
      try {
        return options.online();
      } catch {
        return true;
      }
    },
  };
}

function openLink(target: RelayTarget, events: RelayLinkEvents, options: RelayConnectorOptions): RelayLink {
  const setupTimeout = options.setupTimeoutMs ?? SETUP_TIMEOUT_MS;
  const maxBuffered = options.maxBufferedBytes ?? MAX_BUFFERED_BYTES;
  /** Ereignisse des WebSocket zählen nicht mehr: Ende gemeldet, aufgegeben oder vom Port selbst beendet. */
  let done = false;
  /** Das Ende ist gemeldet oder der Besitzer hat aufgegeben: Danach meldet der Port nichts mehr. */
  let reported = false;
  let opened = false;
  let setupTimer: ReturnType<typeof setTimeout> | null = null;

  const finish = (end: RelayEnd): void => {
    if (reported) return;
    reported = true;
    done = true;
    if (setupTimer) clearTimeout(setupTimer);
    events.closed(end);
  };
  const closeSocket = (code: number, reason: string): void => {
    try {
      ws.close(validCloseCode(code), reason.slice(0, 100));
    } catch {
      // Schon zu oder nie geöffnet.
    }
  };

  let ws: ElectronWebSocket;
  try {
    ws = new options.WebSocket(target.wsUrl, { headers: target.headers, session: options.session });
    ws.binaryType = 'arraybuffer';
  } catch (err) {
    // Etwa eine ungültige Adresse; das Ende kommt wie jedes andere erst nach dem Aufruf.
    queueMicrotask(() => finish({ code: 1006, reason: String(err), failure: { kind: 'error', detail: String(err) } }));
    return { send: () => {}, bufferedAmount: () => 0, close: () => void (reported = true) };
  }

  setupTimer = setTimeout(() => {
    setupTimer = null;
    if (opened || done) return;
    finish({ code: 1006, reason: 'Zeitgrenze für den Aufbau', failure: { kind: 'timeout' } });
    closeSocket(1000, 'Zeitgrenze');
  }, setupTimeout);

  ws.addEventListener('open', () => {
    if (done) return;
    opened = true;
    if (setupTimer) clearTimeout(setupTimer);
    setupTimer = null;
    events.open();
  });
  ws.addEventListener('message', (event) => {
    if (done) return;
    const data = event.data;
    if (typeof data === 'string') events.message(data);
    else if (data instanceof ArrayBuffer) events.message(new Uint8Array(data));
    else if (ArrayBuffer.isView(data)) events.message(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  });
  // Das Ereignis `error` ist bei Electron leer; alles Wissen steckt im folgenden `close`.
  ws.addEventListener('error', () => {});
  ws.addEventListener('close', (event) => {
    if (done) return;
    if (opened) {
      finish({ code: event.code, reason: event.reason });
      return;
    }
    if (setupTimer) clearTimeout(setupTimer);
    setupTimer = null;
    void diagnose(event.reason, target, options).then(({ failure, asked }) =>
      finish({ code: event.code, reason: event.reason, failure, ...(asked ? { asked } : {}) }),
    );
  });

  return {
    send(data) {
      if (done || ws.readyState !== OPEN) return;
      if (ws.bufferedAmount > maxBuffered) {
        done = true;
        closeSocket(1000, 'Rückstau');
        // Erst nach dem Aufruf melden: Der Besitzer sendet womöglich gerade aus einem eigenen Ablauf heraus.
        queueMicrotask(() => finish({ code: 1006, reason: 'Rückstau über 8 MiB' }));
        return;
      }
      try {
        ws.send(data);
      } catch {
        // Electron wirft nur im Zustand CONNECTING; der ist hier ausgeschlossen.
      }
    },
    bufferedAmount: () => (done ? 0 : ws.bufferedAmount),
    close(code, reason) {
      if (reported) return;
      reported = true;
      if (setupTimer) clearTimeout(setupTimer);
      setupTimer = null;
      if (done) return;
      done = true;
      closeSocket(code, reason);
    },
  };
}

/** WebSocket erlaubt nur 1000 und 3000 bis 4999; alles andere würde `close()` werfen lassen. */
export function validCloseCode(code: number): number {
  return code === 1000 || (Number.isInteger(code) && code >= 3000 && code <= 4999) ? code : 1000;
}

/** Was der Grund des `close` eines gescheiterten Aufbaus verrät. */
export type CloseReasonKind =
  | { kind: 'proxy'; detail: string }
  | { kind: 'offline'; detail: string }
  /** Eine Antwort kam (Status, wenn genannt); den Grund weiss nur der Vermittler. */
  | { kind: 'answered'; status: number | null }
  /** Nichts Erkennbares, etwa ein leerer Grund. */
  | { kind: 'unknown' };

/** Kennungen von Chromium für einen Proxy, der die Verbindung nicht zulässt oder nicht erreichbar ist. */
const PROXY_ERRORS = new Set([
  'ERR_TUNNEL_CONNECTION_FAILED',
  'ERR_PROXY_CONNECTION_FAILED',
  'ERR_PROXY_AUTH_UNSUPPORTED',
  'ERR_PROXY_AUTH_REQUESTED',
  'ERR_PROXY_CERTIFICATE_INVALID',
  'ERR_MANDATORY_PROXY_CONFIGURATION_FAILED',
  'ERR_PROXY_HTTP_1_1_REQUIRED',
  'ERR_NO_SUPPORTED_PROXIES',
]);

/**
 * Liest den Grund eines gescheiterten Aufbaus, nur über Muster: Es ist ein Text von Chromium, kein festes Format
 * (Ticket 59). `net::ERR_…` ohne HTTP-Antwort heisst „kein Netz“ bzw. Proxy; „response code: NNN“ und „HTTP
 * Authentication failed“ (401 ohne Zahl) heissen, dass eine Antwort kam.
 */
export function readCloseReason(reason: string): CloseReasonKind {
  if (/proxy authentication failed/i.test(reason)) return { kind: 'proxy', detail: 'Proxy verlangt eine Anmeldung' };
  const status = /response code:\s*(\d{3})/i.exec(reason);
  if (status) return { kind: 'answered', status: Number(status[1]) };
  if (/HTTP Authentication failed/i.test(reason)) return { kind: 'answered', status: 401 };
  const net = /net::(ERR_[A-Z0-9_]+)/.exec(reason);
  if (net) {
    const code = net[1];
    if (PROXY_ERRORS.has(code)) return { kind: 'proxy', detail: code };
    // ERR_FAILED steht bei Electron neben einer Antwort mit unerwartetem Status oder falschem Handshake.
    if (code === 'ERR_FAILED') return { kind: 'answered', status: null };
    return { kind: 'offline', detail: code };
  }
  return { kind: 'unknown' };
}

/**
 * Den Grund eines gescheiterten Aufbaus ermitteln: zuerst aus dem `close`, dann einmal mit `fetch` derselben Session.
 * `asked` sagt, ob gefragt wurde; die Frage zählt wie eine Nachricht (Ticket 71).
 */
async function diagnose(
  reason: string,
  target: RelayTarget,
  options: RelayConnectorOptions,
): Promise<{ failure: RelayFailure; asked: boolean }> {
  const read = readCloseReason(reason);
  if (read.kind === 'proxy' || read.kind === 'offline') return { failure: read, asked: false };
  return { failure: await askRelay(target, options), asked: true };
}

/**
 * Ob eine Antwort ohne Kennzeichnung des Vermittlers der Fehler 1027 von Cloudflare ist (Ticket 71): Läuft schon der
 * Worker nicht mehr, weil das Tageslimit des Gratis-Angebots erreicht ist, antwortet Cloudflare selbst, als Text
 * („error code: 1027“) oder als Seite („Error 1027“). Nur diese Kennung zählt; ein Status 429 allein ist nicht sicher
 * genug und gilt als Unterbruch mit den üblichen Abständen.
 */
export function isCloudflareDailyLimit(text: string): boolean {
  return (
    /\berror code:?\s*1027\b/i.test(text) ||
    /\bError\s+1027\b/.test(text) ||
    /cf-error-code[^>]*>\s*1027\s*</i.test(text)
  );
}

/**
 * Fragt den Vermittler mit einer gewöhnlichen Anfrage und denselben Kopfzeilen nach dem Grund. Eine Antwort ohne seine
 * Kennzeichnung gilt als Fehler, bei 407 als Proxy, mit dem Fehler 1027 von Cloudflare als Tageslimit (Ticket 71).
 */
export async function askRelay(target: RelayTarget, options: RelayConnectorOptions): Promise<RelayFailure> {
  const timeout = options.diagnoseTimeoutMs ?? DIAGNOSE_TIMEOUT_MS;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const expired = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve('timeout');
    }, timeout);
  });
  try {
    const answer = await Promise.race([
      (async () => {
        const response = await options.session.fetch(target.httpUrl, {
          headers: target.headers,
          signal: controller.signal,
          cache: 'no-store',
        });
        return { status: response.status, text: await response.text() };
      })(),
      expired,
    ]);
    if (answer === 'timeout') return { kind: 'timeout' };
    const reply = parseRelayReply(answer.text);
    if (!reply) {
      if (answer.status === 407) return { kind: 'proxy', detail: 'Proxy verlangt eine Anmeldung' };
      if (answer.status >= 400 && isCloudflareDailyLimit(answer.text)) return { kind: 'dailyLimit' };
      return { kind: 'error', detail: `HTTP ${answer.status} ohne Antwort des Vermittlers` };
    }
    switch (reply.reason) {
      case 'access':
        return { kind: 'access' };
      case 'clock':
        return reply.time !== undefined ? { kind: 'clock', relayTime: reply.time } : { kind: 'error', detail: 'Uhr ohne Zeit' };
      case 'dailyLimit':
        return { kind: 'dailyLimit' };
      case 'ready':
        return { kind: 'error', detail: 'Vermittler bereit, Verbindung trotzdem abgelehnt' };
      default:
        return { kind: 'error', detail: `Vermittler meldet einen Fehler (HTTP ${answer.status})` };
    }
  } catch (err) {
    const read = readCloseReason(err instanceof Error ? err.message : String(err));
    if (read.kind === 'proxy' || read.kind === 'offline') return read;
    return { kind: 'offline', detail: err instanceof Error ? err.message : String(err) };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
