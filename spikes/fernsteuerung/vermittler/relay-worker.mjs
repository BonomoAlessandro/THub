// Spike zu Ticket 59: kleiner Vermittler als Cloudflare Worker mit einem Durable Object (SQLite-Speicher) und der
// WebSocket-Hibernation-API. Läuft nur lokal in miniflare (vermittler-pruefen.mjs, echo.mjs). Wegwerf-Code.
//
// Anmeldung in Kopfzeilen: Authorization: Bearer <Zugangsschlüssel>, x-thub-schluessel (Ed25519, roh, base64url),
// x-thub-kennung (hex SHA-256 des Schlüssels), x-thub-zeit (ms seit 1970), x-thub-unterschrift (base64url) über
// "<host><pfad>\n<kennung>\n<zeit>". Der Worker prüft alles, bevor das Durable Object beteiligt ist.
//
// Pakete: binär, 32 Bytes Kennung des Empfängers + Inhalt. Weitergeleitet wird mit der Kennung des Absenders an
// derselben Stelle. Text "ping" beantwortet die Laufzeit mit "pong" (setWebSocketAutoResponse).
// Steuernachrichten des Vermittlers sind JSON-Text.
//
// Nur für den Spike: Pfade unter /test/ zum Beobachten (ohne Anmeldung; im echten Vermittler gäbe es sie nicht).

import { DurableObject } from 'cloudflare:workers';

const VERSION = 'spike-1';
const MAX_SKEW_MS = 5 * 60 * 1000;
const enc = new TextEncoder();

const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (s) => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));
function fromB64url(s) {
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return new Uint8Array(0);
  }
}
const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } });

async function checkLogin(request, env) {
  const h = request.headers;
  const auth = h.get('authorization') ?? '';
  const given = enc.encode(auth.startsWith('Bearer ') ? auth.slice(7) : '');
  const expected = enc.encode(env.ZUGANG);
  // timingSafeEqual verlangt gleich lange Puffer; die Länge des Schlüssels ist kein Geheimnis.
  if (given.byteLength !== expected.byteLength || !crypto.subtle.timingSafeEqual(given, expected)) {
    return { status: 401, grund: 'zugang' };
  }
  const pub = fromB64url(h.get('x-thub-schluessel') ?? '');
  const sig = fromB64url(h.get('x-thub-unterschrift') ?? '');
  const id = h.get('x-thub-kennung') ?? '';
  const time = Number(h.get('x-thub-zeit'));
  if (pub.length !== 32 || sig.length !== 64 || !Number.isSafeInteger(time)) return { status: 401, grund: 'zugang' };
  if (toHex(await crypto.subtle.digest('SHA-256', pub)) !== id) return { status: 401, grund: 'zugang' };
  const url = new URL(request.url);
  const signed = enc.encode(`${url.host}${url.pathname}\n${id}\n${time}`);
  const key = await crypto.subtle.importKey('raw', pub, { name: 'Ed25519' }, false, ['verify']);
  if (!(await crypto.subtle.verify('Ed25519', key, sig, signed))) return { status: 401, grund: 'zugang' };
  if (Math.abs(Date.now() - time) > MAX_SKEW_MS) return { status: 401, grund: 'uhr', zeit: Date.now() };
  return { ok: true, id };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const isUpgrade = (request.headers.get('upgrade') ?? '').toLowerCase() === 'websocket';
    const stub = () => env.RELAY.get(env.RELAY.idFromName('vermittler'));

    if (url.pathname.startsWith('/test/')) {
      if (url.pathname === '/test/worker-wirft') throw new Error('absichtlich im Worker');
      if (url.pathname === '/test/status') {
        const code = Number(url.searchParams.get('code') ?? 429);
        return json(code, { grund: 'test', code, upgrade: isUpgrade }, { 'retry-after': '3600', 'x-thub-grund': 'test' });
      }
      if (url.pathname === '/test/url') return json(200, { url: request.url, host: request.headers.get('host') });
      try {
        return await stub().fetch(request);
      } catch (e) {
        return json(500, { grund: 'fehler', quelle: 'durable-object', text: String(e?.message ?? e) });
      }
    }

    if (url.pathname !== '/verbinden') return json(404, { grund: 'unbekannt' });
    let login;
    try {
      login = await checkLogin(request, env);
    } catch (e) {
      return json(500, { grund: 'fehler', quelle: 'anmeldung', text: String(e?.message ?? e) });
    }
    if (!login.ok) return json(login.status, { grund: login.grund, zeit: login.zeit, version: VERSION });
    if (!isUpgrade) return json(200, { grund: 'bereit', version: VERSION, zeit: Date.now() });

    const headers = new Headers(request.headers);
    headers.set('x-thub-geprueft', login.id);
    try {
      return await stub().fetch(new Request(request, { headers }));
    } catch (e) {
      return json(500, { grund: 'fehler', quelle: 'durable-object', text: String(e?.message ?? e) });
    }
  },
};

let moduleConstructions = 0; // lebt, solange das Isolat lebt

export class Relay extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    moduleConstructions++;
    this.instance = moduleConstructions;
    this.createdAt = Date.now();
    const sql = ctx.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS zaehler (name TEXT PRIMARY KEY, wert INTEGER NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS ereignis (nr INTEGER PRIMARY KEY AUTOINCREMENT, zeit INTEGER, art TEXT, text TEXT)');
    this.bump('konstruktor');
    this.log('konstruktor', { instanz: this.instance, websockets: ctx.getWebSockets().length });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  bump(name) {
    this.ctx.storage.sql.exec(
      'INSERT INTO zaehler (name, wert) VALUES (?, 1) ON CONFLICT(name) DO UPDATE SET wert = wert + 1',
      name,
    );
  }

  log(art, data) {
    this.ctx.storage.sql.exec('INSERT INTO ereignis (zeit, art, text) VALUES (?, ?, ?)', Date.now(), art, JSON.stringify(data));
  }

  /** Verbindung, die der Vermittler schon aufgegeben hat (verstummt oder durch eine neue ersetzt). */
  static aus(a) {
    return Boolean(a?.verstummt || a?.ersetzt);
  }

  sockets() {
    return this.ctx.getWebSockets().map((ws) => ({ ws, a: ws.deserializeAttachment() ?? {} }));
  }

  broadcast(msg, except) {
    const text = JSON.stringify(msg);
    for (const { ws, a } of this.sockets()) {
      if (ws === except || Relay.aus(a)) continue;
      try {
        ws.send(text);
      } catch (e) {
        this.log('send-fehler', { an: 'alle', text: String(e?.message ?? e) });
      }
    }
  }

  async state() {
    const sql = this.ctx.storage.sql;
    return {
      instanz: this.instance,
      modulKonstruktionen: moduleConstructions,
      erzeugtVorMs: Date.now() - this.createdAt,
      jetzt: Date.now(),
      zaehler: Object.fromEntries(sql.exec('SELECT name, wert FROM zaehler').toArray().map((r) => [r.name, r.wert])),
      alarm: await this.ctx.storage.getAlarm(),
      verbindungen: this.sockets().map(({ ws, a }) => ({
        anhang: a,
        tags: this.ctx.getTags(ws),
        autoAntwort: this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? null,
        readyState: ws.readyState,
      })),
      ereignisse: sql.exec('SELECT nr, zeit, art, text FROM ereignis ORDER BY nr DESC LIMIT 40').toArray().reverse(),
    };
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/test/zustand') return json(200, await this.state());
    if (url.pathname === '/test/do-wirft') throw new Error('absichtlich im Durable Object');
    if (url.pathname === '/test/alarm') {
      const at = Date.now() + Number(url.searchParams.get('in') ?? 3000);
      await this.ctx.storage.setAlarm(at);
      this.log('alarm-gesetzt', { at });
      return json(200, { gesetzt: at });
    }
    if (url.pathname === '/test/schliessen') {
      const id = url.searchParams.get('id');
      let n = 0;
      for (const ws of this.ctx.getWebSockets(id)) {
        ws.close(4000, 'vom Test geschlossen');
        n++;
      }
      return json(200, { geschlossen: n });
    }

    const id = request.headers.get('x-thub-geprueft');
    if (!id) return json(400, { grund: 'ohne-kennung' });
    // Gleiche Kennung: die alte Verbindung weicht (etwa nach dem Aufwachen).
    for (const old of this.ctx.getWebSockets(id)) {
      const oa = old.deserializeAttachment() ?? {};
      try {
        old.close(4001, 'ersetzt');
      } catch {}
      // Wie bei „verstummt“: Die alte Verbindung bleibt in getWebSockets(), bis TCP abbricht; deshalb merken.
      if (!Relay.aus(oa)) old.serializeAttachment({ ...oa, ersetzt: Date.now() });
      this.log('ersetzt', { id });
    }
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [id]);
    const now = Date.now();
    server.serializeAttachment({ id, verbunden: now });
    const present = [...new Set(this.sockets().filter(({ a }) => !Relay.aus(a)).map(({ a }) => a.id).filter((x) => x && x !== id))];
    server.send(JSON.stringify({ typ: 'hallo', version: VERSION, zeit: now, anwesend: present }));
    this.broadcast({ typ: 'da', id }, server);
    this.log('verbunden', { id });
    if (present.length >= 1 && this.env.AUTO_ALARM === '1') await this.ensureAlarm();
    return new Response(null, { status: 101, webSocket: client });
  }

  async ensureAlarm() {
    if ((await this.ctx.storage.getAlarm()) == null) await this.ctx.storage.setAlarm(Date.now() + Number(this.env.ALARM_MS));
  }

  /** Verschwundene Rechner: letztes beantwortetes Lebenszeichen, sonst Zeit des Verbindens. */
  checkSilent() {
    const now = Date.now();
    const limit = Number(this.env.STILL_MS);
    for (const { ws, a } of this.sockets()) {
      // Schon aufgegeben: nicht noch einmal schliessen und melden.
      if (Relay.aus(a)) continue;
      const last = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? a.verbunden;
      if (now - last > limit) {
        this.log('verstummt', { id: a.id, seitMs: now - last });
        try {
          ws.close(4002, 'verstummt');
        } catch (e) {
          this.log('close-fehler', { id: a.id, text: String(e?.message ?? e) });
        }
        // Nach close() bleibt die Verbindung in getWebSockets(), bis die Gegenseite antwortet; deshalb merken.
        ws.serializeAttachment({ ...a, verstummt: now });
        this.broadcast({ typ: 'weg', id: a.id, grund: 'verstummt' }, ws);
      }
    }
  }

  async webSocketMessage(ws, message) {
    // ZAEHLEN=0: kein Schreiben in den Speicher beim Weiterleiten (misst den Einfluss der Ausgabe-Sperre)
    if (this.env.ZAEHLEN !== '0') this.bump('nachricht');
    const me = ws.deserializeAttachment() ?? {};
    if (typeof message === 'string') {
      this.log('text', { von: me.id, text: message.slice(0, 200) });
      if (message === 'zustand') ws.send(JSON.stringify({ typ: 'zustand', ...(await this.state()) }));
      return;
    }
    this.checkSilent();
    const buf = new Uint8Array(message);
    if (buf.length < 32) return;
    const to = toHex(buf.subarray(0, 32));
    const targets = this.ctx.getWebSockets(to).filter((t) => !Relay.aus(t.deserializeAttachment()));
    if (targets.length === 0) {
      ws.send(JSON.stringify({ typ: 'nicht-da', an: to }));
      return;
    }
    const out = new Uint8Array(buf.length);
    out.set(fromHex(me.id), 0);
    out.set(buf.subarray(32), 32);
    for (const t of targets) {
      try {
        t.send(out);
        if (buf.length <= 64 && this.env.ZAEHLEN !== '0') this.log('gesendet', { an: to, bytes: buf.length, readyState: t.readyState });
      } catch (e) {
        this.log('send-fehler', { an: to, text: String(e?.message ?? e) });
        ws.send(JSON.stringify({ typ: 'nicht-da', an: to, fehler: String(e?.message ?? e) }));
      }
    }
  }

  async webSocketClose(ws, code, reason, wasClean) {
    const a = ws.deserializeAttachment() ?? {};
    this.log('close', { id: a.id, code, reason, wasClean });
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, 'tschüss');
    } catch {}
    const stillThere = this.ctx.getWebSockets(a.id).some((o) => o !== ws && !Relay.aus(o.deserializeAttachment()));
    if (!stillThere && !Relay.aus(a)) this.broadcast({ typ: 'weg', id: a.id, grund: 'getrennt' }, ws);
  }

  // Lokal (workerd unter Windows) endet eine hart abgebrochene TCP-Verbindung hier, nicht in webSocketClose.
  async webSocketError(ws, error) {
    const a = ws.deserializeAttachment() ?? {};
    this.log('error', { id: a.id, text: String(error?.message ?? error) });
    const stillThere = this.ctx.getWebSockets(a.id).some((o) => o !== ws && !Relay.aus(o.deserializeAttachment()));
    if (!stillThere && !Relay.aus(a)) this.broadcast({ typ: 'weg', id: a.id, grund: 'fehler' }, ws);
  }

  async alarm(info) {
    this.bump('alarm');
    this.log('alarm', { instanz: this.instance, retryCount: info?.retryCount ?? null });
    this.broadcast({ typ: 'alarm', instanz: this.instance, zeit: Date.now() });
    this.checkSilent();
    const live = this.sockets().filter(({ a }) => !Relay.aus(a)).length;
    if (live >= 2 && this.env.ALARM_WIEDERHOLEN === '1') await this.ctx.storage.setAlarm(Date.now() + Number(this.env.ALARM_MS));
  }
}
