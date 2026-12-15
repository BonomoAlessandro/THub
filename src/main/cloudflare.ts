// Port Cloudflare im Betrieb (Ticket 63, Spezifikation „Einrichten bei Cloudflare“): die API von Cloudflare über `fetch`
// derselben Session wie die Verbindung zum Vermittler, damit Proxy und Zertifikate von Windows gelten wie dort
// (`net.fetch` liefe an einem Proxy der Session vorbei, Ticket 59). main.ts reicht `fetch` herein; im Testmodus ist es
// ein nachgemachtes Cloudflare (cloudflareTestMode.ts). Lädt Electron nicht selbst.
//
// Gebaut nach der Doku von Cloudflare (abgerufen am 2026-12-09; die Fundstellen stehen in docs/entwicklung.md):
// - Konten: `GET /accounts` (Seiten zu höchstens 50).
// - Schlüssel prüfen: `GET /accounts/{konto}/tokens/verify` für Kontoschlüssel, wie sie die Vorlagen-Adresse erzeugt;
//   für einen Benutzerschlüssel `GET /user/tokens/verify` und danach das Konto mit `GET /accounts/{konto}` (das geht
//   unter anderem mit „Workers Scripts Read“). Gültig ist nur `status: active`.
// - `workers.dev`-Adresse des Kontos: `GET` bzw. `PUT /accounts/{konto}/workers/subdomain` mit `{ subdomain }`.
// - Worker: `GET /accounts/{konto}/workers/scripts` (Name in `id`, Stand der Migration in `migration_tag`), Hochladen
//   mit `PUT /accounts/{konto}/workers/scripts/{name}` als `multipart/form-data` mit dem Teil `metadata` (JSON) und dem
//   Modul als eigenem Teil (`application/javascript+module`, Name und Dateiname wie `main_module`).
// - Freischalten: `POST /accounts/{konto}/workers/scripts/{name}/subdomain` mit `{ enabled: true }`.
// - Jede Antwort hat `success`, `errors` (`code`, `message`), `messages` und `result`.
// Die Aufrufe für Worker nennt die Doku „deprecated“, ohne Ersatz zu nennen; nur sie beschreiben Migrationen beim
// Hochladen. Ticket 72 prüft sie in einem echten Konto.
//
// Fehler: 401 oder die Codes für einen ungültigen Schlüssel heissen „Schlüssel ungültig“, 403 „Berechtigung fehlt“,
// keine Antwort „nicht erreichbar“, alles andere „unerwartete Antwort“ mit der Meldung von Cloudflare. Kennt Cloudflare
// das Konto zu einem Benutzerschlüssel nicht, heisst das „Konto unbekannt“. Der Schlüssel steht nur in der Kopfzeile
// `Authorization`, nie in der Adresse, und nie in einem Fehler.
//
// Ticket 72 (Probelauf): Das Warten auf die erste Antwort fragt DNS über HTTPS bei Cloudflare (`cloudflare-dns.com`,
// JSON) und den Vermittler; beides ohne den Schlüssel, und die Frage an den Vermittler nennt den Grund, wenn er nicht
// antwortet.

import * as crypto from 'node:crypto';
import { parseRelayReply } from '../relay/protocol';
import {
  CloudflareError,
  scrubKey,
  type CloudflareAccount,
  type CloudflareFailure,
  type CloudflarePort,
  type CloudflareSession,
  type DnsLookup,
  type RelayAsk,
  type RelayScript,
  type RelayUpload,
} from './remote/cloudflarePort';
import { RELAY_SCRIPT_PATTERN, validAccountId } from './remote/relayDeployment';

/** Wurzel der API. */
export const CLOUDFLARE_API = 'https://api.cloudflare.com/client/v4';

/** Zeitgrenze für einen Aufruf. */
export const REQUEST_TIMEOUT_MS = 30 * 1000;
/** Zeitgrenze für das Hochladen. */
export const UPLOAD_TIMEOUT_MS = 90 * 1000;
/** Zeitgrenze für eine Frage an den Vermittler. */
export const ASK_RELAY_TIMEOUT_MS = 10 * 1000;

/**
 * DNS über HTTPS bei Cloudflare, im JSON-Format (Ticket 72). Fragt den Namen bei Cloudflare statt beim DNS dieses
 * Netzes, der eine noch fehlende Adresse bis zu einer halben Stunde lang als „gibt es nicht“ merkt.
 */
export const DNS_OVER_HTTPS = 'https://cloudflare-dns.com/dns-query';
/** Zeitgrenze für eine Frage an DNS über HTTPS. */
export const DNS_TIMEOUT_MS = 10 * 1000;

/** Konten pro Seite (das Höchste, das die Doku erlaubt) und höchstens so viele Seiten. */
const ACCOUNTS_PER_PAGE = 50;
const MAX_ACCOUNT_PAGES = 20;

/**
 * Codes, mit denen Cloudflare einen Schlüssel ablehnt, den es nicht kennt oder der keiner ist: 1000 „Invalid API Token“
 * und 6111 „Invalid format for Authorization header“. Die Doku nennt keine Liste; Ticket 72 prüft nach.
 */
const INVALID_KEY_CODES = new Set([1000, 6111]);
/**
 * 6003 „Invalid request headers“ sagt nur beim Prüfen des Schlüssels und beim Auflisten der Konten, dass der Schlüssel
 * nicht taugt; bei den anderen Aufrufen kann es eine andere Kopfzeile sein, und es bleibt eine unerwartete Antwort.
 */
const INVALID_HEADERS_CODE = 6003;

/** Wie `fetch`, soweit der Port es braucht; im Betrieb `session.fetch` von Electron. */
export type FetchLike = (url: string, init: FetchInit) => Promise<Response>;

export interface FetchInit {
  method: string;
  headers: Record<string, string>;
  body?: string | Uint8Array<ArrayBuffer>;
  signal: AbortSignal;
  cache: 'no-store';
}

export interface CloudflarePortOptions {
  fetch: FetchLike;
  requestTimeoutMs?: number;
  uploadTimeoutMs?: number;
  askRelayTimeoutMs?: number;
  dnsTimeoutMs?: number;
}

export function createCloudflarePort(options: CloudflarePortOptions): CloudflarePort {
  return {
    open: (apiKey, signal) => new Session(apiKey, signal, options),
    askRelay: (httpUrl, headers, signal) => askRelay(httpUrl, headers, signal, options),
    lookupName: (hostname, signal) => lookupName(hostname, signal, options),
    workersDevAddress: (scriptName, subdomain) => `https://${scriptName}.${subdomain}.workers.dev`,
  };
}

/** Eine Antwort von Cloudflare, gelesen. */
interface Answer {
  status: number;
  json: unknown;
}

/** Die Aufrufe eines Versuchs. Der Schlüssel steht nur in diesem Objekt und wird mit ihm verworfen. */
class Session implements CloudflareSession {
  constructor(
    private readonly apiKey: string,
    private readonly signal: AbortSignal,
    private readonly options: CloudflarePortOptions,
  ) {}

  async listAccounts(): Promise<CloudflareAccount[]> {
    const accounts: CloudflareAccount[] = [];
    for (let page = 1; page <= MAX_ACCOUNT_PAGES; page++) {
      const result = this.result(await this.request('GET', `/accounts?page=${page}&per_page=${ACCOUNTS_PER_PAGE}`), true);
      if (!Array.isArray(result)) throw this.unexpected('Die Liste der Konten fehlt.');
      for (const item of result) {
        if (isRecord(item) && typeof item.id === 'string' && validAccountId(item.id)) {
          accounts.push({ id: item.id, name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : item.id });
        }
      }
      if (result.length < ACCOUNTS_PER_PAGE) break;
    }
    return accounts;
  }

  async verifyKey(accountId: string): Promise<void> {
    const account = await this.request('GET', `/accounts/${path(accountId)}/tokens/verify`);
    const failure = this.failureOf(account, true);
    if (!failure) return this.checkActive(account);
    if (serverTrouble(account)) throw new CloudflareError(failure);
    // Kein Kontoschlüssel dieses Kontos; vielleicht ein Benutzerschlüssel.
    const user = await this.request('GET', '/user/tokens/verify');
    const userFailure = this.failureOf(user, true);
    if (userFailure) {
      if (serverTrouble(user)) throw new CloudflareError(userFailure);
      // Weder noch: Cloudflare kennt den Schlüssel nicht, oder er gehört nicht zu diesem Konto.
      throw new CloudflareError({ kind: 'invalidKey' });
    }
    this.checkActive(user);
    // Ein Benutzerschlüssel gilt für alle Konten seines Benutzers: Gibt es dieses, und darf er es sehen?
    const details = await this.request('GET', `/accounts/${path(accountId)}`);
    const detailsFailure = this.failureOf(details, true);
    if (!detailsFailure) return;
    if (details.status === 403 || details.status === 404) {
      throw new CloudflareError({ kind: 'unknownAccount', message: this.messageOf(errorsOf(details.json)) });
    }
    throw new CloudflareError(detailsFailure);
  }

  async readSubdomain(accountId: string): Promise<string | null> {
    const answer = await this.request('GET', `/accounts/${path(accountId)}/workers/subdomain`);
    // Ohne Adresse antwortet Cloudflare vermutlich mit 404; die Doku sagt es nicht (Ticket 72 prüft nach).
    if (answer.status === 404) return null;
    const result = this.result(answer);
    const subdomain = isRecord(result) ? result.subdomain : null;
    return typeof subdomain === 'string' && subdomain !== '' ? subdomain : null;
  }

  async createSubdomain(accountId: string, name: string): Promise<string> {
    const result = this.result(await this.request('PUT', `/accounts/${path(accountId)}/workers/subdomain`, json({ subdomain: name })));
    const subdomain = isRecord(result) ? result.subdomain : null;
    return typeof subdomain === 'string' && subdomain !== '' ? subdomain : name;
  }

  async listRelays(accountId: string): Promise<RelayScript[]> {
    const result = this.result(await this.request('GET', `/accounts/${path(accountId)}/workers/scripts`));
    if (!Array.isArray(result)) throw this.unexpected('Die Liste der Worker fehlt.');
    return result.flatMap((item): RelayScript[] => {
      if (!isRecord(item) || typeof item.id !== 'string' || !RELAY_SCRIPT_PATTERN.test(item.id)) return [];
      return [
        {
          name: item.id,
          migrationTag: typeof item.migration_tag === 'string' && item.migration_tag !== '' ? item.migration_tag : null,
          modifiedOn: typeof item.modified_on === 'string' ? item.modified_on : null,
        },
      ];
    });
  }

  async uploadRelay(accountId: string, upload: RelayUpload): Promise<void> {
    if (!RELAY_SCRIPT_PATTERN.test(upload.scriptName)) throw new Error(`Kein Name eines Vermittlers: ${upload.scriptName}`);
    const module = upload.metadata.main_module;
    const { body, contentType } = multipart([
      { name: 'metadata', contentType: 'application/json', content: JSON.stringify(upload.metadata) },
      { name: module, filename: module, contentType: 'application/javascript+module', content: upload.source },
    ]);
    this.result(
      await this.request('PUT', `/accounts/${path(accountId)}/workers/scripts/${path(upload.scriptName)}`, { body, contentType }, this.options.uploadTimeoutMs ?? UPLOAD_TIMEOUT_MS),
    );
  }

  async enableWorkersDev(accountId: string, scriptName: string): Promise<void> {
    this.result(
      await this.request(
        'POST',
        `/accounts/${path(accountId)}/workers/scripts/${path(scriptName)}/subdomain`,
        json({ enabled: true, previews_enabled: false }),
      ),
    );
  }

  // ---------- Hilfen ----------

  /** Ein Aufruf; wirft nur, wenn keine Antwort kam (oder abgebrochen wurde). */
  private async request(
    method: string,
    apiPath: string,
    payload?: { body: string | Uint8Array<ArrayBuffer>; contentType: string },
    timeoutMs = this.options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS,
  ): Promise<Answer> {
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = AbortSignal.any([this.signal, timeout]);
    const headers: Record<string, string> = { Authorization: `Bearer ${this.apiKey}`, Accept: 'application/json' };
    if (payload) headers['Content-Type'] = payload.contentType;
    try {
      const response = await this.options.fetch(`${CLOUDFLARE_API}${apiPath}`, {
        method,
        headers,
        body: payload?.body,
        signal,
        cache: 'no-store',
      });
      const text = await response.text();
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
      return { status: response.status, json: parsed };
    } catch (err) {
      if (this.signal.aborted) throw abortError();
      if (timeout.aborted) {
        throw new CloudflareError({ kind: 'unreachable', detail: `keine Antwort nach ${Math.round(timeoutMs / 1000)} s` });
      }
      throw new CloudflareError({ kind: 'unreachable', detail: scrubKey(errorDetail(err), this.apiKey) });
    }
  }

  /** `result` einer erfolgreichen Antwort; sonst ein Fehler. `keyCheck` wie bei {@link failureOf}. */
  private result(answer: Answer, keyCheck = false): unknown {
    const failure = this.failureOf(answer, keyCheck);
    if (failure) throw new CloudflareError(failure);
    return (answer.json as { result?: unknown }).result ?? null;
  }

  /**
   * Was an einer Antwort falsch ist; `null` für eine erfolgreiche. `keyCheck`: ein Aufruf, der den Schlüssel prüft
   * (Prüfen, Konten auflisten); nur dort heisst 6003 „Schlüssel ungültig“.
   */
  private failureOf({ status, json }: Answer, keyCheck = false): CloudflareFailure | null {
    const errors = errorsOf(json);
    const codes = errors.map((e) => e.code).filter((c): c is number => typeof c === 'number');
    if (status >= 200 && status < 300 && isRecord(json) && json.success === true) return null;
    const message = this.messageOf(errors);
    const invalidKey = codes.some((c) => INVALID_KEY_CODES.has(c) || (keyCheck && c === INVALID_HEADERS_CODE));
    if (status === 401 || invalidKey) return { kind: 'invalidKey' };
    if (status === 403) return { kind: 'permission', message };
    if (!isRecord(json)) return { kind: 'unexpected', message: `HTTP ${status} ohne Antwort von Cloudflare` };
    return { kind: 'unexpected', message: message ?? `HTTP ${status}` };
  }

  /** Die Meldungen von Cloudflare in einer Zeile, gekürzt und ohne den Schlüssel. */
  private messageOf(errors: Record<string, unknown>[]): string | null {
    const parts = errors.flatMap((e) =>
      typeof e.message === 'string' && e.message.trim()
        ? [typeof e.code === 'number' ? `${e.message.trim()} (${e.code})` : e.message.trim()]
        : [],
    );
    if (parts.length === 0) return null;
    const text = scrubKey(parts.join('; '), this.apiKey);
    return text.length > 300 ? `${text.slice(0, 299)}…` : text;
  }

  private checkActive(answer: Answer): void {
    const result = (answer.json as { result?: unknown }).result;
    if (!isRecord(result) || result.status !== 'active') throw new CloudflareError({ kind: 'invalidKey' });
  }

  private unexpected(message: string): CloudflareError {
    return new CloudflareError({ kind: 'unexpected', message });
  }
}

/**
 * Fragt den Vermittler mit einer gewöhnlichen Anfrage nach seinem Zustand (Ticket 62: `/connect` ohne Aufbau). Kam
 * keine Antwort von ihm, sagt das Ergebnis, warum (Ticket 72): Name nicht auflösbar, keine Verbindung, TLS oder eine
 * Antwort ohne seine Kennzeichnung mit ihrem Status. Der Fehler des Netzes kommt ohne die Werte der Kopfzeilen zurück.
 */
async function askRelay(
  httpUrl: string,
  headers: Record<string, string>,
  signal: AbortSignal,
  options: CloudflarePortOptions,
): Promise<RelayAsk> {
  const timeoutMs = options.askRelayTimeoutMs ?? ASK_RELAY_TIMEOUT_MS;
  const timeout = AbortSignal.timeout(timeoutMs);
  let response: Response;
  let text: string;
  try {
    response = await options.fetch(httpUrl, {
      method: 'GET',
      headers,
      signal: AbortSignal.any([signal, timeout]),
      cache: 'no-store',
    });
    text = await response.text();
  } catch (err) {
    if (!signal.aborted && timeout.aborted) {
      return { kind: 'connection', detail: `keine Antwort nach ${Math.round(timeoutMs / 1000)} s` };
    }
    let detail = errorDetail(err);
    for (const value of Object.values(headers)) if (value.length >= 8) detail = scrubKey(detail, value);
    return { kind: networkFailure(detail), detail };
  }
  const reply = parseRelayReply(text);
  return reply ? { kind: 'reply', reply } : { kind: 'http', status: response.status };
}

/**
 * Was ein Fehler des Netzes über den Grund sagt, nur über Muster (Chromium bzw. Node, kein festes Format): Name nicht
 * auflösbar, TLS, sonst keine Verbindung.
 */
export function networkFailure(detail: string): 'dns' | 'tls' | 'connection' {
  if (/ERR_NAME_NOT_RESOLVED|ERR_NAME_RESOLUTION_FAILED|ERR_DNS_|ENOTFOUND|EAI_AGAIN|EAI_NONAME/.test(detail)) return 'dns';
  if (/ERR_CERT_|ERR_SSL_|ERR_BAD_SSL|CERT_|UNABLE_TO_VERIFY|SELF_SIGNED|EPROTO|\bTLS\b|\bSSL\b/i.test(detail)) return 'tls';
  return 'connection';
}

/**
 * Ticket 72: fragt DNS über HTTPS bei Cloudflare nach den A-Einträgen eines Namens (`accept: application/dns-json`).
 * Gefunden heisst Status 0 mit mindestens einem A-Eintrag; NXDOMAIN, SERVFAIL oder keine Einträge heissen „noch nicht“;
 * keine oder eine unbrauchbare Antwort heisst „nicht erreichbar“.
 */
async function lookupName(hostname: string, signal: AbortSignal, options: CloudflarePortOptions): Promise<DnsLookup> {
  const timeoutMs = options.dnsTimeoutMs ?? DNS_TIMEOUT_MS;
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    const response = await options.fetch(`${DNS_OVER_HTTPS}?name=${encodeURIComponent(hostname)}&type=A`, {
      method: 'GET',
      headers: { accept: 'application/dns-json' },
      signal: AbortSignal.any([signal, timeout]),
      cache: 'no-store',
    });
    const text = await response.text();
    if (response.status !== 200) return { kind: 'unreachable', detail: `HTTP ${response.status}` };
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return { kind: 'unreachable', detail: 'Antwort ist kein JSON' };
    }
    if (!isRecord(body) || typeof body.Status !== 'number') return { kind: 'unreachable', detail: 'Antwort ohne Status' };
    const answers = Array.isArray(body.Answer) ? body.Answer : [];
    if (body.Status === 0 && answers.some((a) => isRecord(a) && a.type === 1)) return { kind: 'found' };
    return { kind: 'missing', status: body.Status };
  } catch (err) {
    if (!signal.aborted && timeout.aborted) return { kind: 'unreachable', detail: `keine Antwort nach ${Math.round(timeoutMs / 1000)} s` };
    return { kind: 'unreachable', detail: errorDetail(err) };
  }
}

/** Ein Teil von `multipart/form-data`. */
export interface MultipartPart {
  name: string;
  filename?: string;
  contentType: string;
  content: string;
}

/**
 * Baut `multipart/form-data` selbst, statt `FormData` an `session.fetch` zu geben: So steht fest, was ankommt, und die
 * Tests lesen genau diese Bytes.
 */
export function multipart(parts: MultipartPart[]): { body: Uint8Array<ArrayBuffer>; contentType: string } {
  let boundary: string;
  do {
    boundary = `----THubFormBoundary${crypto.randomBytes(16).toString('hex')}`;
  } while (parts.some((p) => p.content.includes(boundary)));
  const chunks = parts.map((part) => {
    const disposition = `form-data; name="${part.name}"${part.filename ? `; filename="${part.filename}"` : ''}`;
    return `--${boundary}\r\nContent-Disposition: ${disposition}\r\nContent-Type: ${part.contentType}\r\n\r\n${part.content}\r\n`;
  });
  return {
    body: new TextEncoder().encode(`${chunks.join('')}--${boundary}--\r\n`),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

/** Die Einträge von `errors` einer Antwort. */
function errorsOf(body: unknown): Record<string, unknown>[] {
  return isRecord(body) && Array.isArray(body.errors) ? body.errors.filter(isRecord) : [];
}

/** Eine Antwort, die nichts über den Schlüssel sagt: ein Fehler bei Cloudflare oder etwas anderes als JSON. */
function serverTrouble({ status, json: body }: Answer): boolean {
  return status >= 500 || !isRecord(body);
}

function json(value: unknown): { body: string; contentType: string } {
  return { body: JSON.stringify(value), contentType: 'application/json' };
}

/** Ein Teil des Pfads; Kontokennung und Name sind schon geprüft, kodiert wird trotzdem. */
function path(part: string): string {
  return encodeURIComponent(part);
}

/** Was ein Fehler des Netzes verrät: Meldung und, bei Node, der Code der Ursache. */
function errorDetail(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const cause = (err as { cause?: unknown }).cause;
  const code = isRecord(cause) && typeof cause.code === 'string' ? ` (${cause.code})` : '';
  return `${err.message}${code}`.slice(0, 200);
}

function abortError(): Error {
  return new DOMException('Das Einrichten wurde abgebrochen.', 'AbortError');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
