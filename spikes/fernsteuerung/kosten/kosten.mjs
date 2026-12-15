// Wegwerf-Spike zu Ticket 59, Frage „Kosten“: Speicher und Prozessorzeit von Terminals ohne Anzeige (@xterm/headless),
// Durchsatz, Kosten eines Bilds (SerializeAddon, roh und mit deflateRaw) und das Verhalten ab 50 MB unverarbeiteter
// Ausgabe. Jeder Teil läuft in einem eigenen Kindprozess mit derselben Laufzeit (Node oder Electron als Node).
//
// Aufruf:  node spikes/fernsteuerung/kosten/kosten.mjs
//          ELECTRON_RUN_AS_NODE=1 node_modules/electron/dist/electron.exe spikes/fernsteuerung/kosten/kosten.mjs
// Einzelner Teil: … kosten.mjs speicher|durchsatz|bild|ueberlauf
// Rohdaten: %TEMP%\thub-spike-kosten\kosten-<node|electron>-<Zeit>.json

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import v8 from 'node:v8';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { coloredLines, coloredText } from './farbtext.mjs';

const require = createRequire(path.join(import.meta.dirname, '..', 'package.json'));
const { Terminal } = require('@xterm/headless');
const { SerializeAddon } = require('@xterm/addon-serialize');

v8.setFlagsFromString('--expose-gc');
const gc = vm.runInNewContext('gc');

const COLS = 200;
const ROWS = 50;
const SCROLLBACK = 1000;
const MB = 1024 * 1024;
const runtime = process.versions.electron ? 'electron' : 'node';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;

function mem() {
  const m = process.memoryUsage();
  return { rss: m.rss / MB, heapUsed: m.heapUsed / MB, external: m.external / MB, arrayBuffers: m.arrayBuffers / MB };
}
function settledMem() {
  gc();
  gc();
  return mem();
}
function diff(a, b) {
  return Object.fromEntries(Object.keys(a).map((k) => [k, round(b[k] - a[k])]));
}
function newTerm(extra = {}) {
  return new Terminal({ cols: COLS, rows: ROWS, scrollback: SCROLLBACK, allowProposedApi: true, ...extra });
}
const write = (term, data) => new Promise((resolve) => term.write(data, resolve));

/** Schreibt `data` in Stücken; mit `flow` höchstens `high` Zeichen unverarbeitet, weiter ab `low`. */
async function feed(term, data, chunk, flow) {
  const loop = monitorEventLoopDelay({ resolution: 1 });
  const rss0 = process.memoryUsage().rss;
  let peakRss = rss0;
  const sampler = setInterval(() => {
    peakRss = Math.max(peakRss, process.memoryUsage().rss);
  }, 20);
  loop.enable();
  const cpu0 = process.cpuUsage();
  const t0 = performance.now();
  let maxCallbackGap = 0;
  let lastCb = t0;
  await new Promise((resolve) => {
    let pos = 0;
    let pending = 0;
    let paused = false;
    const pump = () => {
      while (pos < data.length) {
        if (flow && pending > flow.high) {
          paused = true;
          return;
        }
        const piece = data.slice(pos, pos + chunk);
        pos += piece.length;
        pending += piece.length;
        const last = pos >= data.length;
        term.write(piece, () => {
          const now = performance.now();
          maxCallbackGap = Math.max(maxCallbackGap, now - lastCb);
          lastCb = now;
          pending -= piece.length;
          if (last) resolve();
          else if (paused && pending <= flow.low) {
            paused = false;
            pump();
          }
        });
      }
    };
    pump();
  });
  const ms = performance.now() - t0;
  const cpu = process.cpuUsage(cpu0);
  loop.disable();
  clearInterval(sampler);
  return {
    chunk,
    flow: flow ? `${flow.high / MB} MB / ${flow.low / MB} MB` : 'ohne',
    ms: round(ms),
    mbPerS: round(data.length / MB / (ms / 1000)),
    cpuMs: round((cpu.user + cpu.system) / 1000),
    loopMaxMs: round(loop.max / 1e6),
    loopP99Ms: round(loop.percentile(99) / 1e6),
    maxCallbackGapMs: round(maxCallbackGap),
    rssZuwachsSpitzeMb: round((peakRss - rss0) / MB),
  };
}

// ---------- Teile ----------

/** 20 Terminals 200×50 mit 1000 Zeilen Scrollback: leer, gefüllt, Prozessorzeit in Ruhe, dann viel Ausgabe in einem. */
async function speicher() {
  const N = 20;
  const fill = coloredLines(SCROLLBACK + ROWS, COLS, 3);
  const m0 = settledMem();
  const terms = Array.from({ length: N }, () => newTerm());
  const m1 = settledMem();
  const t0 = performance.now();
  const c0 = process.cpuUsage();
  for (const t of terms) await write(t, fill);
  const fillCpu = process.cpuUsage(c0);
  const fillMs = performance.now() - t0;
  const m2 = settledMem();
  // In Ruhe: erst 5 s abklingen lassen (Aufräumen von V8 nach dem Füllen), dann 10 s nichts tun.
  const settle0 = process.cpuUsage();
  await sleep(5000);
  const settleCpu = process.cpuUsage(settle0);
  const idle0 = process.cpuUsage();
  const it0 = performance.now();
  await sleep(10000);
  const idleCpu = process.cpuUsage(idle0);
  const idleMs = performance.now() - it0;
  const m3 = settledMem();
  // Ein Tab bekommt viel Ausgabe, die anderen 19 ruhen.
  const big = coloredText(20 * MB, COLS, 5, 'dicht');
  const typical = coloredText(20 * MB, COLS, 6, 'typisch');
  // Aufwärmen, damit der JIT nicht in die erste Messung fällt.
  await feed(terms[0], big.slice(0, 2 * MB), 65536);
  const durchsatz = [];
  for (const chunk of [65536, 4096, 256]) durchsatz.push({ text: 'dicht', ...(await feed(terms[0], big, chunk)) });
  durchsatz.push({ text: 'typisch', ...(await feed(terms[0], typical, 4096)) });
  durchsatz.push({ text: 'dicht', ...(await feed(terms[0], big, 4096, { high: 1 * MB, low: 256 * 1024 })) });
  const m4 = settledMem();
  return {
    terminals: N,
    fillBytesPerTerminal: fill.length,
    leer: diff(m0, m1),
    gefuellt: diff(m0, m2),
    proTerminalMb: round((m2.rss - m0.rss) / N, 2),
    proTerminalHeapMb: round((m2.heapUsed + m2.arrayBuffers - m0.heapUsed - m0.arrayBuffers) / N, 2),
    fuellenMs: round(fillMs),
    fuellenCpuMs: round((fillCpu.user + fillCpu.system) / 1000),
    abklingenCpuMsIn5s: round((settleCpu.user + settleCpu.system) / 1000, 1),
    ruheCpuMsPro10s: round(((idleCpu.user + idleCpu.system) / 1000) * (10000 / idleMs), 2),
    nachRuhe: diff(m0, m3),
    durchsatz20Mb: durchsatz,
    nachDurchsatz: diff(m0, m4),
    absolut: { vorher: m0, gefuellt: m2 },
  };
}

/** Bild aus einem gefüllten Terminal: Zeit und Grösse, roh und komprimiert, und Aufbau eines zweiten daraus. */
async function bild() {
  const out = {};
  for (const [name, content] of [
    ['dicht', coloredLines(SCROLLBACK + ROWS, COLS, 9, 'dicht')],
    ['typisch', coloredLines(SCROLLBACK + ROWS, COLS, 9, 'typisch')],
    ['ohneFarbe', coloredLines(SCROLLBACK + ROWS, COLS, 9, 'typisch').replace(/\x1b\[[0-9;]*m/g, '')],
  ]) {
    const term = newTerm();
    const ser = new SerializeAddon();
    term.loadAddon(ser);
    await write(term, content);
    const times = [];
    let image = '';
    for (let i = 0; i < 7; i++) {
      const t0 = performance.now();
      image = ser.serialize();
      times.push(performance.now() - t0);
    }
    const viewTimes = [];
    let view = '';
    for (let i = 0; i < 7; i++) {
      const t0 = performance.now();
      view = ser.serialize({ scrollback: 0 });
      viewTimes.push(performance.now() - t0);
    }
    const raw = Buffer.from(image, 'utf8');
    const z = {};
    for (const level of [1, 6]) {
      const zt = [];
      let packed;
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        packed = zlib.deflateRawSync(raw, { level });
        zt.push(performance.now() - t0);
      }
      const it = performance.now();
      const back = zlib.inflateRawSync(packed);
      const inflateMs = performance.now() - it;
      if (!back.equals(raw)) throw new Error('inflate stimmt nicht');
      z[`level${level}`] = { kb: round(packed.length / 1024), ms: round(median(zt), 2), inflateMs: round(inflateMs, 2) };
    }
    // Aufbau eines zweiten Terminals aus dem Bild (wie der Gast) und Vergleich der Zeilen; dreimal, Median.
    const buildTimes = [];
    let copy;
    for (let i = 0; i < 3; i++) {
      copy?.dispose();
      copy = newTerm();
      const bt0 = performance.now();
      await write(copy, image);
      buildTimes.push(performance.now() - bt0);
    }
    const buildMs = median(buildTimes);
    const same = sameText(term, copy);
    out[name] = {
      eingabeKb: round(content.length / 1024),
      serializeMsErster: round(times[0], 2),
      serializeMsMedian: round(median(times.slice(1)), 2),
      rohKb: round(raw.length / 1024),
      nurSichtbarKb: round(Buffer.byteLength(view) / 1024),
      nurSichtbarMs: round(median(viewTimes.slice(1)), 2),
      deflateRaw: z,
      aufbauMs: round(buildMs, 1),
      gleicherText: same,
    };
  }
  return out;
}

function median(a) {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}
function sameText(a, b) {
  const A = a.buffer.active;
  const B = b.buffer.active;
  if (A.length !== B.length) return `Länge ${A.length} ≠ ${B.length}`;
  for (let i = 0; i < A.length; i++) {
    if (A.getLine(i).translateToString(true) !== B.getLine(i).translateToString(true)) return `Zeile ${i} anders`;
  }
  return true;
}

/** Ab 50 MB unverarbeiteter Ausgabe wirft write. Was dann, und wie hilft write mit Rückruf? */
async function ueberlauf() {
  // 52 MB verschiedener Text; Stücke sind Ausschnitte daraus wie die Strings von node-pty.
  const source = coloredText(52 * MB, COLS, 13);
  const out = {};

  /** Schreibt Stücke ohne zu warten, bis write wirft; misst danach, bis alles Angenommene verarbeitet ist. */
  async function untilThrow(chunk) {
    const term = newTerm();
    gc();
    const m0 = mem();
    let accepted = 0;
    let error = null;
    const t0 = performance.now();
    for (let pos = 0; pos < source.length; pos += chunk) {
      try {
        term.write(source.slice(pos, pos + chunk));
        accepted += Math.min(chunk, source.length - pos);
      } catch (err) {
        error = err.message;
        break;
      }
    }
    const throwMs = performance.now() - t0;
    const m1 = mem();
    let again = null;
    try {
      term.write('x');
    } catch (err) {
      again = err.message;
    }
    const loop = monitorEventLoopDelay({ resolution: 1 });
    loop.enable();
    const cpu0 = process.cpuUsage();
    const p0 = performance.now();
    let acceptAgainMs = null;
    // Ein Zeitgeber alle 10 ms zeigt, wie oft die Schleife frei wird (wie IPC im Hauptprozess).
    let ticks = 0;
    const ticker = setInterval(() => ticks++, 10);
    await new Promise((r) => {
      const tryWrite = () => {
        try {
          term.write('', r);
          acceptAgainMs = performance.now() - p0;
        } catch {
          setTimeout(tryWrite, 5);
        }
      };
      tryWrite();
    });
    const drainMs = performance.now() - p0;
    clearInterval(ticker);
    const cpu = process.cpuUsage(cpu0);
    loop.disable();
    term.dispose();
    return {
      stueckKb: chunk / 1024,
      angenommenZeichen: accepted,
      fehler: error,
      wirftWeiterSofort: !!again,
      bisZumFehlerMs: round(throwMs, 1),
      speicherBeimFehler: diff(m0, m1),
      nimmtWiederAnNachMs: round(acceptAgainMs ?? -1),
      verarbeitetNachMs: round(drainMs),
      mbPerS: round(accepted / MB / (drainMs / 1000)),
      cpuMs: round((cpu.user + cpu.system) / 1000),
      loopMaxMs: round(loop.max / 1e6),
      tickerProSekunde: round(ticks / (drainMs / 1000)),
    };
  }
  out.ohneFlusskontrolle64k = await untilThrow(65536);
  out.ohneFlusskontrolle1m = await untilThrow(MB);

  // reset() nach dem Fehler: verwirft xterm.js die wartende Ausgabe?
  {
    const term = newTerm();
    for (let pos = 0; pos < source.length; pos += 65536) {
      try {
        term.write(source.slice(pos, pos + 65536));
      } catch {
        break;
      }
    }
    term.reset();
    const p0 = performance.now();
    await new Promise((r) => {
      const tryWrite = () => {
        try {
          term.write('', r);
        } catch {
          setTimeout(tryWrite, 5);
        }
      };
      tryWrite();
    });
    out.nachReset = { verarbeitetNachMs: round(performance.now() - p0) };
    term.dispose();
  }

  // dispose() nach dem Fehler: läuft die Verarbeitung weiter?
  {
    const term = newTerm();
    let lastCb = 0;
    let firstCbFired = false;
    let n = 0;
    for (let pos = 0; pos < source.length; pos += 65536) {
      try {
        term.write(source.slice(pos, pos + 65536), n === 0 ? () => (firstCbFired = true) : () => (lastCb = performance.now()));
        n++;
      } catch {
        break;
      }
    }
    const errors = [];
    const onErr = (e) => errors.push(String(e?.message ?? e));
    process.on('uncaughtException', onErr);
    const d0 = performance.now();
    term.dispose();
    const cpu0 = process.cpuUsage();
    await sleep(3000);
    const cpu = process.cpuUsage(cpu0);
    process.off('uncaughtException', onErr);
    out.nachDispose = {
      cpuMsIn3s: round((cpu.user + cpu.system) / 1000),
      ersterRueckrufKam: firstCbFired,
      rueckrufeNochNachMs: lastCb ? round(lastCb - d0) : null,
      fehler: errors.slice(0, 3),
    };
  }

  // Rückruf als Flusskontrolle: Eine „Shell“ liefert 60 MB in Stücken zu 64 KB so schnell wie möglich (1 MB je Takt),
  // ohne auf den Spiegel zu warten. Der Spiegel gibt xterm.js höchstens 1 MB und hält den Rest selbst; über 8 MB
  // verwirft er seine Liste (ein echter Spiegel begänne dann neu und schickte ein neues Bild).
  {
    const term = newTerm();
    gc();
    const m0 = mem();
    const queue = [];
    let queued = 0;
    let inXterm = 0;
    let maxInXterm = 0;
    let maxQueued = 0;
    let dropped = 0;
    let overflows = 0;
    let peakRss = 0;
    const LIMIT = 8 * MB;
    const pump = () => {
      while (queue.length && inXterm < MB) {
        const c = queue.shift();
        queued -= c.length;
        inXterm += c.length;
        maxInXterm = Math.max(maxInXterm, inXterm);
        term.write(c, () => {
          inXterm -= c.length;
          pump();
        });
      }
    };
    const loop = monitorEventLoopDelay({ resolution: 1 });
    loop.enable();
    const t0 = performance.now();
    await new Promise((resolve) => {
      let pos = 0;
      const total = 60 * MB;
      const tick = () => {
        peakRss = Math.max(peakRss, process.memoryUsage().rss);
        // 16 Stücke zu 64 KB je Takt: schneller, als xterm.js verarbeiten kann.
        for (let k = 0; k < 16 && pos < total; k++) {
          const c = source.slice(pos % (50 * MB), (pos % (50 * MB)) + 65536);
          pos += c.length;
          if (queued + c.length > LIMIT) {
            dropped += queued + c.length;
            overflows++;
            queue.length = 0;
            queued = 0;
          } else {
            queue.push(c);
            queued += c.length;
            maxQueued = Math.max(maxQueued, queued);
            pump();
          }
        }
        if (pos < total) setTimeout(tick, 1);
        else resolve();
      };
      tick();
    });
    await new Promise((r) => {
      const check = () => (queue.length === 0 && inXterm === 0 ? r() : setTimeout(check, 5));
      check();
    });
    loop.disable();
    out.mitRueckruf = {
      angeliefertMb: 60,
      verworfenMb: round(dropped / MB),
      ueberlaeufe: overflows,
      maxBeiXtermMb: round(maxInXterm / MB, 2),
      maxEigeneListeMb: round(maxQueued / MB, 2),
      ms: round(performance.now() - t0),
      loopMaxMs: round(loop.max / 1e6),
      speicherSpitzeMb: round(peakRss / MB - m0.rss),
    };
    term.dispose();
  }
  return out;
}

// ---------- Ablauf ----------

const PARTS = { speicher, bild, ueberlauf };

async function child(name) {
  const fn = PARTS[name];
  if (!fn) throw new Error(`Unbekannter Teil ${name}`);
  const result = await fn();
  process.stdout.write(`RESULT ${JSON.stringify(result)}\n`);
}

function orchestrate() {
  const meta = {
    runtime,
    versions: { node: process.versions.node, v8: process.versions.v8, electron: process.versions.electron ?? null },
    xtermHeadless: require('@xterm/headless/package.json').version,
    addonSerialize: require('@xterm/addon-serialize/package.json').version,
    cpu: os.cpus()[0].model,
    cores: os.cpus().length,
    platform: `${os.type()} ${os.release()}`,
  };
  const results = { meta };
  for (const name of ['speicher', 'bild', 'ueberlauf']) {
    const t0 = Date.now();
    const r = spawnSync(process.execPath, [...process.execArgv, import.meta.filename, name], {
      encoding: 'utf8',
      env: process.env,
      maxBuffer: 64 * MB,
      timeout: 600000,
    });
    const line = (r.stdout ?? '').split('\n').find((l) => l.startsWith('RESULT '));
    results[name] = line ? JSON.parse(line.slice(7)) : { fehler: r.error?.message ?? r.stderr?.slice(0, 2000), status: r.status };
    console.error(`${name}: ${Date.now() - t0} ms`);
  }
  const dir = path.join(os.tmpdir(), 'thub-spike-kosten');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `kosten-${runtime}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  console.error(`Rohdaten: ${file}`);
}

const arg = process.argv[2];
if (arg) await child(arg);
else orchestrate();
