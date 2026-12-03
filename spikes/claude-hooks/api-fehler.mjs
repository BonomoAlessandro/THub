// Messung zu Ticket 49: Was meldet Claude Code, wenn eine Antwort mit einem API-Fehler endet?
// Aufruf: node api-fehler.mjs <szenario>
//   ok            die Antwort kommt vollständig (Gegenprobe: Stop)
//   abbruch       die Antwort beginnt (message_start, ein ganzer Textblock, vom zweiten einige content_block_delta),
//                 dann setzt der Server die Verbindung hart zurück (RST); erwartet „API Error: Connection lost
//                 mid-response“
//   abbruch-fin   wie abbruch, aber der Server schliesst die Verbindung normal (FIN) mitten im Strom
//   abbruch-im-block
//                 der Server setzt die Verbindung schon im ersten Textblock zurück (nach einigen content_block_delta,
//                 vor content_block_stop)
//   abbruch-frueh der Server setzt die Verbindung zurück, bevor ein Text kam (nur message_start)
//   500, 529, 429, 401
//                 jede Anfrage des Turns bekommt diesen Status mit dem Fehler-JSON der Messages-API
//   529-dann-ok   die erste Anfrage bekommt 529, die Wiederholung gelingt
//   agent         Claude startet einen Agenten im Hintergrund (nachgemachtes tool_use), die nächste Antwort an
//                 Claude bricht ab, während der Agent noch rechnet; danach gelingt alles
//   samples       redigierte Beispiele und Zeitachsen aus den Rohdaten schreiben (ohne Claude)
//   server <szenario>
//                 nur der nachgemachte API-Server samt eigener Konfiguration, für die Prüfung mit echtem Claude in der
//                 Test-App (siehe docs/entwicklung.md, „API-Fehler prüfen“); Angaben in SPIKE_DIR\server.json
//
// Umgebung: SPIKE_MAX_RETRIES setzt CLAUDE_CODE_MAX_RETRIES (ohne: Standard von Claude Code), SPIKE_LIMIT_MS die harte
// Zeitgrenze des Laufs (Standard 200 s), SPIKE_DIR den Ordner für Rohdaten und Temp-Ordner.
//
// Aufbau wie die Messungen zu den Tickets 10 bis 13, 37 und 38 (docs/spikes/claude-hooks.md): eigener Empfänger für die
// Hooks auf 127.0.0.1, Hook-Datei per --settings, das installierte claude.exe in node-pty in einem Arbeitsordner im
// Temp-Ordner, ohne die geerbten CLAUDE*-, ANTHROPIC*- und THUB_*-Variablen. Dazu wie in Ticket 35 eigene Ordner für
// CLAUDE_CONFIG_DIR, HOME und USERPROFILE mit einem Platzhalter-Schlüssel, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1
// und DISABLE_AUTOUPDATER=1. ANTHROPIC_BASE_URL zeigt auf den nachgemachten API-Server unten: Er spricht genug von der
// Messages-API mit Streaming (SSE), dass Claude eine Antwort beginnt. Keine Anfrage erreicht die echte API; Enter zu
// drücken kostet also nichts. Jeder Lauf hat eine harte Zeitgrenze; danach beendet das Skript den Prozessbaum des
// selbst gestarteten claude (taskkill /T über die eigene Prozess-ID) und sich selbst.
//
// Rohdaten (Zeitachse, Terminalausgabe, Debug-Log, Transkript) landen unter SPIKE_DIR (Standard:
// %TEMP%\thub-spike-api-fehler) und werden nicht eingecheckt; `samples` schreibt redigierte Beispiele nach samples/ und
// befunde-api-fehler.json.

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SPIKE_DIR = process.env.SPIKE_DIR || path.join(os.tmpdir(), 'thub-spike-api-fehler');
const RAW_DIR = path.join(SPIKE_DIR, 'raw');
const WS_DIR = path.join(SPIKE_DIR, 'ws');
const CONFIG_DIR = path.join(SPIKE_DIR, 'config');
const HOME_DIR = path.join(SPIKE_DIR, 'home');
const LIMIT_MS = Number(process.env.SPIKE_LIMIT_MS || 200_000);
const API_KEY = 'sk-ant-api03-' + 'P'.repeat(86) + '-SPIKEAA';

const SCENARIOS = ['ok', 'abbruch', 'abbruch-fin', 'abbruch-im-block', 'abbruch-frueh', '500', '529', '429', '401', '529-dann-ok', 'agent'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Alle Ereignisse, die per HTTP-Hook ankommen können (SessionStart läuft über curl). */
const HTTP_EVENTS = [
  'SessionEnd',
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'PostToolUseFailure',
  'PermissionRequest',
  'Notification',
  'Stop',
  'StopFailure',
  'SubagentStart',
  'SubagentStop',
];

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

// ---------- Empfänger der Hooks ----------

function short(body) {
  if (!body) return '';
  const parts = [body.hook_event_name];
  for (const k of ['source', 'reason', 'notification_type', 'tool_name', 'agent_type', 'error']) if (body[k]) parts.push(`${k}=${body[k]}`);
  if (body.agent_id) parts.push(`agent=${String(body.agent_id).slice(0, 8)}`);
  if (Array.isArray(body.background_tasks)) parts.push(`bg=${JSON.stringify(body.background_tasks.map((b) => `${b.type}:${b.status}`))}`);
  if (typeof body.last_assistant_message === 'string') parts.push(`last=${JSON.stringify(body.last_assistant_message.slice(0, 90))}`);
  if (body.error_details !== undefined) parts.push(`details=${JSON.stringify(body.error_details).slice(0, 120)}`);
  return parts.join(' ');
}

function startHookServer(tl) {
  const events = [];
  const waiters = [];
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
      const e = tl.add({ kind: 'hook', path: req.url, headers: req.headers, body: json });
      events.push(e);
      console.log(`[${(e.t / 1000).toFixed(1)}s]   <- ${short(json)}`);
      for (const w of [...waiters]) {
        if (w.pred(e)) {
          waiters.splice(waiters.indexOf(w), 1);
          w.resolve(e);
        }
      }
      res.writeHead(200, { 'content-length': '0' });
      res.end();
    });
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
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

const is = (name, extra = () => true) => (e) => e.body?.hook_event_name === name && extra(e.body);
const main = (b) => !b.agent_id;
const turnEnd = (e) => main(e.body ?? {}) && (e.body?.hook_event_name === 'Stop' || e.body?.hook_event_name === 'StopFailure');

function hookSettings(base) {
  const headers = { 'X-Spike-Tab': '$SPIKE_TAB_ID', 'X-Spike-Token': '$SPIKE_TOKEN' };
  const hooks = {
    SessionStart: [
      {
        hooks: [
          {
            type: 'command',
            command: 'C:\\Windows\\System32\\curl.exe',
            args: [
              '-s', '-S', '--connect-timeout', '1', '-m', '2', '--noproxy', '*',
              '--variable', '%SPIKE_TAB_ID=', '--variable', '%SPIKE_TOKEN=',
              '--expand-header', 'X-Spike-Tab: {{SPIKE_TAB_ID}}',
              '--expand-header', 'X-Spike-Token: {{SPIKE_TOKEN}}',
              '-H', 'Content-Type: application/json',
              '--data-binary', '@-',
              `${base}/hooks/SessionStart`,
            ],
            timeout: 3,
          },
        ],
      },
    ],
  };
  for (const ev of HTTP_EVENTS) {
    hooks[ev] = [
      { hooks: [{ type: 'http', url: `${base}/hooks/${ev}`, timeout: 2, headers, allowedEnvVars: ['SPIKE_TAB_ID', 'SPIKE_TOKEN'] }] },
    ];
  }
  return { hooks };
}

// ---------- nachgemachter API-Server ----------

/** Text aller Nachrichten einer Anfrage, für die Einordnung (Hauptgespräch, Agent, Nebenanfrage). */
function messagesText(body) {
  const parts = [];
  for (const m of body?.messages ?? []) {
    if (typeof m.content === 'string') parts.push(m.content);
    else for (const c of m.content ?? []) {
      if (typeof c.text === 'string') parts.push(c.text);
      if (c.type === 'tool_result') parts.push(`[tool_result ${c.tool_use_id}] ${typeof c.content === 'string' ? c.content : JSON.stringify(c.content)}`);
      if (c.type === 'tool_use') parts.push(`[tool_use ${c.name}]`);
    }
  }
  return parts.join('\n');
}

/** Die letzte Nachricht des Nutzers als Text (Prompt, Werkzeug-Ergebnis oder Meldung über einen Agenten). */
function lastUserText(body) {
  const msgs = body?.messages ?? [];
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].role !== 'user') continue;
    return messagesText({ messages: [msgs[i]] });
  }
  return '';
}

/**
 * Hauptgespräch: Tools und der Marker aus dem Prompt. Agent: der Marker aus dem Auftrag an den Agenten. Alles andere
 * (Titel, Vorschläge, Zählen) ist eine Nebenanfrage und bekommt immer eine normale Antwort.
 */
function classify(body) {
  const text = messagesText(body);
  const system = JSON.stringify(body?.system ?? '');
  if (text.includes('MARKER-AGENT') && !text.includes('MARKER-MAIN')) return 'agent';
  if (text.includes('MARKER-MAIN') && Array.isArray(body?.tools) && body.tools.length > 0 && !/suggest/i.test(lastUserText(body)) && !/suggestion/i.test(system.slice(0, 400))) return 'main';
  return 'side';
}

function requestId() {
  return 'req_spike' + crypto.randomBytes(8).toString('hex');
}

function sse(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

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

/**
 * Antwortet mit Streaming (SSE). `blocks`: Text oder tool_use. `cut`: Nach so vielen Deltas des ersten Textblocks endet
 * die Verbindung (`rst` hart, `fin` normal); ohne `cut` vollständig.
 */
async function streamReply(res, body, blocks, { cut, how = 'rst', delayMs = 150 } = {}) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'request-id': requestId() });
  sse(res, 'message_start', messageStart(body));
  let deltas = 0;
  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index];
    if (block.type === 'text') {
      sse(res, 'content_block_start', { type: 'content_block_start', index, content_block: { type: 'text', text: '' } });
      sse(res, 'ping', { type: 'ping' });
      const words = block.text.split(/(?<= )/);
      for (const w of words) {
        if (cut !== undefined && deltas >= cut) return cutConnection(res, how);
        await sleep(delayMs);
        sse(res, 'content_block_delta', { type: 'content_block_delta', index, delta: { type: 'text_delta', text: w } });
        deltas++;
      }
      if (cut !== undefined && deltas >= cut) return cutConnection(res, how);
      sse(res, 'content_block_stop', { type: 'content_block_stop', index });
    } else if (block.type === 'tool_use') {
      sse(res, 'content_block_start', {
        type: 'content_block_start',
        index,
        content_block: { type: 'tool_use', id: block.id, name: block.name, input: {} },
      });
      sse(res, 'content_block_delta', { type: 'content_block_delta', index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } });
      sse(res, 'content_block_stop', { type: 'content_block_stop', index });
    }
  }
  if (cut !== undefined && deltas >= cut) return cutConnection(res, how);
  const toolUse = blocks.some((b) => b.type === 'tool_use');
  sse(res, 'message_delta', { type: 'message_delta', delta: { stop_reason: toolUse ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 24 } });
  sse(res, 'message_stop', { type: 'message_stop' });
  res.end();
  return 'complete';
}

function cutConnection(res, how) {
  if (how === 'rst' && typeof res.socket?.resetAndDestroy === 'function') res.socket.resetAndDestroy();
  else res.socket?.destroy();
  return `cut-${how}`;
}

function jsonReply(res, body, text) {
  const msg = messageStart(body).message;
  msg.content = [{ type: 'text', text }];
  msg.stop_reason = 'end_turn';
  msg.usage.output_tokens = 12;
  const data = JSON.stringify(msg);
  res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), 'request-id': requestId() });
  res.end(data);
  return 'complete-json';
}

/** Fehler wie die Messages-API: Status, `{ type: "error", error: { type, message } }`, `request-id`. */
const API_ERRORS = {
  500: { type: 'api_error', message: 'Internal server error' },
  529: { type: 'overloaded_error', message: 'Overloaded' },
  429: { type: 'rate_limit_error', message: 'This request would exceed the rate limit for your organization of 50 requests per minute.' },
  401: { type: 'authentication_error', message: 'invalid x-api-key' },
};

function errorReply(res, status) {
  const err = API_ERRORS[status];
  const data = JSON.stringify({ type: 'error', error: err, request_id: requestId() });
  const headers = { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), 'request-id': requestId() };
  if (status === 429) headers['retry-after'] = '2';
  res.writeHead(status, headers);
  res.end(data);
  return `status-${status}`;
}

const OK_TEXT = 'Hallo! Das ist die Antwort des nachgemachten Servers. Sie kommt in mehreren Stuecken an und endet normal.';
/** Zwei Textblöcke: Der erste kommt ganz an, im zweiten bricht die Verbindung ab. */
const FIRST_BLOCK = 'Hallo! Das ist der erste Teil der Antwort. ';
const SECOND_BLOCK = 'Und hier beginnt der zweite Teil, der nie zu Ende kommt, weil die Verbindung abbricht.';
const CUT_IN_SECOND = FIRST_BLOCK.split(/(?<= )/).length + 3;
const PARTIAL = [
  { type: 'text', text: FIRST_BLOCK },
  { type: 'text', text: SECOND_BLOCK },
];

function startApiServer(tl, scenario, state) {
  const server = http.createServer((req, res) => {
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (c) => (raw += c));
    req.on('end', async () => {
      let body = null;
      try {
        body = raw ? JSON.parse(raw) : null;
      } catch {
        body = null;
      }
      const url = req.url || '';
      const role = url.startsWith('/v1/messages') && !url.includes('count_tokens') ? classify(body) : 'other';
      const entry = {
        kind: 'api',
        method: req.method,
        path: url,
        role,
        model: body?.model,
        stream: body?.stream,
        maxTokens: body?.max_tokens,
        tools: Array.isArray(body?.tools) ? body.tools.length : undefined,
        last: lastUserText(body).slice(0, 160),
        headers: Object.fromEntries(Object.entries(req.headers).filter(([k]) => /^(user-agent|anthropic-|x-stainless-retry|x-stainless-timeout|x-app)/.test(k))),
      };
      let outcome;
      try {
        outcome = await answer(req, res, body, role, url);
      } catch (err) {
        outcome = `fehler ${err?.message}`;
        try {
          res.socket?.destroy();
        } catch {}
      }
      const e = tl.add({ ...entry, outcome });
      console.log(`[${(e.t / 1000).toFixed(1)}s]   API ${req.method} ${url} ${role} -> ${outcome}`);
      if (role === 'main' || role === 'agent') state.attempts.push({ t: e.t, role, outcome });
    });
  });

  async function answer(req, res, body, role, url) {
    if (req.method !== 'POST' || !url.startsWith('/v1/messages')) {
      const data = JSON.stringify({ type: 'error', error: { type: 'not_found_error', message: 'Not found' } });
      res.writeHead(404, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) });
      res.end(data);
      return 'status-404';
    }
    if (url.includes('count_tokens')) {
      const data = JSON.stringify({ input_tokens: 120 });
      res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) });
      res.end(data);
      return 'count_tokens';
    }
    const ok = () => (body?.stream ? streamReply(res, body, [{ type: 'text', text: OK_TEXT }]) : jsonReply(res, body, 'OK'));
    if (role === 'side') return ok();
    if (role === 'agent') {
      // Der Agent rechnet eine Weile, dann antwortet er normal.
      await sleep(10_000);
      return streamReply(res, body, [{ type: 'text', text: 'Der Agent ist fertig. MARKER-AGENT-FERTIG' }]);
    }
    // Hauptgespräch. Nach dem Ende des Turns gelingt alles (etwa Folgerunden nach Meldungen über Agenten).
    if (state.turnEnded) return ok();
    state.mainCount++;
    switch (scenario) {
      case 'ok':
        return ok();
      case 'abbruch':
        return streamReply(res, body, PARTIAL, { cut: CUT_IN_SECOND, how: 'rst' });
      case 'abbruch-fin':
        return streamReply(res, body, PARTIAL, { cut: CUT_IN_SECOND, how: 'fin' });
      case 'abbruch-im-block':
        return streamReply(res, body, [{ type: 'text', text: OK_TEXT }], { cut: 4, how: 'rst' });
      case 'abbruch-frueh':
        return streamReply(res, body, [{ type: 'text', text: OK_TEXT }], { cut: 0, how: 'rst' });
      case '500':
      case '529':
      case '429':
      case '401':
        return errorReply(res, Number(scenario));
      case '529-dann-ok':
        return state.mainCount === 1 ? errorReply(res, 529) : ok();
      case 'agent': {
        const last = lastUserText(body);
        if (last.includes('MARKER-MAIN') && !last.includes('[tool_result')) {
          const tool = (body.tools || []).find((t) => t.name === 'Agent' || t.name === 'Task');
          if (!tool) return ok();
          const input = { description: 'Warten und melden', prompt: 'MARKER-AGENT: Antworte nur mit OK.', subagent_type: 'general-purpose', run_in_background: true };
          for (const req of tool.input_schema?.required ?? []) if (!(req in input)) input[req] = 'x';
          state.agentTool = tool.name;
          return streamReply(res, body, [
            { type: 'text', text: 'Ich starte einen Agenten. ' },
            { type: 'tool_use', id: 'toolu_spike' + crypto.randomBytes(6).toString('hex'), name: tool.name, input },
          ]);
        }
        if (last.includes('[tool_result')) {
          // Die Antwort nach dem Start des Agenten bricht ab, während der Agent rechnet.
          return streamReply(res, body, PARTIAL, { cut: CUT_IN_SECOND, how: 'rst' });
        }
        return ok();
      }
      default:
        return ok();
    }
  }

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ port, base: `http://127.0.0.1:${port}`, close: () => new Promise((r) => server.close(() => r())) });
    });
  });
}

// ---------- Claude in node-pty ----------

function findClaudeExe() {
  const candidate = path.join(process.env.USERPROFILE || os.homedir(), '.local', 'bin', 'claude.exe');
  if (fs.existsSync(candidate)) return candidate;
  const out = execFileSync('where.exe', ['claude'], { encoding: 'utf8' });
  const lines = out.split(/\r?\n/).filter(Boolean);
  return lines.find((l) => l.toLowerCase().endsWith('claude.exe')) || lines[0];
}

/** Umgebung ohne geerbte CLAUDE*-, ANTHROPIC*-, THUB_*-Variablen; eigene Ordner und der nachgemachte Server. */
function isolatedEnv(apiBase, extra) {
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
  });
  if (process.env.SPIKE_MAX_RETRIES) env.CLAUDE_CODE_MAX_RETRIES = process.env.SPIKE_MAX_RETRIES;
  return { ...env, ...extra };
}

/** Eigene Konfiguration: Onboarding abgeschlossen, Platzhalter-Schlüssel freigegeben, Arbeitsordner vertraut. */
function prepareConfig(version) {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.mkdirSync(HOME_DIR, { recursive: true });
  fs.mkdirSync(WS_DIR, { recursive: true });
  const project = { hasTrustDialogAccepted: true, hasCompletedProjectOnboarding: true, allowedTools: [] };
  // Der Arbeitsordner in Kurz- und Langform (8.3): Aus einer Shell meldet Claude oft die lange.
  const projects = {};
  for (const dir of new Set([WS_DIR, fs.realpathSync.native(WS_DIR)])) {
    projects[dir] = project;
    projects[dir.replace(/\\/g, '/')] = project;
  }
  const config = {
    hasCompletedOnboarding: true,
    lastOnboardingVersion: version,
    theme: 'dark',
    customApiKeyResponses: { approved: [API_KEY.slice(-20)], rejected: [] },
    projects,
  };
  const file = path.join(CONFIG_DIR, '.claude.json');
  // Was Claude selbst ergänzt hat (etwa Zähler), bleibt; Freigaben werden jedes Mal gesetzt.
  let current = {};
  try {
    current = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {}
  fs.writeFileSync(file, JSON.stringify({ ...current, ...config, projects: { ...(current.projects || {}), ...config.projects } }, null, 2));
  const settings = path.join(CONFIG_DIR, 'settings.json');
  if (!fs.existsSync(settings)) fs.writeFileSync(settings, '{}\n');
}

function runClaude(tl, { file, args, cwd, env, rawFile, cols = 120, rows = 40 }) {
  const pty = require('node-pty');
  const { Terminal } = require('@xterm/xterm');
  const term = new Terminal({ cols, rows, scrollback: 2000, allowProposedApi: true });
  const proc = pty.spawn(file, args, { name: 'xterm-256color', cols, rows, cwd, env, useConpty: true });
  tl.add({ kind: 'spawn', args, pid: proc.pid });
  proc.onData((d) => {
    term.write(d);
    fs.appendFileSync(rawFile, d);
  });
  let done = false;
  const exited = new Promise((resolve) => {
    proc.onExit(({ exitCode }) => {
      done = true;
      tl.add({ kind: 'exit', exitCode });
      console.log(`[${(tl.now() / 1000).toFixed(1)}s] claude beendet, exitCode=${exitCode}`);
      resolve({ exitCode, t: tl.now() });
    });
  });
  const visible = () => {
    const b = term.buffer.active;
    const lines = [];
    for (let i = b.viewportY; i < b.viewportY + rows; i++) lines.push(b.getLine(i)?.translateToString(true) ?? '');
    return lines.join('\n').replace(/\s+$/, '');
  };
  return {
    pid: proc.pid,
    exited,
    get done() {
      return done;
    },
    text: visible,
    snap(label) {
      const text = visible();
      tl.add({ kind: 'screen', label, text });
      console.log(`----- Bildschirm: ${label} -----\n${text}\n-----`);
      return text;
    },
    write(data, label) {
      tl.add({ kind: 'key', label: label || JSON.stringify(data) });
      proc.write(data);
    },
    async type(text) {
      tl.add({ kind: 'key', label: `tippe: ${text}` });
      for (const ch of text) {
        proc.write(ch);
        await sleep(12);
      }
      await sleep(400);
      this.write('\r', 'Enter');
    },
    async waitScreen(re, timeoutMs) {
      const end = Date.now() + timeoutMs;
      while (Date.now() < end) {
        if (re.test(visible())) return true;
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

const scenario = process.argv[2];
if (scenario === 'samples') {
  writeSamples();
  process.exit(0);
}
if (scenario === 'server') {
  await serveOnly(process.argv[3] || 'abbruch');
}

/**
 * Nur der nachgemachte API-Server mit der eigenen Konfiguration, für die Prüfung mit echtem Claude in der Test-App
 * (Ticket 49, docs/entwicklung.md): `node api-fehler.mjs server <szenario>`. Schreibt Adresse, Schlüssel und Ordner nach
 * SPIKE_DIR\server.json und läuft bis zur Zeitgrenze (SPIKE_LIMIT_MS) oder Ctrl+C. Jede Antwort des Hauptgesprächs
 * (ein Prompt mit „MARKER-MAIN“) folgt dem Szenario, auch eine zweite.
 */
async function serveOnly(name) {
  if (!SCENARIOS.includes(name)) {
    console.error(`Unbekanntes Szenario: ${name}`);
    process.exit(1);
  }
  const dir = path.join(RAW_DIR, `server-${name}`);
  fs.rmSync(dir, { recursive: true, force: true });
  const log = new Timeline(path.join(dir, 'timeline.jsonl'));
  const exe = findClaudeExe();
  const version = execFileSync(exe, ['--version'], { encoding: 'utf8', env: isolatedEnv('http://127.0.0.1:9', {}), timeout: 30000 }).trim();
  prepareConfig(version.split(' ')[0]);
  const server = await startApiServer(log, name, { attempts: [], mainCount: 0, turnEnded: false });
  const info = { scenario: name, version, base: server.base, apiKey: API_KEY, configDir: CONFIG_DIR, homeDir: HOME_DIR, wsDir: WS_DIR };
  fs.writeFileSync(path.join(SPIKE_DIR, 'server.json'), JSON.stringify(info, null, 2));
  console.log(`API-Server bereit: ${server.base} (Claude Code ${version}), Angaben in ${path.join(SPIKE_DIR, 'server.json')}`);
  const stop = async () => {
    await server.close();
    process.exit(0);
  };
  setTimeout(stop, LIMIT_MS);
  process.on('SIGINT', stop);
  await new Promise(() => {});
}
if (!SCENARIOS.includes(scenario)) {
  console.error(`Szenario fehlt oder unbekannt: ${scenario}. Möglich: ${SCENARIOS.join(', ')}, samples`);
  process.exit(1);
}

const runName = process.env.SPIKE_MAX_RETRIES ? `${scenario}-retries${process.env.SPIKE_MAX_RETRIES}` : scenario;
const outDir = path.join(RAW_DIR, runName);
fs.rmSync(outDir, { recursive: true, force: true });
const tl = new Timeline(path.join(outDir, 'timeline.jsonl'));
const tab = 'tab-' + crypto.randomUUID();
const token = crypto.randomBytes(16).toString('hex');
const result = { scenario, run: runName, maxRetries: process.env.SPIKE_MAX_RETRIES ?? null, checks: {} };
const state = { attempts: [], mainCount: 0, turnEnded: false };
let claude = null;
let hooks = null;
let api = null;
let lastScreen = '';

const watchdog = setTimeout(() => {
  tl.step(`ZEITGRENZE ${LIMIT_MS} ms erreicht: beende den eigenen Prozessbaum`);
  finish(2);
}, LIMIT_MS);

async function finish(code = 0) {
  clearTimeout(watchdog);
  claude?.killTree();
  result.attempts = state.attempts;
  if (hooks) {
    result.events = hooks.events.map((e) => ({ t: e.t, path: e.path, body: e.body }));
    const transcript = hooks.events.map((e) => e.body?.transcript_path).find(Boolean);
    if (transcript && fs.existsSync(transcript)) {
      fs.copyFileSync(transcript, path.join(outDir, 'transcript.jsonl'));
      result.transcriptErrors = fs
        .readFileSync(transcript, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l))
        .filter((l) => l.isApiErrorMessage || l.error || l.apiError);
    }
    await hooks.close();
  }
  if (api) await api.close();
  fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify(result, null, 2));
  console.log(`Ergebnis: ${path.join(outDir, 'result.json')}`);
  process.exit(code);
}

/** Hält jeden neuen Bildschirm in der Zeitachse fest (alle 500 ms), damit Wiederholungen und Meldungen sichtbar sind. */
function watchScreen() {
  const timer = setInterval(() => {
    if (!claude || claude.done) return;
    const text = claude.text();
    if (text !== lastScreen) {
      lastScreen = text;
      tl.add({ kind: 'screen', label: 'auto', text });
    }
  }, 500);
  return () => clearInterval(timer);
}

async function start() {
  const exe = findClaudeExe();
  const version = execFileSync(exe, ['--version'], { encoding: 'utf8', env: isolatedEnv('http://127.0.0.1:9', {}), timeout: 30000 }).trim();
  result.version = version;
  tl.step(`Claude Code ${version}`);
  prepareConfig(version.split(' ')[0]);
  hooks = await startHookServer(tl);
  api = await startApiServer(tl, scenario, state);
  const hookFile = path.join(outDir, 'hooks.json');
  fs.writeFileSync(hookFile, JSON.stringify(hookSettings(hooks.base), null, 2));
  const args = ['--model', 'haiku', '--settings', hookFile, '--debug-file', path.join(outDir, 'debug.log')];
  // Im Modus „auto“ (Standard) prüft ein Dienst der echten API jeden Werkzeugaufruf; hinter dem nachgemachten Server
  // fragt Claude dann, wie es weitergehen soll. Mit „manual“ startet der Agent ohne diese Prüfung.
  if (scenario === 'agent') args.push('--permission-mode', 'manual');
  tl.step(`Start claude ${args.join(' ')}`);
  claude = runClaude(tl, {
    file: exe,
    args,
    cwd: WS_DIR,
    env: isolatedEnv(api.base, { SPIKE_TAB_ID: tab, SPIKE_TOKEN: token }),
    rawFile: path.join(outDir, 'raw.txt'),
  });
  watchScreen();
  // Dialoge beim Start: Vertrauen (vorausgewählt „No, exit“) und, falls die Freigabe nicht griff, der Schlüssel.
  const end = Date.now() + 30000;
  while (Date.now() < end && !claude.done) {
    const s = claude.text();
    if (/trust this folder/i.test(s)) {
      claude.snap('vertrauen');
      for (let i = 0; i < 3 && !/❯\s*Yes, I trust/.test(claude.text()); i++) {
        claude.write('\x1b[B', 'Pfeil runter');
        await sleep(400);
      }
      if (!/❯\s*Yes, I trust/.test(claude.text())) throw new Error('„Yes, I trust this folder“ nicht auswählbar');
      claude.write('\r', 'Enter (Yes, I trust this folder)');
      await sleep(1500);
      continue;
    }
    if (/Do you want to use this API key/i.test(s)) {
      claude.snap('schluessel');
      // Platzhalter-Schlüssel, nur gegen den nachgemachten Server: „Yes“.
      for (let i = 0; i < 3 && !/❯\s*1?\.?\s*Yes/.test(claude.text()); i++) {
        claude.write('\x1b[A', 'Pfeil hoch');
        await sleep(400);
      }
      claude.write('\r', 'Enter (Yes, Platzhalter-Schlüssel)');
      await sleep(1500);
      continue;
    }
    if (/Settings Warning/i.test(s)) throw new Error('Settings Warning');
    if (hooks.events.some(is('SessionStart')) && /❯/.test(s) && /\? for shortcuts|shift\+tab|bypass|for shortcuts/i.test(s)) break;
    await sleep(300);
  }
  const ss = await hooks.waitFor(is('SessionStart'), 5000);
  tl.step(`SessionStart: ${ss ? ss.body.session_id : 'NEIN'}`);
  await sleep(1500);
  claude.snap('bereit');
}

async function prompt(text) {
  const m = hooks.events.length;
  await claude.type(text);
  const up = await hooks.waitFor(is('UserPromptSubmit'), 20000, m);
  tl.step(`UserPromptSubmit: ${up ? 'ja' : 'NEIN'}`);
  return m;
}

async function exitClaude() {
  if (claude.done) return;
  await claude.type('/exit');
  const ex = await Promise.race([claude.exited, sleep(15000).then(() => null)]);
  if (!ex) {
    claude.snap('nach-exit');
    tl.step('claude läuft nach /exit noch: Prozessbaum beenden');
    claude.killTree();
  }
}

async function runScenario() {
  try {
    await start();
    const m = await prompt('MARKER-MAIN Sag bitte Hallo.');
    if (scenario === 'agent') {
      // Fragt Claude vor dem Start des Agenten (er ruft nur den nachgemachten Server), wird „1“ gewählt.
      (async () => {
        for (let i = 0; i < 60 && !state.turnEnded && !claude.done; i++) {
          const s = claude.text();
          if (/Do you want to proceed\?/.test(s) && /Agent/.test(s) && !/Bash|Write|Edit/.test(s)) {
            claude.snap('rueckfrage-agent');
            claude.write('1', '1 (Agent starten)');
            return;
          }
          await sleep(500);
        }
      })();
    }
    const endEvent = await hooks.waitFor(turnEnd, LIMIT_MS - 40_000, m);
    state.turnEnded = true;
    tl.step(`Ende des Turns: ${endEvent ? short(endEvent.body) : 'KEINES'}`);
    result.checks.turnEnd = endEvent ? endEvent.body.hook_event_name : null;
    result.checks.turnEndAt = endEvent?.t ?? null;
    if (scenario === 'agent') {
      // Der Agent rechnet weiter; danach meldet er sich, und Claude arbeitet von selbst weiter.
      const sub = await hooks.waitFor(is('SubagentStop', (b) => !!b.agent_type), 60000, m);
      tl.step(`SubagentStop: ${sub ? short(sub.body) : 'NEIN'}`);
      if (sub) await hooks.waitFor(is('Stop', main), 40000, hooks.events.indexOf(sub) + 1);
      await sleep(6000);
    } else {
      await sleep(6000);
    }
    claude.snap('ende');
    await exitClaude();
    await sleep(1000);
    await finish(0);
  } catch (err) {
    tl.step(`FEHLER ${err?.stack || err}`);
    claude?.snap('fehler');
    await finish(1);
  }
}

runScenario();

// ---------- redigierte Beispiele und Zeitachsen ----------

/**
 * Schreibt die redigierten Beispiele `StopFailure-<Fall>.json` (und `Stop-nach-wiederholung.json`) nach samples/ und die
 * Abläufe aller Läufe nach befunde-api-fehler.json.
 */
function writeSamples() {
  const user = process.env.USERNAME || '';
  const shortUser = user ? user.slice(0, 6).toUpperCase() + '~1' : null;
  const anon = (s, ctx) => {
    if (typeof s !== 'string') return s;
    let r = s;
    if (ctx.token) r = r.split(ctx.token).join('<token>');
    if (ctx.tab) r = r.split(ctx.tab).join('<tab-id>');
    if (user) r = r.split(user).join('<user>');
    if (shortUser) r = r.split(shortUser).join('<USER~1>').split(shortUser.replace('~', '-')).join('<USER-1>');
    return r;
  };
  const redact = (body, ctx) => {
    const b = JSON.parse(JSON.stringify(body));
    if (typeof b.prompt === 'string' && !b.prompt.startsWith('<')) b.prompt = '<redigiert>';
    const walk = (o) => {
      for (const k of Object.keys(o)) {
        if (typeof o[k] === 'string') o[k] = anon(o[k], ctx);
        else if (o[k] && typeof o[k] === 'object') walk(o[k]);
      }
    };
    walk(b);
    return b;
  };
  const OUT = path.join(HERE, 'samples');
  const befunde = {};
  if (!fs.existsSync(RAW_DIR)) throw new Error(`keine Rohdaten unter ${RAW_DIR}`);
  for (const name of fs.readdirSync(RAW_DIR).sort()) {
    const tlFile = path.join(RAW_DIR, name, 'timeline.jsonl');
    if (!fs.existsSync(tlFile)) continue;
    const lines = fs.readFileSync(tlFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const hookLines = lines.filter((e) => e.kind === 'hook' && e.body?.hook_event_name);
    const ctx = { tab: hookLines[0]?.headers?.['x-spike-tab'], token: hookLines[0]?.headers?.['x-spike-token'] };
    const resultFile = path.join(RAW_DIR, name, 'result.json');
    const res = fs.existsSync(resultFile) ? JSON.parse(fs.readFileSync(resultFile, 'utf8')) : {};
    const prompt = lines.find((e) => e.kind === 'key' && /^tippe: MARKER/.test(e.label));
    const t0 = prompt?.t ?? 0;
    const rel = (t) => +((t - t0) / 1000).toFixed(2);
    const screens = lines.filter((e) => e.kind === 'screen');
    // Die Zeilen mit „API Error“ bzw. „Retrying“ aus den Bildschirmen, in der Reihenfolge ihres Erscheinens.
    const shown = [];
    for (const s of screens) {
      for (const line of s.text.split('\n')) {
        const l = line.trim();
        if (!/API Error|Retrying|retry|attempt|Connection|Overloaded|rate limit|Invalid API key|login|server error/i.test(l)) continue;
        if (!shown.some((x) => x.zeile === l)) shown.push({ t: rel(s.t), zeile: anon(l, ctx) });
      }
    }
    const transcriptErrors = (res.transcriptErrors || []).map((l) => {
      const msg = l.message || {};
      const text = Array.isArray(msg.content) ? msg.content.map((c) => c.text).filter(Boolean).join(' ') : msg.content;
      return {
        type: l.type,
        isApiErrorMessage: l.isApiErrorMessage,
        error: l.error,
        apiError: l.apiError,
        text: typeof text === 'string' ? anon(text, ctx) : undefined,
        model: msg.model,
        stop_reason: msg.stop_reason,
      };
    });
    befunde[name] = {
      version: res.version,
      maxRetries: res.maxRetries,
      endeDesTurns: res.checks?.turnEnd ?? null,
      anfragen: lines
        .filter((e) => e.kind === 'api' && (e.role === 'main' || e.role === 'agent'))
        .map((e) => ({ t: rel(e.t), rolle: e.role, antwort: e.outcome, letzteNachricht: anon(e.last, ctx).slice(0, 80) })),
      nebenanfragen: lines.filter((e) => e.kind === 'api' && e.role !== 'main' && e.role !== 'agent').map((e) => ({ t: rel(e.t), pfad: e.path, rolle: e.role, antwort: e.outcome })),
      hooks: hookLines.map((e) => {
        const b = e.body;
        const entry = { t: rel(e.t), ereignis: b.hook_event_name };
        for (const k of ['source', 'reason', 'notification_type', 'tool_name', 'error']) if (b[k]) entry[k] = b[k];
        if (b.agent_id) entry.agent = true;
        if ('error_details' in b) entry.error_details = anon(typeof b.error_details === 'string' ? b.error_details : JSON.stringify(b.error_details), ctx);
        if (typeof b.last_assistant_message === 'string') entry.last_assistant_message = anon(b.last_assistant_message, ctx).slice(0, 200);
        if (Array.isArray(b.background_tasks)) entry.background_tasks = b.background_tasks.map((x) => `${x.type}:${x.status}`);
        return entry;
      }),
      terminal: shown,
      transkript: transcriptErrors,
    };
    for (const e of hookLines) {
      const b = e.body;
      let key = null;
      if (b.hook_event_name === 'StopFailure' && !b.agent_id) key = `StopFailure-${name.replace(/-retries\d+$/, '')}`;
      if (b.hook_event_name === 'Stop' && !b.agent_id && name.startsWith('529-dann-ok')) key = 'Stop-nach-wiederholung';
      if (!key || fs.existsSync(path.join(OUT, `${key}.json`)) && !process.env.SPIKE_OVERWRITE) continue;
      const sample = { szenario: `api-fehler-${name}`, pfad: e.path, nutzdaten: redact(b, ctx) };
      fs.writeFileSync(path.join(OUT, `${key}.json`), JSON.stringify(sample, null, 2) + '\n');
      console.log(`Beispiel ${key}.json`);
    }
  }
  fs.writeFileSync(path.join(HERE, 'befunde-api-fehler.json'), JSON.stringify(befunde, null, 2) + '\n');
  console.log('befunde-api-fehler.json geschrieben');
}
