// Ticket 59, Teil „Nachrichten“: zeichnet die Ausgabe einer echten Claude-Session in node-pty auf.
//
// Aufruf (aus spikes/fernsteuerung/nachrichten/): node aufzeichnen.mjs <lauf>
//   zeichnen-vollbild   Claude im Vollbild (Standard), ein Prompt, darauf eine Antwort, die über zehn Minuten langsam
//                       kommt: zuerst 20 s nichts, dann abwechselnd 45–90 s Text (ein Wort alle 120–450 ms) und
//                       15–35 s Stillstand (nur SSE-ping). Claude zeichnet die ganze Zeit sein Wartezeichen.
//   zeichnen-normal     dasselbe ohne Vollbild (CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1)
//   bedienen-vollbild   kurze Antwort, danach 60 s Ruhe, Tippen wie ein Mensch (Wortgruppen mit Pausen), Löschen,
//                       60 s Mausbewegung mit 60 Hz (SGR, ESC[<35;x;yM), 10 s Pause, 60 s dieselbe Bewegung gedrosselt
//                       (nur die letzte Lage alle 250 ms)
//   bedienen-normal     wie bedienen-vollbild ohne Vollbild und ohne Maus (ohne Vollbild schaltet Claude die
//                       Mausmeldung nicht ein)
//   probe               nur starten, Bildschirm zeigen, beenden
//
// Aufbau wie spikes/claude-hooks/api-fehler.mjs (Ticket 49): das installierte claude.exe in node-pty (mit der
// mitgelieferten ConPTY wie in THub, useConptyDll), 200×50, Arbeitsordner im Temp-Ordner, ohne die geerbten CLAUDE*-,
// ANTHROPIC*-, THUB_*- und TERMHUB_*-Variablen, eigene Ordner für CLAUDE_CONFIG_DIR, HOME und USERPROFILE,
// Platzhalter-Schlüssel, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1, DISABLE_AUTOUPDATER=1. ANTHROPIC_BASE_URL zeigt auf
// einen nachgemachten API-Server auf 127.0.0.1 (unten). Keine Anfrage erreicht die echte API. Die Ausgabe geht in ein
// @xterm/headless (wie der geplante Spiegel); dessen Antworten an Programme gehen an Claude zurück, wie heute die
// Oberfläche von THub antwortet. Harte Zeitgrenze pro Lauf (SPIKE_LIMIT_MS), danach taskkill /T /F auf die eigene PID.
//
// Rohdaten unter SPIKE_DIR (Standard %TEMP%\thub-spike-fs-nachrichten\<lauf>): aufnahme.jsonl (erste Zeile Kopf, dann
// je Stück {t, n, d} bzw. je Ereignis {t, e, …}), bildschirme.txt. Nicht einchecken; redigiert ablegen mit ablegen.mjs.

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pty = require('node-pty');
const { Terminal } = require('@xterm/headless');

const RUNS = ['probe', 'zeichnen-vollbild', 'zeichnen-normal', 'bedienen-vollbild', 'bedienen-normal'];
const run = process.argv[2];
if (!RUNS.includes(run)) {
  console.error(`Lauf fehlt oder unbekannt: ${run}. Möglich: ${RUNS.join(', ')}`);
  process.exit(1);
}
const FULLSCREEN = !run.endsWith('-normal');
const COLS = 200;
const ROWS = 50;
const DRAW_MS = Number(process.env.SPIKE_DRAW_MS || 600_000);
const LIMIT_MS = Number(process.env.SPIKE_LIMIT_MS || (run.startsWith('zeichnen') ? DRAW_MS + 150_000 : run === 'probe' ? 60_000 : 480_000));
const BASE_DIR = process.env.SPIKE_DIR || path.join(os.tmpdir(), 'thub-spike-fs-nachrichten');
const DIR = path.join(BASE_DIR, run);
const CONFIG_DIR = path.join(DIR, 'config');
const HOME_DIR = path.join(DIR, 'home');
const WS_DIR = path.join(DIR, 'ws');
const API_KEY = 'sk-ant-api03-' + 'P'.repeat(86) + '-SPIKEAA';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Reproduzierbarer Zufall (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const between = (r, lo, hi) => lo + r() * (hi - lo);

// ---------- Aufnahme ----------

fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
const t0 = Date.now();
const now = () => Date.now() - t0;
const lines = [];
const out = fs.createWriteStream(path.join(DIR, 'aufnahme.jsonl'));
const screensFile = path.join(DIR, 'bildschirme.txt');
fs.writeFileSync(screensFile, '');
const marks = {};

function record(obj) {
  const line = JSON.stringify(obj);
  lines.push(line);
  out.write(line + '\n');
}
function event(e, extra = {}) {
  record({ t: now(), e, ...extra });
}
function mark(name) {
  marks[name] = now();
  event('marke', { name });
  console.log(`[${(now() / 1000).toFixed(1)}s] ${name}`);
}

// ---------- nachgemachter API-Server ----------

function messagesText(body) {
  const parts = [];
  for (const m of body?.messages ?? []) {
    if (typeof m.content === 'string') parts.push(m.content);
    else for (const c of m.content ?? []) if (typeof c.text === 'string') parts.push(c.text);
  }
  return parts.join('\n');
}
function lastUserText(body) {
  const msgs = body?.messages ?? [];
  for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].role === 'user') return messagesText({ messages: [msgs[i]] });
  return '';
}
/** Hauptgespräch: Tools und der Marker aus dem Prompt; alles andere ist eine Nebenanfrage (Titel, Vorschläge …). */
function classify(body) {
  const text = messagesText(body);
  const system = JSON.stringify(body?.system ?? '');
  if (text.includes('MARKER-MAIN') && Array.isArray(body?.tools) && body.tools.length > 0 && !/suggest/i.test(lastUserText(body)) && !/suggestion/i.test(system.slice(0, 400))) return 'main';
  return 'side';
}
const requestId = () => 'req_spike' + crypto.randomBytes(8).toString('hex');
const sse = (res, ev, data) => res.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`);
function messageStart(body) {
  return {
    type: 'message_start',
    message: {
      id: 'msg_spike' + crypto.randomBytes(8).toString('hex'),
      type: 'message',
      role: 'assistant',
      model: body?.model || 'claude-haiku-spike',
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: { input_tokens: 120, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
    },
  };
}
function finishStream(res, outputTokens) {
  sse(res, 'message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: outputTokens } });
  sse(res, 'message_stop', { type: 'message_stop' });
  res.end();
}
async function quickReply(res, body, text, delayMs) {
  if (!body?.stream) {
    const msg = messageStart(body).message;
    msg.content = [{ type: 'text', text }];
    msg.stop_reason = 'end_turn';
    const data = JSON.stringify(msg);
    res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), 'request-id': requestId() });
    res.end(data);
    return 'json';
  }
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'request-id': requestId() });
  sse(res, 'message_start', messageStart(body));
  sse(res, 'content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  let n = 0;
  for (const w of text.split(/(?<=[ \n])/)) {
    if (delayMs) await sleep(delayMs);
    sse(res, 'content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: w } });
    n++;
  }
  sse(res, 'content_block_stop', { type: 'content_block_stop', index: 0 });
  finishStream(res, n);
  return 'stream';
}

/** Wortquelle für den langen Text: Absätze, Überschriften, Listen, ein Codeblock; reproduzierbar. */
function* longText(r) {
  const words = 'Der Spiegel bekommt dieselbe Ausgabe wie die Ansicht und baut daraus ein Bild aus Zellen Farben Cursor und Modi das Bild geht verschlüsselt an den Gast der es in ein eigenes Terminal schreibt und danach jede weitere Ausgabe ab der nächsten Nummer bekommt so geht nichts verloren und nichts kommt doppelt die Abstände beim Bündeln bestimmen wie viele Nachrichten pro Stunde entstehen und wie schnell ein Echo zurückkommt'.split(' ');
  let section = 1;
  for (;;) {
    yield `\n\n## Abschnitt ${section++}\n\n`;
    const paras = 1 + Math.floor(r() * 3);
    for (let p = 0; p < paras; p++) {
      const len = 25 + Math.floor(r() * 50);
      for (let i = 0; i < len; i++) {
        let w = words[Math.floor(r() * words.length)];
        if (i === 0) w = w[0].toUpperCase() + w.slice(1);
        if (r() < 0.06) w = `**${w}**`;
        else if (r() < 0.05) w = `\`${w.toLowerCase()}\``;
        yield w + (i === len - 1 ? '.' : r() < 0.08 ? ', ' : ' ');
      }
      yield '\n\n';
    }
    if (r() < 0.6) {
      for (let i = 0, n = 3 + Math.floor(r() * 4); i < n; i++) {
        yield '- ';
        for (let j = 0, m = 4 + Math.floor(r() * 8); j < m; j++) yield words[Math.floor(r() * words.length)] + ' ';
        yield '\n';
      }
    }
    if (r() < 0.35) {
      yield '\n```js\n';
      for (let i = 0, n = 3 + Math.floor(r() * 5); i < n; i++) {
        yield `const wert${i} = bündeln(ausgabe, { abstand: ${[100, 250, 500, 1000][i % 4]} });\n`;
      }
      yield '```\n';
    }
  }
}

/**
 * Die lange, langsame Antwort: 20 s nichts (Header zurückgehalten), dann abwechselnd Text- und Stillstandsphasen.
 * Claude Code 2.1.340 zeigt einen Textblock erst, wenn er abgeschlossen ist (bis dahin nur „↓ n tokens“ am
 * Wartezeichen). Eine Textphase besteht deshalb aus mehreren Blöcken zu 6–20 s, damit laufend neuer Text erscheint.
 */
async function slowReply(res, body, state) {
  const r = rng(59);
  const start = Date.now();
  const total = DRAW_MS + 60_000;
  state.slow = { phases: [] };
  const phase = (kind, ms) => state.slow.phases.push({ kind, ab: Date.now() - start, ms: Math.round(ms) });
  phase('warten-auf-antwort', 20_000);
  await sleep(20_000);
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'request-id': requestId() });
  sse(res, 'message_start', messageStart(body));
  sse(res, 'ping', { type: 'ping' });
  const gen = longText(r);
  let n = 0;
  let index = 0;
  let streaming = true;
  const alive = () => Date.now() - start < total && !res.destroyed;
  while (alive()) {
    const ms = streaming ? between(r, 45_000, 90_000) : between(r, 15_000, 35_000);
    phase(streaming ? 'text' : 'stillstand', ms);
    const end = Date.now() + ms;
    while (Date.now() < end && alive()) {
      if (streaming) {
        const blockEnd = Math.min(end, Date.now() + between(r, 6_000, 20_000));
        sse(res, 'content_block_start', { type: 'content_block_start', index, content_block: { type: 'text', text: '' } });
        while (Date.now() < blockEnd && alive()) {
          await sleep(between(r, 120, 450));
          sse(res, 'content_block_delta', { type: 'content_block_delta', index, delta: { type: 'text_delta', text: gen.next().value } });
          n++;
        }
        sse(res, 'content_block_stop', { type: 'content_block_stop', index });
        index++;
      } else {
        await sleep(3000);
        sse(res, 'ping', { type: 'ping' });
      }
    }
    streaming = !streaming;
  }
  if (res.destroyed) return 'abgebrochen';
  finishStream(res, n);
  return `langsam ${n} Deltas in ${index} Blöcken`;
}

const SHORT_ANSWER = [
  'Hier eine kurze Antwort mit etwas Struktur, damit über dem Eingabefeld Text steht.',
  '',
  '## Zusammenfassung',
  '',
  '- Der Spiegel bekommt dieselbe Ausgabe wie die Ansicht.',
  '- Das Bild nennt die letzte enthaltene Nummer.',
  '- Mehr dazu unter https://example.com/fernsteuerung/abstaende und in `docs/specs/fernsteuerung.md`.',
  '',
  '```js',
  'const abstand = nachEingabe ? 100 : 250;',
  '```',
  '',
  ...Array.from({ length: 12 }, (_, i) => `${i + 1}. Zeile ${i + 1} der Antwort, damit der Bildschirm gefüllt ist und die Maus über Text fährt.`),
  '',
  'Fertig.',
].join('\n');

function startApiServer(state) {
  const server = http.createServer((req, res) => {
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (c) => (raw += c));
    req.on('end', async () => {
      let body = null;
      try {
        body = raw ? JSON.parse(raw) : null;
      } catch {}
      const url = req.url || '';
      let outcome;
      try {
        if (req.method !== 'POST' || !url.startsWith('/v1/messages')) {
          res.writeHead(404, { 'content-type': 'application/json' });
          res.end('{"type":"error","error":{"type":"not_found_error","message":"Not found"}}');
          outcome = '404';
        } else if (url.includes('count_tokens')) {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end('{"input_tokens":120}');
          outcome = 'count_tokens';
        } else if (classify(body) === 'main' && !state.mainDone) {
          state.mainDone = true;
          state.mainAt = now();
          event('api', { rolle: 'haupt' });
          outcome = run.startsWith('zeichnen') ? await slowReply(res, body, state) : await quickReply(res, body, SHORT_ANSWER, 25);
          state.mainEndAt = now();
        } else {
          outcome = await quickReply(res, body, 'OK', 0);
        }
      } catch (err) {
        outcome = `fehler ${err?.message}`;
        try {
          res.socket?.destroy();
        } catch {}
      }
      state.requests.push({ t: now(), url, outcome });
      console.log(`[${(now() / 1000).toFixed(1)}s]   API ${url} -> ${outcome}`);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ base: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })));
}

// ---------- Claude in node-pty ----------

function findClaudeExe() {
  const candidate = path.join(process.env.USERPROFILE || os.homedir(), '.local', 'bin', 'claude.exe');
  if (fs.existsSync(candidate)) return candidate;
  const lines = execFileSync('where.exe', ['claude'], { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
  return lines.find((l) => l.toLowerCase().endsWith('claude.exe')) || lines[0];
}

function isolatedEnv(apiBase) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (/^(CLAUDE|ANTHROPIC|THUB_|TERMHUB_)/i.test(k) || k === 'AI_AGENT') continue;
    env[k] = v;
  }
  env.NO_PROXY = [env.NO_PROXY, '127.0.0.1,localhost'].filter(Boolean).join(',');
  Object.assign(env, {
    CLAUDE_CONFIG_DIR: CONFIG_DIR,
    HOME: HOME_DIR,
    USERPROFILE: HOME_DIR,
    ANTHROPIC_API_KEY: API_KEY,
    ANTHROPIC_BASE_URL: apiBase,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    DISABLE_AUTOUPDATER: '1',
    CLAUDE_CODE_HIDE_CWD: '1',
    // Die Anfrage läuft absichtlich länger als die üblichen 10 Minuten.
    API_TIMEOUT_MS: '3600000',
  });
  if (!FULLSCREEN) env.CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN = '1';
  return env;
}

function prepareConfig(version) {
  for (const d of [CONFIG_DIR, HOME_DIR, WS_DIR]) fs.mkdirSync(d, { recursive: true });
  const project = { hasTrustDialogAccepted: true, hasCompletedProjectOnboarding: true, allowedTools: [] };
  const projects = {};
  for (const dir of new Set([WS_DIR, fs.realpathSync.native(WS_DIR)])) {
    projects[dir] = project;
    projects[dir.replace(/\\/g, '/')] = project;
  }
  fs.writeFileSync(
    path.join(CONFIG_DIR, '.claude.json'),
    JSON.stringify({ hasCompletedOnboarding: true, lastOnboardingVersion: version, theme: 'dark', customApiKeyResponses: { approved: [API_KEY.slice(-20)], rejected: [] }, projects }, null, 2),
  );
  fs.writeFileSync(path.join(CONFIG_DIR, 'settings.json'), '{}\n');
}

// ---------- Ablauf ----------

const state = { requests: [], mainDone: false, mainAt: null, mainEndAt: null };
let proc = null;
let term = null;
let exited = false;
let api = null;

function killTree() {
  if (!proc || exited) return;
  try {
    execFileSync('taskkill.exe', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
  } catch {}
  try {
    proc.kill();
  } catch {}
}

async function finish(code) {
  clearTimeout(watchdog);
  killTree();
  await sleep(500);
  event('ende', { code });
  api?.close();
  const meta = { lauf: run, marken: marks, anfragen: state.requests, phasen: state.slow?.phases ?? null };
  fs.writeFileSync(path.join(DIR, 'ablauf.json'), JSON.stringify(meta, null, 2));
  out.end(() => process.exit(code));
}

const watchdog = setTimeout(() => {
  console.log(`ZEITGRENZE ${LIMIT_MS} ms erreicht: beende den eigenen Prozessbaum`);
  finish(2);
}, LIMIT_MS);

function screen() {
  const b = term.buffer.active;
  const rows = [];
  for (let i = b.viewportY; i < b.viewportY + ROWS; i++) rows.push(b.getLine(i)?.translateToString(true) ?? '');
  return rows.join('\n').replace(/\s+$/, '');
}
function snap(label) {
  const s = screen();
  fs.appendFileSync(screensFile, `===== ${label} (t=${now()} ms, Puffer ${term.buffer.active.type})\n${s}\n\n`);
  return s;
}
/** Wartet, bis xterm.js alles verarbeitet hat. */
const flush = () => new Promise((r) => term.write('', r));

async function waitScreen(re, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end && !exited) {
    await flush();
    if (re.test(screen())) return true;
    await sleep(150);
  }
  return false;
}

function send(data, e, extra = {}) {
  event(e, { d: data, ...extra });
  proc.write(data);
}

async function typeText(text) {
  for (const ch of text) {
    send(ch, 'taste');
    await sleep(40);
  }
}

async function startClaude() {
  const exe = findClaudeExe();
  const version = execFileSync(exe, ['--version'], { encoding: 'utf8', env: isolatedEnv('http://127.0.0.1:9'), timeout: 30000 }).trim();
  prepareConfig(version.split(' ')[0]);
  api = await startApiServer(state);
  record({ kopf: true, lauf: run, version, cols: COLS, rows: ROWS, vollbild: FULLSCREEN, start: new Date(t0).toISOString(), plattform: `${os.type()} ${os.release()}`, node: process.version, nodePty: require('node-pty/package.json').version, xtermHeadless: require('@xterm/headless/package.json').version });
  console.log(`Claude Code ${version}, Lauf ${run}, Vollbild ${FULLSCREEN}, Rohdaten ${DIR}`);
  term = new Terminal({ cols: COLS, rows: ROWS, scrollback: 1000, allowProposedApi: true, windowsPty: { backend: 'conpty' } });
  // Antworten des Terminals auf Anfragen der Programme gehen zurück an Claude, wie heute aus der Oberfläche.
  term.onData((d) => {
    if (!proc || exited) return;
    event('antwort', { d });
    proc.write(d);
  });
  proc = pty.spawn(exe, ['--model', 'haiku'], { name: 'xterm-256color', cols: COLS, rows: ROWS, cwd: WS_DIR, env: isolatedEnv(api.base), useConpty: true, useConptyDll: true });
  event('start', { pid: proc.pid });
  proc.onData((d) => {
    record({ t: now(), n: Buffer.byteLength(d), d });
    term.write(d);
  });
  proc.onExit(({ exitCode }) => {
    exited = true;
    event('exit', { exitCode });
    console.log(`claude beendet, exitCode=${exitCode}`);
  });
  // Dialoge beim Start: Vertrauen (vorausgewählt „No, exit“) und, falls die Freigabe nicht griff, der Schlüssel.
  const end = Date.now() + 40_000;
  while (Date.now() < end && !exited) {
    await flush();
    const s = screen();
    if (/trust this folder/i.test(s)) {
      snap('vertrauen');
      for (let i = 0; i < 3 && !/❯\s*\d?\.?\s*Yes, I trust/.test(screen()); i++) {
        send('\x1b[B', 'taste');
        await sleep(400);
        await flush();
      }
      if (!/❯\s*\d?\.?\s*Yes, I trust/.test(screen())) throw new Error('„Yes, I trust this folder“ nicht auswählbar');
      send('\r', 'taste');
      await sleep(1500);
      continue;
    }
    if (/Do you want to use this API key/i.test(s)) {
      snap('schluessel');
      for (let i = 0; i < 3 && !/❯\s*1?\.?\s*Yes/.test(screen()); i++) {
        send('\x1b[A', 'taste');
        await sleep(400);
        await flush();
      }
      send('\r', 'taste');
      await sleep(1500);
      continue;
    }
    if (/for shortcuts|shift\+tab to cycle|mode on/i.test(s) && /❯|>/.test(s)) break;
    await sleep(300);
  }
  await sleep(2000);
  snap('bereit');
  mark('bereit');
}

async function prompt(text) {
  await typeText(text);
  await sleep(400);
  send('\r', 'taste');
  mark('prompt-abgeschickt');
}

/** Lage der Maus nach ms: Dreieck über die ganze Breite (60 Spalten/s), Sinus über die Höhe. 1-basiert. */
function mouseAt(ms) {
  const s = ms / 1000;
  const span = COLS - 1;
  const p = (s * 60) % (2 * span);
  const x = 1 + Math.round(p <= span ? p : 2 * span - p);
  const y = 1 + Math.round((ROWS - 1) * (0.5 + 0.48 * Math.sin((2 * Math.PI * s) / 7.3)));
  return { x, y };
}

async function mouse(label, everyMs, durationMs) {
  mark(`${label}-start`);
  const begin = Date.now();
  let next = begin;
  let last = null;
  let sent = 0;
  while (Date.now() - begin < durationMs && !exited) {
    const { x, y } = mouseAt(Date.now() - begin);
    // Wie xterm.js: eine Bewegung nur melden, wenn sich die Zelle ändert.
    if (!last || last.x !== x || last.y !== y) {
      send(`\x1b[<35;${x};${y}M`, 'maus');
      sent++;
      last = { x, y };
    }
    next += everyMs;
    const wait = next - Date.now();
    if (wait > 0) await sleep(wait);
  }
  mark(`${label}-ende`);
  console.log(`  ${sent} Mausmeldungen in ${durationMs} ms`);
}

/** Tippt wie ein Mensch: Zeichen alle 90–220 ms, nach Wörtern länger, nach 4–7 Wörtern 1,5–3 s Pause. */
async function humanTyping(text, r) {
  let words = 0;
  let groupSize = 4 + Math.floor(r() * 4);
  for (const ch of text) {
    send(ch, 'taste');
    let wait = between(r, 90, 220);
    if (ch === ' ') {
      words++;
      wait += between(r, 100, 400);
      if (words >= groupSize) {
        words = 0;
        groupSize = 4 + Math.floor(r() * 4);
        wait += between(r, 1500, 3000);
      }
    }
    await sleep(wait);
  }
}

async function main() {
  try {
    await startClaude();
    if (run === 'probe') {
      await sleep(3000);
      snap('probe');
      console.log(screen());
      return finish(0);
    }
    if (run.startsWith('zeichnen')) {
      await prompt('MARKER-MAIN Bitte schreib langsam einen langen Text.');
      mark('zeichnen-start');
      const shots = setInterval(() => snap('laufend'), 30_000);
      await sleep(DRAW_MS);
      clearInterval(shots);
      mark('zeichnen-ende');
      snap('ende');
      return finish(0);
    }
    // bedienen-*
    await prompt('MARKER-MAIN Bitte antworte kurz.');
    const ended = await (async () => {
      const end = Date.now() + 60_000;
      while (Date.now() < end && state.mainEndAt === null) await sleep(200);
      return state.mainEndAt !== null;
    })();
    if (!ended) throw new Error('Antwort kam nicht');
    await sleep(4000);
    snap('nach-antwort');
    mark('ruhe-start');
    await sleep(60_000);
    mark('ruhe-ende');
    snap('nach-ruhe');
    const r = rng(71);
    const text =
      'bitte prüfe ob die abstände beim bündeln reichen und schreib mir dann eine kurze liste mit allen stellen im code an denen ausgabe gebündelt wird und wie oft das passiert wenn claude im vollbild läuft und der gast gleichzeitig tippt';
    mark('tippen-start');
    await humanTyping(text, r);
    mark('tippen-ende');
    snap('getippt');
    await sleep(1500);
    mark('loeschen-start');
    for (let i = 0; i < 40; i++) {
      send('\x7f', 'taste');
      await sleep(between(r, 100, 180));
    }
    mark('loeschen-ende');
    await sleep(1000);
    // Rest schnell löschen (nicht ausgewertet)
    mark('aufraeumen-start');
    for (let i = 0; i < text.length - 40 + 5; i++) {
      send('\x7f', 'taste');
      await sleep(15);
    }
    await sleep(2000);
    mark('aufraeumen-ende');
    snap('geleert');
    if (FULLSCREEN) {
      await sleep(3000);
      await mouse('maus60', 1000 / 60, 60_000);
      snap('nach-maus60');
      await sleep(10_000);
      await mouse('maus4', 250, 60_000);
      snap('nach-maus4');
      await sleep(5000);
    }
    mark('fertig');
    return finish(0);
  } catch (err) {
    console.log(`FEHLER ${err?.stack || err}`);
    try {
      snap('fehler');
    } catch {}
    return finish(1);
  }
}

main();
