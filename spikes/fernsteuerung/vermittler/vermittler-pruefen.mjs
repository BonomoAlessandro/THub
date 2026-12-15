// Spike zu Ticket 59: Vermittler (relay-worker.mjs) in miniflare 4 prüfen. Nur 127.0.0.1, zufälliger Port, kein Konto.
//   node vermittler-pruefen.mjs [--schnell] [--nur-groesse]
// --schnell lässt die langen Wartezeiten beim natürlichen Ruhen weg.
// Zusammenfassung als JSON auf stdout, Verlauf auf stderr, Zustände des Durable Object in %TEMP%\thub-vermittler-*.

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RelayClient, exportIdentity, isBin, isText, isType, loginHeaders, newIdentity } from './relay-client.mjs';
import { startRelay as startRelayRaw } from './relay-start.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RAW = mkdtempSync(path.join(os.tmpdir(), 'thub-vermittler-'));
const FAST = process.argv.includes('--schnell');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now();
const log = (...a) => console.error(`[${((Date.now() - T0) / 1000).toFixed(1).padStart(6)} s]`, ...a);
const report = { rohdaten: RAW };

for (const k of Object.keys(process.env)) if (/^(THUB_|TERMHUB_)/i.test(k)) delete process.env[k];

const startRelay = (bindings) => startRelayRaw(bindings, RAW);
const connected = (relay, ident, name, url) => relay.connected(ident, name, url);

/** HTTP-Anfrage mit Upgrade-Kopfzeilen, damit Status, Kopfzeilen und Text einer Ablehnung sichtbar werden. */
function rawUpgrade(urlStr, headers = {}) {
  return new Promise((resolve) => {
    const u = new URL(urlStr.replace(/^ws/, 'http'));
    const req = http.request({
      host: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': crypto.randomBytes(16).toString('base64'),
        ...headers,
      },
    });
    req.on('response', (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () =>
        resolve({
          status: res.statusCode,
          statusText: res.statusMessage,
          contentType: res.headers['content-type'],
          retryAfter: res.headers['retry-after'],
          xThubGrund: res.headers['x-thub-grund'],
          body: body.slice(0, 300),
        }),
      );
    });
    req.on('upgrade', (res, sock) => {
      sock.destroy();
      resolve({ status: res.statusCode });
    });
    req.on('error', (e) => resolve({ error: e.message }));
    req.end();
  });
}

async function plain(url, headers = {}) {
  const res = await fetch(url, { headers });
  const body = await res.text();
  return {
    status: res.status,
    statusText: res.statusText,
    contentType: res.headers.get('content-type'),
    retryAfter: res.headers.get('retry-after'),
    body: body.slice(0, 300),
  };
}

/** Was das eingebaute WebSocket von Node bei einer Ablehnung erfährt. */
async function wsRejected(url, headers) {
  const c = new RelayClient(url, headers, 'abgelehnt');
  try {
    await c.opened;
    c.ws.close();
    return { geoeffnet: true };
  } catch {
    const cl = await c.waitClose(3000);
    return { fehlerEreignis: c.errored, close: cl };
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Teil A: Anmeldung, Ablehnungen, Weiterleiten, Anwesenheit, Lebenszeichen, Ruhen, Alarm

async function partA() {
  const relay = await startRelay();
  const A = newIdentity();
  const B = newIdentity();
  const X = newIdentity();
  const r = {};
  report.adresseImWorker = await (await fetch(`${relay.http}/test/url`)).json();

  // Gewöhnliche Anfragen und WebSocket-Aufbau, je Grund
  const h = (over = {}) => loginHeaders(relay.ws, relay.ZUGANG, A, over);
  const wrongKey = { ...h(), authorization: 'Bearer falsch' };
  const cases = {
    ohneKopfzeilen: {},
    falscherZugang: wrongKey,
    fremdeUnterschrift: loginHeaders(relay.ws, relay.ZUGANG, A, { signWith: X.privateKey }),
    fremdeKennung: loginHeaders(relay.ws, relay.ZUGANG, A, { id: X.id }),
    andereAdresse: loginHeaders('ws://anderer.host/verbinden', relay.ZUGANG, A),
    uhr10MinutenZurueck: h({ now: Date.now() - 10 * 60 * 1000 }),
    richtig: h(),
  };
  r.ablehnung = {};
  for (const [name, headers] of Object.entries(cases)) {
    r.ablehnung[name] = {
      anfrage: await plain(`${relay.http}/verbinden`, headers),
      upgrade: await rawUpgrade(relay.ws, headers),
    };
  }
  r.ablehnung.status429 = {
    anfrage: await plain(`${relay.http}/test/status?code=429`),
    upgrade: await rawUpgrade(`${relay.http}/test/status?code=429`),
  };
  r.ablehnung.workerWirft = {
    anfrage: await plain(`${relay.http}/test/worker-wirft`),
    upgrade: await rawUpgrade(`${relay.http}/test/worker-wirft`),
  };
  r.ablehnung.durableObjectWirft = {
    anfrage: await plain(`${relay.http}/test/do-wirft`),
    upgrade: await rawUpgrade(`${relay.http}/test/do-wirft`),
  };
  r.nodeWebSocketBeiAblehnung = {
    falscherZugang: await wsRejected(relay.ws, wrongKey),
    status429: await wsRejected(`${relay.ws.replace('/verbinden', '')}/test/status?code=429`, {}),
  };
  log('Ablehnungen fertig');

  // Zwei Verbindungen, Anwesenheit
  const s0 = await relay.state('a0');
  const a = await connected(relay, A, 'A');
  const daB = a.next((m) => m.json?.typ === 'da' && m.json.id === B.id);
  const b = await connected(relay, B, 'B');
  r.anwesenheit = {
    halloA: a.hello.anwesend,
    halloBNenntA: b.hello.anwesend.includes(A.id),
    aBekommtDaB: !!(await daB),
    version: b.hello.version,
  };

  // Weiterleiten mit eingesetztem Absender
  a.sendTo(B.id, Buffer.from('hallo B'));
  const got = await b.next(isBin);
  r.weiterleiten = {
    absenderEingesetzt: got.bin.subarray(0, 32).toString('hex') === A.id,
    inhalt: got.bin.subarray(32).toString(),
  };
  a.sendTo(X.id, Buffer.from('an niemanden'));
  r.weiterleiten.unbekannterEmpfaenger = (await a.next(isType('nicht-da'))).json;

  // Lebenszeichen: null vor dem ersten, Zeitstempel danach; erreicht das Durable Object nicht
  const s1 = await relay.state('a1');
  const before = Object.fromEntries(s1.verbindungen.map((v) => [v.anhang.id, v.autoAntwort]));
  const msgCountBefore = s1.zaehler.nachricht;
  const pingAt = Date.now();
  a.ws.send('ping');
  const pong = await a.next(isText('pong'));
  const s2 = await relay.state('a2');
  const after = Object.fromEntries(s2.verbindungen.map((v) => [v.anhang.id, v.autoAntwort]));
  r.lebenszeichen = {
    vorDemErstenA: before[A.id],
    vorDemErstenB: before[B.id],
    nachPingA_abstandZumSendenMs: after[A.id] == null ? null : after[A.id] - pingAt,
    nachPingB: after[B.id],
    pongNachMs: Math.round(pong.wall - pingAt),
    nachrichtenzaehlerVorher: msgCountBefore,
    nachrichtenzaehlerNachher: s2.zaehler.nachricht,
    // 'pinG' oder ' ping' sind keine Lebenszeichen: Vergleich genau
    andererTextErreichtDO: null,
  };
  a.ws.send('Ping');
  await sleep(200);
  r.lebenszeichen.andererTextErreichtDO = (await relay.state()).zaehler.nachricht > s2.zaehler.nachricht;

  // Ruhen auslösen (miniflare: unsafeEvictDurableObject mit webSockets: 'hibernate')
  const k0 = (await relay.state()).zaehler.konstruktor;
  await relay.evict('hibernate');
  const evictedAt = Date.now();
  await sleep(300);
  const pingHibAt = Date.now();
  a.ws.send('ping');
  const pongHib = await a.next(isText('pong'), 3000).catch(() => null);
  await sleep(500);
  const fwdAt = Date.now();
  b.sendTo(A.id, Buffer.from('nach dem Ruhen'));
  const gotHib = await a.next(isBin, 3000).catch(() => null);
  const s3 = await relay.state('a3-nach-ruhen');
  const ctorEvents = s3.ereignisse.filter((e) => e.art === 'konstruktor' && e.zeit >= evictedAt);
  r.ruhenAusgeloest = {
    konstruktorVorher: k0,
    konstruktorNachher: s3.zaehler.konstruktor,
    konstruktorZeitNachPingMs: ctorEvents.map((e) => e.zeit - pingHibAt),
    konstruktorZeitNachWeiterleitenMs: ctorEvents.map((e) => e.zeit - fwdAt),
    pongWaehrendRuhen: !!pongHib,
    pongWaehrendRuhenNachMs: pongHib ? Math.round(pongHib.wall - pingHibAt) : null,
    weiterleitenNachRuhen: gotHib ? gotHib.bin.subarray(32).toString() : null,
    absenderNachRuhen: gotHib ? gotHib.bin.subarray(0, 32).toString('hex') === B.id : null,
    anhaengeNachRuhen: s3.verbindungen.map((v) => v.anhang),
    lebenszeichenZeitNachRuhen_A_abstandZumPingMs:
      s3.verbindungen.find((v) => v.anhang.id === A.id)?.autoAntwort - pingHibAt,
    lebenszeichenZeitNachRuhen_B: s3.verbindungen.find((v) => v.anhang.id === B.id)?.autoAntwort,
    modulKonstruktionen: s3.modulKonstruktionen,
    instanz: s3.instanz,
  };
  log('Ruhen ausgelöst', r.ruhenAusgeloest.konstruktorVorher, '->', r.ruhenAusgeloest.konstruktorNachher);

  // Ruhen von selbst: nach welcher Ruhezeit läuft der Konstruktor bei der nächsten Nachricht neu?
  r.ruhenVonSelbst = [];
  const idleSteps = FAST ? [3000, 13000] : [3000, 8000, 13000, 30000];
  for (const ms of idleSteps) {
    for (const withPings of [false, true]) {
      if (FAST && withPings && ms < 13000) continue;
      // aufwecken und Stand merken
      a.sendTo(B.id, Buffer.from('wach'));
      await b.next(isBin);
      const k = (await relay.state()).zaehler.konstruktor;
      const timer = withPings ? setInterval(() => a.ws.send('ping'), 2000) : null;
      await sleep(ms);
      if (timer) clearInterval(timer);
      a.sendTo(B.id, Buffer.from('nach Pause'));
      await b.next(isBin);
      const k2 = (await relay.state()).zaehler.konstruktor;
      r.ruhenVonSelbst.push({ pauseMs: ms, mitLebenszeichenAlle2s: withPings, geruht: k2 > k });
      log('Pause', ms, withPings ? 'mit Pings' : '', 'geruht:', k2 > k);
    }
  }
  // Der Zustandsabruf selbst ist eine Anfrage ans Durable Object; geprüft wird nur der Zähler danach.

  // Alarm: weckt er ein ruhendes Durable Object?
  const k3 = (await relay.state()).zaehler.konstruktor;
  const { gesetzt } = await (await fetch(`${relay.http}/test/alarm?in=2000`)).json();
  await relay.evict('hibernate');
  const alarmMsg = await a.next(isType('alarm'), 10000).catch(() => null);
  const alarmB = await b.next(isType('alarm'), 2000).catch(() => null);
  const s4 = await relay.state('a4-alarm');
  r.alarm = {
    laeuft: !!alarmMsg,
    verspaetungMs: alarmMsg ? alarmMsg.json.zeit - gesetzt : null,
    weckteRuhendes: s4.zaehler.konstruktor > k3,
    konstruktorVorher: k3,
    konstruktorNachher: s4.zaehler.konstruktor,
    beideVerbindungenErreicht: !!alarmMsg && !!alarmB,
    alarmNachherGesetzt: s4.alarm,
  };
  if (!FAST) {
    // Alarm nach natürlichem Ruhen (20 s)
    const k4 = s4.zaehler.konstruktor;
    const res = await (await fetch(`${relay.http}/test/alarm?in=20000`)).json();
    const m = await a.next(isType('alarm'), 30000).catch(() => null);
    const s5 = await relay.state('a5-alarm-natuerlich');
    r.alarm.nachNatuerlichemRuhen = {
      laeuft: !!m,
      verspaetungMs: m ? m.json.zeit - res.gesetzt : null,
      weckteRuhendes: s5.zaehler.konstruktor > k4,
    };
  }
  log('Alarm', JSON.stringify(r.alarm));

  // Gleiche Kennung ersetzt die alte Verbindung
  const a2 = await connected(relay, A, 'A2');
  const closedA = await a.waitClose(3000);
  r.ersetzen = { alteGeschlossen: closedA, bBekommt: (await b.maybe((m) => m.json && m.json.id === A.id, 1000))?.json ?? null };

  // Ausräumen mit webSockets: 'close': Was sehen die Clients?
  await relay.evict('close');
  const cA = await a2.waitClose(3000);
  const cB = await b.waitClose(3000);
  r.ausraeumenMitClose = { A: cA, B: cB };

  writeFileSync(path.join(RAW, 'teil-a.json'), JSON.stringify(r, null, 2));
  await relay.mf.dispose();
  return r;
}

// ---------------------------------------------------------------------------------------------------------------
// Teil B: verschwundene Gegenseite (Prozess hart beendet; Leitung stumm ohne Abbau)

function blackholeProxy(targetPort) {
  const pairs = [];
  const server = net.createServer((client) => {
    const up = net.connect(targetPort, '127.0.0.1');
    client.pipe(up);
    up.pipe(client);
    client.on('error', () => {});
    up.on('error', () => {});
    pairs.push({ client, up });
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve({
        port: server.address().port,
        freeze() {
          for (const { client, up } of pairs) {
            client.unpipe(up);
            up.unpipe(client);
            client.pause();
            up.pause();
          }
        },
        cut() {
          for (const { client, up } of pairs) {
            client.destroy();
            up.destroy();
          }
          server.close();
        },
      }),
    ),
  );
}

async function partB() {
  const STILL_MS = 6000;
  const ALARM_MS = 2000;
  const relay = await startRelay({ AUTO_ALARM: '1', ALARM_WIEDERHOLEN: '1', ALARM_MS: String(ALARM_MS), STILL_MS: String(STILL_MS) });
  const r = { einstellungen: { STILL_MS, ALARM_MS } };
  const A = newIdentity();
  const B = newIdentity();
  const C = newIdentity();
  const D = newIdentity();
  const a = await connected(relay, A, 'A');
  const b = await connected(relay, B, 'B');
  const pings = setInterval(() => {
    for (const c of [a, b]) if (c.ws.readyState === 1) c.ws.send('ping');
  }, 1000);

  // C als eigener Prozess, hart beendet
  const env = { ...process.env, RELAY_ZUGANG: relay.ZUGANG, RELAY_IDENT: exportIdentity(C) };
  const child = spawn(process.execPath, [path.join(HERE, 'client-kind.mjs'), relay.ws], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => {
    child.stdout.on('data', (d) => String(d).includes('verbunden') && resolve());
    child.on('exit', () => reject(new Error('Kind beendet')));
  });
  await a.next((m) => m.json?.typ === 'da' && m.json.id === C.id);
  await sleep(1500);
  const killAt = Date.now();
  child.kill(); // Windows: TerminateProcess
  const weg = await a.next((m) => m.json?.typ === 'weg' && m.json.id === C.id, 15000).catch(() => null);
  await sleep(200);
  a.sendTo(C.id, Buffer.from('an den Beendeten'));
  const reply = await a.next(isType('nicht-da'), 2000).catch(() => null);
  const sC = await relay.state('b1-hart-beendet');
  r.hartBeendet = {
    wegGemeldetNachMs: weg ? weg.wall - killAt : null,
    wegGrund: weg?.json.grund ?? null,
    ereignisse: sC.ereignisse
      .filter((e) => e.zeit >= killAt - 50 && /close|error|verstummt|gesendet|send-fehler/.test(e.art))
      .map((e) => ({ nachKillMs: e.zeit - killAt, art: e.art, text: e.text })),
    nochInGetWebSockets: sC.verbindungen.some((v) => v.anhang.id === C.id),
    sendenDanach: reply ? reply.json : 'keine Meldung',
  };
  log('hart beendet', JSON.stringify(r.hartBeendet));

  // D über einen Proxy, der dann stumm wird, ohne die Verbindung abzubauen (wie Schlaf oder Netzausfall)
  const proxy = await blackholeProxy(relay.port);
  const dUrl = `ws://127.0.0.1:${proxy.port}/verbinden`;
  const d = await connected(relay, D, 'D', dUrl);
  const dPings = setInterval(() => d.ws.readyState === 1 && d.ws.send('ping'), 1000);
  await a.next((m) => m.json?.typ === 'da' && m.json.id === D.id);
  await sleep(1500);
  const freezeAt = Date.now();
  proxy.freeze();
  // Senden an D, solange der Vermittler noch nichts merkt
  await sleep(300);
  a.sendTo(D.id, Buffer.from('klein an D'));
  const big = crypto.randomBytes(65535);
  const bigStart = Date.now();
  for (let i = 0; i < 100; i++) a.sendTo(D.id, big);
  // Bremst ein stummer Empfänger andere? Kleines Paket von A an B direkt hinter den 6,5 MB an D
  a.sendTo(B.id, Buffer.from('hinter den grossen'));
  const behind = await b.next((m) => m.bin?.subarray(32).toString() === 'hinter den grossen', 20000).catch(() => null);
  const behindMs = behind ? behind.wall - bigStart : null;
  const t1 = performance.now();
  a.sendTo(B.id, Buffer.from('danach'));
  const after1 = await b.next((m) => m.bin?.subarray(32).toString() === 'danach', 5000).catch(() => null);
  const afterMs = after1 ? Math.round(after1.at - t1) : null;
  const nichtDaDuringFreeze = await a.maybe(isType('nicht-da'), 1500);
  const sD1 = await relay.state('b2-stumm-gesendet');
  const wegD = await a.next((m) => m.json?.typ === 'weg' && m.json.id === D.id, STILL_MS + 3 * ALARM_MS + 5000).catch(() => null);
  const sD2 = await relay.state('b3-stumm-erkannt');
  a.sendTo(D.id, Buffer.from('nach dem Erkennen'));
  const nichtDaAfter = await a.maybe(isType('nicht-da'), 2000);
  // Wartet der Vermittler danach noch auf das Schliessen? (D ist nach close() noch in getWebSockets)
  await sleep(8000);
  const sD3 = await relay.state('b4-nach-8s');
  const cutAt = Date.now();
  proxy.cut();
  await sleep(2000);
  const sD4 = await relay.state('b5-nach-abbau');
  clearInterval(dPings);
  r.stumm = {
    sendenWaehrendStumm: {
      kleinesPaketGeloggt: sD1.ereignisse.some((e) => e.art === 'gesendet' && e.zeit >= freezeAt),
      sendFehler: sD1.ereignisse.filter((e) => e.art === 'send-fehler' && e.zeit >= freezeAt).length,
      grosseGesendetMB: 6.5,
      paketAnBHinterDenGrossenMs: behindMs,
      paketAnBDanachMs: afterMs,
      nichtDaGemeldet: !!nichtDaDuringFreeze,
      readyStateD: sD1.verbindungen.find((v) => v.anhang.id === D.id)?.readyState,
    },
    lebenszeichenDLetztesVorStumm_ms: (sD1.verbindungen.find((v) => v.anhang.id === D.id)?.autoAntwort ?? 0) - freezeAt,
    wegGemeldetNachMs: wegD ? wegD.wall - freezeAt : null,
    wegGrund: wegD?.json.grund ?? null,
    nachErkennen: {
      readyStateD: sD2.verbindungen.find((v) => v.anhang.id === D.id)?.readyState ?? 'nicht mehr da',
      sendenAnD: nichtDaAfter?.json ?? 'keine Meldung',
    },
    nach8s: {
      DnochInGetWebSockets: sD3.verbindungen.some((v) => v.anhang.id === D.id),
      closeEreignisFuerD: sD3.ereignisse.filter((e) => e.art === 'close' && e.text.includes(D.id)).length,
    },
    nachTcpAbbau: {
      DnochInGetWebSockets: sD4.verbindungen.some((v) => v.anhang.id === D.id),
      ereignisse: sD4.ereignisse.filter((e) => e.zeit >= cutAt && /close|error/.test(e.art)).map((e) => ({ nachAbbauMs: e.zeit - cutAt, art: e.art })),
    },
    dSiehtClose: d.closed,
  };
  log('stumm', JSON.stringify(r.stumm));
  const sEnd = await relay.state('b6-ende');
  r.alarmeInTeilB = sEnd.zaehler.alarm;
  clearInterval(pings);
  writeFileSync(path.join(RAW, 'teil-b.json'), JSON.stringify(r, null, 2));
  for (const c of [a, b]) c.ws.close();
  await relay.mf.dispose();
  return r;
}

// ---------------------------------------------------------------------------------------------------------------
// Teil C: Grösse einer Nachricht (Spezifikation: Paket bis 4 MiB)

async function partC() {
  const relay = await startRelay();
  const A = newIdentity();
  const B = newIdentity();
  const r = [];
  const MiB = 1024 * 1024;
  for (const size of [MiB - 64, MiB + 64, 4 * MiB, 4 * MiB + 64, 16 * MiB, 33 * MiB]) {
    const a = await connected(relay, A, 'A');
    const b = await connected(relay, B, 'B');
    const t = performance.now();
    a.sendTo(B.id, crypto.randomBytes(size - 32));
    const got = await b.next(isBin, 15000).catch(() => null);
    const closedA = await a.waitClose(got ? 300 : 3000);
    r.push({
      bytes: size,
      angekommen: !!got,
      ms: got ? Math.round(got.at - t) : null,
      senderGeschlossen: closedA,
    });
    for (const c of [a, b]) if (c.ws.readyState === 1) c.ws.close();
    await sleep(300);
  }
  await relay.mf.dispose();
  return r;
}

try {
  if (!process.argv.includes('--nur-groesse')) {
    report.teilA = await partA();
    report.teilB = await partB();
  }
  report.teilC = await partC();
} catch (e) {
  report.fehler = String(e?.stack ?? e);
  process.exitCode = 1;
}
console.log(JSON.stringify(report, null, 2));
// Offene Handles (Proxy, Timer) nicht abwarten
setTimeout(() => process.exit(process.exitCode ?? 0), 500).unref();
