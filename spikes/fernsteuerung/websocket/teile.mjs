// Die eigentlichen Prüfungen im Electron-Hauptprozess. Jede Funktion `teil_<name>`
// schreibt ihre Beobachtungen als Zeilen über `aus` (der Runner sammelt sie).
import { app, net, session } from 'electron';
import http from 'node:http';
import crypto from 'node:crypto';

let cfg;
let aus;
const S = () => `127.0.0.1:${cfg.ports.srv}`;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const b64 = (n) => crypto.randomBytes(n).toString('base64');

export async function lauf(c, a, vorReady) {
  cfg = c;
  aus = a;
  if (cfg.teil === 'vorready') return teil_vorready(vorReady);
  await app.whenReady();
  aus({ art: 'ready', versionen: { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node }, online: net.online, isOnline: net.isOnline() });
  const f = { ablehnung: teil_ablehnung, kopfzeilen: teil_kopfzeilen, rueckstau: teil_rueckstau, getrennt: teil_getrennt, proxy: teil_proxy, ende: teil_ende, still: teil_still, aufbau: teil_aufbau, diagnose: teil_diagnose, proxywahl: teil_proxywahl }[cfg.teil];
  if (!f) throw new Error(`unbekannter Teil ${cfg.teil}`);
  await f();
}

// ---------------------------------------------------------------- Hilfen

function ctl(cmd, id = '', arg = '') {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: cfg.ports.srv, agent: false, path: `/ctl?cmd=${encodeURIComponent(cmd)}&id=${encodeURIComponent(id)}&arg=${encodeURIComponent(arg)}` }, (r) => {
      let b = '';
      r.on('data', (d) => (b += d));
      r.on('end', () => res(JSON.parse(b)));
    }).on('error', rej);
  });
}

const EVENT_FELDER = new Set(['type', 'target', 'currentTarget', 'srcElement', 'eventPhase', 'bubbles', 'cancelable', 'defaultPrevented', 'composed', 'isTrusted', 'timeStamp', 'returnValue', 'cancelBubble', 'NONE', 'CAPTURING_PHASE', 'AT_TARGET', 'BUBBLING_PHASE', 'composedPath', 'initEvent', 'preventDefault', 'stopImmediatePropagation', 'stopPropagation']);

function beschreibe(e) {
  const o = { type: e.type, klasse: e.constructor?.name };
  for (const k of ['code', 'reason', 'wasClean', 'message', 'error', 'data']) {
    try {
      const v = e[k];
      if (v === undefined) continue;
      if (k === 'data') { o.datenTyp = typeof v; continue; }
      o[k] = v instanceof Error ? { name: v.name, message: v.message, code: v.code } : (v !== null && typeof v === 'object' ? String(v) : v);
    } catch (err) {
      o[k] = `wirft: ${err.message}`;
    }
  }
  const weitere = [];
  for (const k in e) if (!EVENT_FELDER.has(k)) weitere.push(k);
  o.felder = weitere;
  return o;
}

function beobachte(ws, fall, { leise = false } = {}) {
  const t0 = Date.now();
  let aufOffen;
  let aufZu;
  const b = { t0, ereignisse: [] };
  b.offen = new Promise((r) => (aufOffen = r));
  b.zu = new Promise((r) => (aufZu = r));
  b.nachrichten = [];
  for (const typ of ['open', 'error', 'close', 'message']) {
    ws.addEventListener(typ, (e) => {
      const d = { fall, art: `ws-${typ}`, nachMs: Date.now() - t0, readyState: ws.readyState, buffered: ws.bufferedAmount };
      if (typ === 'message') {
        const v = e.data;
        d.datenTyp = typeof v === 'string' ? 'string' : v?.constructor?.name;
        d.laenge = typeof v === 'string' ? v.length : (v?.byteLength ?? v?.size);
        if (typeof v === 'string' && v.length < 300) d.text = v;
        b.nachrichten.push(d);
        if (b.aufNachricht) b.aufNachricht(d);
        if (leise) return;
      } else {
        d.ereignis = beschreibe(e);
        if (typ === 'open') { d.extensions = ws.extensions; d.protocol = ws.protocol; d.url = ws.url; d.binaryType = ws.binaryType; }
      }
      b.ereignisse.push(d);
      aus(d);
      if (typ === 'open') aufOffen(true);
      if (typ === 'close') { aufOffen(false); aufZu(d); }
    });
  }
  b.naechsteNachricht = () => new Promise((r) => (b.aufNachricht = (d) => { b.aufNachricht = null; r(d); }));
  return b;
}

function mitFrist(p, ms) {
  return Promise.race([p, pause(ms).then(() => ({ zeitueberschritten: ms }))]);
}

async function holeMitFetch(fall, url, init, f = net.fetch) {
  const t0 = Date.now();
  try {
    const res = await f(url, { ...init, signal: AbortSignal.timeout(10000) });
    const body = await res.text();
    const d = { fall, art: 'fetch', nachMs: Date.now() - t0, status: res.status, statusText: res.statusText, kopf: Object.fromEntries(res.headers), body: body.slice(0, 300) };
    aus(d);
    return d;
  } catch (e) {
    const d = { fall, art: 'fetch-fehler', nachMs: Date.now() - t0, name: e.name, message: e.message, cause: e.cause ? String(e.cause) : undefined };
    aus(d);
    return d;
  }
}

function speicher() {
  const m = process.memoryUsage();
  const prozesse = app.getAppMetrics().map((p) => ({ typ: p.type, name: p.name, mb: Math.round(p.memory.workingSetSize / 1024) }));
  return { hauptRssMb: Math.round(m.rss / 1048576), hauptExternMb: Math.round(m.external / 1048576), hauptArrayBuffersMb: Math.round(m.arrayBuffers / 1048576), prozesse };
}

const MiB = 1024 * 1024;

// ---------------------------------------------------------------- Teil 1: Ablehnung

async function teil_ablehnung() {
  const kopf = { 'X-THub-Zugang': b64(32), Authorization: `Bearer ${b64(32)}` };
  const faelle = [
    ['401', `ws://${S()}/reject/401`],
    ['429', `ws://${S()}/reject/429`],
    ['500', `ws://${S()}/reject/500`],
    ['503', `ws://${S()}/reject/503`],
    ['abbruch', `ws://${S()}/abort`],
    ['abbruch-mitten', `ws://${S()}/abort-mitten`],
    ['falsch-accept', `ws://${S()}/falsch-accept`],
    ['umleitung', `ws://${S()}/umleitung`],
    ['niemand', `ws://127.0.0.1:${cfg.ports.tot}/reject/401`],
  ];
  for (const [fall, url] of faelle) {
    const ws = new net.WebSocket(url, { headers: kopf });
    const b = beobachte(ws, fall);
    const r = await mitFrist(b.zu, 15000);
    if (r.zeitueberschritten) aus({ fall, art: 'kein-close', nachMs: r.zeitueberschritten });
    await holeMitFetch(fall, url.replace('ws://', 'http://'), { headers: kopf });
  }
  // 401 mit WWW-Authenticate: zuerst ohne, dann mit Handler für app 'login'
  for (const art of ['basic', 'bearer']) {
    const url = `ws://${S()}/reject/401-${art}`;
    const ws = new net.WebSocket(url, { headers: kopf });
    const b = beobachte(ws, `401-${art}-ohne-login-handler`);
    const r = await mitFrist(b.zu, 15000);
    if (r.zeitueberschritten) aus({ fall: `401-${art}-ohne-login-handler`, art: 'kein-close', nachMs: r.zeitueberschritten });
    await holeMitFetch(`401-${art}-ohne-login-handler`, url.replace('ws://', 'http://'), { headers: kopf });
  }
  const login = (ev, wc, details, authInfo, cb) => {
    aus({ fall: 'login-ereignis', art: 'app-login', webContents: wc ? 'ja' : null, url: details?.url, authInfo });
    ev.preventDefault();
    cb(); // ohne Anmeldedaten abbrechen
  };
  app.on('login', login);
  for (const art of ['basic', 'bearer']) {
    const url = `ws://${S()}/reject/401-${art}`;
    const ws = new net.WebSocket(url, { headers: kopf });
    const b = beobachte(ws, `401-${art}-mit-login-handler`);
    const r = await mitFrist(b.zu, 15000);
    if (r.zeitueberschritten) aus({ fall: `401-${art}-mit-login-handler`, art: 'kein-close', nachMs: r.zeitueberschritten });
    await holeMitFetch(`401-${art}-mit-login-handler`, url.replace('ws://', 'http://'), { headers: kopf });
  }
  app.off('login', login);
  // Kann net.fetch die Kopfzeilen eines Upgrades mitschicken? (Dann träfe es denselben Zweig.)
  await holeMitFetch('fetch-mit-upgrade-kopf', `http://${S()}/reject/401`, {
    headers: { ...kopf, Upgrade: 'websocket', Connection: 'Upgrade', 'Sec-WebSocket-Key': b64(16), 'Sec-WebSocket-Version': '13' },
  });
  // Aufbau, auf den der Server nie antwortet: 10 s warten, dann close() im Zustand CONNECTING.
  {
    const ws = new net.WebSocket(`ws://${S()}/stumm-aufbau`, { headers: kopf });
    const b = beobachte(ws, 'stumm-aufbau');
    const r = await mitFrist(b.zu, 10000);
    aus({ fall: 'stumm-aufbau', art: 'nach-10s', ergebnis: r.zeitueberschritten ? 'noch kein Ereignis' : 'close', readyState: ws.readyState });
    if (r.zeitueberschritten) {
      const t = Date.now();
      ws.close();
      aus({ fall: 'stumm-aufbau', art: 'close-aufgerufen', readyStateDanach: ws.readyState });
      const z = await mitFrist(b.zu, 10000);
      aus({ fall: 'stumm-aufbau', art: 'nach-close', msBisClose: z.zeitueberschritten ? null : Date.now() - t });
    }
  }
  // send() im Zustand CONNECTING
  {
    const ws = new net.WebSocket(`ws://${S()}/echo`);
    try { ws.send('zu früh'); aus({ fall: 'send-connecting', art: 'kein-fehler' }); } catch (e) { aus({ fall: 'send-connecting', art: 'wirft', name: e.name, message: e.message }); }
    const b = beobachte(ws, 'send-connecting');
    await b.offen;
    ws.close();
    await b.zu;
  }
}

// Optional lang: Gibt Chromium einen Aufbau, auf den nie eine Antwort kommt, von selbst auf?
async function teil_aufbau() {
  const ws = new net.WebSocket(`ws://${S()}/stumm-aufbau`);
  const b = beobachte(ws, 'stumm-aufbau-lang');
  const r = await mitFrist(b.zu, (cfg.optionen.aufbauSek || 300) * 1000);
  aus({ fall: 'stumm-aufbau-lang', art: 'ende', ergebnis: r.zeitueberschritten ? `kein Ereignis in ${r.zeitueberschritten / 1000} s` : 'close', readyState: ws.readyState });
}

// ---------------------------------------------------------------- Teil 2: Kopfzeilen

async function versuche(fall, url, opts, { nachOffen } = {}) {
  let ws;
  try {
    ws = new net.WebSocket(url, opts);
  } catch (e) {
    aus({ fall, art: 'konstruktor-wirft', name: e.name, message: e.message });
    return null;
  }
  const b = beobachte(ws, fall);
  const offen = await mitFrist(b.offen, 10000);
  if (offen === true && nachOffen) await nachOffen(ws, b);
  if (ws.readyState === 1) ws.close(1000, 'fertig');
  await mitFrist(b.zu, 10000);
  return b;
}

async function teil_kopfzeilen() {
  const kopf = {
    'X-THub-Zugang': b64(32), // 44 Zeichen
    'X-THub-Signatur': b64(150), // 200 Zeichen
    'X-THub-Kennung': crypto.randomBytes(32).toString('hex'),
    Authorization: `Bearer ${b64(32)}`,
  };
  aus({ fall: 'standard', art: 'gesendet', laengen: Object.fromEntries(Object.entries(kopf).map(([k, v]) => [k, v.length])) });
  await versuche('standard', `ws://${S()}/echo`, { headers: kopf });

  for (const kb of [8, 32, 128]) {
    await versuche(`gross-${kb}kb`, `ws://${S()}/echo-ohne`, { headers: { 'X-Gross': b64(Math.floor(kb * 1024 * 0.75)) } });
  }

  const ueberschreiben = {
    'User-Agent': 'THub/0.9.1 Fernsteuerung',
    Origin: 'https://fremd.example',
    Cookie: 'aus_kopf=1',
    Host: 'falsch.example',
    'Sec-WebSocket-Extensions': 'x-nichts',
    'Sec-WebSocket-Protocol': 'thub.v1',
    'Sec-WebSocket-Key': 'AAAAAAAAAAAAAAAAAAAAAA==',
    Connection: 'keep-alive',
    'Accept-Encoding': 'identity',
    'Accept-Language': 'de-CH',
    'Cache-Control': 'max-age=0',
  };
  for (const [k, v] of Object.entries(ueberschreiben)) {
    await versuche(`kopf-${k}`, `ws://${S()}/echo-ohne`, { headers: { [k]: v } });
  }
  await versuche('origin-option', `ws://${S()}/echo-ohne`, { origin: 'https://thub.local' });
  for (const [fall, k, v] of [['kopf-zeilenumbruch', 'X-Boese', 'a\r\nX-Injiziert: 1'], ['kopf-name-leer', '', 'x'], ['kopf-umlaut', 'X-Name', 'Zürich']]) {
    await versuche(fall, `ws://${S()}/echo-ohne`, { headers: { [k]: v } });
  }

  // Cookies
  const ses = session.fromPartition('spike-kekse');
  await ses.cookies.set({ url: `http://${S()}/`, name: 'probe', value: 'eins' });
  await versuche('kekse-standard', `ws://${S()}/echo-ohne`, { session: ses });
  await versuche('kekse-useSessionCookies', `ws://${S()}/echo-ohne?cookie=1`, { session: ses, useSessionCookies: true });
  const kekse = await ses.cookies.get({});
  aus({ fall: 'kekse-nachher', art: 'cookies', namen: kekse.map((c) => `${c.name}=${c.value}`) });
  await versuche('kekse-setcookie-ohne-use', `ws://${S()}/echo-ohne?cookie=1`, { session: session.fromPartition('spike-kekse-2') });
  aus({ fall: 'kekse-setcookie-ohne-use', art: 'cookies', namen: (await session.fromPartition('spike-kekse-2').cookies.get({})).map((c) => `${c.name}=${c.value}`) });

  // Unterprotokolle
  await versuche('protokoll-zweites-argument', `ws://${S()}/echo-ohne`, ['thub.v1', 'thub.v0']);
  await versuche('protokoll-option', `ws://${S()}/echo-ohne`, { protocols: ['thub.v1'], headers: { 'X-A': '1' } });

  // permessage-deflate: Wie viel geht wirklich über die Leitung?
  for (const pfad of ['echo', 'echo-ohne']) {
    await versuche(`deflate-${pfad}`, `ws://${S()}/${pfad}`, {}, {
      nachOffen: async (ws, b) => {
        const text = 'Hallo Welt, das ist eine Ausgabe von Claude. '.repeat(6000).slice(0, 262144);
        const zufall = crypto.randomBytes(262144);
        for (const [name, daten] of [['text-256k', text], ['zufall-256k', zufall], ['text-klein-80', 'x'.repeat(80)]]) {
          const vor = b.naechsteNachricht();
          ws.send('zaehle');
          const z0 = JSON.parse((await vor).text).gelesenSeitStart;
          const echo = b.naechsteNachricht();
          ws.send(daten);
          await echo;
          const nach = b.naechsteNachricht();
          ws.send('zaehle');
          const z1 = JSON.parse((await nach).text).gelesenSeitStart;
          aus({ fall: `deflate-${pfad}`, art: 'leitung', nachricht: name, nutzBytes: typeof daten === 'string' ? Buffer.byteLength(daten) : daten.length, leitungsBytes: z1 - z0 - 0 });
        }
      },
    });
  }
  // Datentypen der Nachrichten
  await versuche('datentypen', `ws://${S()}/echo-ohne`, {}, {
    nachOffen: async (ws, b) => {
      let n = b.naechsteNachricht(); ws.send('text'); await n;
      n = b.naechsteNachricht(); ws.send(Buffer.from([1, 2, 3])); await n;
      n = b.naechsteNachricht(); ws.send(new Uint8Array([4, 5])); await n;
      ws.binaryType = 'arraybuffer';
      n = b.naechsteNachricht(); ws.send(Buffer.from([6])); await n;
    },
  });
}

// ---------------------------------------------------------------- Teil 3: Rückstau

async function oeffneRoh(id, abfrage = '') {
  const ws = new net.WebSocket(`ws://${S()}/roh/${id}${abfrage}`);
  const b = beobachte(ws, id, { leise: true });
  const ok = await mitFrist(b.offen, 10000);
  if (ok !== true) throw new Error(`roh ${id} nicht offen`);
  return { ws, b };
}

async function wartebisLeer(ws, maxMs, takt = 1) {
  const t0 = performance.now();
  while (ws.bufferedAmount > 0 && performance.now() - t0 < maxMs) await pause(takt);
  return { leer: ws.bufferedAmount === 0, ms: Math.round(performance.now() - t0) };
}

async function teil_rueckstau() {
  // R0: Übergabe an das Netz bei einem lesenden Server
  {
    const { ws, b } = await oeffneRoh('r0');
    for (const groesse of [1024, 64 * 1024, MiB, 16 * MiB]) {
      const vor = ws.bufferedAmount;
      ws.send(Buffer.alloc(groesse, 1));
      const direkt = ws.bufferedAmount;
      const leer = await wartebisLeer(ws, 20000);
      await pause(200);
      const s = await ctl('stats', 'r0');
      aus({ fall: 'r0-uebergabe', art: 'messung', groesse, vor, direktNachSend: direkt, ...leer, serverNutzdaten: s.nutzdaten });
    }
    ws.close(); await mitFrist(b.zu, 5000);
  }

  // R1: Server liest gar nicht. Ab wann wächst bufferedAmount?
  {
    const { ws, b } = await oeffneRoh('r1', '?lesen=nein&close=still');
    const stueck = Buffer.alloc(16 * 1024, 2);
    let gesendet = 0;
    const proben = [];
    const t0 = performance.now();
    let letzteProbe = 0;
    let erstesWachstum = null;
    while (performance.now() - t0 < 20000) {
      ws.send(stueck);
      gesendet += stueck.length;
      await pause(2);
      const buf = ws.bufferedAmount;
      if (erstesWachstum === null && buf > 1 * MiB) erstesWachstum = { gesendet, buffered: buf, imNetz: gesendet - buf, ms: Math.round(performance.now() - t0) };
      if (performance.now() - letzteProbe > 250) {
        letzteProbe = performance.now();
        proben.push({ ms: Math.round(performance.now() - t0), gesendet, buffered: buf, imNetz: gesendet - buf });
      }
      if (buf > 8 * MiB) break;
    }
    const s0 = await ctl('stats', 'r1');
    aus({ fall: 'r1-fuellstand', art: 'proben', proben, erstesWachstumUeber1MiB: erstesWachstum, serverGelesen: s0.gelesen, serverNutzdaten: s0.nutzdaten, maxImNetz: Math.max(...proben.map((p) => p.imNetz)) });
    // 3 s Ruhe: wandert noch etwas ab?
    const bufVor = ws.bufferedAmount;
    await pause(3000);
    aus({ fall: 'r1-fuellstand', art: 'nach-3s-ruhe', bufferedVor: bufVor, bufferedNach: ws.bufferedAmount, imNetz: gesendet - ws.bufferedAmount });
    // Server liest wieder
    const tWeiter = performance.now();
    await ctl('weiter', 'r1');
    const leer = await wartebisLeer(ws, 30000, 5);
    let s1;
    for (let i = 0; i < 100; i++) { s1 = await ctl('stats', 'r1'); if (s1.nutzdaten >= gesendet) break; await pause(20); }
    aus({ fall: 'r1-fuellstand', art: 'nach-weiter', ...leer, msBisAllesBeimServer: Math.round(performance.now() - tWeiter), gesendet, serverNutzdaten: s1.nutzdaten });
    ws.close(); await mitFrist(b.zu, 5000);
  }

  // R2: langsamer Server (256 KiB/s), 50 MiB auf einmal
  {
    const { ws, b } = await oeffneRoh('r2', '?close=still');
    await ctl('drosseln', 'r2', String(256 * 1024));
    const m0 = speicher();
    const t0 = performance.now();
    for (let i = 0; i < 50; i++) ws.send(Buffer.alloc(MiB, 3));
    const nachSenden = { ms: Math.round(performance.now() - t0), buffered: ws.bufferedAmount };
    const m1 = speicher();
    const proben = [];
    for (let i = 0; i < 12; i++) {
      await pause(1000);
      const s = await ctl('stats', 'r2');
      proben.push({ s: i + 1, buffered: ws.bufferedAmount, imNetz: 50 * MiB - ws.bufferedAmount, serverNutzdaten: s.nutzdaten, unterwegs: 50 * MiB - ws.bufferedAmount - s.nutzdaten });
    }
    const tWeiter = performance.now();
    await ctl('weiter', 'r2');
    const leer = await wartebisLeer(ws, 60000, 5);
    let s1;
    for (let i = 0; i < 200; i++) { s1 = await ctl('stats', 'r2'); if (s1.nutzdaten >= 50 * MiB) break; await pause(20); }
    const m2 = speicher();
    aus({ fall: 'r2-langsam', art: 'ergebnis', nachSenden, proben, leer, msBisAllesBeimServer: Math.round(performance.now() - tWeiter), serverNutzdaten: s1.nutzdaten, speicherVor: m0, speicherNachSenden: m1, speicherNachLeer: m2, readyState: ws.readyState });
    ws.close(); await mitFrist(b.zu, 5000);
  }

  // R3: Grenze? Server liest nicht, bis 512 MiB in Stücken zu 1 MiB.
  {
    const { ws, b } = await oeffneRoh('r3', '?lesen=nein&close=still');
    const stufen = [];
    let gesendet = 0;
    let fehler = null;
    const stueck = Buffer.alloc(MiB, 4);
    for (const ziel of [50, 128, 256, 512]) {
      try {
        while (gesendet < ziel * MiB) { ws.send(stueck); gesendet += MiB; }
      } catch (e) {
        fehler = `${e.name}: ${e.message}`;
      }
      await pause(500);
      stufen.push({ zielMiB: ziel, gesendetMiB: gesendet / MiB, bufferedMiB: +(ws.bufferedAmount / MiB).toFixed(2), readyState: ws.readyState, speicher: speicher() });
      if (fehler || ws.readyState !== 1) break;
    }
    // Eine einzelne grosse Nachricht obendrauf
    try { ws.send(Buffer.alloc(100 * MiB, 5)); stufen.push({ einzeln100MiB: 'angenommen', bufferedMiB: +(ws.bufferedAmount / MiB).toFixed(2) }); } catch (e) { stufen.push({ einzeln100MiB: `${e.name}: ${e.message}` }); }
    aus({ fall: 'r3-grenze', art: 'stufen', stufen, fehler, ereignisse: b.ereignisse });
    // close() mit vollem Puffer bei einem Server, der nicht liest
    const t = Date.now();
    ws.close(1000, 'tschuess');
    aus({ fall: 'r3-grenze', art: 'close-aufgerufen', readyState: ws.readyState, bufferedMiB: +(ws.bufferedAmount / MiB).toFixed(2) });
    const z = await mitFrist(b.zu, 90000);
    aus({ fall: 'r3-grenze', art: 'nach-close', msBisClose: z.zeitueberschritten ? null : Date.now() - t, close: z, speicher: speicher() });
    await ctl('zerstoeren', 'r3').catch(() => {});
    await pause(1000);
    aus({ fall: 'r3-grenze', art: 'speicher-am-ende', speicher: speicher() });
  }

  // R4: grosse einzelne Nachrichten hin und zurück (Echo ohne deflate)
  {
    const ws = new net.WebSocket(`ws://${S()}/echo-ohne`);
    const b = beobachte(ws, 'r4-gross', { leise: true });
    await b.offen;
    for (const mib of [4, 32, 100]) {
      const t = performance.now();
      const n = b.naechsteNachricht();
      ws.send(Buffer.alloc(mib * MiB, 6));
      const d = await mitFrist(n, 30000);
      aus({ fall: 'r4-gross', art: 'echo', mib, ms: Math.round(performance.now() - t), angekommen: d.laenge ?? d });
    }
    for (const mib of [4, 32, 128, 200]) {
      const t = performance.now();
      const n = b.naechsteNachricht();
      ws.send(`gib:${mib * MiB}`);
      const d = await mitFrist(Promise.race([n, b.zu]), 30000);
      aus({ fall: 'r4-gross', art: 'empfang', mib, ms: Math.round(performance.now() - t), ergebnis: d.art === 'ws-close' ? d : (d.laenge ?? d) });
      if (ws.readyState !== 1) break;
    }
    if (ws.readyState === 1) ws.close();
    await mitFrist(b.zu, 5000);
  }
}

// ---------------------------------------------------------------- Teil 4: Getrennt

async function serverAktion(id, cmd, arg, b, frist = 10000) {
  const { ws } = b;
  const r = await ctl(cmd, id, arg);
  const z = await mitFrist(b.b.zu, frist);
  aus({ fall: id, art: 'ergebnis', befehl: cmd, arg, msVonAktionBisClose: z.zeitueberschritten ? null : z.nachMs + b.b.t0 - r.t, close: z.zeitueberschritten ? `kein close in ${frist} ms` : { code: z.ereignis.code, reason: z.ereignis.reason, wasClean: z.ereignis.wasClean }, ereignisse: b.b.ereignisse.map((e) => e.art), readyState: ws.readyState });
}

async function teil_getrennt() {
  // G1–G4: Server schliesst auf verschiedene Arten
  await serverAktion('g1-close-frame-und-fin', 'close', '4001:ersetzt:fin', await oeffneRoh('g1-close-frame-und-fin'));
  await serverAktion('g2-close-frame-ohne-fin', 'close', '4002:ohne-fin:', await oeffneRoh('g2-close-frame-ohne-fin', '?close=still'), 20000);
  await serverAktion('g3-fin-ohne-close-frame', 'fin', '', await oeffneRoh('g3-fin-ohne-close-frame'));
  await serverAktion('g4-rst', 'rst', '', await oeffneRoh('g4-rst'));
  await serverAktion('g4b-zerstoeren', 'zerstoeren', '', await oeffneRoh('g4b-zerstoeren'));

  // G5: Ping vom Server, kommt ein Pong?
  {
    const o = await oeffneRoh('g5-ping');
    await ctl('ping', 'g5-ping', 'hallo');
    await pause(500);
    const s = await ctl('stats', 'g5-ping');
    aus({ fall: 'g5-ping', art: 'ergebnis', frames: s.frames, ereignisseClient: o.b.ereignisse.map((e) => e.art) });
    o.ws.close(); await mitFrist(o.b.zu, 5000);
  }

  // G6: Client schliesst bei einem gewöhnlichen Server
  {
    const o = await oeffneRoh('g6-client-close');
    const t = Date.now();
    o.ws.close(4100, 'tschüss');
    const readyNachClose = o.ws.readyState;
    let sendNachClose;
    try { o.ws.send('nach close'); sendNachClose = `kein Fehler, buffered ${o.ws.bufferedAmount}`; } catch (e) { sendNachClose = `${e.name}: ${e.message}`; }
    const z = await mitFrist(o.b.zu, 10000);
    const s = await ctl('stats', 'g6-client-close');
    aus({ fall: 'g6-client-close', art: 'ergebnis', readyNachClose, sendNachClose, msBisClose: Date.now() - t, close: { code: z.ereignis?.code, reason: z.ereignis?.reason, wasClean: z.ereignis?.wasClean }, serverSah: s.closeVomClient });
  }

  // G7: Server verstummt (liest und schreibt nicht, Verbindung bleibt offen)
  {
    const o = await oeffneRoh('g7-stumm', '?close=still');
    await ctl('stumm', 'g7-stumm');
    const proben = [];
    for (let i = 0; i < 20; i++) {
      o.ws.send(JSON.stringify({ lebenszeichen: i, polster: 'x'.repeat(40) }));
      await pause(1000);
      proben.push(o.ws.bufferedAmount);
    }
    aus({ fall: 'g7-stumm', art: 'lebenszeichen-20s', bufferedNachJederSekunde: proben, ereignisse: o.b.ereignisse.map((e) => e.art), readyState: o.ws.readyState });
    const t = Date.now();
    o.ws.close(1000, 'kein Lebenszeichen');
    aus({ fall: 'g7-stumm', art: 'close-aufgerufen', readyState: o.ws.readyState });
    const z = await mitFrist(o.b.zu, 120000);
    aus({ fall: 'g7-stumm', art: 'nach-close', msBisClose: z.zeitueberschritten ? null : Date.now() - t, close: z.zeitueberschritten ? 'kein close in 120 s' : { code: z.ereignis.code, reason: z.ereignis.reason, wasClean: z.ereignis.wasClean } });
    const s = await ctl('stats', 'g7-stumm');
    aus({ fall: 'g7-stumm', art: 'server', ...s });
    await ctl('zerstoeren', 'g7-stumm').catch(() => {});
  }

  // G8: Verbindung still (Server liest, schickt nichts), Client schickt nichts. Pings von Chromium?
  await still('g8-still', cfg.optionen.stillSek || 30);
}

async function still(id, sek) {
  const o = await oeffneRoh(id);
  const t0 = Date.now();
  await mitFrist(o.b.zu, sek * 1000);
  const s = await ctl('stats', id);
  aus({ fall: id, art: 'ergebnis', sekunden: Math.round((Date.now() - t0) / 1000), framesVomClient: s.frames, gelesenBytes: s.gelesen, ereignisseClient: o.b.ereignisse.map((e) => e.art), readyState: o.ws.readyState });
  if (o.ws.readyState === 1) o.ws.close();
  await mitFrist(o.b.zu, 5000);
}

async function teil_still() {
  await still('still-lang', cfg.optionen.stillSek || 300);
}

// ---------------------------------------------------------------- Teil 5: Proxy

async function proxyLog() {
  const r = await ctl('proxy-log');
  return r.anfragen.map((a) => ({ methode: a.methode, ziel: a.ziel, kopf: a.kopf.filter((_, i) => i % 2 === 0) }));
}

async function wsVersuch(fall, url, opts) {
  const ws = new net.WebSocket(url, opts);
  const b = beobachte(ws, fall);
  const offen = await mitFrist(b.offen, 10000);
  if (offen === true) {
    const n = b.naechsteNachricht();
    ws.send('durch den proxy');
    await mitFrist(n, 5000);
    ws.close();
  }
  await mitFrist(b.zu, 10000);
  return offen === true;
}

async function teil_proxy() {
  const P = `127.0.0.1:${cfg.ports.proxy}`;
  const wsUrl = `ws://${S()}/echo-ohne`;
  const httpUrl = `http://${S()}/reject/401`;
  const httpsUrl = `https://${S()}/reject/401`;
  let n = 0;
  const neueSession = () => session.fromPartition(`spike-proxy-${++n}`);

  const lauf = async (fall, ses, { partition } = {}) => {
    await ctl('proxy-log');
    const entscheidung = { ws: await ses.resolveProxy(wsUrl), http: await ses.resolveProxy(httpUrl), https: await ses.resolveProxy(httpsUrl) };
    const opts = partition ? { partition } : { session: ses };
    const wsOk = await wsVersuch(`${fall}-ws`, wsUrl, opts);
    const fHttp = await holeMitFetch(`${fall}-ses.fetch-http`, httpUrl, { headers: { 'X-THub-Zugang': 'abc' } }, (u, i) => ses.fetch(u, i));
    const fHttps = await holeMitFetch(`${fall}-ses.fetch-https`, httpsUrl, {}, (u, i) => ses.fetch(u, i));
    const proxyAnfragen = await proxyLog();
    aus({ fall, art: 'zusammenfassung', entscheidung, wsOffen: wsOk, fetchHttp: fHttp.status ?? fHttp.message, fetchHttps: fHttps.status ?? fHttps.message, proxyAnfragen });
  };

  await ctl('proxy-modus', '', 'ok');
  // P0: Proxy ohne Aufhebung der Ausnahme
  { const ses = neueSession(); await ses.setProxy({ proxyRules: P }); await lauf('p0-ohne-loopback-regel', ses); }
  // P1: mit <-loopback>
  const sesP = neueSession();
  await sesP.setProxy({ proxyRules: P, proxyBypassRules: '<-loopback>' });
  await lauf('p1-mit-loopback-regel', sesP);
  // P1b: gleiche Session über partition
  {
    await ctl('proxy-log');
    const ok = await wsVersuch('p1b-partition-ws', wsUrl, { partition: `spike-proxy-${n}` });
    aus({ fall: 'p1b-partition', art: 'zusammenfassung', wsOffen: ok, proxyAnfragen: await proxyLog() });
  }
  // P1c: net.fetch und WebSocket ohne Session (Standard-Session hat keinen Proxy gesetzt)
  {
    await ctl('proxy-log');
    const ok = await wsVersuch('p1c-standard-ws', wsUrl, {});
    const f = await holeMitFetch('p1c-net.fetch', httpUrl, {});
    aus({ fall: 'p1c-standard-session', art: 'zusammenfassung', wsOffen: ok, fetch: f.status ?? f.message, proxyAnfragen: await proxyLog() });
  }
  // P1d: Regel nur für http=
  { const ses = neueSession(); await ses.setProxy({ proxyRules: `http=${P}`, proxyBypassRules: '<-loopback>' }); await lauf('p1d-nur-http-regel', ses); }
  // P1e: Regel nur für https=
  { const ses = neueSession(); await ses.setProxy({ proxyRules: `https=${P}`, proxyBypassRules: '<-loopback>' }); await lauf('p1e-nur-https-regel', ses); }

  // Login-Ereignis bei 407 beobachten
  app.on('login', (ev, wc, details, authInfo, cb) => {
    aus({ fall: 'login-ereignis', art: 'app-login', webContents: wc ? 'ja' : null, details: { url: details?.url, pid: details?.pid }, authInfo });
    cb(); // ohne Anmeldedaten abbrechen
  });

  for (const modus of ['403', '407', 'schliessen']) {
    await ctl('proxy-modus', '', modus);
    await lauf(`p2-proxy-${modus}`, sesP);
  }
  await ctl('proxy-modus', '', 'ok');

  // P3: Proxy nicht erreichbar
  { const ses = neueSession(); await ses.setProxy({ proxyRules: `127.0.0.1:${cfg.ports.tot}`, proxyBypassRules: '<-loopback>' }); await lauf('p3-proxy-tot', ses); }
  // P4: Proxy nicht erreichbar, mit DIRECT als Ausweg
  { const ses = neueSession(); await ses.setProxy({ proxyRules: `127.0.0.1:${cfg.ports.tot},direct://`, proxyBypassRules: '<-loopback>' }); await lauf('p4-proxy-tot-mit-direct', ses); }
}

// ---------------------------------------------------------------- Teil 6: vor ready, Ende

async function teil_vorready(v) {
  aus({ fall: 'vorready', art: 'synchron', istReadyBeimStart: v.istReady, ws: v.wsErgebnis, fetch: v.fetchErgebnis, session: v.sessionErgebnis, online: v.onlineVorReady });
  if (v.ws) {
    const b = beobachte(v.ws, 'vorready-ws');
    const offen = await mitFrist(b.offen, 10000);
    aus({ fall: 'vorready', art: 'ws', offen, readyBeiOpen: b.ereignisse[0] && app.isReady() });
    if (offen === true) { v.ws.close(); await mitFrist(b.zu, 5000); }
  }
  if (v.fetch) {
    try { const r = await v.fetch; aus({ fall: 'vorready', art: 'fetch', status: r.status }); } catch (e) { aus({ fall: 'vorready', art: 'fetch-fehler', name: e.name, message: e.message }); }
  }
  await app.whenReady();
  aus({ fall: 'vorready', art: 'ready' });
}

async function teil_ende() {
  const fall = cfg.optionen.fall;
  const abfrage = fall === 'quit-mit-rueckstau' ? '?lesen=nein' : '';
  const ws = new net.WebSocket(`ws://${S()}/roh/ende-${fall}${abfrage}`);
  const b = beobachte(ws, `ende-${fall}`);
  await b.offen;
  for (const e of ['before-quit', 'will-quit', 'quit']) app.on(e, () => aus({ fall, art: `app-${e}`, readyState: ws.readyState }));
  process.on('exit', (code) => aus({ fall, art: 'process-exit', code, readyState: ws.readyState }));
  if (fall === 'quit-mit-rueckstau') { for (let i = 0; i < 20; i++) ws.send(Buffer.alloc(MiB)); await pause(300); aus({ fall, art: 'rueckstau', bufferedMiB: ws.bufferedAmount / MiB }); }
  await pause(200);
  aus({ fall, art: 'aktion', aktion: fall });
  if (fall === 'quit' || fall === 'quit-mit-rueckstau') app.quit();
  else if (fall === 'exit') app.exit(0);
  else if (fall === 'process-exit') process.exit(0);
  else if (fall === 'close-dann-quit') { try { ws.close(1001, 'THub endet'); } catch (e) { aus({ fall, art: 'close-1001-wirft', name: e.name, message: e.message }); } ws.close(1000, 'THub endet'); aus({ fall, art: 'nach-close', readyState: ws.readyState }); app.quit(); }
  else if (fall === 'hart') aus({ fall, art: 'bitte-hart-beenden' });
  await pause(30000);
}

// ---------------------------------------------------------------- Diagnose: Proxy-Entscheidung der Standard-Session
// Gibt nur „DIRECT“ oder „anderes“ aus, nie den Namen eines Proxys des Nutzers.
async function teil_diagnose() {
  const ziele = [`ws://${S()}/echo`, `http://${S()}/reject/401`];
  for (const [name, ses] of [['standard', session.defaultSession], ['neue-partition', session.fromPartition('spike-diagnose')]]) {
    for (const u of ziele) {
      const t = Date.now();
      const r = await mitFrist(ses.resolveProxy(u), 20000);
      aus({ fall: 'diagnose', art: 'resolveProxy', session: name, ziel: u.split(':')[0], ms: Date.now() - t, ergebnis: typeof r === 'string' ? (r.startsWith('DIRECT') ? r : 'anderes') : 'keine Antwort in 20 s' });
    }
  }
  await holeMitFetch('diagnose-net.fetch', `http://${S()}/reject/429`, {});
  const ws = new net.WebSocket(`ws://${S()}/echo`);
  const b = beobachte(ws, 'diagnose-ws');
  const o = await mitFrist(b.offen, 15000);
  aus({ fall: 'diagnose', art: 'ws', offen: o });
  if (o === true) { ws.close(); await mitFrist(b.zu, 5000); }
}

// ---------------------------------------------------------------- Proxywahl: hängt der Aufbau an der Proxy-Erkennung?
// Gleich nach `ready` drei Verbindungen gleichzeitig: Standard-Session (Proxy von Windows),
// neue Partition (ebenfalls Proxy von Windows) und neue Partition mit mode 'direct'.
// Ausgegeben werden nur Zeiten und „DIRECT“/„anderes“, nie ein Proxy des Nutzers.
async function teil_proxywahl() {
  const url = `ws://${S()}/echo-ohne`;
  const direkt = session.fromPartition(`spike-direkt-${Date.now()}`);
  await direkt.setProxy({ mode: 'direct' });
  const faelle = [
    ['standard', session.defaultSession],
    ['partition-system', session.fromPartition(`spike-system-${Date.now()}`)],
    ['partition-direct', direkt],
  ];
  await Promise.all(faelle.map(async ([name, ses]) => {
    const t0 = Date.now();
    const rp = mitFrist(ses.resolveProxy(url), 60000).then((r) => ({ ms: Date.now() - t0, ergebnis: typeof r === 'string' ? (r.startsWith('DIRECT') ? r : 'anderes') : 'keine Antwort in 60 s' }));
    const ws = new net.WebSocket(url, { session: ses });
    const b = beobachte(ws, `proxywahl-${name}`, { leise: true });
    const o = await mitFrist(b.offen, 60000);
    const msOffen = Date.now() - t0;
    if (o === true) ws.close(); else if (ws.readyState === 0) ws.close();
    aus({ fall: 'proxywahl', art: 'ergebnis', session: name, offen: o === true, msBisOffen: msOffen, resolveProxy: await rp });
  }));
}
