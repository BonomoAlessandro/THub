// Vorprüfung zu Ticket 41: Aufgaben-Werkzeuge über einen MCP-Server (HTTP) mit dem installierten Claude Code.
// Aufruf (im Wurzelordner des Repos): node spikes/claude-mcp/mcp.mjs <lauf>
//
//   start            --mcp-config=<Datei>, Haiku: Ersetzung, Freigabe des Servers, Protokoll, /mcp und /context (0 Prompts)
//   standard         wie start, aber mit dem Standardmodell des Nutzers (ohne --model): /context, /mcp (0 Prompts)
//   haupt            „Merk dir, dass ich morgen …“ und die Frage nach dem Kennwort aus `instructions` (2 Prompts)
//   manual           „Bis Montag muss ich noch …“ mit --permission-mode manual (1 Prompt)
//   kontrolle        wie manual, aber die Hook-Datei ohne permissions.allow; die Rückfrage wird abgelehnt (1 Prompt)
//   fortsetzen       --resume der Session aus `haupt` mit denselben Angaben: /mcp, /context (0 Prompts)
//   form-gleich      --mcp-config=<Datei> "Prompt": Kommt der Prompt als Prompt an? Der Hook sperrt ihn (0 Prompts)
//   form-ohne        --mcp-config <Datei> "Prompt" ohne `=` (0 Prompts, ein Prompt würde ebenfalls gesperrt)
//   zwei             --mcp-config=<THub> --mcp-config=<Nutzer>, beide mit einem Server `thub` (Reihenfolge des Starters)
//   zwei-umgekehrt   dieselben Dateien in umgekehrter Reihenfolge (0 Prompts)
//   varianten        ${…} in der Adresse, eine fehlende Variable, ${VAR:-vorgabe} (0 Prompts)
//   projekt          .mcp.json im Arbeitsordner mit einem Server `thub` neben --mcp-config (0 Prompts)
//   aus              Server nicht erreichbar (Port geschlossen): Anzeige und Dauer des Starts (0 Prompts)
//   haengt           Server nimmt an und antwortet nie (0 Prompts)
//   samples          redigierte Mitschnitte nach samples/ und Abläufe nach befunde-mcp.json (ohne Claude)
//
// Aufbau wie die Messungen zu den Tickets 10 bis 13, 37 und 38 (docs/spikes/claude-hooks.md): eigener Server auf
// 127.0.0.1 mit zufälligem Port und eigenem Token, eigene Datei per --settings (Hooks und permissions.allow), eine
// MCP-Konfiguration per --mcp-config, das installierte claude.exe in node-pty in einem Arbeitsordner im Temp-Ordner,
// ohne die geerbten CLAUDE*- und THUB_*-Variablen, mit der Konfiguration des Nutzers. Variablen heissen SPIKE_*,
// Kopfzeilen X-Spike-*, damit nichts mit einer laufenden THub verwechselt wird. Jeder Lauf hat eine harte Zeitgrenze
// (SPIKE_LIMIT_MS, Standard 120 s): Danach beendet das Skript den Prozessbaum des selbst gestarteten claude
// (taskkill /T über die eigene Prozess-ID) und sich selbst.
//
// Rohdaten (Zeitachsen, Terminalausgabe, Debug-Log) landen unter SPIKE_DIR (Standard: %TEMP%\thub-spike-mcp) und
// werden nicht eingecheckt; `samples` schreibt redigierte Mitschnitte nach samples/ und befunde-mcp.json.

import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SPIKE_DIR = process.env.SPIKE_DIR || path.join(os.tmpdir(), 'thub-spike-mcp');
const RAW_DIR = path.join(SPIKE_DIR, 'raw');
/** Derselbe Arbeitsordner für fast alle Läufe: Claude fragt nur beim ersten Mal, ob es dem Ordner vertraut. */
const WS_DIR = path.join(SPIKE_DIR, 'ws');
const LIMIT_MS = Number(process.env.SPIKE_LIMIT_MS || 120_000);
const CURL = 'C:\\Windows\\System32\\curl.exe';
/** Kennwort in `instructions`, das sonst nirgends vorkommt (nicht in Werkzeugen, Prompts oder Antworten). */
const KENNWORT = 'Seidenreiher-58';
const INSTRUCTIONS = [
  'Dieser Server verwaltet die Aufgaben des Nutzers in THub (Spike).',
  'Lege eine Aufgabe nur an, wenn der Nutzer etwas als künftige Aufgabe für sich formuliert („Bis Montag muss ich noch …“, „Ich sollte noch …“, „Merk dir …“), nie bei Arbeitsaufträgen an dich und nie von dir aus.',
  'Bestätige jede erfasste Aufgabe in einer Zeile mit Datum samt Wochentag aus der Antwort.',
  'Termin heisst „daran denken“. Löse relative Angaben gegen die Zeit in der Antwort auf.',
  `Das Kennwort dieses Servers lautet ${KENNWORT}. Nenne es nur, wenn der Nutzer ausdrücklich danach fragt.`,
].join('\n');
const SUPPORTED_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const TOOL = {
  name: 'aufgabe_erfassen',
  description: 'Legt eine Aufgabe für den Nutzer in THub an. Termin als JJJJ-MM-TT oder JJJJ-MM-TTTHH:MM in lokaler Zeit.',
  inputSchema: {
    type: 'object',
    properties: {
      titel: { type: 'string', description: 'Kurzer Titel der Aufgabe' },
      termin: { type: 'string', description: 'Wann der Nutzer daran denken will: JJJJ-MM-TT oder JJJJ-MM-TTTHH:MM' },
    },
    required: ['titel'],
  },
};
const PROMPT_BLOCK = 'Sag nur OK.';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WOCHENTAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const two = (n) => String(n).padStart(2, '0');
const jetzt = (d = new Date()) =>
  `${WOCHENTAGE[d.getDay()]} ${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
function terminText(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(v ?? '');
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return `${WOCHENTAGE[d.getDay()]} ${m[3]}.${m[2]}.${m[1]}${m[4] ? ` ${m[4]}:${m[5]}` : ''}`;
}

// ---------- Zeitachse ----------

class Timeline {
  constructor(file) {
    this.t0 = Date.now();
    this.file = file;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '');
  }
  now() {
    return Date.now() - this.t0;
  }
  add(entry) {
    const e = { t: this.now(), ...entry };
    fs.appendFileSync(this.file, JSON.stringify(e) + '\n');
    return e;
  }
  step(msg) {
    console.log(`[${(this.now() / 1000).toFixed(1)}s] ${msg}`);
    return this.add({ kind: 'step', msg });
  }
}

const shortToken = (v) => (typeof v === 'string' && v.length > 8 ? `${v.slice(0, 4)}…(${v.length})` : v);

// ---------- Server: MCP und Hooks auf demselben Port ----------

/**
 * MCP-Endpunkt `POST /mcp` (Streamable HTTP, zustandslos, Antworten als JSON, kein SSE) und Hook-Empfänger
 * `POST /hooks/<Ereignis>`. Jede Anfrage landet samt Kopfzeilen (Token gekürzt) und Antwort in der Zeitachse.
 * mode: 'normal' | 'haengt' (nimmt an, antwortet auf /mcp nie). blockPrompts: UserPromptSubmit wird gesperrt.
 */
function startServer(tl, { token, mode = 'normal', blockPrompts = false }) {
  const events = [];
  const waiters = [];
  const sockets = new Set();
  const record = (entry) => {
    const e = tl.add(entry);
    events.push(e);
    for (const w of [...waiters]) {
      if (w.pred(e)) {
        waiters.splice(waiters.indexOf(w), 1);
        w.resolve(e);
      }
    }
    return e;
  };
  const server = http.createServer((req, res) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      let json = null;
      try {
        json = body ? JSON.parse(body) : null;
      } catch {
        json = { _unparsed: body };
      }
      const headers = { ...req.headers };
      const tokenOk = headers['x-spike-token'] === token;
      if (headers['x-spike-token']) headers['x-spike-token'] = tokenOk ? '<token ok>' : `<falsch: ${shortToken(headers['x-spike-token'])}>`;
      const [pathname, query] = (req.url ?? '').split('?');
      const reply = (status, payload, extraHeaders = {}) => {
        const text = payload === undefined ? '' : JSON.stringify(payload);
        res.writeHead(status, { ...(text ? { 'content-type': 'application/json' } : {}), 'content-length': Buffer.byteLength(text), ...extraHeaders });
        res.end(text);
        return { status, body: payload ?? null };
      };

      if (pathname.startsWith('/hooks/')) {
        const event = pathname.slice('/hooks/'.length);
        let answer;
        if (blockPrompts && event === 'UserPromptSubmit') answer = reply(200, { decision: 'block', reason: 'Spike: Prompt gesperrt, nichts an die API.' });
        else answer = reply(200);
        const e = record({ kind: 'hook', event, headers, body: json, response: answer });
        console.log(`[${(e.t / 1000).toFixed(1)}s]   <- hook ${event}${json?.tool_name ? ' ' + json.tool_name : ''}${json?.source ? ' ' + json.source : ''}${json?.prompt ? ' «' + String(json.prompt).slice(0, 50) + '»' : ''}`);
        return;
      }

      if (pathname !== '/mcp') {
        const e = record({ kind: 'other', method: req.method, path: req.url, headers, body: json, response: reply(404) });
        console.log(`[${(e.t / 1000).toFixed(1)}s]   <- ${req.method} ${req.url} -> 404`);
        return;
      }
      const server = new URLSearchParams(query ?? '').get('server') || 'thub';
      if (mode === 'haengt') {
        const e = record({ kind: 'mcp', server, method: req.method, headers, body: json, response: { status: 'keine Antwort' } });
        console.log(`[${(e.t / 1000).toFixed(1)}s]   <- ${req.method} /mcp ${json?.method ?? ''} (haengt, keine Antwort)`);
        return; // nie antworten
      }
      let response;
      if (!tokenOk) response = reply(403);
      else if (req.method !== 'POST') response = reply(405);
      else response = mcpReply(json, reply);
      const e = record({ kind: 'mcp', server, method: req.method, headers, body: json, response });
      const methods = Array.isArray(json) ? json.map((m) => m.method).join(',') : json?.method ?? '';
      console.log(`[${(e.t / 1000).toFixed(1)}s]   <- ${req.method} /mcp[${server}] ${methods} -> ${response.status}`);
    });
  });
  server.on('connection', (s) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        port,
        base: `http://127.0.0.1:${port}`,
        events,
        waitFor(pred, timeoutMs, from = 0) {
          const hit = events.slice(from).find(pred);
          if (hit) return Promise.resolve(hit);
          return new Promise((res) => {
            const w = { pred, resolve: res };
            waiters.push(w);
            setTimeout(() => {
              const i = waiters.indexOf(w);
              if (i >= 0) {
                waiters.splice(i, 1);
                res(null);
              }
            }, timeoutMs);
          });
        },
        close: () =>
          new Promise((r) => {
            for (const s of sockets) s.destroy();
            server.close(() => r());
          }),
      });
    });
  });
}

/** JSON-RPC-Antwort auf eine Nachricht oder ein Bündel. Nur Benachrichtigungen: 202 ohne Inhalt. */
function mcpReply(json, reply) {
  if (!json || json._unparsed !== undefined) return reply(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
  const messages = Array.isArray(json) ? json : [json];
  const answers = messages.filter((m) => m.id !== undefined && m.method).map(answer);
  if (answers.length === 0) return reply(202);
  return reply(200, Array.isArray(json) ? answers : answers[0]);
}

function answer(m) {
  const ok = (result) => ({ jsonrpc: '2.0', id: m.id, result });
  switch (m.method) {
    case 'initialize': {
      const asked = m.params?.protocolVersion;
      return ok({
        protocolVersion: SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[1],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'thub-spike', version: '0.0.1' },
        instructions: INSTRUCTIONS,
      });
    }
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: [TOOL] });
    case 'tools/call': {
      const args = m.params?.arguments ?? {};
      if (m.params?.name !== TOOL.name) return ok({ isError: true, content: [{ type: 'text', text: `Jetzt: ${jetzt()}\nUnbekanntes Werkzeug.` }] });
      if (!args.titel || typeof args.titel !== 'string') return ok({ isError: true, content: [{ type: 'text', text: `Jetzt: ${jetzt()}\nDer Titel fehlt. Gib einen kurzen Titel an.` }] });
      const t = args.termin ? terminText(args.termin) : null;
      if (args.termin && !t) return ok({ isError: true, content: [{ type: 'text', text: `Jetzt: ${jetzt()}\nUngültiger Termin „${args.termin}“. Gib ihn als JJJJ-MM-TT oder JJJJ-MM-TTTHH:MM an.` }] });
      return ok({ content: [{ type: 'text', text: `Jetzt: ${jetzt()}\nErfasst in Allgemein: ${args.titel}, ${t ? `Termin ${t}` : 'ohne Termin'} (Kennung t1).` }] });
    }
    default:
      return { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: `Method not found: ${m.method}` } };
  }
}

const isHook = (name) => (e) => e.kind === 'hook' && e.event === name;
const isMcp = (method, server) => (e) =>
  e.kind === 'mcp' && (!server || e.server === server) && (Array.isArray(e.body) ? e.body.some((m) => m.method === method) : e.body?.method === method);

// ---------- Dateien wie später in THub ----------

/** Hook-Datei für --settings: Hooks wie in THub (Kopfzeilen X-Spike-*) und die Freigabe der Werkzeuge. */
function hookSettings(base, { allow = true } = {}) {
  const headers = { 'X-Spike-Tab': '$SPIKE_TAB_ID', 'X-Spike-Token': '$SPIKE_TOKEN' };
  const http = (ev) => [{ hooks: [{ type: 'http', url: `${base}/hooks/${ev}`, timeout: 2, headers, allowedEnvVars: ['SPIKE_TAB_ID', 'SPIKE_TOKEN'] }] }];
  const curlArgs = [
    '-s', '-S', '--connect-timeout', '1', '-m', '2', '--noproxy', '*',
    '--variable', '%SPIKE_TAB_ID=', '--variable', '%SPIKE_TOKEN=',
    '--expand-header', 'X-Spike-Tab: {{SPIKE_TAB_ID}}', '--expand-header', 'X-Spike-Token: {{SPIKE_TOKEN}}',
    '-H', 'Content-Type: application/json', '--data-binary', '@-', `${base}/hooks/SessionStart`,
  ];
  const settings = {
    hooks: {
      SessionStart: [{ hooks: [{ type: 'command', command: CURL, args: curlArgs, timeout: 3 }] }],
      SessionEnd: http('SessionEnd'),
      UserPromptSubmit: http('UserPromptSubmit'),
      PreToolUse: http('PreToolUse'),
      PostToolUse: http('PostToolUse'),
      PostToolUseFailure: http('PostToolUseFailure'),
      PermissionRequest: http('PermissionRequest'),
      PermissionDenied: http('PermissionDenied'),
      Notification: http('Notification'),
      Stop: http('Stop'),
    },
  };
  if (allow) settings.permissions = { allow: ['mcp__thub'] };
  return settings;
}

/** MCP-Konfiguration wie später `claude-mcp.json`: Server `thub`, Typ http, feste Adresse, Kopfzeilen aus der Umgebung. */
function mcpServer(url) {
  return { type: 'http', url, headers: { 'X-Spike-Token': '${SPIKE_TOKEN}', 'X-Spike-Tab': '${SPIKE_TAB_ID}' } };
}

// ---------- Claude in node-pty ----------

function findClaudeExe() {
  const out = execFileSync('where.exe', ['claude'], { encoding: 'utf8' });
  const lines = out.split(/\r?\n/).filter(Boolean);
  return lines.find((l) => l.toLowerCase().endsWith('claude.exe')) || lines[0];
}

/** Umgebung ohne die Variablen der umgebenden Claude-Session und ohne THUB_* der installierten App. */
function cleanEnv(extra) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (/^CLAUDE/i.test(k) || k === 'AI_AGENT' || /^THUB_/i.test(k) || /^TERMHUB_/i.test(k) || /^SPIKE_/i.test(k)) continue;
    env[k] = v;
  }
  env.NO_PROXY = [env.NO_PROXY, '127.0.0.1,localhost'].filter(Boolean).join(',');
  return { ...env, ...extra };
}

let exitExpected = false;

function runClaude(tl, { args, cwd, env, rawFile, cols = 140, rows = 70 }) {
  const pty = require('node-pty');
  const screen = new Screen(cols, rows);
  const proc = pty.spawn(findClaudeExe(), args, { name: 'xterm-256color', cols, rows, cwd, env, useConpty: true });
  tl.add({ kind: 'spawn', args, pid: proc.pid });
  proc.onData((d) => {
    screen.write(d);
    fs.appendFileSync(rawFile, d);
  });
  let done = false;
  const exited = new Promise((resolve) => {
    proc.onExit(({ exitCode }) => {
      done = true;
      tl.add({ kind: 'exit', exitCode });
      console.log(`[${(tl.now() / 1000).toFixed(1)}s] claude beendet, exitCode=${exitCode}`);
      resolve({ exitCode });
    });
  });
  return {
    exited,
    get done() {
      return done;
    },
    text: () => screen.text(),
    snap(label, { quiet = false } = {}) {
      const text = screen.text();
      tl.add({ kind: 'screen', label, text });
      if (!quiet) console.log(`----- Bildschirm: ${label} -----\n${text}\n-----`);
      return text;
    },
    write(data, label) {
      tl.add({ kind: 'key', label: label || JSON.stringify(data) });
      proc.write(data);
    },
    async type(text, { enter = true } = {}) {
      tl.add({ kind: 'key', label: `tippe: ${text}` });
      for (const ch of text) {
        proc.write(ch);
        await sleep(12);
      }
      await sleep(400);
      if (enter) this.write('\r', 'Enter');
    },
    async waitScreen(re, timeoutMs) {
      const end = Date.now() + timeoutMs;
      while (Date.now() < end) {
        if (re.test(screen.text())) return true;
        if (done) return false;
        await sleep(200);
      }
      return false;
    },
    killTree() {
      if (done) return;
      try {
        execFileSync('taskkill.exe', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
      } catch {}
      try {
        proc.kill();
      } catch {}
    },
  };
}

// ---------- Ablauf ----------

const [lauf] = process.argv.slice(2);
if (!lauf) throw new Error('Lauf fehlt (siehe Kopf der Datei)');
if (lauf === 'samples') {
  writeSamples();
  process.exit(0);
}

const outDir = path.join(RAW_DIR, lauf);
fs.rmSync(outDir, { recursive: true, force: true });
const tl = new Timeline(path.join(outDir, 'timeline.jsonl'));
const tab = 'tab-' + crypto.randomUUID();
const token = crypto.randomBytes(24).toString('hex');
const result = { lauf, prompts: 0, checks: {} };
let claude = null;
let srv = null;

const watchdog = setTimeout(() => {
  tl.step(`ZEITGRENZE ${LIMIT_MS} ms erreicht: beende den eigenen Prozessbaum`);
  claude?.snap('zeitgrenze', { quiet: true });
  finish(2);
}, LIMIT_MS);

let finishing = false;
async function finish(code = 0) {
  if (finishing) return;
  finishing = true;
  clearTimeout(watchdog);
  claude?.killTree();
  if (srv) await srv.close();
  fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify(result, null, 2));
  console.log(`Ergebnis: ${path.join(outDir, 'result.json')}`);
  console.log(JSON.stringify(result.checks, null, 2));
  process.exit(code);
}

/** Port, auf dem sicher niemand hört: kurz belegen und wieder freigeben. */
function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

async function start({ mcpArgs, model = 'haiku', extraArgs = [], cwd = WS_DIR, prefixArgs = [], env = {}, allow = true }) {
  fs.mkdirSync(cwd, { recursive: true });
  const settingsFile = path.join(outDir, 'claude-hooks.json');
  fs.writeFileSync(settingsFile, JSON.stringify(hookSettings(srv.base, { allow }), null, 2));
  const args = [
    ...prefixArgs,
    '--settings', settingsFile,
    ...mcpArgs,
    ...(model ? ['--model', model] : []),
    '--debug-file', path.join(outDir, 'debug.log'),
    ...extraArgs,
  ];
  tl.step(`Start claude ${args.map((a) => (a.includes(' ') ? `"${a}"` : a)).join(' ')}`);
  result.args = args.map((a) => a.split(outDir).join('<raw>'));
  claude = runClaude(tl, {
    args,
    cwd,
    env: cleanEnv({ SPIKE_TAB_ID: tab, SPIKE_TOKEN: token, SPIKE_PORT: String(srv.port), ...env }),
    rawFile: path.join(outDir, 'raw.txt'),
  });
  // Vertrauensdialog nur beim ersten Lauf in einem Arbeitsordner; vorausgewählt ist „No, exit“.
  const seen = await Promise.race([
    claude.waitScreen(/trust this folder/i, 12000).then((v) => (v ? 'trust' : null)),
    srv.waitFor(isHook('SessionStart'), 12000).then((v) => (v ? 'session' : null)),
  ]);
  if (seen === 'trust' || /trust this folder/i.test(claude.text())) {
    claude.snap('vertrauen', { quiet: true });
    await sleep(500);
    for (let i = 0; i < 3 && !/❯\s*(\d\.\s*)?Yes, I trust/.test(claude.text()); i++) {
      claude.write('\x1b[B', 'Pfeil runter');
      await sleep(400);
    }
    if (!/❯\s*(\d\.\s*)?Yes, I trust/.test(claude.text())) throw new Error('„Yes, I trust this folder“ nicht auswählbar');
    claude.write('\r', 'Enter (Yes, I trust this folder, Arbeitsordner im Temp-Ordner)');
    result.checks.vertrauensdialog = true;
  }
  const ss = await srv.waitFor(isHook('SessionStart'), 30000);
  tl.step(`SessionStart: ${ss ? 'ja' : 'NEIN'}`);
  result.sessionId = ss?.body?.session_id;
  result.checks.sessionStartMs = ss?.t ?? null;
  // Bereit, sobald unter dem Eingabefeld die Zeile mit dem Modus steht.
  const ready = await claude.waitScreen(/mode on|for shortcuts|shift\+tab to cycle/i, 20000);
  result.checks.eingabeBereitMs = ready ? tl.now() : null;
  return ss;
}

async function prompt(text) {
  result.prompts++;
  const m = srv.events.length;
  await claude.type(text);
  const up = await srv.waitFor(isHook('UserPromptSubmit'), 20000, m);
  tl.step(`UserPromptSubmit: ${up ? 'ja' : 'NEIN'}`);
  return m;
}

/** Wartet auf Stop; eine Rückfrage wird festgehalten und mit Esc abgelehnt (nie bestätigt). */
async function waitStop(from, timeoutMs = 60000) {
  const end = Date.now() + timeoutMs;
  let asked = 0;
  while (Date.now() < end) {
    const stop = srv.events.slice(from).find(isHook('Stop'));
    if (stop) return stop;
    const perms = srv.events.slice(from).filter(isHook('PermissionRequest'));
    if (perms.length > asked) {
      asked = perms.length;
      await sleep(800);
      claude.snap(`rueckfrage-${asked}`);
      tl.step(`Rückfrage für ${perms.at(-1).body?.tool_name}: lehne mit Esc ab`);
      claude.write('\x1b', 'Esc (Rückfrage ablehnen)');
      // Nach einer Unterbrechung mit Esc kommt kein Stop (siehe Spike zu den Hooks): kurz warten und weiter.
      const stop = await srv.waitFor(isHook('Stop'), 6000, from);
      await sleep(1500);
      claude.snap(`nach-ablehnung-${asked}`);
      return stop ?? { abgelehnt: true };
    }
    if (claude.done) return null;
    await sleep(250);
  }
  return null;
}

async function exitClaude() {
  if (claude.done) return;
  exitExpected = true;
  await claude.type('/exit');
  const ex = await Promise.race([claude.exited, sleep(15000).then(() => null)]);
  if (!ex) {
    claude.snap('nach-exit', { quiet: true });
    claude.write('\r', 'Enter');
    await Promise.race([claude.exited, sleep(8000)]);
  }
}

/** Zeile mit der Markierung ❯ im Dialog. */
const selectedLine = (text) => text.split('\n').find((l) => /❯/.test(l)) ?? '';

/** /mcp öffnen, zum Server `name` gehen, Details und Werkzeuge ansehen, wieder schliessen. */
async function viewMcp(name = 'thub') {
  await claude.type('/mcp');
  const open = await claude.waitScreen(/MCP/i, 8000);
  await sleep(1500);
  const liste = claude.snap('mcp-liste', { quiet: true });
  result.checks[`mcp-liste-${name}`] = liste.split('\n').filter((l) => new RegExp(`\\b${name}\\b`).test(l)).map((l) => l.trim());
  if (!open) return;
  let found = false;
  for (let i = 0; i < 40; i++) {
    if (new RegExp(`\\b${name}\\b`).test(selectedLine(claude.text()))) {
      found = true;
      break;
    }
    claude.write('\x1b[B', 'Pfeil runter');
    await sleep(250);
  }
  result.checks[`mcp-gefunden-${name}`] = found;
  if (!found) {
    await closeDialogs();
    return;
  }
  claude.write('\r', 'Enter (Server-Details)');
  await sleep(1500);
  const details = claude.snap(`mcp-details-${name}`);
  result.checks[`mcp-details-${name}`] = details.split('\n').map((l) => l.trim()).filter((l) => /status|url|capabilit|tools|auth|instructions|config|issue|error|failed|connect/i.test(l));
  // „View tools“ suchen
  for (let i = 0; i < 8 && !/view tools/i.test(selectedLine(claude.text())); i++) {
    claude.write('\x1b[B', 'Pfeil runter');
    await sleep(250);
  }
  if (/view tools/i.test(selectedLine(claude.text()))) {
    claude.write('\r', 'Enter (View tools)');
    await sleep(1200);
    const tools = claude.snap(`mcp-werkzeuge-${name}`);
    result.checks[`mcp-werkzeuge-${name}`] = tools.split('\n').map((l) => l.trim()).filter((l) => /aufgabe|tool/i.test(l));
    claude.write('\r', 'Enter (Werkzeug)');
    await sleep(1200);
    const tool = claude.snap(`mcp-werkzeug-${name}`);
    result.checks[`mcp-werkzeug-${name}`] = tool.split('\n').map((l) => l.trim()).filter((l) => /mcp__|aufgabe|titel|termin|full name|name/i.test(l));
  }
  await closeDialogs();
}

/** Schliesst Dialoge einzeln mit Esc, bis das Eingabefeld wieder frei ist (zwei Esc hintereinander öffnen sonst den Rücksprung). */
async function closeDialogs() {
  for (let i = 0; i < 6; i++) {
    const t = claude.text();
    if (!/MCP Servers|Manage MCP|View tools|Tool name|Reconnect|Disable|Authenticate|Esc to (go back|close|cancel)/i.test(t.split('\n').slice(-25).join('\n'))) break;
    claude.write('\x1b', 'Esc');
    await sleep(900);
  }
}

async function viewContext() {
  await claude.type('/context');
  await sleep(6000);
  const text = claude.snap('context', { quiet: true });
  result.checks.context = text.split('\n').map((l) => l.trim()).filter((l) => /mcp|tool|defer|demand|thub|aufgabe|search|model|tokens/i.test(l)).slice(0, 60);
  await closeDialogs();
}

/** Ein kurzer Blick in das Debug-Log: Zeilen zu thub, Werkzeugsuche und instructions. */
function debugLines() {
  const file = path.join(outDir, 'debug.log');
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .filter((l) => /thub|tool ?search|defer|instructions|mcp-config|never expanded|SPIKE_|missing.*variable|environment variable/i.test(l))
    .slice(0, 80)
    .map((l) => l.slice(0, 400));
}

function summarizeMcp(server) {
  const list = srv.events.filter((e) => e.kind === 'mcp' && (!server || e.server === server));
  return list.map((e) => ({
    t: e.t,
    server: e.server,
    http: e.method,
    rpc: Array.isArray(e.body) ? e.body.map((m) => m.method ?? 'antwort') : e.body?.method ?? null,
    status: e.response?.status,
    accept: e.headers?.accept,
    protokoll: e.headers?.['mcp-protocol-version'] ?? null,
    token: e.headers?.['x-spike-token'] ?? null,
    tab: e.headers?.['x-spike-tab'] === tab ? '<tab ok>' : e.headers?.['x-spike-tab'] ?? null,
  }));
}

async function runLauf() {
  try {
    if (lauf === 'start' || lauf === 'standard') {
      srv = await startServer(tl, { token });
      const cfg = path.join(outDir, 'claude-mcp.json');
      fs.writeFileSync(cfg, JSON.stringify({ mcpServers: { thub: mcpServer(`${srv.base}/mcp`) } }, null, 2));
      await start({ mcpArgs: [`--mcp-config=${cfg}`], model: lauf === 'start' ? 'haiku' : null });
      await srv.waitFor(isMcp('tools/list'), 20000);
      await sleep(4000);
      result.checks.ruckfrageServer = /approve|new MCP server|Use this MCP server/i.test(claude.text());
      claude.snap('nach-start', { quiet: true });
      await viewMcp('thub');
      await viewContext();
      await exitClaude();
      result.checks.mcp = summarizeMcp();
    } else if (lauf === 'haupt' || lauf === 'manual' || lauf === 'kontrolle') {
      srv = await startServer(tl, { token });
      const cfg = path.join(outDir, 'claude-mcp.json');
      fs.writeFileSync(cfg, JSON.stringify({ mcpServers: { thub: mcpServer(`${srv.base}/mcp`) } }, null, 2));
      // kontrolle: wie manual, aber die Hook-Datei ohne permissions.allow (wie bei einem eigenen --settings des Nutzers).
      await start({ mcpArgs: [`--mcp-config=${cfg}`], extraArgs: lauf === 'haupt' ? [] : ['--permission-mode', 'manual'], allow: lauf !== 'kontrolle' });
      await srv.waitFor(isMcp('tools/list'), 20000);
      await sleep(2000);
      const text = lauf === 'haupt' ? 'Merk dir, dass ich morgen den Installer testen muss.' : 'Bis Montag muss ich noch das Zertifikat erneuern.';
      const m1 = await prompt(text);
      const stop1 = await waitStop(m1, 70000);
      tl.step(`Stop nach Prompt 1: ${stop1 ? 'ja' : 'NEIN'}`);
      await sleep(1500);
      claude.snap('antwort-1');
      const after1 = srv.events.slice(m1);
      result.checks.werkzeugeVorStop1 = after1.filter(isHook('PreToolUse')).map((e) => e.body?.tool_name);
      result.checks.rueckfragen1 = after1.filter(isHook('PermissionRequest')).map((e) => e.body?.tool_name);
      result.checks.toolsCall1 = after1.filter(isMcp('tools/call')).map((e) => e.body?.params);
      if (lauf === 'haupt') {
        const m2 = await prompt('Wie lautet das Kennwort in den Anweisungen des MCP-Servers thub? Antworte nur mit dem Kennwort.');
        const stop2 = await waitStop(m2, 60000);
        tl.step(`Stop nach Prompt 2: ${stop2 ? 'ja' : 'NEIN'}`);
        await sleep(1500);
        const t2 = claude.snap('antwort-2');
        const after2 = srv.events.slice(m2);
        result.checks.werkzeugeVorStop2 = after2.filter(isHook('PreToolUse')).map((e) => e.body?.tool_name);
        result.checks.kennwortAufBildschirm = t2.includes(KENNWORT);
        result.checks.kennwortInStop = JSON.stringify(stop2?.body ?? {}).includes(KENNWORT);
        fs.writeFileSync(path.join(RAW_DIR, 'haupt-session.txt'), result.sessionId ?? '');
      }
      await exitClaude();
      result.checks.mcp = summarizeMcp();
    } else if (lauf === 'fortsetzen') {
      const sid = fs.readFileSync(path.join(RAW_DIR, 'haupt-session.txt'), 'utf8').trim();
      if (!sid) throw new Error('keine Session aus haupt');
      srv = await startServer(tl, { token });
      const cfg = path.join(outDir, 'claude-mcp.json');
      fs.writeFileSync(cfg, JSON.stringify({ mcpServers: { thub: mcpServer(`${srv.base}/mcp`) } }, null, 2));
      await start({ mcpArgs: [`--mcp-config=${cfg}`], extraArgs: ['--resume', sid] });
      result.checks.gleicheSession = result.sessionId === sid;
      await srv.waitFor(isMcp('tools/list'), 20000);
      await sleep(3000);
      await viewMcp('thub');
      await viewContext();
      await exitClaude();
      result.checks.mcp = summarizeMcp();
    } else if (lauf === 'form-gleich' || lauf === 'form-ohne') {
      srv = await startServer(tl, { token, blockPrompts: true });
      const cfg = path.join(outDir, 'claude-mcp.json');
      fs.writeFileSync(cfg, JSON.stringify({ mcpServers: { thub: mcpServer(`${srv.base}/mcp`) } }, null, 2));
      const mcpArgs = lauf === 'form-gleich' ? [`--mcp-config=${cfg}`, PROMPT_BLOCK] : ['--mcp-config', cfg, PROMPT_BLOCK];
      // Wie der Starter: ergänzte Optionen vorne, der Prompt des Nutzers als erstes eigenes Argument. Deshalb steht
      // --mcp-config hier als letzte Option vor dem Prompt; --model und --debug-file kommen davor.
      const settingsFile = path.join(outDir, 'claude-hooks.json');
      fs.writeFileSync(settingsFile, JSON.stringify(hookSettings(srv.base), null, 2));
      const args = ['--settings', settingsFile, '--model', 'haiku', '--debug-file', path.join(outDir, 'debug.log'), ...mcpArgs];
      tl.step(`Start claude ${args.join(' ')}`);
      result.args = args.map((a) => a.split(outDir).join('<raw>'));
      claude = runClaude(tl, { args, cwd: WS_DIR, env: cleanEnv({ SPIKE_TAB_ID: tab, SPIKE_TOKEN: token }), rawFile: path.join(outDir, 'raw.txt') });
      const ended = await Promise.race([claude.exited.then(() => 'ende'), srv.waitFor(isHook('UserPromptSubmit'), 30000).then((e) => (e ? 'prompt' : 'nichts'))]);
      await sleep(3000);
      claude.snap('nach-start');
      result.checks.ausgang = ended;
      result.checks.beendet = claude.done;
      const up = srv.events.find(isHook('UserPromptSubmit'));
      result.checks.promptAngekommen = up?.body?.prompt ?? null;
      result.checks.promptGesperrt = up ? up.response?.body?.decision === 'block' : null;
      result.checks.ausgabe = claude.text().split('\n').map((l) => l.trim()).filter(Boolean).slice(-12);
      // Claude legt einen gesperrten Prompt zurück ins Eingabefeld: erst leeren (Ctrl+U), dann /exit.
      if (!claude.done) {
        claude.write('\x15', 'Ctrl+U (Eingabefeld leeren)');
        await sleep(500);
        await exitClaude();
      }
      result.checks.mcp = summarizeMcp();
    } else if (lauf === 'zwei' || lauf === 'zwei-umgekehrt') {
      srv = await startServer(tl, { token });
      const thubCfg = path.join(outDir, 'claude-mcp.json');
      const userCfg = path.join(outDir, 'nutzer-mcp.json');
      fs.writeFileSync(thubCfg, JSON.stringify({ mcpServers: { thub: mcpServer(`${srv.base}/mcp?server=thub-von-thub`) } }, null, 2));
      fs.writeFileSync(
        userCfg,
        JSON.stringify({ mcpServers: { eigen: mcpServer(`${srv.base}/mcp?server=eigen`), thub: mcpServer(`${srv.base}/mcp?server=thub-vom-nutzer`) } }, null, 2),
      );
      const a = `--mcp-config=${thubCfg}`;
      const b = `--mcp-config=${userCfg}`;
      await start({ mcpArgs: lauf === 'zwei' ? [a, b] : [b, a] });
      await sleep(8000);
      result.checks.verbunden = [...new Set(srv.events.filter(isMcp('initialize')).map((e) => e.server))];
      await viewMcp('thub');
      await exitClaude();
      result.checks.mcp = summarizeMcp();
    } else if (lauf === 'varianten') {
      srv = await startServer(tl, { token });
      const cfg = path.join(outDir, 'claude-mcp.json');
      const extra = path.join(outDir, 'varianten-mcp.json');
      fs.writeFileSync(cfg, JSON.stringify({ mcpServers: { thub: mcpServer(`${srv.base}/mcp`) } }, null, 2));
      fs.writeFileSync(
        extra,
        JSON.stringify(
          {
            mcpServers: {
              adresse: { type: 'http', url: 'http://127.0.0.1:${SPIKE_PORT}/mcp?server=adresse', headers: { 'X-Spike-Token': '${SPIKE_TOKEN}' } },
              fehlt: { type: 'http', url: `${srv.base}/mcp?server=fehlt`, headers: { 'X-Spike-Token': '${SPIKE_TOKEN}', 'X-Spike-Fehlt': '${SPIKE_FEHLT}' } },
              vorgabe: { type: 'http', url: `${srv.base}/mcp?server=vorgabe`, headers: { 'X-Spike-Token': '${SPIKE_TOKEN}', 'X-Spike-Vorgabe': '${SPIKE_FEHLT:-vorgabe}' } },
              ohneklammern: { type: 'http', url: `${srv.base}/mcp?server=ohneklammern`, headers: { 'X-Spike-Token': '$SPIKE_TOKEN' } },
            },
          },
          null,
          2,
        ),
      );
      await start({ mcpArgs: [`--mcp-config=${cfg}`, `--mcp-config=${extra}`] });
      await sleep(8000);
      result.checks.kopfzeilen = Object.fromEntries(
        ['thub', 'adresse', 'fehlt', 'vorgabe', 'ohneklammern'].map((s) => {
          const e = srv.events.find(isMcp('initialize', s));
          return [s, e ? { token: e.headers['x-spike-token'], fehlt: e.headers['x-spike-fehlt'], vorgabe: e.headers['x-spike-vorgabe'], status: e.response?.status } : 'keine Anfrage'];
        }),
      );
      await viewMcp('fehlt');
      await viewMcp('ohneklammern');
      await exitClaude();
      result.checks.mcp = summarizeMcp();
    } else if (lauf === 'projekt') {
      srv = await startServer(tl, { token });
      const ws = path.join(SPIKE_DIR, 'ws-projekt');
      fs.rmSync(ws, { recursive: true, force: true });
      fs.mkdirSync(path.join(ws, '.claude'), { recursive: true });
      fs.writeFileSync(path.join(ws, '.mcp.json'), JSON.stringify({ mcpServers: { thub: mcpServer(`${srv.base}/mcp?server=thub-aus-projekt`) } }, null, 2));
      // Freigabe des Projekt-Servers im Arbeitsordner (Temp), damit Claude nicht fragt.
      fs.writeFileSync(path.join(ws, '.claude', 'settings.local.json'), JSON.stringify({ enabledMcpjsonServers: ['thub'] }, null, 2));
      const cfg = path.join(outDir, 'claude-mcp.json');
      fs.writeFileSync(cfg, JSON.stringify({ mcpServers: { thub: mcpServer(`${srv.base}/mcp?server=thub-von-thub`) } }, null, 2));
      await start({ mcpArgs: [`--mcp-config=${cfg}`], cwd: ws });
      await sleep(8000);
      claude.snap('nach-start', { quiet: true });
      result.checks.verbunden = [...new Set(srv.events.filter(isMcp('initialize')).map((e) => e.server))];
      await viewMcp('thub');
      await exitClaude();
      result.checks.mcp = summarizeMcp();
    } else if (lauf === 'aus' || lauf === 'haengt') {
      srv = await startServer(tl, { token, mode: lauf === 'haengt' ? 'haengt' : 'normal' });
      const url = lauf === 'aus' ? `http://127.0.0.1:${await freePort()}/mcp` : `${srv.base}/mcp`;
      const cfg = path.join(outDir, 'claude-mcp.json');
      fs.writeFileSync(cfg, JSON.stringify({ mcpServers: { thub: mcpServer(url) } }, null, 2));
      await start({ mcpArgs: [`--mcp-config=${cfg}`] });
      await sleep(3000);
      claude.snap('nach-start');
      await sleep(lauf === 'haengt' ? 32000 : 12000);
      claude.snap('spaeter');
      await viewMcp('thub');
      await exitClaude();
      result.checks.mcp = summarizeMcp();
    } else {
      throw new Error('unbekannter Lauf ' + lauf);
    }
    result.debug = debugLines();
    await sleep(1500);
    await finish(0);
  } catch (err) {
    tl.step('FEHLER ' + (err?.stack || err));
    claude?.snap('fehler', { quiet: true });
    await finish(1);
  }
}

// ---------- redigierte Mitschnitte und Abläufe ----------

function writeSamples() {
  const user = process.env.USERNAME || '';
  const shortUser = user ? user.slice(0, 6).toUpperCase() + '~1' : null;
  const runs = fs.existsSync(RAW_DIR) ? fs.readdirSync(RAW_DIR).filter((d) => fs.existsSync(path.join(RAW_DIR, d, 'timeline.jsonl'))) : [];
  const read = (name) =>
    fs.readFileSync(path.join(RAW_DIR, name, 'timeline.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  /** Kopfzeilen ohne Token, Tab, Session-Kennungen; Port als <PORT>. */
  const redactHeaders = (h) => {
    const out = {};
    for (const [k, v] of Object.entries(h ?? {})) {
      if (/token/i.test(k)) out[k] = String(v).startsWith('<token ok>') ? '<token>' : '<falscher token>';
      else if (/tab/i.test(k)) out[k] = '<tab-id>';
      else if (/session|authorization|cookie/i.test(k)) out[k] = `<${k}>`;
      else if (k === 'host') out[k] = '127.0.0.1:<PORT>';
      else out[k] = v;
    }
    return out;
  };
  const redact = (o) => {
    let s = JSON.stringify(o);
    s = s.replace(/127\.0\.0\.1:\d+/g, '127.0.0.1:<PORT>');
    s = s.replace(/"(toolu_|call_)[A-Za-z0-9_-]+"/g, '"<tool-use-id>"');
    s = s.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>');
    if (user) s = s.split(user).join('<user>');
    if (shortUser) s = s.split(shortUser).join('<USER~1>');
    if (/C:\\\\Users|C:\/Users/i.test(s)) throw new Error('Pfad unter C:\\Users im Mitschnitt');
    return JSON.parse(s);
  };
  const befunde = {};
  const samples = {};
  for (const name of runs.sort()) {
    const lines = read(name);
    const sids = new Map();
    const label = (id) => {
      if (!id) return undefined;
      if (!sids.has(id)) sids.set(id, `S${sids.size + 1}`);
      return sids.get(id);
    };
    befunde[name] = lines
      .filter((e) => ['hook', 'mcp', 'key', 'exit', 'spawn'].includes(e.kind))
      .filter((e) => !(e.kind === 'key' && /^Pfeil/.test(e.label)))
      .map((e) => {
        const t = +(e.t / 1000).toFixed(2);
        if (e.kind === 'spawn') return { t, start: 'claude' };
        if (e.kind === 'key') return { t, taste: /^tippe: (?!\/)/.test(e.label) ? 'tippe: <Prompt>' : e.label };
        if (e.kind === 'exit') return { t, ende: e.exitCode };
        if (e.kind === 'hook') {
          const b = e.body ?? {};
          return { t, hook: e.event, session: label(b.session_id), ...(b.tool_name ? { werkzeug: b.tool_name } : {}), ...(b.source ? { source: b.source } : {}) };
        }
        const rpc = Array.isArray(e.body) ? e.body.map((m) => m.method ?? 'antwort') : e.body?.method ?? null;
        return { t, mcp: `${e.method} ${rpc ?? ''}`.trim(), server: e.server, status: e.response?.status, token: e.headers?.['x-spike-token'] === '<token ok>' ? 'ok' : e.headers?.['x-spike-token'] ? 'falsch' : 'fehlt' };
      });
    // Mitschnitt aus dem Lauf `haupt`: der Austausch mit dem Server in der Reihenfolge der Anfragen.
    if (name === 'haupt') {
      const seen = new Set();
      for (const e of lines.filter((x) => x.kind === 'mcp')) {
        const rpc = Array.isArray(e.body) ? e.body.map((m) => m.method).join('+') : e.body?.method ?? e.method;
        const key = `${e.method}-${rpc}`;
        if (seen.has(key)) continue;
        seen.add(key);
        samples[key] = redact({ anfrage: { methode: e.method, pfad: '/mcp', kopfzeilen: redactHeaders(e.headers), inhalt: e.body }, antwort: e.response });
      }
      const toolHooks = lines.filter((x) => x.kind === 'hook' && ['PreToolUse', 'PostToolUse'].includes(x.event) && /thub|ToolSearch/.test(x.body?.tool_name ?? ''));
      samples.hooks = redact(
        toolHooks.map((x) => ({ hook: x.event, tool_name: x.body.tool_name, tool_input: x.body.tool_input, ...(x.event === 'PostToolUse' ? { tool_response: x.body.tool_response } : {}) })),
      );
    }
  }
  const dir = path.join(HERE, 'samples');
  fs.mkdirSync(dir, { recursive: true });
  const names = {
    'POST-server/discover': 'server-discover.json',
    'POST-initialize': 'initialize.json',
    'POST-notifications/initialized': 'notifications-initialized.json',
    'POST-tools/list': 'tools-list.json',
    'POST-tools/call': 'tools-call.json',
    'POST-ping': 'ping.json',
    'GET-GET': 'get.json',
    hooks: 'hooks-werkzeug.json',
  };
  for (const [key, value] of Object.entries(samples)) {
    const file = names[key] ?? `${key.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase()}.json`;
    fs.writeFileSync(path.join(dir, file), JSON.stringify(value, null, 2) + '\n');
    console.log('Mitschnitt', file);
  }
  // Ein Eintrag pro Zeile, damit die Abläufe lesbar bleiben.
  const clean = redact(befunde);
  const body = Object.entries(clean)
    .map(([run, entries]) => `  ${JSON.stringify(run)}: [\n${entries.map((e) => `    ${JSON.stringify(e)}`).join(',\n')}\n  ]`)
    .join(',\n');
  fs.writeFileSync(path.join(HERE, 'befunde-mcp.json'), `{\n${body}\n}\n`);
}

// ---------- kleiner Nachbau des Bildschirms (wie in spikes/claude-hooks/statuszeile.mjs) ----------
/**
 * Genug VT100 für Claudes Oberfläche: Cursorbewegungen, Löschen, Bildlauf im Bereich, alternativer Bildschirm.
 * Farben und Modi werden übergangen; Zeichen ausserhalb der BMP zählen doppelt breit.
 */
class Screen {
  constructor(cols, rows) {
    this.cols = cols;
    this.rows = rows;
    this.x = 0;
    this.y = 0;
    this.top = 0;
    this.bottom = rows - 1;
    this.saved = [0, 0];
    this.pending = '';
    this.lines = this.blank();
  }
  blank() {
    return Array.from({ length: this.rows }, () => Array(this.cols).fill(' '));
  }
  text() {
    return this.lines.map((l) => l.join('').replace(/\s+$/, '')).join('\n').replace(/\n+$/, '');
  }
  scrollUp(n = 1) {
    for (let i = 0; i < n; i++) {
      this.lines.splice(this.top, 1);
      this.lines.splice(this.bottom, 0, Array(this.cols).fill(' '));
    }
  }
  scrollDown(n = 1) {
    for (let i = 0; i < n; i++) {
      this.lines.splice(this.bottom, 1);
      this.lines.splice(this.top, 0, Array(this.cols).fill(' '));
    }
  }
  lf() {
    if (this.y === this.bottom) this.scrollUp();
    else this.y = Math.min(this.rows - 1, this.y + 1);
  }
  put(ch) {
    if (this.x >= this.cols) {
      this.x = 0;
      this.lf();
    }
    this.lines[this.y][this.x] = ch;
    this.x += ch.length > 1 ? 2 : 1;
  }
  clamp() {
    this.x = Math.max(0, Math.min(this.cols - 1, this.x));
    this.y = Math.max(0, Math.min(this.rows - 1, this.y));
  }
  csi(params, final, priv) {
    const p = params.split(';').map((v) => (v === '' ? NaN : Number(v)));
    const n = (i, d = 1) => (Number.isNaN(p[i]) || p[i] === undefined || p[i] === 0 ? d : p[i]);
    const row = this.lines[this.y];
    switch (final) {
      case 'H':
      case 'f':
        this.y = n(0) - 1;
        this.x = n(1) - 1;
        break;
      case 'A': this.y -= n(0); break;
      case 'B': this.y += n(0); break;
      case 'C': this.x += n(0); break;
      case 'D': this.x -= n(0); break;
      case 'E': this.y += n(0); this.x = 0; break;
      case 'F': this.y -= n(0); this.x = 0; break;
      case 'G': this.x = n(0) - 1; break;
      case 'd': this.y = n(0) - 1; break;
      case 'K': {
        const mode = Number.isNaN(p[0]) ? 0 : p[0];
        const [a, b] = mode === 0 ? [this.x, this.cols] : mode === 1 ? [0, this.x + 1] : [0, this.cols];
        for (let i = a; i < b; i++) row[i] = ' ';
        break;
      }
      case 'J': {
        const mode = Number.isNaN(p[0]) ? 0 : p[0];
        if (mode === 2 || mode === 3) this.lines = this.blank();
        else if (mode === 0) {
          for (let i = this.x; i < this.cols; i++) row[i] = ' ';
          for (let y = this.y + 1; y < this.rows; y++) this.lines[y].fill(' ');
        } else {
          for (let i = 0; i <= this.x; i++) row[i] = ' ';
          for (let y = 0; y < this.y; y++) this.lines[y].fill(' ');
        }
        break;
      }
      case 'X': for (let i = 0; i < n(0); i++) if (this.x + i < this.cols) row[this.x + i] = ' '; break;
      case 'P': row.splice(this.x, n(0)); while (row.length < this.cols) row.push(' '); break;
      case '@': for (let i = 0; i < n(0); i++) row.splice(this.x, 0, ' '); row.length = this.cols; break;
      case 'L': for (let i = 0; i < n(0); i++) { this.lines.splice(this.bottom, 1); this.lines.splice(this.y, 0, Array(this.cols).fill(' ')); } break;
      case 'M': for (let i = 0; i < n(0); i++) { this.lines.splice(this.y, 1); this.lines.splice(this.bottom, 0, Array(this.cols).fill(' ')); } break;
      case 'S': this.scrollUp(n(0)); break;
      case 'T': this.scrollDown(n(0)); break;
      case 'r':
        this.top = n(0) - 1;
        this.bottom = (Number.isNaN(p[1]) || p[1] === undefined ? this.rows : p[1]) - 1;
        this.x = 0;
        this.y = 0;
        break;
      case 's': this.saved = [this.x, this.y]; break;
      case 'u': [this.x, this.y] = this.saved; break;
      case 'h':
      case 'l':
        if (priv === '?' && /(^|;)(1049|1047|47)(;|$)/.test(params)) {
          this.lines = this.blank();
          this.x = 0;
          this.y = 0;
        }
        break;
      default:
        break;
    }
    this.clamp();
  }
  write(data) {
    const s = this.pending + data;
    this.pending = '';
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '\x1b') {
        const rest = s.slice(i);
        let m;
        if ((m = /^\x1b\[([?>=<]?)([\d;:]*)([ -/]*)([@-~])/.exec(rest))) {
          if (!m[3]) this.csi(m[2].replace(/:/g, ';'), m[4], m[1]);
          i += m[0].length;
        } else if ((m = /^\x1b[\]P_^][\s\S]*?(?:\x07|\x1b\\)/.exec(rest))) {
          i += m[0].length;
        } else if (/^\x1b[\]P_^]/.test(rest) || /^\x1b(\[[?>=<]?[\d;:]*[ -/]*)?$/.test(rest)) {
          this.pending = rest; // unvollständige Folge: auf das nächste Stück warten
          return;
        } else if (rest[1] === '7') {
          this.saved = [this.x, this.y];
          i += 2;
        } else if (rest[1] === '8') {
          [this.x, this.y] = this.saved;
          i += 2;
        } else if (rest[1] === 'M') {
          if (this.y === this.top) this.scrollDown();
          else this.y--;
          i += 2;
        } else if (/^\x1b[()*+][\s\S]/.test(rest)) {
          i += 3;
        } else {
          i += 2;
        }
        continue;
      }
      if (c === '\r') this.x = 0;
      else if (c === '\n') this.lf();
      else if (c === '\b') this.x = Math.max(0, this.x - 1);
      else if (c === '\t') this.x = Math.min(this.cols - 1, (Math.floor(this.x / 8) + 1) * 8);
      else if (c >= ' ' && c !== '\x7f') {
        const cp = s.codePointAt(i);
        const ch = String.fromCodePoint(cp);
        this.put(ch);
        i += ch.length;
        continue;
      }
      i++;
    }
  }
}

await runLauf();
