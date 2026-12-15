// Wegwerf-Spike zu Ticket 59, Frage „Gebremste Oberfläche“: Wie lange braucht die Oberfläche einer Test-App, bis sie
// eine Anforderung des Verlaufs (`requestHistory` → `saveHistory`) beantwortet, sichtbar, verdeckt und minimiert?
//
// Aufbau (Einzelheiten in ../befunde-kosten.md):
// - Drei Test-Apps aus dist/ (vorher `npm run build`), je mit THUB_TEST_HIDDEN=1, eigenem THUB_TEST_DATA_DIR, eigenem
//   zufälligem Debug-Port für die Seite (CDP) und für den Hauptprozess (--inspect). App „V“ läuft mit
//   --disable-features=CalculateNativeWinOcclusion (Seite sichtbar) und wird später ohne Aktivierung minimiert
//   (ShowWindowAsync mit SW_SHOWMINNOACTIVE auf ihr eigenes Fenster). App „H“ läuft ohne die Option, also verdeckt.
//   App „S“ wie V, aber mit laufender Ausgabe (rund 20 KB/s).
// - Zusätze: --modus=bremse (setBackgroundThrottling(false) bei gebremster Seite), --modus=sauber (je eine App ohne
//   Vorgeschichte, 1 und 10 Minuten minimiert).
// - Im Hauptprozess (über --inspect) ein Mithörer an webContents.send und ipcMain: Er zählt die Ausgabe je Tab, merkt
//   sich jede Anforderung des Verlaufs (vom Kern oder vom Spike) und ordnet jede Antwort `saveHistory` der ältesten
//   offenen Anforderung zu (die Oberfläche antwortet der Reihe nach). Zeiten alle mit Date.now() im Hauptprozess.
// - Ausgabe kommt echt über die Shell: In einem cmd-Tab `type <Datei mit farbigem Text> & echo <Marke>`. Sobald die
//   Marke im Hauptprozess ankommt, schickt der Mithörer sofort `requestHistory` für diesen Tab, über denselben Kanal wie
//   der Kern. Gemessen wird die Zeit bis zur Antwort und ob die Antwort die Marke enthält.
//
// Aufruf: node spikes/fernsteuerung/kosten/oberflaeche.mjs [--phasen=1,10] [--klein=65536] [--gross=1048576]
//         node spikes/fernsteuerung/kosten/oberflaeche.mjs --modus=bremse | --modus=sauber
// Rohdaten: %TEMP%\thub-spike-kosten\oberflaeche-<Zeit>\ergebnis.json

import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { coloredText } from './farbtext.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const ELECTRON = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const opt = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? '1'];
  }),
);
const PHASES = (opt.phasen ?? '1,10').split(',').map(Number);
const SIZES = { klein: Number(opt.klein ?? 65536), gross: Number(opt.gross ?? 1048576) };
const STAMP = new Date().toISOString().replace(/[:.]/g, '-');
const BASE = path.join(os.tmpdir(), 'thub-spike-kosten', `oberflaeche-${STAMP}`);
const WORK = path.join(BASE, 'work');
const children = [];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a);

// ---------- Hilfen ----------

/** Zufälliger freier Port zwischen 20000 und 60000, nie 9222 oder 9333. */
async function freePort() {
  for (;;) {
    const port = 20000 + Math.floor(Math.random() * 40000);
    if (port === 9222 || port === 9333) continue;
    const ok = await new Promise((resolve) => {
      const s = net.createServer();
      s.once('error', () => resolve(false));
      s.listen(port, '127.0.0.1', () => s.close(() => resolve(true)));
    });
    if (ok) return port;
  }
}

/** Umgebung ohne die geerbten Variablen der echten THub und von Claude. */
function cleanEnv() {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (/^(THUB_|TERMHUB_|CLAUDE|ANTHROPIC)/i.test(k)) continue;
    env[k] = v;
  }
  return env;
}

async function getJson(url) {
  const res = await fetch(url);
  return res.json();
}

/** Minimaler Client für CDP bzw. das Inspector-Protokoll von Node (beide JSON über WebSocket). */
class Rpc {
  static connect(url) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      const rpc = new Rpc(ws);
      ws.addEventListener('open', () => resolve(rpc), { once: true });
      ws.addEventListener('error', (e) => reject(new Error(`WebSocket ${url}: ${e.message ?? e.type}`)), { once: true });
    });
  }
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.waiting = new Map();
    ws.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data);
      const w = msg.id !== undefined && this.waiting.get(msg.id);
      if (!w) return;
      this.waiting.delete(msg.id);
      if (msg.error) w.reject(new Error(JSON.stringify(msg.error)));
      else w.resolve(msg.result);
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.waiting.set(id, { resolve, reject }));
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`eval: ${JSON.stringify(r.exceptionDetails).slice(0, 500)}`);
    return r.result.value;
  }
  close() {
    this.ws.close();
  }
}

async function until(what, fn, timeoutMs = 30000, stepMs = 200) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      // weiter versuchen
    }
    if (Date.now() > end) throw new Error(`Zeitlimit: ${what}`);
    await sleep(stepMs);
  }
}

// ---------- Mithörer im Hauptprozess ----------

const HOOK = String.raw`(() => {
  if (globalThis.__spike) return { hwnd: globalThis.__spike.hwnd, pid: process.pid };
  const { BrowserWindow, ipcMain } = process.mainModule.require('electron');
  const win = BrowserWindow.getAllWindows()[0];
  if (!win) return null;
  const wc = win.webContents;
  const S = (globalThis.__spike = { out: {}, tail: {}, pending: {}, done: [], seq: 0, armed: null, hits: [], markerList: [] });
  S.win = win;
  S.hwnd = win.getNativeWindowHandle().readBigUInt64LE(0).toString();
  const orig = wc.send.bind(wc);
  S.request = (tabId, src) => {
    const r = { id: ++S.seq, tabId, src, t: Date.now() };
    (S.pending[tabId] ??= []).push(r);
    if (src === 'spike') orig('workspace:event', { type: 'requestHistory', tabIds: [tabId] });
    return r.id;
  };
  wc.send = (ch, ev, ...rest) => {
    // Erst weitergeben, dann auswerten: Die Anforderung muss hinter dem Stück mit der Marke ankommen.
    const sent = orig(ch, ev, ...rest);
    if (ch === 'workspace:event' && ev && typeof ev === 'object') {
      if (ev.type === 'output') {
        const now = Date.now();
        const o = (S.out[ev.tabId] ??= { bytes: 0, chunks: 0, last: 0 });
        o.bytes += ev.data.length;
        o.chunks++;
        o.last = now;
        const tail = ((S.tail[ev.tabId] ?? '') + ev.data).slice(-8000);
        S.tail[ev.tabId] = tail;
        const a = S.armed;
        // Ohne OSC-Sequenzen suchen: cmd setzt den Fenstertitel auf den laufenden Befehl samt Marke, bevor echo sie ausgibt.
        const text = a ? tail.replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '') : '';
        if (a && a.tabId === ev.tabId && text.includes(a.marker)) {
          S.armed = null;
          a.tHit = now;
          a.bytesAtHit = o.bytes;
          a.chunksAtHit = o.chunks;
          if (a.request) a.reqId = S.request(ev.tabId, 'spike');
          S.hits.push(a);
        }
      } else if (ev.type === 'requestHistory') {
        for (const id of ev.tabIds) S.request(id, 'kern');
      }
    }
    return sent;
  };
  ipcMain.on('workspace:command', (_e, cmd) => {
    if (!cmd || cmd.type !== 'saveHistory') return;
    const now = Date.now();
    const r = (S.pending[cmd.tabId] ?? []).shift();
    const c = typeof cmd.content === 'string' ? cmd.content : '';
    S.done.push({
      ...(r ?? { id: 0, tabId: cmd.tabId, src: '?' }),
      tAnswer: now,
      latency: r ? now - r.t : null,
      len: c.length,
      markers: S.markerList.filter((m) => c.includes(m)),
    });
  });
  return { hwnd: S.hwnd, pid: process.pid };
})()`;

// ---------- Test-App ----------

async function launch(name, { visible }) {
  const dir = path.join(BASE, name);
  const dataDir = path.join(dir, 'data');
  fs.mkdirSync(path.join(dataDir, 'THub-dev'), { recursive: true });
  const state = {
    version: 2,
    settings: { defaultShellId: 'cmd', defaultCwd: WORK },
    tabs: [],
    groups: [],
    activeTabId: null,
    recentDirs: [],
    closedTabs: [],
  };
  fs.writeFileSync(path.join(dataDir, 'THub-dev', 'state.json'), JSON.stringify(state));
  const env = cleanEnv();
  env.THUB_TEST_HIDDEN = '1';
  env.THUB_TEST_DATA_DIR = dataDir;
  const cdpPort = await freePort();
  const inspPort = await freePort();
  const argv = [`--remote-debugging-port=${cdpPort}`, `--inspect=${inspPort}`];
  if (visible) argv.push('--disable-features=CalculateNativeWinOcclusion');
  argv.push('.');
  const out = fs.openSync(path.join(dir, 'app.log'), 'a');
  const tLaunch = Date.now();
  const child = spawn(ELECTRON, argv, { cwd: ROOT, env, stdio: ['ignore', out, out] });
  children.push(child);
  log(`${name}: gestartet, PID ${child.pid}, CDP ${cdpPort}, Inspector ${inspPort}, sichtbar=${visible}`);

  // Seite suchen und verbinden; antwortet sie nicht mit window.thub, neu suchen und neu verbinden.
  let page = null;
  await until(
    `${name}: Seite mit window.thub`,
    async () => {
      const list = await getJson(`http://127.0.0.1:${cdpPort}/json/list`);
      const target = list.find((t) => t.type === 'page' && /dist\/renderer\/index\.html$/.test(t.url));
      if (!target) return false;
      const rpc = await Rpc.connect(target.webSocketDebuggerUrl);
      const ok = await Promise.race([rpc.eval(`typeof window.thub === 'object'`).catch(() => false), sleep(3000).then(() => false)]);
      if (ok) {
        page = rpc;
        return true;
      }
      rpc.close();
      return false;
    },
    90000,
    500,
  );
  await page.eval(`(() => {
    if (window.__vis) return;
    window.__vis = [[Date.now(), document.visibilityState, 'start']];
    document.addEventListener('visibilitychange', () => window.__vis.push([Date.now(), document.visibilityState]));
  })()`);
  // Prozessorzeit des Hauptthreads der Seite (TaskDuration in Thread-Zeit).
  await page.send('Performance.enable', { timeDomain: 'threadTicks' });

  const inspUrl = await until(`${name}: Inspector`, async () => {
    const list = await getJson(`http://127.0.0.1:${inspPort}/json/list`);
    return list[0]?.webSocketDebuggerUrl;
  });
  const main = await Rpc.connect(inspUrl);
  const hooked = await until(`${name}: Mithörer`, () => main.eval(HOOK), 30000);
  if (hooked.pid !== child.pid) throw new Error(`${name}: Hauptprozess ${hooked.pid} ist nicht der gestartete ${child.pid}`);

  const tabId = await until(`${name}: Tab`, async () => {
    const snap = await page.eval(`window.thub.loadSnapshot()`);
    return snap.tabs[0]?.id;
  });
  // Warten, bis die Shell ihre Eingabeaufforderung gezeigt hat.
  // Kam die Eingabeaufforderung schon vor dem Mithörer, alle 5 s ein Enter schicken, bis Ausgabe kommt.
  let lastPoke = Date.now();
  await until(
    `${name}: Ausgabe der Shell`,
    async () => {
      if ((await main.eval(`globalThis.__spike.out['${tabId}']?.bytes ?? 0`)) > 0) return true;
      if (Date.now() - lastPoke > 5000) {
        lastPoke = Date.now();
        await page.eval(`window.thub.send({ type: 'writeToTab', tabId: '${tabId}', data: '\\r' })`);
      }
      return false;
    },
    300000,
    250,
  );
  const readyMs = Date.now() - tLaunch;
  log(`${name}: bereit nach ${readyMs} ms, Tab ${tabId}, Fenster ${hooked.hwnd}`);
  return { name, child, page, main, tabId, hwnd: hooked.hwnd, pid: child.pid, results: [], visible, tStart: Date.now(), readyMs };
}

/** Prozessorzeit des Hauptthreads der Seite in ms (CDP Performance, TaskDuration). */
async function taskMs(app) {
  const { metrics } = await app.page.send('Performance.getMetrics');
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
  return Math.round(m.TaskDuration * 1000);
}

async function appState(app) {
  const pageState = await app.page.eval(`({ vis: document.visibilityState, hidden: document.hidden, focus: document.hasFocus() })`);
  const winState = await app.main.eval(
    `(() => { const w = globalThis.__spike.win; return { minimized: w.isMinimized(), visible: w.isVisible(), focused: w.isFocused(), throttling: w.webContents.getBackgroundThrottling() }; })()`,
  );
  const out = await app.main.eval(`globalThis.__spike.out[${JSON.stringify(app.tabId)}]?.bytes ?? 0`);
  return { t: Date.now(), ...pageState, ...winState, taskMs: await taskMs(app), outBytes: out };
}

function typeInto(app, data) {
  return app.page.eval(`window.thub.send({ type: 'writeToTab', tabId: ${JSON.stringify(app.tabId)}, data: ${JSON.stringify(data)} })`);
}

/** Wartet auf die Antwort zur Anforderung `reqId` (höchstens `capMs`). */
async function waitAnswer(app, reqId, capMs) {
  const end = Date.now() + capMs;
  for (;;) {
    const d = await app.main.eval(`globalThis.__spike.done.find((x) => x.id === ${reqId}) ?? null`);
    if (d) return d;
    if (Date.now() > end) return null;
    await sleep(100);
  }
}

/** Anforderung jetzt, ohne Vorbereitung (für die App mit laufender Ausgabe). */
async function requestNow(app, capMs) {
  const cpu0 = await taskMs(app);
  const reqId = await app.main.eval(`globalThis.__spike.request(${JSON.stringify(app.tabId)}, 'spike')`);
  const d = await waitAnswer(app, reqId, capMs);
  return { reqId, latencyMs: d ? d.latency : null, answered: !!d, capMs, len: d?.len, seitenCpuMs: (await taskMs(app)) - cpu0 };
}

/** Anforderung ohne vorherige grosse Ausgabe: kleine Ausgabe, 3 s warten, dann anfordern. */
async function idleRequest(app, label) {
  await typeInto(app, `echo leerlauf-${label}\r`);
  await sleep(3000);
  return requestNow(app, 120000);
}

let markerNo = 0;
/** Grosse Ausgabe über die Shell, Anforderung sofort nach ihrem Ende (im Hauptprozess ausgelöst). */
async function burst(app, size, label, capMs) {
  const tag = `${size}-${label}-${++markerNo}`;
  const marker = `SPIKE-ENDE-${tag}`;
  const file = path.join(WORK, `${size}.txt`);
  const cpu0 = await taskMs(app);
  await app.main.eval(`(() => {
    const S = globalThis.__spike;
    S.markerList.push(${JSON.stringify(marker)});
    S.armed = { tabId: ${JSON.stringify(app.tabId)}, marker: ${JSON.stringify(marker)}, request: true, tSent: Date.now(),
      bytesBefore: S.out[${JSON.stringify(app.tabId)}]?.bytes ?? 0, chunksBefore: S.out[${JSON.stringify(app.tabId)}]?.chunks ?? 0 };
  })()`);
  // Die Marke steht im getippten Befehl mit ^, in der Ausgabe von echo ohne.
  await typeInto(app, `type "${file}" & echo SPIKE^-ENDE-${tag}\r`);
  const hit = await until(
    `${app.name}: Marke ${marker}`,
    () => app.main.eval(`globalThis.__spike.hits.find((h) => h.marker === ${JSON.stringify(marker)}) ?? null`),
    180000,
    100,
  );
  const d = await waitAnswer(app, hit.reqId, capMs);
  return {
    fileBytes: fs.statSync(file).size,
    outBytes: hit.bytesAtHit - hit.bytesBefore,
    outChunks: hit.chunksAtHit - hit.chunksBefore,
    arrivalMs: hit.tHit - hit.tSent,
    reqId: hit.reqId,
    latencyMs: d ? d.latency : null,
    answered: !!d,
    capMs,
    complete: d ? d.markers.includes(marker) : null,
    len: d?.len,
    seitenCpuMs: (await taskMs(app)) - cpu0,
  };
}

async function phase(app, label, caps) {
  const r = { label, before: await appState(app) };
  r.leer = await idleRequest(app, label);
  r.klein = await burst(app, 'klein', label, caps.klein);
  r.gross = await burst(app, 'gross', label, caps.gross);
  r.after = await appState(app);
  app.results.push(r);
  const f = (b) => `${b.outBytes} B in ${b.arrivalMs} ms → ${b.latencyMs} ms (voll=${b.complete}, Seite ${b.seitenCpuMs} ms)`;
  log(
    `${app.name} ${label}: vis=${r.before.vis} min=${r.before.minimized} | leer ${r.leer.latencyMs} ms | klein ${f(r.klein)} | gross ${f(r.gross)}`,
  );
  return r;
}

/** ShowWindowAsync auf das eigene Fenster, ohne Aktivierung; prüft vorher, dass es dem eigenen Prozess gehört. */
function showWindow(app, cmd) {
  const ps = `
$ErrorActionPreference = 'Stop'
Add-Type -Namespace SpikeW -Name U -MemberDefinition '
[DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int n);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);'
$h = [IntPtr]::new([long]${app.hwnd})
$owner = 0
[void][SpikeW.U]::GetWindowThreadProcessId($h, [ref]$owner)
if ($owner -ne ${app.pid}) { throw "Fenster gehoert Prozess $owner, nicht ${app.pid}" }
$fg1 = [SpikeW.U]::GetForegroundWindow()
[void][SpikeW.U]::ShowWindowAsync($h, ${cmd})
Start-Sleep -Milliseconds 500
$fg2 = [SpikeW.U]::GetForegroundWindow()
"$fg1 $fg2 $([SpikeW.U]::IsIconic($h))"`;
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8' }).trim();
  const [fg1, fg2, iconic] = out.split(/\s+/);
  return { t: Date.now(), foregroundUnchanged: fg1 === fg2, iconic: iconic === 'True' };
}

async function closeApp(app) {
  // Ein angehängter Debugger hielte den Hauptprozess beim Beenden auf („Waiting for the debugger to disconnect“).
  app.main.close();
  await sleep(300);
  try {
    await Promise.race([app.page.eval(`window.close()`), sleep(2000)]);
  } catch {
    // Seite ist vielleicht schon weg
  }
  const exited =
    app.child.exitCode !== null ||
    (await Promise.race([new Promise((r) => app.child.once('exit', () => r(true))), sleep(20000).then(() => false)]));
  if (!exited) killTree(app.child);
  app.page.close();
  return exited;
}

/** Beendet nur die selbst gestarteten Apps samt ihren Kindern. */
function killTree(c) {
  if (c.exitCode !== null) return;
  try {
    execFileSync('taskkill', ['/T', '/F', '/PID', String(c.pid)], { stdio: 'ignore' });
  } catch {
    // Teile schon beendet
  }
  try {
    c.kill('SIGKILL');
  } catch {
    // schon beendet
  }
}
function killAll() {
  for (const c of children) killTree(c);
}
process.on('exit', killAll);
process.on('SIGINT', () => process.exit(130));

async function waitUntil(t) {
  while (Date.now() < t) await sleep(Math.min(5000, t - Date.now()));
}

async function collect(app) {
  return {
    phasen: app.results,
    sichtbarkeit: await app.page.eval('window.__vis'),
    antworten: await app.main.eval(
      `globalThis.__spike.done.map(({ id, src, t, tAnswer, latency, len }) => ({ id, src, t, tAnswer, latency, len }))`,
    ),
    offen: await app.main.eval(`Object.values(globalThis.__spike.pending).flat()`),
  };
}

// ---------- Ablauf ----------

async function main() {
  fs.mkdirSync(WORK, { recursive: true });
  for (const [size, bytes] of Object.entries(SIZES)) {
    fs.writeFileSync(path.join(WORK, `${size}.txt`), coloredText(bytes, 200, size === 'klein' ? 7 : 11));
  }
  // Laufende Ausgabe für App S: rund 20 KB farbiger Text pro Sekunde, wie ein Claude, das ständig zeichnet.
  fs.writeFileSync(path.join(WORK, 'strom.txt'), coloredText(20000, 200, 17));
  log(`Ordner ${BASE}; Phasen ${PHASES.join(', ')} min; Dateien ${JSON.stringify(SIZES)}`);
  const result = { stamp: STAMP, phases: PHASES, sizes: SIZES, versions: {}, notes: [] };
  const save = (extra = {}) => fs.writeFileSync(path.join(BASE, 'ergebnis.json'), JSON.stringify({ ...result, ...extra }, null, 2));

  const [V, H, S] = await Promise.all([
    launch('V', { visible: true }),
    launch('H', { visible: false }),
    launch('S', { visible: true }),
  ]);
  result.bereitMs = { V: V.readyMs, H: H.readyMs, S: S.readyMs };
  result.versions = await V.main.eval(`({ electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node })`);

  let resolveMin;
  const minimized = new Promise((r) => (resolveMin = r));

  // V: sichtbar messen, minimieren, nach 1 und 10 Minuten messen, wiederherstellen, messen.
  const flowV = (async () => {
    await phase(V, 'sichtbar', { klein: 60000, gross: 300000 });
    const m = showWindow(V, 7);
    await sleep(1000);
    result.minimizeV = { ...m, stateAfter1s: await appState(V) };
    log(`V minimiert: ${JSON.stringify(result.minimizeV)}`);
    resolveMin(m.t);
    for (const minutes of PHASES) {
      await waitUntil(m.t + minutes * 60000);
      await phase(V, `minimiert${minutes}`, { klein: 240000, gross: minutes >= 5 ? 540000 : 300000 });
      save();
    }
    const r = showWindow(V, 4);
    await sleep(1500);
    result.restoreV = { ...r, state: await appState(V) };
    await phase(V, 'wiederhergestellt', { klein: 60000, gross: 120000 });
  })();

  // H: verdeckt von Anfang an; Messungen zu denselben Zeiten wie V.
  const flowH = (async () => {
    await phase(H, 'verdeckt-start', { klein: 240000, gross: 300000 });
    const tMin = await Promise.race([minimized, sleep(900000).then(() => Date.now())]);
    for (const minutes of PHASES) {
      await waitUntil(tMin + minutes * 60000 + 5000);
      await phase(H, `verdeckt${minutes}`, { klein: 240000, gross: minutes >= 5 ? 540000 : 300000 });
      save();
    }
  })();

  // S: laufende Ausgabe, sichtbar 30 s, dann minimiert; Anforderungen des Kerns alle 30 s laufen mit.
  const flowS = (async () => {
    const strom = path.join(WORK, 'strom.txt');
    await typeInto(S, `for /L %i in (1,1,1000000) do @(type "${strom}" & ping -n 2 127.0.0.1 >nul)\r`);
    S.series = [];
    const sample = async (label) => {
      const st = await appState(S);
      S.series.push({ label, ...st });
      return st;
    };
    await sample('strom-start');
    await sleep(30000);
    const r0 = { label: 'sichtbar', before: await sample('sichtbar'), anfrage: await requestNow(S, 120000) };
    S.results.push(r0);
    log(`S sichtbar: ${JSON.stringify(r0.anfrage)}`);
    const m = showWindow(S, 7);
    result.minimizeS = m;
    const tMin = m.t;
    for (const minutes of PHASES) {
      const at = tMin + minutes * 60000 + 10000;
      while (Date.now() < at) {
        await sleep(Math.min(30000, at - Date.now()));
        await sample('laufend');
      }
      const r = { label: `minimiert${minutes}`, before: await sample(`minimiert${minutes}`) };
      r.anfrage = await requestNow(S, minutes >= 5 ? 540000 : 300000);
      r.after = await sample(`minimiert${minutes}-danach`);
      S.results.push(r);
      log(`S minimiert ${minutes} min: ${JSON.stringify(r.anfrage)}`);
      save();
    }
    // Wiederherstellen: Wie schnell holt die Seite auf?
    const rr = showWindow(S, 4);
    result.restoreS = rr;
    const r = { label: 'wiederhergestellt', before: await sample('wiederhergestellt') };
    r.anfrage = await requestNow(S, 300000);
    S.results.push(r);
    log(`S wiederhergestellt: ${JSON.stringify(r.anfrage)}`);
  })();

  const guard = (name, p) =>
    p.catch((err) => {
      log(`${name}: Fehler ${err.stack ?? err}`);
      result.notes.push({ t: Date.now(), fehler: name, text: String(err.stack ?? err) });
    });
  await Promise.all([guard('V', flowV), guard('H', flowH), guard('S', flowS)]);
  result.V = await collect(V);
  result.H = await collect(H);
  result.S = { ...(await collect(S)), verlauf: S.series };
  save();
  log(`Rohdaten: ${path.join(BASE, 'ergebnis.json')}`);

  for (const app of [V, H, S]) {
    const exited = await closeApp(app);
    log(`${app.name}: geordnet beendet=${exited}`);
  }
}

/**
 * Zusatz (--modus=bremse): App mit laufender Ausgabe (wie S), minimiert. Nach 90 s eine Anforderung; kommt nach 10 s
 * keine Antwort, setBackgroundThrottling(false) wie beim Beenden in main.ts. Wie schnell kommt die Antwort dann, und
 * was meldet die Seite als Sichtbarkeit?
 */
async function bremse() {
  fs.mkdirSync(WORK, { recursive: true });
  const strom = path.join(WORK, 'strom.txt');
  fs.writeFileSync(strom, coloredText(20000, 200, 17));
  const result = { stamp: STAMP, modus: 'bremse' };
  const B = await launch('B', { visible: true });
  result.bereitMs = B.readyMs;
  await typeInto(B, `for /L %i in (1,1,1000000) do @(type "${strom}" & ping -n 2 127.0.0.1 >nul)\r`);
  await sleep(5000);
  result.minimiert = showWindow(B, 7);
  await sleep(90000);
  result.vorher = await appState(B);
  const reqId = await B.main.eval(`globalThis.__spike.request(${JSON.stringify(B.tabId)}, 'spike')`);
  let d = await waitAnswer(B, reqId, 10000);
  result.ohneLoesen = d ? { latencyMs: d.latency } : { latencyMs: null, nachMs: 10000 };
  if (!d) {
    const tRel = Date.now();
    await B.main.eval('globalThis.__spike.win.webContents.setBackgroundThrottling(false)');
    await sleep(300);
    result.nachLoesen = await appState(B);
    d = await waitAnswer(B, reqId, 180000);
    result.antwort = d && { gesamtMs: d.latency, nachLoesenMs: d.tAnswer - tRel, len: d.len };
    result.nachAntwort = await appState(B);
    await B.main.eval('globalThis.__spike.win.webContents.setBackgroundThrottling(true)');
    await sleep(1000);
    result.wiederGebremst = await appState(B);
  }
  result.sichtbarkeit = await B.page.eval('window.__vis');
  result.antworten = await B.main.eval(
    'globalThis.__spike.done.map(({ id, src, t, tAnswer, latency, len }) => ({ id, src, t, tAnswer, latency, len }))',
  );
  log(`Bremse: ${JSON.stringify({ ...result, antworten: undefined })}`);
  fs.writeFileSync(path.join(BASE, 'ergebnis.json'), JSON.stringify(result, null, 2));
  log(`Rohdaten: ${path.join(BASE, 'ergebnis.json')}`);
  log(`B: geordnet beendet=${await closeApp(B)}`);
}

/**
 * Zusatz (--modus=sauber): je Messpunkt eine eigene App ohne Vorgeschichte. Beide werden gleich nach dem Start minimiert;
 * Z1 misst nach 1 Minute, Z10 nach 10 Minuten (ohne Rückstand, 64 KB, 1 MB). Danach wiederherstellen und messen, wie
 * schnell offene Anforderungen dann beantwortet werden.
 */
async function sauber() {
  fs.mkdirSync(WORK, { recursive: true });
  for (const [size, bytes] of Object.entries(SIZES)) {
    fs.writeFileSync(path.join(WORK, `${size}.txt`), coloredText(bytes, 200, size === 'klein' ? 7 : 11));
  }
  const result = { stamp: STAMP, modus: 'sauber', sizes: SIZES };
  const save = () => fs.writeFileSync(path.join(BASE, 'ergebnis.json'), JSON.stringify(result, null, 2));
  const apps = await Promise.all([launch('Z1', { visible: true }), launch('Z10', { visible: true })]);
  const flow = async (app, minutes) => {
    const m = showWindow(app, 7);
    result[`minimiert${app.name}`] = m;
    await waitUntil(m.t + minutes * 60000);
    await phase(app, `minimiert${minutes}`, { klein: 240000, gross: 300000 });
    const r = showWindow(app, 4);
    result[`wiederhergestellt${app.name}`] = r;
    await sleep(5000);
    result[app.name] = await collect(app);
    result[app.name].nachWiederherstellen = result[app.name].antworten
      .filter((x) => x.tAnswer >= r.t)
      .map((x) => ({ id: x.id, src: x.src, nachMs: x.tAnswer - r.t }));
    save();
  };
  await Promise.all([flow(apps[0], 1), flow(apps[1], 10)]);
  log(`Rohdaten: ${path.join(BASE, 'ergebnis.json')}`);
  for (const app of apps) log(`${app.name}: geordnet beendet=${await closeApp(app)}`);
}

(opt.modus === 'bremse' ? bremse() : opt.modus === 'sauber' ? sauber() : main()).then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    killAll();
    process.exit(1);
  },
);
