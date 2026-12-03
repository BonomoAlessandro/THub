// Vorprüfung zu Ticket 52: Claude-Konten über eigene Konfigurationsordner (CLAUDE_CONFIG_DIR) mit dem installierten
// Claude Code. Aufruf (im Wurzelordner des Repos): node spikes/claude-konten/konten.mjs <lauf>
//
//   status-leer      `claude auth status` (JSON, --json, --text) mit CLAUDE_CONFIG_DIR auf einen leeren und auf einen
//                    fehlenden Ordner: Exit-Code, Ausgabe, Dauer, Netz, angelegte Dateien
//   status-heute     `claude auth status` für den normalen Ordner des Nutzers (ohne CLAUDE_CONFIG_DIR). Nur lesen.
//                    Gibt nur die Form aus (Felder, Typen, Aufzählungswerte); Werte mit Konto-Angaben werden nie
//                    ausgegeben oder gespeichert.
//   dateien-heute    Dateien des normalen Ordners: Gibt es die Anmeldung (nur ob die Datei existiert, nie ihr Inhalt)?
//                    Welche Felder hat `oauthAccount` in .claude.json (nur die Namen und Typen, keine Werte)?
//   status-attrappe  Test-Ordner mit nachgemachter Anmeldung (.credentials.json mit Platzhalter-Token) und
//                    nachgemachtem `oauthAccount`: Was meldet `claude auth status` aus den Dateien? Varianten: beide,
//                    nur Anmeldung, nur Konto, abgelaufen, kaputt. Schreibt der Aufruf in den Ordner?
//   login-leer       `claude auth login` (ohne Option und mit --console) in einem leeren Ordner, in node-pty, nur bis
//                    zur Anzeige im Terminal, dann Ctrl+C. Der Browser geht nicht auf (BROWSER zeigt auf where.exe).
//   start-leer       ein interaktives `claude` in einem leeren Ordner: die ersten Bildschirme bis zur Auswahl der
//                    Anmeldung, dann Abbruch. Gewählt wird nur das Design (Enter), nie eine Anmeldung.
//   logout           `claude auth logout` in einem leeren Ordner und in einem Ordner mit nachgemachter Anmeldung
//   betrieb          fremder Konfigurationsordner im Betrieb: Hook-Datei (--settings), MCP-Konfiguration
//                    (--mcp-config=) und Statuszeile wie in THub, gegen den nachgemachten API-Server aus Ticket 49
//                    (spikes/claude-hooks/api-fehler.mjs, Modus `server ok`) mit Platzhalter-Schlüssel; dazu die
//                    Vertrauensfrage und ein HOME mit Ködern (Hook und Statuszeile in ~/.claude/settings.json)
//   fortsetzen       `--resume <Kennung>` der Session aus `betrieb` mit einem anderen und mit demselben
//                    Konfigurationsordner (braucht vorher `betrieb`)
//   samples          redigierte Ausgaben nach samples/ und Abläufe nach befunde-konten.json (ohne Claude)
//
// Aufbau wie die Messungen zu den Tickets 10 bis 13, 37, 38, 41 und 49 (docs/spikes/claude-hooks.md): das installierte
// claude.exe, Arbeits- und Konfigurationsordner im Temp-Ordner, ohne die geerbten CLAUDE*-, ANTHROPIC*-, THUB_*-
// Variablen. Ausser in `status-heute` und `dateien-heute` zeigen HOME, USERPROFILE, APPDATA und LOCALAPPDATA auf ein
// eigenes HOME im Temp-Ordner, damit nichts den normalen Ordner .claude des Nutzers berührt. HTTPS_PROXY zeigt auf einen
// eigenen Proxy auf 127.0.0.1, der jede Verbindung nach aussen protokolliert und ablehnt (403): So zeigt sich, ob ein
// Aufruf Netz braucht, ohne dass etwas hinausgeht. Prompts gehen nur an den nachgemachten API-Server; keine echte
// Anmeldung, keine Anfrage an die echte API. Jeder Start hat eine harte Zeitgrenze; danach beendet das Skript den
// Prozessbaum der selbst gestarteten Prozesse (taskkill /T über die eigene Prozess-ID) und sich selbst.
//
// Rohdaten landen unter SPIKE_DIR (Standard: %TEMP%\thub-spike-konten) und werden nicht eingecheckt; `samples` schreibt
// redigierte Ausgaben (ohne Pfade mit Benutzernamen, Token, Zustand der Anmeldung) nach samples/.

import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const SPIKE_DIR = process.env.SPIKE_DIR || path.join(os.tmpdir(), 'thub-spike-konten');
const RAW_DIR = path.join(SPIKE_DIR, 'raw');
const LIMIT_MS = Number(process.env.SPIKE_LIMIT_MS || 150_000);
const CURL = 'C:/Windows/System32/curl.exe';
/** Harmloser „Browser“: where.exe mit einer Adresse endet mit einem Fehler und öffnet nichts. */
const NO_BROWSER = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'where.exe');
const API_FEHLER = path.join(ROOT, 'spikes', 'claude-hooks', 'api-fehler.mjs');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RUNS = ['status-leer', 'status-heute', 'dateien-heute', 'status-attrappe', 'login-leer', 'start-leer', 'logout', 'betrieb', 'fortsetzen', 'samples'];

// ---------- Hilfen ----------

function findClaudeExe() {
  const candidate = path.join(process.env.USERPROFILE || os.homedir(), '.local', 'bin', 'claude.exe');
  if (fs.existsSync(candidate)) return candidate;
  const out = execFileSync('where.exe', ['claude'], { encoding: 'utf8' });
  const lines = out.split(/\r?\n/).filter(Boolean);
  return lines.find((l) => l.toLowerCase().endsWith('claude.exe')) || lines[0];
}
const EXE = findClaudeExe();

/** Umgebung ohne die geerbten CLAUDE*-, ANTHROPIC*-, THUB_*-Variablen der umgebenden Claude-Session bzw. THub. */
function cleanEnv() {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (/^(CLAUDE|ANTHROPIC|THUB_|TERMHUB_)/i.test(k) || k === 'AI_AGENT' || /^(https?_proxy|all_proxy|no_proxy|browser)$/i.test(k)) continue;
    env[k] = v;
  }
  env.DISABLE_AUTOUPDATER = '1';
  return env;
}

/**
 * Umgebung für einen Test-Ordner: eigener CLAUDE_CONFIG_DIR, eigenes HOME (samt APPDATA und LOCALAPPDATA), Proxy, der
 * alles nach aussen ablehnt, BROWSER auf where.exe. `quiet` setzt CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1.
 */
function isoEnv({ config, home, proxy, quiet = true, extra = {} }) {
  const env = cleanEnv();
  if (config !== undefined) env.CLAUDE_CONFIG_DIR = config;
  if (home) {
    for (const d of ['AppData/Roaming', 'AppData/Local']) fs.mkdirSync(path.join(home, d), { recursive: true });
    Object.assign(env, { HOME: home, USERPROFILE: home, APPDATA: path.join(home, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(home, 'AppData', 'Local') });
  }
  if (proxy) Object.assign(env, { HTTPS_PROXY: proxy, HTTP_PROXY: proxy, https_proxy: proxy, http_proxy: proxy });
  env.NO_PROXY = env.no_proxy = '127.0.0.1,localhost';
  env.BROWSER = NO_BROWSER;
  if (quiet) env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = '1';
  return { ...env, ...extra };
}

function freshDir(...parts) {
  const dir = path.join(...parts);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Dateien unter `dir` mit Grösse, relativ (nur Namen, kein Inhalt). */
function tree(dir) {
  if (!fs.existsSync(dir)) return null;
  const out = [];
  for (const rel of fs.readdirSync(dir, { recursive: true })) {
    const full = path.join(dir, rel);
    let st;
    try {
      st = fs.statSync(full);
    } catch {
      continue;
    }
    out.push(st.isDirectory() ? `${rel.replaceAll('\\', '/')}/` : `${rel.replaceAll('\\', '/')} (${st.size} B)`);
  }
  return out.sort();
}

const hash = (file) => (fs.existsSync(file) ? crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 16) : null);

function killTree(pid) {
  try {
    execFileSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } catch {}
}

/** Ein Aufruf von claude ohne Terminal (wie später der Port in THub): Exit-Code, Ausgabe, Dauer. */
function cli(args, env, { timeoutMs = 30_000, cwd = os.tmpdir() } = {}) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const child = spawn(EXE, args, { env, cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child.pid);
    }, timeoutMs);
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ args, exitCode: null, ms: Math.round(performance.now() - t0), stdout, stderr: String(err), timedOut });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ args, exitCode: code, ms: Math.round(performance.now() - t0), stdout, stderr, timedOut });
    });
  });
}

/**
 * Proxy auf 127.0.0.1, der jede Verbindung protokolliert und mit 403 ablehnt. Es geht nichts hinaus, ausser einem Ziel
 * aus `allow` (nur `start-leer`: die Prüfung der Verbindung beim ersten Start, verschlüsselt durchgereicht).
 */
function startProxy({ allow = [] } = {}) {
  const attempts = [];
  const server = http.createServer((req, res) => {
    attempts.push({ t: Date.now(), art: 'http', ziel: req.url });
    res.writeHead(403, { 'content-length': '0' });
    res.end();
  });
  server.on('connect', (req, socket, head) => {
    const ok = allow.includes(req.url);
    attempts.push({ t: Date.now(), art: ok ? 'connect (durchgelassen)' : 'connect', ziel: req.url });
    socket.on('error', () => {});
    if (!ok) {
      socket.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    const [host, port] = req.url.split(':');
    const upstream = net.connect(Number(port), host, () => {
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head?.length) upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
    upstream.on('error', () => socket.destroy());
    socket.on('close', () => upstream.destroy());
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        attempts,
        since(mark) {
          return attempts.filter((a) => a.t >= mark).map((a) => `${a.art} ${a.ziel}`);
        },
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

function version() {
  return execFileSync(EXE, ['--version'], { encoding: 'utf8', env: cleanEnv(), timeout: 30_000 }).trim();
}

function save(run, data) {
  const dir = path.join(RAW_DIR, run);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify(data, null, 2));
  console.log(`Ergebnis: ${path.join(dir, 'result.json')}`);
}

function parseJson(s) {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
}

// ---------- Zeitachse und Claude in node-pty (wie spikes/claude-hooks/api-fehler.mjs) ----------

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

function runPty(tl, { args, cwd, env, rawFile, cols = 120, rows = 40 }) {
  const pty = require('node-pty');
  const { Terminal } = require('@xterm/xterm');
  const term = new Terminal({ cols, rows, scrollback: 2000, allowProposedApi: true });
  const proc = pty.spawn(EXE, args, { name: 'xterm-256color', cols, rows, cwd, env, useConpty: true });
  tl.add({ kind: 'spawn', args, pid: proc.pid });
  fs.writeFileSync(rawFile, '');
  proc.onData((d) => {
    term.write(d);
    fs.appendFileSync(rawFile, d);
  });
  let done = false;
  let exitCode = null;
  const exited = new Promise((resolve) => {
    proc.onExit(({ exitCode: code }) => {
      done = true;
      exitCode = code;
      tl.add({ kind: 'exit', exitCode: code });
      console.log(`[${(tl.now() / 1000).toFixed(1)}s] claude beendet, exitCode=${code}`);
      resolve({ exitCode: code, t: tl.now() });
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
    get exitCode() {
      return exitCode;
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
        if (done) return re.test(visible());
        await sleep(200);
      }
      return false;
    },
    /** Wartet, bis sich der Bildschirm `quietMs` lang nicht mehr ändert (höchstens `timeoutMs`). */
    async settle(quietMs, timeoutMs) {
      const end = Date.now() + timeoutMs;
      let last = visible();
      let since = Date.now();
      while (Date.now() < end && !done) {
        await sleep(200);
        const now = visible();
        if (now !== last) {
          last = now;
          since = Date.now();
        } else if (Date.now() - since >= quietMs && now.trim()) return now;
      }
      return visible();
    },
    killTree() {
      if (done) return;
      killTree(proc.pid);
      try {
        proc.kill();
      } catch {}
    },
  };
}

/** Harte Zeitgrenze für einen Lauf: danach eigene Prozesse beenden und das Skript verlassen. */
function watchdog(onTimeout, ms = LIMIT_MS) {
  const timer = setTimeout(async () => {
    console.log(`ZEITGRENZE ${ms} ms erreicht: beende die eigenen Prozesse`);
    try {
      await onTimeout();
    } catch {}
    process.exit(2);
  }, ms);
  timer.unref?.();
  return () => clearTimeout(timer);
}

// ---------- nachgemachte Anmeldung (nur im Test-Ordner) ----------

/** Platzhalter, die wie die echten Formate aussehen, aber nichts bedeuten. */
const FAKE_ACCESS = 'sk-ant-oat01-' + 'SPIKE'.repeat(18) + '-PLATZHALTER';
const FAKE_REFRESH = 'sk-ant-ort01-' + 'SPIKE'.repeat(18) + '-PLATZHALTER';
/** Dieselben Felder wie `oauthAccount` im normalen Ordner (Lauf `dateien-heute`, nur Namen), mit erfundenen Werten. */
const FAKE_ACCOUNT = {
  accountUuid: '00000000-0000-4000-8000-00000000a001',
  emailAddress: 'privat@example.com',
  organizationUuid: '00000000-0000-4000-8000-00000000b001',
  hasExtraUsageEnabled: false,
  billingType: 'stripe_subscription',
  accountCreatedAt: '2026-01-01T00:00:00.000Z',
  subscriptionCreatedAt: '2026-01-01T00:00:00.000Z',
  ccOnboardingFlags: {},
  claudeCodeTrialEndsAt: null,
  claudeCodeTrialDurationDays: null,
  seatTier: null,
  displayName: 'Beispiel',
  fullName: 'Beispiel Person',
  profileFetchedAt: 1796256000000,
  organizationRole: 'admin',
  workspaceRole: null,
  organizationName: 'Beispiel GmbH',
  organizationType: 'claude_pro',
  organizationRateLimitTier: 'default_claude_ai',
  userRateLimitTier: null,
};

function fakeCredentials({ expiresInMs = 8 * 3600_000 } = {}) {
  return {
    claudeAiOauth: {
      accessToken: FAKE_ACCESS,
      refreshToken: FAKE_REFRESH,
      expiresAt: Date.now() + expiresInMs,
      scopes: ['user:inference', 'user:profile', 'user:sessions:claude_code', 'user:mcp_servers'],
      subscriptionType: 'pro',
      subscriptionTypeSource: 'sign_in',
      rateLimitTier: 'default_claude_ai',
    },
  };
}

function writeFakeLogin(cfg, { credentials = true, account = true, expired = false, broken = false } = {}) {
  fs.mkdirSync(cfg, { recursive: true });
  if (credentials) {
    const file = path.join(cfg, '.credentials.json');
    if (broken) fs.writeFileSync(file, '{ "claudeAiOauth": { "accessToken": ');
    else fs.writeFileSync(file, JSON.stringify(fakeCredentials({ expiresInMs: expired ? -3600_000 : 8 * 3600_000 })));
  }
  const config = { hasCompletedOnboarding: true, theme: 'dark' };
  if (account) config.oauthAccount = FAKE_ACCOUNT;
  fs.writeFileSync(path.join(cfg, '.claude.json'), JSON.stringify(config, null, 2));
}

// ---------- Läufe ohne Terminal ----------

async function runStatusLeer() {
  const proxy = await startProxy();
  const result = { lauf: 'status-leer', version: version(), varianten: [] };
  const stop = watchdog(() => proxy.close());
  const base = freshDir(RAW_DIR, 'status-leer', 'ordner');
  const variants = [
    { name: 'leer-ruhig', create: true, quiet: true },
    { name: 'leer-normal', create: true, quiet: false },
    { name: 'fehlt', create: false, quiet: true },
  ];
  for (const v of variants) {
    const cfg = path.join(base, v.name, 'config');
    const home = path.join(base, v.name, 'home');
    if (v.create) fs.mkdirSync(cfg, { recursive: true });
    fs.mkdirSync(home, { recursive: true });
    const env = isoEnv({ config: cfg, home, proxy: proxy.url, quiet: v.quiet });
    const calls = [];
    for (const args of [['auth', 'status'], ['auth', 'status', '--json'], ['auth', 'status', '--text']]) {
      for (let i = 0; i < 3; i++) {
        const mark = Date.now();
        const r = await cli(args, env);
        r.netz = proxy.since(mark);
      r.claudeJsonNachher = hash(path.join(cfg, '.claude.json'));
        r.credentialsNachher = hash(path.join(cfg, '.credentials.json'));
        calls.push(r);
        console.log(`${v.name}: claude ${args.join(' ')} -> exit ${r.exitCode} in ${r.ms} ms, Netz: ${r.netz.join(', ') || '–'}`);
      }
    }
    console.log(`${v.name}: Ausgabe JSON:\n${calls[0].stdout}${calls[0].stderr}\nText:\n${calls[6].stdout}${calls[6].stderr}`);
    result.varianten.push({ ...v, configDir: cfg, home, aufrufe: calls, dateienKonfig: tree(cfg), dateienHome: tree(home) });
  }
  stop();
  await proxy.close();
  save('status-leer', result);
}

/** Nur die Form einer Ausgabe von `claude auth status` für den heutigen Ordner: keine Werte mit Konto-Angaben. */
const ENUM_KEYS = new Set(['authMethod', 'apiProvider', 'apiKeySource', 'forcedLoginMethod']);
function shapeOf(json) {
  const shape = {};
  for (const [k, v] of Object.entries(json)) {
    if (v === null || typeof v === 'boolean') shape[k] = v;
    else if (typeof v === 'number') shape[k] = '<Zahl>';
    else if (typeof v === 'string') {
      if (ENUM_KEYS.has(k) && /^[a-z0-9_.-]+$/i.test(v)) shape[k] = v;
      else if (/^[^@\s]+@[^@\s]+$/.test(v)) shape[k] = '<E-Mail-Adresse>';
      else if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) shape[k] = '<UUID>';
      else if (/^\d{4}-\d{2}-\d{2}T/.test(v)) shape[k] = '<Zeitpunkt (ISO)>';
      else if (/^[A-Za-z]:[\\/]/.test(v)) shape[k] = '<Pfad>';
      else if (/^[a-z_]+$/.test(v) && v.length <= 24) shape[k] = `<Kennwort aus Kleinbuchstaben, ${v.length} Zeichen>`;
      else shape[k] = `<Text, ${v.length} Zeichen>`;
    } else if (Array.isArray(v)) shape[k] = `<Liste mit ${v.length} Einträgen>`;
    else shape[k] = shapeOf(v);
  }
  return shape;
}

/** Ersetzt in der Textausgabe jeden Wert hinter „Label:“ durch einen Platzhalter; die Labels bleiben. */
function textShape(text, json) {
  let t = text;
  for (const v of Object.values(json ?? {})) if (typeof v === 'string' && v.length > 3 && !ENUM_KEYS.has(v)) t = t.split(v).join('<…>');
  return t
    .split(/\r?\n/)
    .map((line) => {
      const m = /^(\s*[^:]{1,40}):\s+(.*)$/.exec(line);
      if (!m) return line.replace(/[^@\s]+@[^@\s]+/g, '<E-Mail-Adresse>');
      return `${m[1]}: <Wert, ${m[2].length} Zeichen>`;
    })
    .join('\n');
}

async function runStatusHeute() {
  // Ohne CLAUDE_CONFIG_DIR, mit dem echten HOME: der normale Ordner des Nutzers. Nur `claude auth status` (liest nur).
  const env = cleanEnv();
  const result = { lauf: 'status-heute', version: version(), aufrufe: [] };
  for (const args of [['auth', 'status', '--json'], ['auth', 'status', '--json'], ['auth', 'status', '--json'], ['auth', 'status', '--text']]) {
    const r = await cli(args, env);
    const json = parseJson(r.stdout);
    const entry = { args, exitCode: r.exitCode, ms: r.ms, timedOut: r.timedOut, stderrZeilen: r.stderr.split(/\r?\n/).filter(Boolean).length };
    if (json) {
      entry.form = shapeOf(json);
      entry.configDirIstNormalerOrdner = typeof json.configDirectory === 'string' && path.resolve(json.configDirectory).toLowerCase() === path.join(process.env.USERPROFILE, '.claude').toLowerCase();
      result.json = json; // nur im Speicher, für die Textform unten; wird nicht gespeichert
    } else {
      entry.textForm = textShape(r.stdout, result.json);
    }
    result.aufrufe.push(entry);
    console.log(`claude ${args.join(' ')} -> exit ${r.exitCode} in ${r.ms} ms`);
  }
  delete result.json;
  console.log(JSON.stringify(result, null, 2));
  save('status-heute', result);
}

async function runDateienHeute() {
  const up = process.env.USERPROFILE;
  const appdata = process.env.APPDATA;
  const exists = (p) => fs.existsSync(p);
  const result = {
    lauf: 'dateien-heute',
    existiert: {
      '%USERPROFILE%\\.claude\\': exists(path.join(up, '.claude')),
      '%USERPROFILE%\\.claude\\.credentials.json': exists(path.join(up, '.claude', '.credentials.json')),
      '%USERPROFILE%\\.claude.json': exists(path.join(up, '.claude.json')),
      '%USERPROFILE%\\.claude\\.config.json': exists(path.join(up, '.claude', '.config.json')),
      '%USERPROFILE%\\.claude\\.device-keys.json': exists(path.join(up, '.claude', '.device-keys.json')),
      '%APPDATA%\\Anthropic\\': appdata ? exists(path.join(appdata, 'Anthropic')) : null,
    },
  };
  // Aus .claude.json nur die Namen (und Typen) der Felder von oauthAccount, keine Werte.
  try {
    const json = JSON.parse(fs.readFileSync(path.join(up, '.claude.json'), 'utf8'));
    const acc = json.oauthAccount;
    result.oauthAccount = acc && typeof acc === 'object' ? Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v])) : acc === undefined ? 'fehlt' : typeof acc;
  } catch (err) {
    result.oauthAccount = `nicht lesbar (${err.code || err.name})`;
  }
  console.log(JSON.stringify(result, null, 2));
  save('dateien-heute', result);
}

async function runStatusAttrappe() {
  const proxy = await startProxy();
  const stop = watchdog(() => proxy.close());
  const result = { lauf: 'status-attrappe', version: version(), konto: FAKE_ACCOUNT, varianten: [] };
  const base = freshDir(RAW_DIR, 'status-attrappe', 'ordner');
  const variants = [
    { name: 'beide', opts: {} },
    { name: 'nur-anmeldung', opts: { account: false } },
    { name: 'nur-konto', opts: { credentials: false } },
    { name: 'abgelaufen', opts: { expired: true } },
    { name: 'kaputt', opts: { broken: true } },
  ];
  for (const v of variants) {
    const cfg = path.join(base, v.name, 'config');
    const home = path.join(base, v.name, 'home');
    writeFakeLogin(cfg, v.opts);
    fs.mkdirSync(home, { recursive: true });
    const before = { credentials: hash(path.join(cfg, '.credentials.json')), config: hash(path.join(cfg, '.claude.json')) };
    // Ohne CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC, damit jeder Versuch nach aussen im Proxy erscheint.
    const env = isoEnv({ config: cfg, home, proxy: proxy.url, quiet: false });
    const calls = [];
    for (const args of [['auth', 'status', '--json'], ['auth', 'status', '--json'], ['auth', 'status', '--text']]) {
      const mark = Date.now();
      const r = await cli(args, env);
      r.netz = proxy.since(mark);
      r.claudeJsonNachher = hash(path.join(cfg, '.claude.json'));
      r.credentialsNachher = hash(path.join(cfg, '.credentials.json'));
      calls.push(r);
      console.log(`${v.name}: claude ${args.join(' ')} -> exit ${r.exitCode} in ${r.ms} ms, Netz: ${r.netz.join(', ') || '–'}`);
    }
    console.log(`${v.name}:\n${calls[0].stdout}${calls[0].stderr}\n${calls[2].stdout}${calls[2].stderr}`);
    const after = { credentials: hash(path.join(cfg, '.credentials.json')), config: hash(path.join(cfg, '.claude.json')) };
    result.varianten.push({
      name: v.name,
      dateien: v.opts,
      aufrufe: calls,
      unveraendert: { credentials: before.credentials === after.credentials, config: before.config === after.config },
      dateienKonfig: tree(cfg),
      dateienHome: tree(home),
    });
  }
  stop();
  await proxy.close();
  save('status-attrappe', result);
}

async function runLogout() {
  const proxy = await startProxy();
  const stop = watchdog(() => proxy.close());
  const result = { lauf: 'logout', version: version(), varianten: [] };
  const base = freshDir(RAW_DIR, 'logout', 'ordner');
  for (const v of [{ name: 'leer', fake: false }, { name: 'attrappe', fake: true }]) {
    const cfg = path.join(base, v.name, 'config');
    const home = path.join(base, v.name, 'home');
    fs.mkdirSync(cfg, { recursive: true });
    fs.mkdirSync(home, { recursive: true });
    if (v.fake) writeFakeLogin(cfg);
    const env = isoEnv({ config: cfg, home, proxy: proxy.url, quiet: false });
    const vorher = tree(cfg);
    let mark = Date.now();
    const logout = await cli(['auth', 'logout'], env);
    logout.netz = proxy.since(mark);
    console.log(`${v.name}: claude auth logout -> exit ${logout.exitCode} in ${logout.ms} ms, Netz: ${logout.netz.join(', ') || '–'}\n${logout.stdout}${logout.stderr}`);
    mark = Date.now();
    const status = await cli(['auth', 'status', '--json'], env);
    status.netz = proxy.since(mark);
    const config = parseJson(fs.existsSync(path.join(cfg, '.claude.json')) ? fs.readFileSync(path.join(cfg, '.claude.json'), 'utf8') : 'null');
    result.varianten.push({
      name: v.name,
      dateienVorher: vorher,
      logout,
      dateienNachher: tree(cfg),
      claudeJsonNachher: config ? { felder: Object.keys(config), oauthAccount: config.oauthAccount === undefined ? 'fehlt' : 'vorhanden' } : null,
      statusNachher: status,
      dateienHome: tree(home),
    });
  }
  stop();
  await proxy.close();
  save('logout', result);
}

// ---------- Läufe im Terminal ----------

async function runLoginLeer() {
  const proxy = await startProxy();
  const result = { lauf: 'login-leer', version: version(), varianten: [] };
  const base = freshDir(RAW_DIR, 'login-leer');
  let current = null;
  const stop = watchdog(async () => {
    current?.killTree();
    await proxy.close();
  });
  for (const v of [{ name: 'standard', args: ['auth', 'login'] }, { name: 'console', args: ['auth', 'login', '--console'] }]) {
    const dir = path.join(base, v.name);
    const cfg = freshDir(dir, 'config');
    const home = freshDir(dir, 'home');
    const ws = freshDir(dir, 'ws');
    const tl = new Timeline(path.join(dir, 'timeline.jsonl'));
    const env = isoEnv({ config: cfg, home, proxy: proxy.url, quiet: false });
    const mark = Date.now();
    tl.step(`Start claude ${v.args.join(' ')}`);
    const claude = (current = runPty(tl, { args: v.args, cwd: ws, env, rawFile: path.join(dir, 'raw.txt') }));
    const shown = await claude.waitScreen(/Paste code|visit:|Sign in at|Couldn't log in|error/i, 20_000);
    await sleep(1500);
    const screen = claude.snap('anmeldung');
    tl.step(`Anzeige der Anmeldung: ${shown ? 'ja' : 'NEIN'}`);
    // Abbrechen, ohne etwas einzugeben (SIGINT -> Exit-Code 130 laut Programm).
    claude.write('\x03', 'Ctrl+C');
    const ex = await Promise.race([claude.exited, sleep(8000).then(() => null)]);
    if (!ex) {
      tl.step('läuft nach Ctrl+C noch: Prozessbaum beenden');
      claude.killTree();
      await claude.exited;
    }
    // Die Adresse steht vollständig nur als Link (OSC 8) in der Ausgabe; auf dem Bildschirm ist sie umbrochen.
    const raw = fs.readFileSync(path.join(dir, 'raw.txt'), 'utf8');
    const found = /https:\/\/[^\s\x07\x1b]+/.exec(raw)?.[0];
    let adresse = null;
    try {
      const u = new URL(found);
      adresse = `${u.origin}${u.pathname}${u.search ? '?<…>' : ''}`;
    } catch {}
    result.varianten.push({
      name: v.name,
      args: v.args,
      bildschirm: screen.replace(/(oauth\/authorize\?)\S+/g, '$1<…>'),
      adresse,
      adresseHost: adresse ? new URL(adresse.replace('?<…>', '')).host : null,
      exitCodeNachCtrlC: claude.exitCode,
      netz: proxy.since(mark),
      dateienKonfig: tree(cfg),
      dateienHome: tree(home),
    });
  }
  stop();
  await proxy.close();
  save('login-leer', result);
}

async function runStartLeer() {
  // Zwei Varianten: ohne Netz (der Proxy lehnt alles ab) und mit der Prüfung der Verbindung beim ersten Start (der
  // Proxy lässt nur api.anthropic.com:443 und platform.claude.com:443 durch, ohne Anmeldung und ohne Schlüssel;
  // Telemetrie ist aus).
  const base = freshDir(RAW_DIR, 'start-leer');
  const result = { lauf: 'start-leer', version: version(), varianten: [] };
  let claude = null;
  let proxy = null;
  const stop = watchdog(async () => {
    claude?.killTree();
    await proxy?.close();
  });
  const LOGIN = /login method|Select login|Claude account with subscription|Anthropic Console account|3rd-party platform/i;
  const THEME = /text style|theme|Dark mode|Light mode|Choose the/i;
  for (const v of [{ name: 'ohne-netz', allow: [] }, { name: 'nur-verbindungspruefung', allow: ['api.anthropic.com:443', 'platform.claude.com:443'] }]) {
    proxy = await startProxy({ allow: v.allow });
    const dir = path.join(base, v.name);
    const cfg = freshDir(dir, 'config');
    const home = freshDir(dir, 'home');
    const ws = freshDir(dir, 'ws');
    const tl = new Timeline(path.join(dir, 'timeline.jsonl'));
    const env = isoEnv({ config: cfg, home, proxy: proxy.url, quiet: true });
    const entry = { name: v.name, durchgelassen: v.allow, bildschirme: [] };
    const mark = Date.now();
    tl.step(`Start claude (interaktiv, leerer Ordner, ${v.name})`);
    claude = runPty(tl, { args: [], cwd: ws, env, rawFile: path.join(dir, 'raw.txt') });
    for (let i = 0; i < 6 && !claude.done; i++) {
      await claude.settle(2000, 20_000);
      const label = `bildschirm-${i + 1}`;
      const text = claude.snap(label);
      entry.bildschirme.push({ label, text });
      if (LOGIN.test(text)) {
        tl.step('Auswahl der Anmeldung erreicht: hier abbrechen, nichts wählen');
        entry.auswahlDerAnmeldung = true;
        break;
      }
      if (THEME.test(text)) {
        // Nur das Design übernehmen (Enter auf der Vorauswahl).
        claude.write('\r', 'Enter (Design)');
        await sleep(1500);
        continue;
      }
      if (/Press Enter to continue|Enter to confirm/i.test(text) && !/trust|login|sign in/i.test(text)) {
        claude.write('\r', 'Enter (weiter)');
        await sleep(1500);
        continue;
      }
      tl.step('unbekannter Bildschirm: abbrechen');
      break;
    }
    if (!claude.done) {
      claude.write('\x03', 'Ctrl+C');
      await sleep(800);
      if (!claude.done) claude.write('\x03', 'Ctrl+C');
    }
    const ex = await Promise.race([claude.exited, sleep(6000).then(() => null)]);
    if (!ex) claude.killTree();
    entry.exitCode = claude.exitCode;
    entry.netz = proxy.since(mark);
    entry.dateienKonfig = tree(cfg);
    entry.dateienHome = tree(home);
    const cj = path.join(cfg, '.claude.json');
    if (fs.existsSync(cj)) {
      const json = parseJson(fs.readFileSync(cj, 'utf8'));
      entry.claudeJson = json ? { felder: Object.keys(json), theme: json.theme ?? null, hasCompletedOnboarding: json.hasCompletedOnboarding ?? null } : 'nicht lesbar';
    }
    result.varianten.push(entry);
    await proxy.close();
  }
  stop();
  save('start-leer', result);
}

// ---------- Betrieb mit fremdem Konfigurationsordner ----------

/** Der nachgemachte API-Server aus Ticket 49 als eigener Prozess; Angaben aus server.json. */
async function startApiServer(dir) {
  const apiDir = freshDir(dir, 'api');
  const env = { ...cleanEnv(), SPIKE_DIR: apiDir, SPIKE_LIMIT_MS: String(LIMIT_MS + 30_000) };
  const child = spawn(process.execPath, [API_FEHLER, 'server', 'ok'], { env, cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.setEncoding('utf8').on('data', (d) => (log += d));
  child.stderr.setEncoding('utf8').on('data', (d) => (log += d));
  const file = path.join(apiDir, 'server.json');
  for (let i = 0; i < 150 && !fs.existsSync(file); i++) await sleep(200);
  if (!fs.existsSync(file)) {
    killTree(child.pid);
    throw new Error(`API-Server nicht bereit:\n${log}`);
  }
  await sleep(300);
  const info = JSON.parse(fs.readFileSync(file, 'utf8'));
  return {
    ...info,
    stop: () => killTree(child.pid),
    requests() {
      const tlFile = path.join(apiDir, 'raw', 'server-ok', 'timeline.jsonl');
      if (!fs.existsSync(tlFile)) return [];
      return fs
        .readFileSync(tlFile, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l))
        .filter((e) => e.kind === 'api')
        .map((e) => ({ t: e.t, path: e.path, role: e.role, outcome: e.outcome, model: e.model }));
    },
  };
}

const MCP_TOOL = {
  name: 'aufgabe_erfassen',
  description: 'Legt eine Aufgabe an (Spike Ticket 52).',
  inputSchema: { type: 'object', properties: { titel: { type: 'string' } }, required: ['titel'] },
};
const MCP_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

/** Empfänger für Hooks, Statuszeile und MCP wie die lokale Schnittstelle von THub, mit eigenem Token. */
function startReceiver(tl, token) {
  const events = [];
  const waiters = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = parseJson(raw) ?? (raw ? { _roh: raw.slice(0, 200) } : null);
      const url = req.url || '';
      const headers = { tab: req.headers['x-spike-tab'], tokenOk: req.headers['x-spike-token'] === token, token: req.headers['x-spike-token'] === token ? '<token>' : req.headers['x-spike-token'] };
      let status = 200;
      let reply = '';
      let type = null;
      if (url === '/mcp') {
        if (req.method === 'GET') status = 405;
        else if (!headers.tokenOk) status = 403;
        else {
          const msg = body ?? {};
          if (msg.id === undefined) status = 202;
          else {
            let out;
            if (msg.method === 'initialize') {
              const v = msg.params?.protocolVersion;
              out = { protocolVersion: MCP_VERSIONS.includes(v) ? v : '2025-11-25', capabilities: { tools: {} }, serverInfo: { name: 'thub-spike', version: '0.0.1' }, instructions: 'Spike-Server zu Ticket 52.' };
            } else if (msg.method === 'ping') out = {};
            else if (msg.method === 'tools/list') out = { tools: [MCP_TOOL] };
            else if (msg.method === 'tools/call') out = { content: [{ type: 'text', text: 'Jetzt: erfasst (Spike).' }] };
            reply = JSON.stringify(out ? { jsonrpc: '2.0', id: msg.id, result: out } : { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } });
            type = 'application/json';
          }
        }
      }
      const e = tl.add({ kind: 'req', method: req.method, url, headers, body });
      events.push(e);
      const label = url.startsWith('/hooks/') ? body?.hook_event_name ?? url : url === '/mcp' ? `MCP ${req.method} ${body?.method ?? ''}` : url;
      console.log(`[${(e.t / 1000).toFixed(1)}s]   <- ${label} (Tab ${headers.tab ? 'ja' : 'nein'}, Token ${headers.tokenOk ? 'ok' : 'falsch'}) -> ${status}`);
      for (const w of [...waiters]) {
        if (w.pred(e)) {
          waiters.splice(waiters.indexOf(w), 1);
          w.resolve(e);
        }
      }
      const h = { 'content-length': Buffer.byteLength(reply) };
      if (type) h['content-type'] = type;
      res.writeHead(status, h);
      res.end(reply);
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

const hookIs = (name) => (e) => e.url.startsWith('/hooks/') && e.body?.hook_event_name === name;

/** Hook-Datei wie `src/main/hookFile.ts`, mit SPIKE_* statt THUB_*. */
function hookSettings(base) {
  const curlArgs = (url) => [
    '-s', '-S', '--connect-timeout', '1', '-m', '2', '--noproxy', '*',
    '--variable', '%SPIKE_TAB_ID=', '--variable', '%SPIKE_TOKEN=',
    '--expand-header', 'X-Spike-Tab: {{SPIKE_TAB_ID}}', '--expand-header', 'X-Spike-Token: {{SPIKE_TOKEN}}',
    '-H', 'Content-Type: application/json', '--data-binary', '@-', url,
  ];
  const hooks = { SessionStart: [{ hooks: [{ type: 'command', command: CURL.replaceAll('/', '\\'), args: curlArgs(`${base}/hooks/SessionStart`), timeout: 3 }] }] };
  for (const ev of ['SessionEnd', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest', 'Stop', 'StopFailure', 'Notification', 'SubagentStart', 'SubagentStop']) {
    hooks[ev] = [{ hooks: [{ type: 'http', url: `${base}/hooks/${ev}`, timeout: 2, headers: { 'X-Spike-Tab': '$SPIKE_TAB_ID', 'X-Spike-Token': '$SPIKE_TOKEN' }, allowedEnvVars: ['SPIKE_TAB_ID', 'SPIKE_TOKEN'] }] }];
  }
  const PLAIN = /^[A-Za-z0-9_%=:/.-]+$/;
  const statusLine = [CURL, ...curlArgs(`${base}/claude/statusline`).map((a) => (PLAIN.test(a) ? a : `'${a}'`))].join(' ');
  return { hooks, statusLine: { type: 'command', command: statusLine }, permissions: { allow: ['mcp__thub'] } };
}

function mcpConfig(base) {
  return { mcpServers: { thub: { type: 'http', url: `${base}/mcp`, headers: { 'X-Spike-Token': '${SPIKE_TOKEN}', 'X-Spike-Tab': '${SPIKE_TAB_ID}' } } } };
}

/** Konfigurationsordner eines Kontos: Onboarding abgeschlossen, Platzhalter-Schlüssel freigegeben, optional vertraut. */
function prepareAccount(cfg, apiKey, ver, trustDirs = []) {
  fs.mkdirSync(cfg, { recursive: true });
  const projects = {};
  for (const dir of trustDirs) {
    for (const d of new Set([dir, fs.realpathSync.native(dir)])) {
      projects[d] = { hasTrustDialogAccepted: true, hasCompletedProjectOnboarding: true, allowedTools: [] };
      projects[d.replace(/\\/g, '/')] = projects[d];
    }
  }
  const config = { hasCompletedOnboarding: true, lastOnboardingVersion: ver, theme: 'dark', customApiKeyResponses: { approved: [apiKey.slice(-20)], rejected: [] } };
  if (trustDirs.length) config.projects = projects;
  fs.writeFileSync(path.join(cfg, '.claude.json'), JSON.stringify(config, null, 2));
}

/** HOME mit Ködern: Wirken ~/.claude/settings.json oder ~/.claude.json trotz CLAUDE_CONFIG_DIR? */
function prepareBaitHome(home, base) {
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
  const settings = {
    hooks: { UserPromptSubmit: [{ hooks: [{ type: 'http', url: `${base}/home-hooks/UserPromptSubmit`, timeout: 2 }] }] },
    statusLine: { type: 'command', command: 'echo HOME-STATUSZEILE' },
    env: { SPIKE_HOME_KOEDER: '1' },
  };
  fs.writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify(settings, null, 2));
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ hasCompletedOnboarding: false, koeder: true }, null, 2));
  return { settings: hash(path.join(home, '.claude', 'settings.json')), claudeJson: hash(path.join(home, '.claude.json')) };
}

/** Dialoge beim Start: Vertrauen (vorgewählt „No, exit“), Schlüssel. Bis Eingabefeld und SessionStart. */
async function handleStart(tl, claude, recv, result, waitMs = 40_000) {
  const end = Date.now() + waitMs;
  while (Date.now() < end && !claude.done) {
    const s = claude.text();
    if (/trust this folder/i.test(s)) {
      result.vertrauensfrage = claude.snap('vertrauen');
      for (let i = 0; i < 3 && !/❯\s*(\d\.\s*)?Yes, I trust/.test(claude.text()); i++) {
        claude.write('\x1b[B', 'Pfeil runter');
        await sleep(400);
      }
      if (!/❯\s*(\d\.\s*)?Yes, I trust/.test(claude.text())) throw new Error('„Yes, I trust this folder“ nicht auswählbar');
      claude.write('\r', 'Enter (Yes, I trust this folder)');
      await sleep(1500);
      continue;
    }
    if (/Do you want to use this API key/i.test(s)) {
      result.schluesselFrage = claude.snap('schluessel');
      for (let i = 0; i < 3 && !/❯\s*1?\.?\s*Yes/.test(claude.text()); i++) {
        claude.write('\x1b[A', 'Pfeil hoch');
        await sleep(400);
      }
      claude.write('\r', 'Enter (Yes, Platzhalter-Schlüssel)');
      await sleep(1500);
      continue;
    }
    if (/Settings Warning/i.test(s)) throw new Error('Settings Warning');
    if (recv.events.some(hookIs('SessionStart')) && /❯/.test(s) && /for shortcuts|shift\+tab|bypass/i.test(s)) break;
    await sleep(300);
  }
}

async function exitClaude(tl, claude) {
  if (claude.done) return;
  await claude.type('/exit');
  const ex = await Promise.race([claude.exited, sleep(15_000).then(() => null)]);
  if (!ex) {
    claude.snap('nach-exit');
    tl.step('claude läuft nach /exit noch: Prozessbaum beenden');
    claude.killTree();
  }
}

function trustEntries(cfg) {
  const json = parseJson(fs.existsSync(path.join(cfg, '.claude.json')) ? fs.readFileSync(path.join(cfg, '.claude.json'), 'utf8') : 'null');
  if (!json) return null;
  return {
    felder: Object.keys(json),
    projekte: Object.fromEntries(Object.entries(json.projects ?? {}).map(([k, v]) => [k, { hasTrustDialogAccepted: v?.hasTrustDialogAccepted ?? null }])),
  };
}

async function runBetrieb() {
  const dir = freshDir(RAW_DIR, 'betrieb');
  const tl = new Timeline(path.join(dir, 'timeline.jsonl'));
  const proxy = await startProxy();
  const token = crypto.randomBytes(16).toString('hex');
  const tab = 'tab-' + crypto.randomUUID();
  const recv = await startReceiver(tl, token);
  let api = null;
  let claude = null;
  const stop = watchdog(async () => {
    claude?.killTree();
    api?.stop();
    await proxy.close();
  });
  const result = { lauf: 'betrieb', version: version() };
  try {
    api = await startApiServer(dir);
    tl.step(`API-Server ${api.base}, Empfänger ${recv.base}`);
    const cfg = freshDir(dir, 'konto-a');
    const home = freshDir(dir, 'home');
    const ws = freshDir(dir, 'ws');
    prepareAccount(cfg, api.apiKey, result.version.split(' ')[0]);
    const koeder = prepareBaitHome(home, recv.base);
    const hookFile = path.join(dir, 'claude-hooks.json');
    const mcpFile = path.join(dir, 'claude-mcp.json');
    fs.writeFileSync(hookFile, JSON.stringify(hookSettings(recv.base), null, 2));
    fs.writeFileSync(mcpFile, JSON.stringify(mcpConfig(recv.base), null, 2));
    const env = isoEnv({ config: cfg, home, proxy: proxy.url, quiet: true, extra: { ANTHROPIC_API_KEY: api.apiKey, ANTHROPIC_BASE_URL: api.base, SPIKE_TAB_ID: tab, SPIKE_TOKEN: token } });
    const args = ['--model', 'haiku', '--settings', hookFile, `--mcp-config=${mcpFile}`, '--debug-file', path.join(dir, 'debug.log')];
    const mark = Date.now();
    tl.step(`Start claude ${args.join(' ')} mit CLAUDE_CONFIG_DIR=<konto-a>`);
    claude = runPty(tl, { args, cwd: ws, env, rawFile: path.join(dir, 'raw.txt') });
    await handleStart(tl, claude, recv, result);
    const ss = await recv.waitFor(hookIs('SessionStart'), 5000);
    tl.step(`SessionStart: ${ss ? ss.body.session_id : 'NEIN'}`);
    result.sessionId = ss?.body?.session_id ?? null;
    result.vertrauenNachStart = trustEntries(cfg);
    await recv.waitFor((e) => e.url === '/mcp' && e.body?.method === 'tools/list', 8000);
    await sleep(1500);
    result.bereit = claude.snap('bereit');
    const m = recv.events.length;
    await claude.type('MARKER-MAIN Sag bitte Hallo.');
    const stopEv = await recv.waitFor((e) => hookIs('Stop')(e) || hookIs('StopFailure')(e), 40_000, m);
    tl.step(`Ende des Turns: ${stopEv?.body?.hook_event_name ?? 'KEINES'}`);
    await recv.waitFor((e) => e.url === '/claude/statusline', 8000, m);
    await sleep(2500);
    result.nachAntwort = claude.snap('nach-antwort');
    await exitClaude(tl, claude);
    await recv.waitFor(hookIs('SessionEnd'), 5000);
    await sleep(500);
    result.exitCode = claude.exitCode;
    result.konfigDir = cfg;
    result.ws = ws;
    result.hookFile = hookFile;
    result.mcpFile = mcpFile;
    result.ereignisse = recv.events.map((e) => ({ t: e.t, method: e.method, url: e.url, headers: e.headers, body: e.body }));
    result.apiAnfragen = api.requests();
    result.netz = proxy.since(mark);
    result.koederVorher = koeder;
    result.koederNachher = { settings: hash(path.join(home, '.claude', 'settings.json')), claudeJson: hash(path.join(home, '.claude.json')) };
    result.dateienKonfig = tree(cfg);
    result.dateienHome = tree(home);
    result.vertrauenNachEnde = trustEntries(cfg);
  } catch (err) {
    tl.step(`FEHLER ${err?.stack || err}`);
    claude?.snap('fehler');
    result.fehler = String(err?.stack || err);
  }
  claude?.killTree();
  api?.stop();
  stop();
  await recv.close();
  await proxy.close();
  save('betrieb', result);
}

async function runFortsetzen() {
  const prev = parseJson(fs.readFileSync(path.join(RAW_DIR, 'betrieb', 'result.json'), 'utf8'));
  if (!prev?.sessionId) throw new Error('Erst `betrieb` ausführen (keine Session-Kennung).');
  const dir = freshDir(RAW_DIR, 'fortsetzen');
  const tl = new Timeline(path.join(dir, 'timeline.jsonl'));
  const proxy = await startProxy();
  const token = crypto.randomBytes(16).toString('hex');
  const tab = 'tab-' + crypto.randomUUID();
  const recv = await startReceiver(tl, token);
  let api = null;
  let claude = null;
  const stop = watchdog(async () => {
    claude?.killTree();
    api?.stop();
    await proxy.close();
  });
  const result = { lauf: 'fortsetzen', version: version(), sessionId: prev.sessionId, versuche: [] };
  try {
    api = await startApiServer(dir);
    const ver = result.version.split(' ')[0];
    const cfgB = freshDir(dir, 'konto-b');
    prepareAccount(cfgB, api.apiKey, ver, [prev.ws]);
    const home = freshDir(dir, 'home');
    const hookFile = path.join(dir, 'claude-hooks.json');
    fs.writeFileSync(hookFile, JSON.stringify(hookSettings(recv.base), null, 2));
    // Der Platzhalter-Schlüssel ist fest (api-fehler.mjs); seine Freigabe aus `betrieb` gilt also weiter.
    for (const v of [{ name: 'anderer-ordner', cfg: cfgB }, { name: 'gleicher-ordner', cfg: prev.konfigDir }]) {
      const env = isoEnv({ config: v.cfg, home, proxy: proxy.url, quiet: true, extra: { ANTHROPIC_API_KEY: api.apiKey, ANTHROPIC_BASE_URL: api.base, SPIKE_TAB_ID: tab, SPIKE_TOKEN: token } });
      const args = ['--resume', prev.sessionId, '--model', 'haiku', '--settings', hookFile];
      const m = recv.events.length;
      tl.step(`Start claude ${args.join(' ')} (${v.name})`);
      claude = runPty(tl, { args, cwd: prev.ws, env, rawFile: path.join(dir, `raw-${v.name}.txt`) });
      const entry = { name: v.name };
      await handleStart(tl, claude, recv, entry, 25_000);
      await sleep(2000);
      entry.bildschirm = claude.snap(v.name);
      const ss = recv.events.slice(m).find(hookIs('SessionStart'));
      entry.sessionStart = ss ? { source: ss.body.source, session_id: ss.body.session_id, gleicheKennung: ss.body.session_id === prev.sessionId } : null;
      if (!claude.done) await exitClaude(tl, claude);
      else await claude.exited;
      entry.exitCode = claude.exitCode;
      entry.ereignisse = recv.events.slice(m).map((e) => ({ t: e.t, url: e.url, event: e.body?.hook_event_name, source: e.body?.source, reason: e.body?.reason }));
      result.versuche.push(entry);
    }
    result.dateienKontoB = tree(cfgB);
  } catch (err) {
    tl.step(`FEHLER ${err?.stack || err}`);
    claude?.snap('fehler');
    result.fehler = String(err?.stack || err);
  }
  claude?.killTree();
  api?.stop();
  stop();
  await recv.close();
  await proxy.close();
  save('fortsetzen', result);
}

// ---------- redigierte Beispiele ----------

function redactor() {
  const user = process.env.USERNAME || '';
  const pairs = [];
  const add = (p, label) => {
    if (!p) return;
    for (const v of new Set([p, p.replaceAll('\\', '/'), p.replaceAll('\\', '\\\\')])) pairs.push([v, label]);
  };
  const tmp = os.tmpdir();
  let tmpLong = tmp;
  try {
    tmpLong = fs.realpathSync.native(tmp);
  } catch {}
  add(path.join(tmp, 'thub-spike-konten'), '<SPIKE>');
  add(path.join(tmpLong, 'thub-spike-konten'), '<SPIKE>');
  add(tmp, '<TEMP>');
  add(tmpLong, '<TEMP>');
  add(process.env.USERPROFILE, '<USERPROFILE>');
  add(path.join(os.homedir()), '<USERPROFILE>');
  pairs.sort((a, b) => b[0].length - a[0].length);
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return (s) => {
    if (typeof s !== 'string') return s;
    let r = s;
    for (const [v, label] of pairs) r = r.replace(new RegExp(esc(v), 'gi'), label);
    if (user) {
      r = r.replace(new RegExp(esc(user), 'gi'), '<USER>');
      // Kurzform (8.3) im Pfad und in Ordnernamen von Claude (Trenner durch „-“ ersetzt)
      r = r.replace(new RegExp(esc(user.slice(0, 6)) + '([~-])(\\d)', 'gi'), '<USER$1$2>');
    }
    r = r.replace(/([?&](?:state|code_challenge)=)[^&\s"]+/g, '$1<…>');
    r = r.replace(/[0-9a-f]{32}/g, '<token>');
    return r;
  };
}

function writeSamples() {
  const anon = redactor();
  const walk = (o) => {
    if (typeof o === 'string') return anon(o);
    if (Array.isArray(o)) return o.map(walk);
    if (o && typeof o === 'object') return Object.fromEntries(Object.entries(o).map(([k, v]) => [anon(k), walk(v)]));
    return o;
  };
  const OUT = path.join(HERE, 'samples');
  fs.mkdirSync(OUT, { recursive: true });
  const befunde = {};
  // status-heute und dateien-heute nie als Beispiel: Sie betreffen den normalen Ordner des Nutzers.
  for (const run of ['status-leer', 'status-attrappe', 'login-leer', 'start-leer', 'logout', 'betrieb', 'fortsetzen']) {
    const file = path.join(RAW_DIR, run, 'result.json');
    if (!fs.existsSync(file)) {
      console.log(`fehlt: ${run}`);
      continue;
    }
    const data = walk(JSON.parse(fs.readFileSync(file, 'utf8')));
    fs.writeFileSync(path.join(OUT, `${run}.json`), JSON.stringify(data, null, 2) + '\n');
    console.log(`Beispiel ${run}.json`);
    befunde[run] = summarize(run, data);
  }
  fs.writeFileSync(path.join(HERE, 'befunde-konten.json'), JSON.stringify(befunde, null, 2) + '\n');
  console.log('befunde-konten.json geschrieben');
}

/** Kurzfassung je Lauf für befunde-konten.json. */
function summarize(run, d) {
  const call = (c) => ({ args: c.args.join(' '), exitCode: c.exitCode, ms: c.ms, netz: c.netz });
  switch (run) {
    case 'status-leer':
    case 'status-attrappe':
      return d.varianten.map((v) => ({ variante: v.name, aufrufe: v.aufrufe.map(call), dateienKonfig: v.dateienKonfig, unveraendert: v.unveraendert }));
    case 'logout':
      return d.varianten.map((v) => ({ variante: v.name, logout: call(v.logout), ausgabe: (v.logout.stdout + v.logout.stderr).trim(), dateienVorher: v.dateienVorher, dateienNachher: v.dateienNachher, claudeJsonNachher: v.claudeJsonNachher, statusNachher: call(v.statusNachher) }));
    case 'login-leer':
      return d.varianten.map((v) => ({ variante: v.name, adresse: v.adresse, exitCodeNachCtrlC: v.exitCodeNachCtrlC, netz: v.netz, dateienKonfig: v.dateienKonfig }));
    case 'start-leer':
      return d.varianten.map((v) => ({
        variante: v.name,
        durchgelassen: v.durchgelassen,
        bildschirme: v.bildschirme.map((b) => b.text.split('\n').filter((l) => l.trim() && !/^[\s*.░▓█▄]+$/.test(l))),
        exitCode: v.exitCode,
        netz: v.netz,
        dateienKonfig: v.dateienKonfig,
        claudeJson: v.claudeJson,
      }));
    case 'betrieb':
      return {
        hooks: (d.ereignisse ?? []).filter((e) => e.url.startsWith('/hooks/')).map((e) => ({ t: e.t, ereignis: e.body?.hook_event_name, source: e.body?.source, tab: !!e.headers.tab, tokenOk: e.headers.tokenOk })),
        koederHooks: (d.ereignisse ?? []).filter((e) => e.url.startsWith('/home-hooks/')).length,
        statuszeile: (d.ereignisse ?? []).filter((e) => e.url === '/claude/statusline').map((e) => ({ t: e.t, felder: Object.keys(e.body ?? {}), tokenOk: e.headers.tokenOk })),
        mcp: (d.ereignisse ?? []).filter((e) => e.url === '/mcp').map((e) => ({ t: e.t, method: e.method, rpc: e.body?.method, tokenOk: e.headers.tokenOk, tab: !!e.headers.tab })),
        apiAnfragen: d.apiAnfragen,
        netz: d.netz,
        koederUnveraendert: d.koederVorher && d.koederNachher ? d.koederVorher.settings === d.koederNachher.settings && d.koederVorher.claudeJson === d.koederNachher.claudeJson : null,
        vertrauen: d.vertrauenNachEnde,
        dateienKonfig: d.dateienKonfig,
        dateienHome: d.dateienHome,
      };
    case 'fortsetzen':
      return d.versuche.map((v) => ({ versuch: v.name, exitCode: v.exitCode, sessionStart: v.sessionStart, ereignisse: v.ereignisse, bildschirm: v.bildschirm.split('\n').filter((l) => l.trim()).slice(-8) }));
    default:
      return null;
  }
}

// ---------- Ablauf ----------

const run = process.argv[2];
if (!RUNS.includes(run)) {
  console.error(`Lauf fehlt oder unbekannt: ${run}. Möglich: ${RUNS.join(', ')}`);
  process.exit(1);
}
console.log(`Claude Code: ${EXE}`);
const fns = {
  'status-leer': runStatusLeer,
  'status-heute': runStatusHeute,
  'dateien-heute': runDateienHeute,
  'status-attrappe': runStatusAttrappe,
  'login-leer': runLoginLeer,
  'start-leer': runStartLeer,
  logout: runLogout,
  betrieb: runBetrieb,
  fortsetzen: runFortsetzen,
  samples: async () => writeSamples(),
};
try {
  await fns[run]();
  process.exit(0);
} catch (err) {
  console.error(err?.stack || err);
  process.exit(1);
}
