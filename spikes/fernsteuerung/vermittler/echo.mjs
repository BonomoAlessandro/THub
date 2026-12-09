// Spike zu Ticket 59: Zeit von der Taste bis zum Zeichen.
//   Gast (dieser Prozess) -> Vermittler (relay-worker.mjs in miniflare) -> Gastgeber (gastgeber.mjs, eigener Prozess,
//   node-pty mit mitgelieferter ConPTY) -> cmd bzw. PowerShell 7 -> Ausgabe zurück -> Gast. Verschlüsselt mit Noise KK.
// Dazu ConPTY und Shell allein (ohne Netz, im selben Prozess) und der Weg ohne Shell (Gastgeber schickt die Eingabe
// direkt zurück). Künstliche Verzögerung: Gast und Gastgeber warten je X ms vor dem Senden.
//   node echo.mjs [--tasten=120] [--nur=cmd-50,pwsh-0,...]
// Zusammenfassung als JSON auf stdout, Rohdaten in %TEMP%\thub-echo-*.

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HandshakeKK, decrypt, encrypt, keyPairFromPrivate } from './noise.mjs';
import { exportIdentity, newIdentity } from './relay-client.mjs';
import { startRelay } from './relay-start.mjs';
import { startShell, stripAnsi, versions } from './pty-shell.mjs';
import { DelayQueue, PROLOGUE_PREFIX, RICHTUNG_GAST_IST_INITIATOR, TYP } from './echo-protokoll.mjs';

for (const k of Object.keys(process.env)) if (/^(THUB_|TERMHUB_|CLAUDE)/i.test(k)) delete process.env[k];

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RAW = mkdtempSync(path.join(os.tmpdir(), 'thub-echo-'));
const arg = (name, def) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? def;
const KEYS = Number(arg('tasten', 120));
const WARMUP = 10;
const ONLY = arg('nur', null)?.split(',');
const ZAEHLEN = arg('zaehlen', '1'); // 0: Vermittler schreibt beim Weiterleiten nichts in den Speicher
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now();
const log = (...a) => console.error(`[${((Date.now() - T0) / 1000).toFixed(1).padStart(6)} s]`, ...a);
const LETTERS = 'asdfghjkqwertzuiopyxcvbnm';

/** Sammelt Ausgabe; wartet auf ein Zeichen in der sichtbaren Ausgabe und auf Ruhe. */
class Watch {
  last = 0;
  waiter = null;
  push(text, meta = {}) {
    this.last = performance.now();
    const w = this.waiter;
    if (!w) return;
    if (stripAnsi(text).includes(w.ch)) {
      this.waiter = null;
      clearTimeout(w.timer);
      w.resolve({ at: this.last, hostMs: meta.h, hostDelay: meta.v });
    }
  }
  waitFor(ch, timeoutMs = 5000) {
    return new Promise((resolve) => {
      const w = { ch, resolve, hostMs: undefined };
      w.timer = setTimeout(() => {
        this.waiter = null;
        resolve(null);
      }, timeoutMs);
      this.waiter = w;
    });
  }
  async quiet(minMs, quietMs) {
    const start = performance.now();
    for (;;) {
      await sleep(5);
      const now = performance.now();
      if (now - start >= minMs && now - this.last >= quietMs) return;
    }
  }
}

function stats(xs) {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)];
  const r = (x) => Math.round(x * 10) / 10;
  return { n: s.length, median: r(q(0.5)), p95: r(q(0.95)), mittel: r(s.reduce((a, b) => a + b, 0) / s.length), min: r(s[0]), max: r(s.at(-1)) };
}

/** Tippt Buchstaben, misst jeweils bis zum ersten Ausgabestück, das den Buchstaben sichtbar enthält. */
async function typeLoop(watch, sendKey, oneWayMs) {
  const rows = [];
  let misses = 0;
  for (let i = 0; i < WARMUP + KEYS; i++) {
    if (i > 0 && i % 40 === 0) {
      sendKey('\x03'); // Zeile verwerfen, damit sie nicht immer länger wird
      await watch.quiet(2 * oneWayMs + 300, 200);
    }
    const ch = LETTERS[i % LETTERS.length];
    const t0 = performance.now();
    const p = watch.waitFor(ch);
    const sent = sendKey(ch);
    const got = await p;
    if (!got) {
      misses++;
      await watch.quiet(2 * oneWayMs + 300, 200);
      continue;
    }
    if (i >= WARMUP) {
      rows.push({
        ms: got.at - t0,
        hostMs: got.hostMs ?? null,
        gastVerzoegerungMs: sent?.actualDelay ?? 0,
        gastgeberVerzoegerungMs: got.hostDelay ?? 0,
      });
    }
    await watch.quiet(0, 40);
  }
  return { rows, misses };
}

function summarize(name, { rows, misses }, extra = {}) {
  writeFileSync(path.join(RAW, `${name}.json`), JSON.stringify(rows));
  const rest = rows
    .filter((r) => r.hostMs != null)
    .map((r) => r.ms - r.hostMs - r.gastVerzoegerungMs - r.gastgeberVerzoegerungMs);
  return {
    gesamt: stats(rows.map((r) => r.ms)),
    gastgeberAbEingangBisAusgabe: stats(rows.filter((r) => r.hostMs != null).map((r) => r.hostMs)),
    verzoegerungGastIst: stats(rows.map((r) => r.gastVerzoegerungMs)),
    verzoegerungGastgeberIst: stats(rows.map((r) => r.gastgeberVerzoegerungMs)),
    restVermittlerWebSocketKrypto: stats(rest),
    verpasst: misses,
    ...extra,
  };
}

async function runLocal(kind) {
  const watch = new Watch();
  const shell = startShell(kind, (d) => watch.push(d));
  await shell.ready;
  const res = await typeLoop(watch, (ch) => {
    shell.write(ch);
    return { actualDelay: 0 };
  }, 0);
  const screen = shell.screen();
  shell.kill();
  return summarize(`lokal-${kind}`, res, { anfragenBeantwortet: shell.answers.slice(0, 5), bildschirmEnde: screen.slice(-200) });
}

async function runRemote(relay, kind, delay) {
  const G = newIdentity();
  const H = newIdentity();
  const gPriv = crypto.randomBytes(32);
  const hPriv = crypto.randomBytes(32);
  const gNoise = keyPairFromPrivate(gPriv);
  const hNoise = keyPairFromPrivate(hPriv);
  const host = spawn(process.execPath, [path.join(HERE, 'gastgeber.mjs'), relay.ws, kind, String(delay)], {
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  host.stdin.write(
    `${JSON.stringify({ zugang: relay.ZUGANG, ident: exportIdentity(H), noisePriv: hPriv.toString('hex'), guestNoisePub: gNoise.publicKey.toString('hex') })}\n`,
  );
  await new Promise((resolve, reject) => {
    host.stdout.on('data', (d) => String(d).includes('bereit') && resolve());
    host.on('exit', (code) => reject(new Error(`Gastgeber beendet (${code})`)));
  });
  const guest = await relay.connected(G, 'gast');
  if (!guest.hello.anwesend.includes(H.id)) throw new Error('Gastgeber nicht anwesend');

  // Handshake
  const sid = crypto.randomBytes(8);
  const head = (typ) => Buffer.concat([sid, Buffer.from([RICHTUNG_GAST_IST_INITIATOR, typ])]);
  const prologue = Buffer.concat([PROLOGUE_PREFIX, sid, Buffer.from([RICHTUNG_GAST_IST_INITIATOR])]);
  const hs = new HandshakeKK({ initiator: true, prologue, s: gNoise, rs: hNoise.publicKey });
  const hsStart = performance.now();
  guest.sendTo(H.id, Buffer.concat([head(TYP.handshake1), hs.writeMessage(Buffer.from(JSON.stringify({ protokoll: 1 })))]));
  const m2 = await guest.next((m) => m.bin && m.bin[32 + 9] === TYP.handshake2, 5000);
  hs.readMessage(m2.bin.subarray(32 + 10));
  const handshakeMs = performance.now() - hsStart;

  const watch = new Watch();
  let unlesbar = 0;
  guest.onMessage = (m) => {
    if (!m.bin || m.bin[32 + 9] !== TYP.transport) return;
    try {
      const p = JSON.parse(decrypt(hs.receive, m.bin.subarray(32 + 10)).toString('utf8'));
      watch.push(p.o, p);
    } catch (e) {
      // Ein verspätetes oder doppeltes Paket darf den Lauf nicht abbrechen: Dann fehlte der Bericht, und workerd liefe
      // weiter. Die Taste gilt danach über die Zeitgrenze als verpasst.
      if (unlesbar++ === 0) console.error(`Paket nicht lesbar: ${e?.message ?? e}`);
    }
  };
  guest.msgs.length = 0;
  await sleep(300);

  const inQueue = new DelayQueue(delay);
  const sendKey = (ch) => {
    const info = { actualDelay: 0 };
    inQueue.push((waited) => {
      info.actualDelay = waited;
      guest.sendTo(H.id, Buffer.concat([head(TYP.transport), encrypt(hs.send, Buffer.from(ch))]));
    });
    return info;
  };
  const res = await typeLoop(watch, sendKey, delay);
  guest.ws.close();
  host.stdin.end();
  await new Promise((r) => {
    const t = setTimeout(() => {
      host.kill();
      r();
    }, 3000);
    host.on('exit', () => {
      clearTimeout(t);
      r();
    });
  });
  return summarize(`${kind}-${delay}`, res, { handshakeMs: Math.round(handshakeMs * 10) / 10 });
}

const report = {
  rohdaten: RAW,
  versionen: { node: process.versions.node, ...versions },
  tasten: KEYS,
  vermittlerZaehlt: ZAEHLEN !== '0',
  aufwaermen: WARMUP,
  ergebnisse: {},
};
const want = (name) => !ONLY || ONLY.includes(name);

const relay = await startRelay({ ZAEHLEN }, RAW);
try {
  for (const kind of ['cmd', 'pwsh']) {
    if (!want(`lokal-${kind}`)) continue;
    log('lokal', kind);
    report.ergebnisse[`lokal-${kind}`] = await runLocal(kind);
    log(JSON.stringify(report.ergebnisse[`lokal-${kind}`].gesamt));
  }
  const cases = [['echo', 0], ['cmd', 0], ['pwsh', 0], ['cmd', 50], ['pwsh', 50], ['cmd', 150], ['pwsh', 150]];
  for (const [kind, delay] of cases) {
    const name = `${kind}-${delay}`;
    if (!want(name)) continue;
    log('über Vermittler', name);
    report.ergebnisse[name] = await runRemote(relay, kind, delay);
    log(JSON.stringify(report.ergebnisse[name].gesamt));
  }
} catch (e) {
  report.fehler = String(e?.stack ?? e);
  process.exitCode = 1;
} finally {
  await relay.mf.dispose();
}
console.log(JSON.stringify(report, null, 2));
setTimeout(() => process.exit(process.exitCode ?? 0), 300).unref();
