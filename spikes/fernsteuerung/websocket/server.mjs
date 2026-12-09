// Server-Seite des Spikes „WebSocket aus net“ (Ticket 59). Läuft im Runner unter Node,
// nur auf 127.0.0.1 mit zufälligen Ports. Drei Dinge:
//   - HTTP-Server mit Upgrade: Ablehnungen, Abbrüche, Echo über `ws` (mit und ohne
//     permessage-deflate) und ein roher WebSocket-Server, den der Client fernsteuert
//     (Lesen anhalten, drosseln, Close-Frame, FIN, RST, Ping, verstummen);
//   - ein kleiner HTTP-Proxy mit CONNECT und absoluten Adressen, Modus umschaltbar;
//   - Steuerung über GET /ctl?cmd=…&id=… (der Client ruft sie mit `node:http` auf,
//     also nicht über Chromium).
import http from 'node:http';
import net from 'node:net';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

export function erzeugeServer(melde) {
  const roh = new Map(); // id -> RohVerbindung
  const proxyZustand = { modus: 'ok', anfragen: [] };

  const wssMit = new WebSocketServer({ noServer: true, perMessageDeflate: true, maxPayload: 256 * 1024 * 1024 });
  const wssOhne = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 256 * 1024 * 1024 });
  for (const [name, wss] of [['echo', wssMit], ['echo-ohne', wssOhne]]) {
    wss.on('headers', (headers, req) => {
      if (req.url.includes('cookie=1')) headers.push('Set-Cookie: vom_server=ja; Path=/');
    });
    wss.on('connection', (ws, req) => {
      const sock = req.socket;
      const start = sock.bytesRead;
      melde({ q: 'server', art: `${name}-verbunden`, extensions: ws.extensions, protocol: ws.protocol });
      ws.on('ping', (d) => melde({ q: 'server', art: `${name}-ping-vom-client`, laenge: d.length }));
      ws.on('pong', (d) => melde({ q: 'server', art: `${name}-pong-vom-client`, laenge: d.length }));
      ws.on('message', (daten, binaer) => {
        const text = binaer ? null : daten.toString();
        if (text && text.startsWith('gib:')) {
          const n = Number(text.slice(4));
          melde({ q: 'server', art: `${name}-sende`, bytes: n });
          ws.send(Buffer.alloc(n, 0x61), { binary: true });
          return;
        }
        if (text && text.startsWith('zaehle')) {
          ws.send(JSON.stringify({ gelesenSeitStart: sock.bytesRead - start }));
          return;
        }
        melde({ q: 'server', art: `${name}-nachricht`, bytes: daten.length, binaer, gelesenSeitStart: sock.bytesRead - start });
        ws.send(daten, { binary: binaer });
      });
      ws.on('close', (code, grund) => melde({ q: 'server', art: `${name}-zu`, code, grund: grund.toString() }));
      ws.on('error', (e) => melde({ q: 'server', art: `${name}-fehler`, fehler: e.code || e.message }));
    });
  }

  const ablehnung = {
    401: { text: 'Unauthorized', body: { grund: 'zugang', text: 'Zugang abgelehnt' } },
    429: { text: 'Too Many Requests', body: { grund: 'tageslimit', text: 'Tageslimit erreicht' }, extra: 'Retry-After: 3600\r\n' },
    500: { text: 'Internal Server Error', body: { grund: 'fehler', text: 'Durable Object nicht erreichbar' } },
    503: { text: 'Service Unavailable', body: { grund: 'fehler', text: 'Vermittler startet' } },
  };

  const srv = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/ctl') return steuere(url, res);
    melde({ q: 'server', art: 'http-anfrage', methode: req.method, pfad: req.url, kopf: req.rawHeaders });
    const m = url.pathname.match(/^\/reject\/(\d+)(?:-(basic|bearer))?$/);
    if (m && ablehnung[m[1]]) {
      const a = ablehnung[m[1]];
      const body = JSON.stringify(a.body);
      const kopf = { 'Content-Type': 'application/json; charset=utf-8', 'X-Grund': a.body.grund };
      if (m[2]) kopf['WWW-Authenticate'] = `${m[2] === 'basic' ? 'Basic' : 'Bearer'} realm="vermittler"`;
      if (m[1] === '429') kopf['Retry-After'] = '3600';
      res.writeHead(Number(m[1]), a.text, kopf);
      return res.end(body);
    }
    if (url.pathname === '/abort') return req.socket.destroy();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ grund: 'bereit' }));
  });

  srv.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://x');
    melde({ q: 'server', art: 'upgrade', pfad: req.url, kopf: req.rawHeaders });
    socket.on('error', (e) => melde({ q: 'server', art: 'upgrade-socket-fehler', pfad: url.pathname, fehler: e.code || e.message }));
    const m = url.pathname.match(/^\/reject\/(\d+)(?:-(basic|bearer))?$/);
    if (m && ablehnung[m[1]]) {
      const a = ablehnung[m[1]];
      const body = JSON.stringify(a.body);
      const auth = m[2] === 'basic' ? 'WWW-Authenticate: Basic realm="vermittler"\r\n' : m[2] === 'bearer' ? 'WWW-Authenticate: Bearer realm="vermittler"\r\n' : '';
      socket.end(`HTTP/1.1 ${m[1]} ${a.text}\r\nContent-Type: application/json; charset=utf-8\r\nX-Grund: ${a.body.grund}\r\n${auth}${a.extra || ''}Content-Length: ${Buffer.byteLength(body)}\r\nConnection: close\r\n\r\n${body}`);
      return;
    }
    switch (url.pathname) {
      case '/abort':
        return socket.destroy();
      case '/abort-mitten':
        socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n');
        return setTimeout(() => socket.destroy(), 50);
      case '/falsch-accept':
        return socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: AAAAAAAAAAAAAAAAAAAAAAAAAAA=\r\n\r\n');
      case '/umleitung':
        return socket.end(`HTTP/1.1 302 Found\r\nLocation: /echo\r\nContent-Length: 0\r\n\r\n`);
      case '/stumm-aufbau':
        return; // nie antworten
      case '/echo':
        return wssMit.handleUpgrade(req, socket, head, (ws) => wssMit.emit('connection', ws, req));
      case '/echo-ohne':
        return wssOhne.handleUpgrade(req, socket, head, (ws) => wssOhne.emit('connection', ws, req));
    }
    const r = url.pathname.match(/^\/roh\/(.+)$/);
    if (r) {
      const id = r[1];
      const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + GUID).digest('base64');
      const proto = req.headers['sec-websocket-protocol'];
      socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n${proto ? `Sec-WebSocket-Protocol: ${proto.split(',')[0].trim()}\r\n` : ''}\r\n`);
      const v = new RohVerbindung(id, socket, head, melde, url.searchParams.get('lesen') !== 'nein');
      v.antworteClose = url.searchParams.get('close') !== 'still';
      roh.set(id, v);
      return;
    }
    socket.end('HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n');
  });

  function steuere(url, res) {
    const cmd = url.searchParams.get('cmd');
    const id = url.searchParams.get('id');
    const arg = url.searchParams.get('arg');
    let antwort = { ok: true, t: Date.now() };
    try {
      if (cmd === 'proxy-modus') { proxyZustand.modus = arg; }
      else if (cmd === 'proxy-log') { antwort.anfragen = proxyZustand.anfragen.splice(0); }
      else {
        const v = roh.get(id);
        if (!v) antwort = { ok: false, fehler: `keine rohe Verbindung ${id}` };
        else antwort = { ...antwort, ...v.befehl(cmd, arg) };
      }
    } catch (e) {
      antwort = { ok: false, fehler: String(e) };
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(antwort));
  }

  // --- Proxy ---------------------------------------------------------------
  const proxy = http.createServer((req, res) => {
    proxyZustand.anfragen.push({ t: Date.now(), methode: req.method, ziel: req.url, kopf: req.rawHeaders });
    melde({ q: 'proxy', art: 'anfrage', methode: req.method, ziel: req.url, modus: proxyZustand.modus });
    const modus = proxyZustand.modus;
    if (modus === '403') { res.writeHead(403, 'Forbidden', { 'Content-Type': 'text/plain' }); return res.end('Proxy: verboten'); }
    if (modus === '407') { res.writeHead(407, 'Proxy Authentication Required', { 'Proxy-Authenticate': 'Basic realm="spike"', 'Content-Type': 'text/plain' }); return res.end('Proxy: Anmeldung'); }
    if (modus === 'schliessen') return req.socket.destroy();
    let ziel;
    try { ziel = new URL(req.url); } catch { res.writeHead(400); return res.end(); }
    const kopf = { ...req.headers };
    delete kopf['proxy-connection'];
    const weiter = http.request({ host: ziel.hostname, port: ziel.port, path: ziel.pathname + ziel.search, method: req.method, headers: kopf }, (antw) => {
      res.writeHead(antw.statusCode, antw.statusMessage, antw.rawHeaders);
      antw.pipe(res);
    });
    weiter.on('error', () => { res.writeHead(502); res.end(); });
    req.pipe(weiter);
  });
  proxy.on('connect', (req, sock, head) => {
    proxyZustand.anfragen.push({ t: Date.now(), methode: 'CONNECT', ziel: req.url, kopf: req.rawHeaders });
    melde({ q: 'proxy', art: 'connect', ziel: req.url, modus: proxyZustand.modus });
    sock.on('error', () => {});
    const modus = proxyZustand.modus;
    if (modus === '403') return sock.end('HTTP/1.1 403 Forbidden\r\nContent-Type: text/plain\r\nContent-Length: 15\r\n\r\nProxy: verboten');
    if (modus === '407') return sock.end('HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="spike"\r\nContent-Length: 0\r\n\r\n');
    if (modus === 'schliessen') return sock.destroy();
    const [host, port] = req.url.split(':');
    const ziel = net.connect(Number(port), host, () => {
      sock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head && head.length) ziel.write(head);
      ziel.pipe(sock);
      sock.pipe(ziel);
    });
    ziel.on('error', () => sock.destroy());
    sock.on('close', () => ziel.destroy());
  });

  const alleSockets = new Set();
  for (const server of [srv, proxy]) {
    server.on('connection', (sock) => { alleSockets.add(sock); sock.on('close', () => alleSockets.delete(sock)); });
  }

  return {
    srv,
    proxy,
    roh,
    async starte() {
      await new Promise((r) => srv.listen(0, '127.0.0.1', r));
      await new Promise((r) => proxy.listen(0, '127.0.0.1', r));
      // Ein Port, auf dem niemand lauscht: kurz belegen und wieder freigeben.
      const tot = net.createServer();
      await new Promise((r) => tot.listen(0, '127.0.0.1', r));
      const totPort = tot.address().port;
      await new Promise((r) => tot.close(r));
      return { srv: srv.address().port, proxy: proxy.address().port, tot: totPort };
    },
    async stoppe() {
      for (const v of roh.values()) v.socket.destroy();
      for (const c of [...wssMit.clients, ...wssOhne.clients]) c.terminate();
      for (const sock of alleSockets) sock.destroy();
      const zu = (server) => Promise.race([new Promise((r) => server.close(r)), new Promise((r) => setTimeout(r, 2000))]);
      await zu(srv);
      await zu(proxy);
    },
  };
}

// Roher WebSocket-Server: zählt Frames ohne die Nutzdaten zu sammeln und lässt sich
// über die Steuerung anhalten, drosseln, schliessen, zurücksetzen und verstummen.
class RohVerbindung {
  constructor(id, socket, head, melde, lesen) {
    this.id = id;
    this.socket = socket;
    this.melde = melde;
    this.start = Date.now();
    this.nutzdaten = 0; // Bytes in Daten-Frames
    this.frames = { text: 0, binaer: 0, fortsetzung: 0, close: 0, ping: 0, pong: 0 };
    this.closeVomClient = null;
    this.puffer = Buffer.alloc(0);
    this.rest = 0; // restliche Nutzdaten des laufenden Daten-Frames
    this.rate = 0; // Bytes pro Sekunde, 0 = ungebremst
    this.fenster = 0;
    this.ereignisse = [];
    socket.setNoDelay(true);
    const merke = (art, daten = {}) => {
      const e = { t: Date.now(), art, ...daten };
      this.ereignisse.push(e);
      melde({ q: 'roh', id, ...e });
    };
    this.merke = merke;
    socket.on('data', (d) => this.lies(d));
    socket.on('end', () => merke('fin-vom-client'));
    socket.on('close', (fehler) => merke('socket-zu', { fehler }));
    socket.on('error', (e) => merke('socket-fehler', { fehler: e.code || e.message }));
    if (head && head.length) this.lies(head);
    if (!lesen) socket.pause();
    merke('offen', { lesen });
  }

  lies(d) {
    if (this.rate) {
      this.fenster += d.length;
      if (this.fenster >= this.rate / 4) this.socket.pause();
    }
    // Daten-Frames nur zählen, Steuer-Frames auswerten.
    let i = 0;
    while (i < d.length) {
      if (this.rest > 0) {
        const n = Math.min(this.rest, d.length - i);
        this.nutzdaten += n;
        this.rest -= n;
        i += n;
        continue;
      }
      if (this.steuer) {
        const n = Math.min(this.steuer.kopf.laenge - this.steuer.nutz.length, d.length - i);
        this.steuer.nutz = Buffer.concat([this.steuer.nutz, d.subarray(i, i + n)]);
        i += n;
        if (this.steuer.nutz.length === this.steuer.kopf.laenge) this.steuerFertig();
        continue;
      }
      this.puffer = Buffer.concat([this.puffer, d.subarray(i, Math.min(d.length, i + 14))]);
      const verbraucht = Math.min(d.length, i + 14) - i;
      const kopf = this.kopf();
      if (!kopf) { i += verbraucht; continue; }
      // Zu viel in den Puffer genommen: zurückrechnen.
      const ueber = this.puffer.length - kopf.kopfLaenge;
      i += verbraucht - ueber;
      this.puffer = Buffer.alloc(0);
      if (kopf.opcode >= 8) {
        // Steuer-Frame (<=125 Bytes): Nutzdaten sammeln, auch über Stücke hinweg.
        this.steuer = { kopf, nutz: Buffer.alloc(0) };
        if (kopf.laenge === 0) { this.steuerFertig(); }
      } else {
        if (kopf.opcode === 1) this.frames.text++;
        else if (kopf.opcode === 2) this.frames.binaer++;
        else this.frames.fortsetzung++;
        this.rest = kopf.laenge;
      }
    }
  }

  steuerFertig() {
    const { kopf, nutz } = this.steuer;
    this.steuer = null;
    for (let k = 0; k < nutz.length; k++) nutz[k] ^= kopf.maske[k % 4];
    if (kopf.opcode === 8) {
      this.frames.close++;
      const code = nutz.length >= 2 ? nutz.readUInt16BE(0) : null;
      this.closeVomClient = { code, grund: nutz.subarray(2).toString() };
      this.merke('close-frame-vom-client', this.closeVomClient);
      if (this.antworteClose) {
        // wie ein gewöhnlicher Server: Close-Frame zurück, dann TCP schliessen
        this.frame(8, nutz);
        this.socket.end();
      }
    } else if (kopf.opcode === 9) {
      this.frames.ping++;
      this.merke('ping-vom-client', { laenge: nutz.length });
      this.frame(10, nutz); // Pong wie ein normaler Server
    } else if (kopf.opcode === 10) {
      this.frames.pong++;
      this.merke('pong-vom-client', { laenge: nutz.length });
    }
  }

  kopf() {
    const b = this.puffer;
    if (b.length < 2) return null;
    const opcode = b[0] & 0x0f;
    const maskiert = (b[1] & 0x80) !== 0;
    let laenge = b[1] & 0x7f;
    let p = 2;
    if (laenge === 126) { if (b.length < 4) return null; laenge = b.readUInt16BE(2); p = 4; }
    else if (laenge === 127) { if (b.length < 10) return null; laenge = Number(b.readBigUInt64BE(2)); p = 10; }
    if (maskiert) { if (b.length < p + 4) return null; }
    const maske = maskiert ? b.subarray(p, p + 4) : Buffer.alloc(4);
    return { opcode, laenge, maske: Buffer.from(maske), kopfLaenge: p + (maskiert ? 4 : 0) };
  }

  frame(opcode, nutz) {
    const n = nutz.length;
    let kopf;
    if (n < 126) kopf = Buffer.from([0x80 | opcode, n]);
    else if (n < 65536) { kopf = Buffer.alloc(4); kopf[0] = 0x80 | opcode; kopf[1] = 126; kopf.writeUInt16BE(n, 2); }
    else { kopf = Buffer.alloc(10); kopf[0] = 0x80 | opcode; kopf[1] = 127; kopf.writeBigUInt64BE(BigInt(n), 2); }
    this.socket.write(Buffer.concat([kopf, nutz]));
  }

  stats() {
    return { gelesen: this.socket.bytesRead, nutzdaten: this.nutzdaten, frames: { ...this.frames }, closeVomClient: this.closeVomClient, geschrieben: this.socket.bytesWritten, liest: !this.socket.isPaused() };
  }

  befehl(cmd, arg) {
    const s = this.socket;
    switch (cmd) {
      case 'stats': return this.stats();
      case 'anhalten': s.pause(); this.merke('anhalten'); return this.stats();
      case 'weiter':
        this.rate = 0;
        clearInterval(this.takt);
        s.resume();
        this.merke('weiter');
        return this.stats();
      case 'drosseln': {
        this.rate = Number(arg);
        this.fenster = 0;
        clearInterval(this.takt);
        this.takt = setInterval(() => { this.fenster = 0; s.resume(); }, 250);
        s.resume();
        this.merke('drosseln', { rate: this.rate });
        return this.stats();
      }
      case 'close': {
        const [code, grund, danach] = (arg || '1000::').split(':');
        const nutz = Buffer.concat([Buffer.alloc(2), Buffer.from(grund || '')]);
        nutz.writeUInt16BE(Number(code), 0);
        this.frame(8, nutz);
        this.merke('close-frame-gesendet', { code: Number(code), grund, danach });
        if (danach === 'fin') s.end();
        return this.stats();
      }
      case 'fin': this.merke('fin-gesendet'); s.end(); return this.stats();
      case 'zerstoeren': this.merke('zerstoert'); s.destroy(); return this.stats();
      case 'rst': this.merke('rst-gesendet'); s.resetAndDestroy(); return this.stats();
      case 'ping': this.frame(9, Buffer.from(arg || 'p')); this.merke('ping-gesendet'); return this.stats();
      case 'sende': this.frame(2, Buffer.alloc(Number(arg), 0x62)); this.merke('gesendet', { bytes: Number(arg) }); return this.stats();
      case 'text': this.frame(1, Buffer.from(arg || '')); return this.stats();
      case 'stumm': s.pause(); this.merke('stumm'); return this.stats();
      case 'ereignisse': return { ereignisse: this.ereignisse };
      default: throw new Error(`unbekannter Befehl ${cmd}`);
    }
  }
}
