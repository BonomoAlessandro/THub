// Programm des Vermittlers für Cloudflare (Ticket 62, Spezifikation „Vermittler“): ein Worker und ein Durable Object mit
// SQLite-Speicher und der WebSocket-Hibernation-API, als dünne Hülle um die Regeln (rules.ts) und die Anmeldung
// (login.ts). build.mjs bündelt es zu `dist/relay/worker.js`; THub liefert die Datei mit, Teststelle 3 und `relay:dev`
// starten genau sie in `miniflare`, Ticket 63 lädt sie hoch.
//
// - Der Worker prüft Zugangsschlüssel und Unterschrift, bevor das Durable Object beteiligt ist. Jede eigene Antwort ist
//   JSON mit der Kennzeichnung `thubRelay`, auch bei eigenen Fehlern und denen des Durable Object.
// - Eine gewöhnliche Anfrage mit denselben Kopfzeilen nennt den Grund: bereit, Zugang abgelehnt, Uhr (mit der Zeit des
//   Vermittlers), Tageslimit, Fehler. Sie fragt dafür auch das Durable Object, damit dessen Limit sichtbar wird.
// - Das Lebenszeichen beantwortet die Laufzeit (`setWebSocketAutoResponse`), ohne das Durable Object zu wecken; sein
//   Alter liefert `getWebSocketAutoResponseTimestamp`. Wiederkehrendes läuft über den Alarm, nie über Zeitgeber.
// - Angaben zu einer Verbindung stehen an ihr (`serializeAttachment`), weil der Arbeitsspeicher das Ruhen nicht übersteht.
//   Auf Modulebene hält das Programm keinen Zustand; im Weg eines Pakets schreibt es nichts in den Speicher.
// - `permessage-deflate` handelt der Worker nicht aus: Die Antwort mit der Verbindung legt fest, dass es keine
//   Erweiterung gibt. Die Pakete sind ohnehin verschlüsselt und lassen sich nicht verkleinern.
//
// Bindungen im Betrieb: nur `RELAY` (das Durable Object) und das Geheimnis `ACCESS_KEY`.
//
// Nur für Teststelle 3 (test/relay/) gibt es drei weitere Bindungen; sie stecken im ausgelieferten Programm, wirken aber
// nur, wenn sie gesetzt sind. Das Einrichten bei Cloudflare (Ticket 63) und `relay:dev` setzen sie nie:
// - `TEST_HOOKS=1`: der Pfad `/test/state` ohne Anmeldung (Verbindungen, Alarm und Zähler der Konstruktor-Aufrufe und
//   der Nachrichten, die das Durable Object erreichen, in SQLite, also mit Schreibvorgängen im Weg eines Pakets) und die
//   Kopfzeile `x-thub-test-fail` für nachgestellte Fehler;
// - `TEST_SILENT_MS` und `TEST_CHECK_MS`: kürzere Fristen für verschwundene Rechner und den Alarm, nur zusammen mit
//   `TEST_HOOKS=1`.

import { DurableObject } from 'cloudflare:workers';
import { checkLogin, type RelayCrypto } from './login';
import {
  CONNECT_PATH,
  HEARTBEAT_REQUEST,
  HEARTBEAT_RESPONSE,
  RELAY_OBJECT_NAME,
  RELAY_VERSION,
  SILENT_AFTER_MS,
  SILENT_CHECK_MS,
  type RelayReason,
  type RelayReply,
} from './protocol';
import { RelayRules, type ConnectionInfo, type RelayHost } from './rules';

/** Bindungen des Workers. */
export interface RelayEnv {
  RELAY: CfDurableObjectNamespace;
  /** Der Zugangsschlüssel, als Geheimnis hinterlegt. */
  ACCESS_KEY: string;
  TEST_HOOKS?: string;
  TEST_SILENT_MS?: string;
  TEST_CHECK_MS?: string;
}

/** Die Kennung nach geprüfter Anmeldung, vom Worker an das Durable Object; ein Client kann sie nicht setzen. */
const VERIFIED_HEADER = 'x-thub-verified-id';
/**
 * Nur mit `TEST_HOOKS=1`: `worker`, `object` oder `limit` lässt Worker bzw. Durable Object scheitern, `alarm` das Setzen
 * des Alarms beim Verbinden (wie am Tageslimit).
 */
const TEST_FAIL_HEADER = 'x-thub-test-fail';
/** Wortlaut des nachgestellten Tageslimits (nur mit `TEST_HOOKS=1`). */
const TEST_LIMIT_MESSAGE = 'Exceeded allowed volume of requests in Durable Objects free tier.';

/** Antwort auf das Angebot von Erweiterungen: keine (siehe `Relay.fetch`). */
const NO_EXTENSIONS = 'none';

/** Die Status je Grund. */
const STATUS: Record<RelayReason, number> = { ready: 200, access: 401, clock: 401, dailyLimit: 429, error: 500 };

export default {
  async fetch(request: Request, env: RelayEnv): Promise<Response> {
    try {
      return await handle(request, env);
    } catch {
      // Auch eigene Fehler, etwa bei der Prüfung der Unterschrift, antworten mit Kennzeichnung; ungefangen lieferte
      // Cloudflare eine eigene Fehlerseite, `miniflare` den Stack als Text.
      return reply('error');
    }
  },
};

async function handle(request: Request, env: RelayEnv): Promise<Response> {
  const url = new URL(request.url);
  const testHooks = env.TEST_HOOKS === '1';
  if (testHooks && url.pathname === '/test/state') {
    return relayObject(env).fetch(new Request('https://relay/test/state'));
  }
  if (url.pathname !== CONNECT_PATH) return reply('error', { status: 404 });
  const fail = testHooks ? request.headers.get(TEST_FAIL_HEADER) : null;
  if (fail === 'worker') throw new Error('nachgestellter Fehler im Worker');

  const login = await checkLogin(
    { header: (name) => request.headers.get(name), hostAndPath: `${url.host}${url.pathname}` },
    env.ACCESS_KEY ?? '',
    Date.now(),
    webCrypto(),
  );
  if (!login.ok) return login.reason === 'clock' ? reply('clock', { time: login.time }) : reply('access');

  const upgrade = (request.headers.get('upgrade') ?? '').toLowerCase() === 'websocket';
  const headers = new Headers(upgrade ? request.headers : undefined);
  headers.set(VERIFIED_HEADER, login.id);
  if (fail) headers.set(TEST_FAIL_HEADER, fail);
  else headers.delete(TEST_FAIL_HEADER);
  let response: Response;
  try {
    response = await relayObject(env).fetch(
      upgrade ? new Request(request, { headers }) : new Request('https://relay/ready', { headers }),
    );
  } catch (err) {
    return reply(isDailyLimit(err) ? 'dailyLimit' : 'error');
  }
  if (upgrade) return response;
  return response.ok ? reply('ready', { time: Date.now() }) : reply('error');
}

/** Eine eigene Antwort als JSON mit Kennzeichnung. */
function reply(reason: RelayReason, extra: { status?: number; time?: number } = {}): Response {
  const body: RelayReply = { thubRelay: 1, reason, version: RELAY_VERSION };
  if (extra.time !== undefined) body.time = extra.time;
  return new Response(JSON.stringify(body), {
    status: extra.status ?? STATUS[reason],
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/**
 * Ob das Durable Object am Gratis-Angebot scheiterte. Der genaue Wortlaut bei Cloudflare ist lokal nicht prüfbar; er
 * nennt nach der Doku das Gratis-Angebot („free tier“) bzw. ein überschrittenes Limit. Ticket 71 und 72 prüfen nach.
 */
export function isDailyLimit(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /free tier|daily limit|exceeded allowed/i.test(message);
}

function relayObject(env: RelayEnv): CfDurableObjectStub {
  return env.RELAY.get(env.RELAY.idFromName(RELAY_OBJECT_NAME));
}

/** Web Crypto von Cloudflare; `timingSafeEqual` ist eine Erweiterung von Cloudflare. */
function webCrypto(): RelayCrypto {
  const subtle = crypto.subtle as SubtleCrypto & { timingSafeEqual(a: BufferSource, b: BufferSource): boolean };
  return {
    sha256: async (data) => new Uint8Array(await subtle.digest('SHA-256', bufferOf(data))),
    async verifyEd25519(publicKey, signature, data) {
      try {
        const key = await subtle.importKey('raw', bufferOf(publicKey), { name: 'Ed25519' }, false, ['verify']);
        return await subtle.verify('Ed25519', key, bufferOf(signature), bufferOf(data));
      } catch {
        return false;
      }
    },
    timingSafeEqual: (a, b) => subtle.timingSafeEqual(bufferOf(a), bufferOf(b)),
  };
}

/** Die Bytes als eigener `ArrayBuffer`, wie ihn Web Crypto verlangt. */
function bufferOf(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer as ArrayBuffer;
}

/** Was workerd global anbietet und DOM nicht kennt. */
interface CfGlobals {
  WebSocketPair: new () => { 0: CfWebSocket; 1: CfWebSocket };
  WebSocketRequestResponsePair: new (request: string, response: string) => unknown;
}

function cfGlobals(): CfGlobals {
  return globalThis as unknown as CfGlobals;
}

/** Der Vermittler: das eine Durable Object, das alle Verbindungen eines Kontos hält. */
export class Relay extends DurableObject<RelayEnv> {
  constructor(ctx: CfDurableObjectState, env: RelayEnv) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new (cfGlobals().WebSocketRequestResponsePair)(HEARTBEAT_REQUEST, HEARTBEAT_RESPONSE));
    if (env.TEST_HOOKS === '1') testCount(ctx, 'constructions');
  }

  async fetch(request: Request): Promise<Response> {
    const testHooks = this.env.TEST_HOOKS === '1';
    const fail = testHooks ? request.headers.get(TEST_FAIL_HEADER) : null;
    if (fail === 'limit') throw new Error(TEST_LIMIT_MESSAGE);
    if (fail === 'object') throw new Error('nachgestellter Fehler im Durable Object');
    const url = new URL(request.url);
    if (testHooks && url.pathname === '/test/state') return testState(this.ctx);
    if (url.pathname === '/ready') return new Response(null, { status: 204 });

    const id = request.headers.get(VERIFIED_HEADER);
    if (!id || (request.headers.get('upgrade') ?? '').toLowerCase() !== 'websocket') {
      return new Response(null, { status: 400 });
    }
    const now = Date.now();
    const rules = this.rules();
    // Der Alarm vor dem Annehmen: Scheitert er (etwa am Tageslimit), ist noch keine Verbindung angenommen und niemandem
    // gemeldet; sonst bliebe eine, die andere als anwesend sehen. Der Schreibvorgang hält `hello` und `joined` kurz auf;
    // das betrifft nur das Verbinden, nie den Weg eines Pakets, und nur, wenn noch kein Alarm gesetzt ist.
    if (rules.alarmWantedFor(id, now)) {
      if (fail === 'alarm') throw new Error(TEST_LIMIT_MESSAGE);
      if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(now + this.checkMs());
    }
    const pair = new (cfGlobals().WebSocketPair)();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server, [id]);
    try {
      rules.accept(server, id, now);
    } catch (err) {
      // Nichts Angenommenes zurücklassen: schliessen und als beendet führen, die anderen erfahren es.
      rules.disconnected(server, now);
      try {
        server.close(1000, 'Fehler');
      } catch {
        // Schon zu.
      }
      throw err;
    }
    // Ohne die Kopfzeile handelte die Laufzeit `permessage-deflate` selbst aus, sobald der Client es anbietet (Chromium
    // tut das immer). Mit ihr gilt, was die Antwort nennt; eine Erweiterung, die niemand kennt, ergibt keine, und die
    // Laufzeit lässt die Kopfzeile in der Antwort an den Client weg (gemessen in miniflare; Ticket 72 prüft Cloudflare).
    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: { 'sec-websocket-extensions': NO_EXTENSIONS },
    } as ResponseInit);
  }

  webSocketMessage(ws: CfWebSocket, message: string | ArrayBuffer): void {
    if (this.env.TEST_HOOKS === '1') testCount(this.ctx, 'messages');
    this.rules().message(ws, message, Date.now());
  }

  webSocketClose(ws: CfWebSocket, code: number): void {
    this.rules().disconnected(ws, Date.now());
    try {
      ws.close(code === 1000 || (code >= 3000 && code <= 4999) ? code : 1000, '');
    } catch {
      // Schon zu.
    }
  }

  // Lokal (workerd unter Windows) endet eine hart abgebrochene Verbindung hier, nicht in webSocketClose (Ticket 59).
  webSocketError(ws: CfWebSocket): void {
    this.rules().disconnected(ws, Date.now());
  }

  async alarm(): Promise<void> {
    const now = Date.now();
    if (this.rules().alarm(now).again) await this.ctx.storage.setAlarm(now + this.checkMs());
  }

  private rules(): RelayRules<CfWebSocket> {
    const silent = this.env.TEST_HOOKS === '1' ? positive(this.env.TEST_SILENT_MS) : null;
    return new RelayRules(socketHost(this.ctx), { silentAfterMs: silent ?? SILENT_AFTER_MS });
  }

  private checkMs(): number {
    return (this.env.TEST_HOOKS === '1' ? positive(this.env.TEST_CHECK_MS) : null) ?? SILENT_CHECK_MS;
  }
}

/** Die Verbindungen des Durable Object für die Regeln. */
function socketHost(ctx: CfDurableObjectState): RelayHost<CfWebSocket> {
  return {
    sockets: (id) => (id === undefined ? ctx.getWebSockets() : ctx.getWebSockets(id)),
    info: (ws) => readInfo(ws.deserializeAttachment()),
    setInfo(ws, info) {
      try {
        ws.serializeAttachment(info);
      } catch {
        // Eine beendete Verbindung nimmt keinen Anhang mehr; sie zählt ohnehin nicht mehr.
      }
    },
    lastHeartbeat: (ws) => ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? null,
    send(ws, data) {
      try {
        ws.send(data);
        return true;
      } catch {
        return false;
      }
    },
    close(ws, code, reason) {
      try {
        ws.close(code, reason);
      } catch {
        // Schon zu.
      }
    },
  };
}

/** Der Anhang einer Verbindung, geprüft; `null` für alles Unbrauchbare. */
function readInfo(raw: unknown): ConnectionInfo | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.connectedAt !== 'number') return null;
  const info: ConnectionInfo = { id: r.id, connectedAt: r.connectedAt };
  if (typeof r.silentAt === 'number') info.silentAt = r.silentAt;
  if (typeof r.replacedAt === 'number') info.replacedAt = r.replacedAt;
  if (typeof r.endedAt === 'number') info.endedAt = r.endedAt;
  return info;
}

function positive(text: string | undefined): number | null {
  const n = Number(text);
  return text && Number.isFinite(n) && n > 0 ? n : null;
}

// ---------- nur mit TEST_HOOKS=1 ----------

/**
 * Zählt in SQLite, damit Teststelle 3 das Ruhen sieht (`constructions`) und was das Durable Object erreicht
 * (`messages`; das Lebenszeichen nie). Schreibt im Weg eines Pakets, deshalb nur hier.
 */
function testCount(ctx: CfDurableObjectState, name: 'constructions' | 'messages'): void {
  const sql = ctx.storage.sql;
  sql.exec('CREATE TABLE IF NOT EXISTS test_counter (name TEXT PRIMARY KEY, value INTEGER NOT NULL)');
  sql.exec('INSERT INTO test_counter (name, value) VALUES (?, 1) ON CONFLICT(name) DO UPDATE SET value = value + 1', name);
}

/** Zustand für Teststelle 3: Zähler, Alarm und die Verbindungen samt Anhang und Lebenszeichen. */
async function testState(ctx: CfDurableObjectState): Promise<Response> {
  ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS test_counter (name TEXT PRIMARY KEY, value INTEGER NOT NULL)');
  const counters = Object.fromEntries(
    ctx.storage.sql.exec('SELECT name, value FROM test_counter').toArray().map((r) => [r.name, r.value]),
  );
  const state = {
    constructions: typeof counters.constructions === 'number' ? counters.constructions : 0,
    messages: typeof counters.messages === 'number' ? counters.messages : 0,
    alarm: await ctx.storage.getAlarm(),
    now: Date.now(),
    sockets: ctx.getWebSockets().map((ws) => ({
      info: readInfo(ws.deserializeAttachment()),
      tags: ctx.getTags(ws),
      lastHeartbeat: ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? null,
      readyState: ws.readyState,
    })),
  };
  return new Response(JSON.stringify(state), { headers: { 'content-type': 'application/json; charset=utf-8' } });
}
