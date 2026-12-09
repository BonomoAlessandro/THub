// Gemeinsames für die Messungen zu Bild, Anfragen und Grösse (Ticket 59, Vorprüfung Fernsteuerung).
//
// node-pty und @xterm/xterm kommen aus dem Wurzelordner (dieselben Versionen wie THub), @xterm/headless und
// @xterm/addon-serialize aus spikes/fernsteuerung/node_modules. Rohdaten landen unter SPIKE_DIR (Standard:
// %TEMP%\thub-spike-fernsteuerung-bild) und werden nie eingecheckt.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..', '..', '..');
const requireRoot = createRequire(path.join(ROOT, 'package.json'));
const requireSpike = createRequire(path.join(HERE, '..', 'package.json'));

export const pty = requireRoot('node-pty');
export const BrowserTerminal = requireRoot('@xterm/xterm').Terminal;
export const HeadlessTerminal = requireSpike('@xterm/headless').Terminal;
export const { SerializeAddon } = requireSpike('@xterm/addon-serialize');

export const RAW = process.env.SPIKE_DIR || path.join(os.tmpdir(), 'thub-spike-fernsteuerung-bild');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function versions() {
  const v = (req, name) => JSON.parse(fs.readFileSync(req.resolve(`${name}/package.json`), 'utf8')).version;
  return {
    thub: JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version,
    electron: v(requireRoot, 'electron'),
    nodePty: v(requireRoot, 'node-pty'),
    xterm: v(requireRoot, '@xterm/xterm'),
    headless: v(requireSpike, '@xterm/headless'),
    serialize: v(requireSpike, '@xterm/addon-serialize'),
    node: process.version,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Umgebung

/** Umgebung ohne geerbte THUB_*, TERMHUB_*, CLAUDE*, ANTHROPIC* (und npm_/ELECTRON_/NODE_OPTIONS), dazu `extra`. */
export function cleanEnv(extra = {}) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v === undefined) continue;
    if (/^(THUB_|TERMHUB_|CLAUDE|ANTHROPIC|npm_|ELECTRON_)/i.test(k) || k === 'AI_AGENT' || k === 'NODE_OPTIONS') continue;
    env[k] = v;
  }
  return { ...env, ...extra };
}

/** Eigener Temp-Ordner mit home, appdata, localappdata, ws. */
export function workDirs(name) {
  const base = path.join(RAW, 'work', name);
  fs.rmSync(base, { recursive: true, force: true });
  const dirs = {
    base,
    home: path.join(base, 'home'),
    appdata: path.join(base, 'appdata'),
    localappdata: path.join(base, 'localappdata'),
    ws: path.join(base, 'ws'),
    config: path.join(base, 'claude-config'),
  };
  for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true });
  return dirs;
}

function where(name) {
  try {
    return execFileSync('where.exe', [name], { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean)[0] ?? null;
  } catch {
    return null;
  }
}

const SYSTEM_ROOT = process.env.SystemRoot ?? 'C:\\Windows';
export const PROGRAMS = {
  cmd: () => path.join(SYSTEM_ROOT, 'System32', 'cmd.exe'),
  powershell: () => path.join(SYSTEM_ROOT, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
  pwsh: () => (fs.existsSync('C:\\Program Files\\PowerShell\\7\\pwsh.exe') ? 'C:\\Program Files\\PowerShell\\7\\pwsh.exe' : where('pwsh')),
  bash: () => 'C:\\Program Files\\Git\\bin\\bash.exe',
  claude: () => {
    const c = path.join(process.env.USERPROFILE || os.homedir(), '.local', 'bin', 'claude.exe');
    return fs.existsSync(c) ? c : where('claude');
  },
};

// ---------------------------------------------------------------------------------------------------------------
// Terminals

/** Optionen wie in THub (TerminalView) bzw. wie für den Spiegel geplant: 1000 Zeilen Scrollback, ConPTY-Angabe. */
export function makeTerm(kind, { cols, rows, scrollback = 1000, windowsPty = true, options = {} } = {}) {
  const T = kind === 'browser' ? BrowserTerminal : HeadlessTerminal;
  // @xterm/headless 6.0.0 verlangt allowProposedApi schon für `buffer` und `parser` (das Browser-Paket nicht);
  // ohne die Option wirft auch der Serialisierer. Das Browser-Paket läuft wie in THub ohne.
  const term = new T({ cols, rows, scrollback, ...(kind === 'browser' ? {} : { allowProposedApi: true }), ...(windowsPty ? { windowsPty: { backend: 'conpty' } } : {}), ...options });
  const ser = new SerializeAddon();
  term.loadAddon(ser);
  return { term, ser, kind };
}

export const writeAsync = (term, data) => new Promise((r) => term.write(data, r));

/** Grösse an der richtigen Stelle der Ausgabe: erst nach allem, was vorher geschrieben wurde. */
export function resizeInOrder(term, cols, rows) {
  return new Promise((r) => term.write('', () => {
    term.resize(cols, rows);
    r();
  }));
}

// ---------------------------------------------------------------------------------------------------------------
// Parser wie xterm.js (VT500-Tabelle aus EscapeSequenceParser.ts, auf Codepunkten)

const S = { GROUND: 0, ESCAPE: 1, ESCAPE_INTERMEDIATE: 2, CSI_ENTRY: 3, CSI_PARAM: 4, CSI_INTERMEDIATE: 5, CSI_IGNORE: 6, SOS_PM_APC_STRING: 7, OSC_STRING: 8, DCS_ENTRY: 9, DCS_PARAM: 10, DCS_IGNORE: 11, DCS_INTERMEDIATE: 12, DCS_PASSTHROUGH: 13 };
export const PARSER_STATES = Object.fromEntries(Object.entries(S).map(([k, v]) => [v, k]));
const A = { IGNORE: 0, ERROR: 1, PRINT: 2, EXECUTE: 3, OSC_START: 4, OSC_PUT: 5, OSC_END: 6, CSI_DISPATCH: 7, PARAM: 8, COLLECT: 9, ESC_DISPATCH: 10, CLEAR: 11, DCS_HOOK: 12, DCS_PUT: 13, DCS_UNHOOK: 14 };
const NON_ASCII = 0xa0;

const TABLE = (() => {
  const t = new Uint8Array(4096); // (state << 8 | code) -> action << 4 | next
  const def = (A.ERROR << 4) | S.GROUND;
  t.fill(def);
  const add = (code, state, action, next) => { t[(state << 8) | code] = (action << 4) | next; };
  const addMany = (codes, state, action, next) => codes.forEach((c) => add(c, state, action, next));
  const r = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
  const PRINTABLES = r(0x20, 0x7f);
  const EXECUTABLES = [...r(0x00, 0x18), 0x19, ...r(0x1c, 0x20)];
  addMany(PRINTABLES, S.GROUND, A.PRINT, S.GROUND);
  for (let state = S.GROUND; state <= S.DCS_PASSTHROUGH; state++) {
    addMany([0x18, 0x1a, 0x99, 0x9a], state, A.EXECUTE, S.GROUND);
    addMany(r(0x80, 0x90), state, A.EXECUTE, S.GROUND);
    addMany(r(0x90, 0x98), state, A.EXECUTE, S.GROUND);
    add(0x9c, state, A.IGNORE, S.GROUND);
    add(0x1b, state, A.CLEAR, S.ESCAPE);
    add(0x9d, state, A.OSC_START, S.OSC_STRING);
    addMany([0x98, 0x9e, 0x9f], state, A.IGNORE, S.SOS_PM_APC_STRING);
    add(0x9b, state, A.CLEAR, S.CSI_ENTRY);
    add(0x90, state, A.CLEAR, S.DCS_ENTRY);
  }
  addMany(EXECUTABLES, S.GROUND, A.EXECUTE, S.GROUND);
  addMany(EXECUTABLES, S.ESCAPE, A.EXECUTE, S.ESCAPE);
  add(0x7f, S.ESCAPE, A.IGNORE, S.ESCAPE);
  addMany(EXECUTABLES, S.OSC_STRING, A.IGNORE, S.OSC_STRING);
  addMany(EXECUTABLES, S.CSI_ENTRY, A.EXECUTE, S.CSI_ENTRY);
  add(0x7f, S.CSI_ENTRY, A.IGNORE, S.CSI_ENTRY);
  addMany(EXECUTABLES, S.CSI_PARAM, A.EXECUTE, S.CSI_PARAM);
  add(0x7f, S.CSI_PARAM, A.IGNORE, S.CSI_PARAM);
  addMany(EXECUTABLES, S.CSI_IGNORE, A.EXECUTE, S.CSI_IGNORE);
  addMany(EXECUTABLES, S.CSI_INTERMEDIATE, A.EXECUTE, S.CSI_INTERMEDIATE);
  add(0x7f, S.CSI_INTERMEDIATE, A.IGNORE, S.CSI_INTERMEDIATE);
  addMany(EXECUTABLES, S.ESCAPE_INTERMEDIATE, A.EXECUTE, S.ESCAPE_INTERMEDIATE);
  add(0x7f, S.ESCAPE_INTERMEDIATE, A.IGNORE, S.ESCAPE_INTERMEDIATE);
  add(0x5d, S.ESCAPE, A.OSC_START, S.OSC_STRING);
  addMany(PRINTABLES, S.OSC_STRING, A.OSC_PUT, S.OSC_STRING);
  add(0x7f, S.OSC_STRING, A.OSC_PUT, S.OSC_STRING);
  addMany([0x9c, 0x1b, 0x18, 0x1a, 0x07], S.OSC_STRING, A.OSC_END, S.GROUND);
  addMany(r(0x1c, 0x20), S.OSC_STRING, A.IGNORE, S.OSC_STRING);
  addMany([0x58, 0x5e, 0x5f], S.ESCAPE, A.IGNORE, S.SOS_PM_APC_STRING);
  addMany(PRINTABLES, S.SOS_PM_APC_STRING, A.IGNORE, S.SOS_PM_APC_STRING);
  addMany(EXECUTABLES, S.SOS_PM_APC_STRING, A.IGNORE, S.SOS_PM_APC_STRING);
  add(0x9c, S.SOS_PM_APC_STRING, A.IGNORE, S.GROUND);
  add(0x7f, S.SOS_PM_APC_STRING, A.IGNORE, S.SOS_PM_APC_STRING);
  add(0x5b, S.ESCAPE, A.CLEAR, S.CSI_ENTRY);
  addMany(r(0x40, 0x7f), S.CSI_ENTRY, A.CSI_DISPATCH, S.GROUND);
  addMany(r(0x30, 0x3c), S.CSI_ENTRY, A.PARAM, S.CSI_PARAM);
  addMany([0x3c, 0x3d, 0x3e, 0x3f], S.CSI_ENTRY, A.COLLECT, S.CSI_PARAM);
  addMany(r(0x30, 0x3c), S.CSI_PARAM, A.PARAM, S.CSI_PARAM);
  addMany(r(0x40, 0x7f), S.CSI_PARAM, A.CSI_DISPATCH, S.GROUND);
  addMany([0x3c, 0x3d, 0x3e, 0x3f], S.CSI_PARAM, A.IGNORE, S.CSI_IGNORE);
  addMany(r(0x20, 0x40), S.CSI_IGNORE, A.IGNORE, S.CSI_IGNORE);
  add(0x7f, S.CSI_IGNORE, A.IGNORE, S.CSI_IGNORE);
  addMany(r(0x40, 0x7f), S.CSI_IGNORE, A.IGNORE, S.GROUND);
  addMany(r(0x20, 0x30), S.CSI_ENTRY, A.COLLECT, S.CSI_INTERMEDIATE);
  addMany(r(0x20, 0x30), S.CSI_INTERMEDIATE, A.COLLECT, S.CSI_INTERMEDIATE);
  addMany(r(0x30, 0x40), S.CSI_INTERMEDIATE, A.IGNORE, S.CSI_IGNORE);
  addMany(r(0x40, 0x7f), S.CSI_INTERMEDIATE, A.CSI_DISPATCH, S.GROUND);
  addMany(r(0x20, 0x30), S.CSI_PARAM, A.COLLECT, S.CSI_INTERMEDIATE);
  addMany(r(0x20, 0x30), S.ESCAPE, A.COLLECT, S.ESCAPE_INTERMEDIATE);
  addMany(r(0x20, 0x30), S.ESCAPE_INTERMEDIATE, A.COLLECT, S.ESCAPE_INTERMEDIATE);
  addMany(r(0x30, 0x7f), S.ESCAPE_INTERMEDIATE, A.ESC_DISPATCH, S.GROUND);
  addMany(r(0x30, 0x50), S.ESCAPE, A.ESC_DISPATCH, S.GROUND);
  addMany(r(0x51, 0x58), S.ESCAPE, A.ESC_DISPATCH, S.GROUND);
  addMany([0x59, 0x5a, 0x5c], S.ESCAPE, A.ESC_DISPATCH, S.GROUND);
  addMany(r(0x60, 0x7f), S.ESCAPE, A.ESC_DISPATCH, S.GROUND);
  add(0x50, S.ESCAPE, A.CLEAR, S.DCS_ENTRY);
  addMany(EXECUTABLES, S.DCS_ENTRY, A.IGNORE, S.DCS_ENTRY);
  add(0x7f, S.DCS_ENTRY, A.IGNORE, S.DCS_ENTRY);
  addMany(r(0x1c, 0x20), S.DCS_ENTRY, A.IGNORE, S.DCS_ENTRY);
  addMany(r(0x20, 0x30), S.DCS_ENTRY, A.COLLECT, S.DCS_INTERMEDIATE);
  addMany(r(0x30, 0x3c), S.DCS_ENTRY, A.PARAM, S.DCS_PARAM);
  addMany([0x3c, 0x3d, 0x3e, 0x3f], S.DCS_ENTRY, A.COLLECT, S.DCS_PARAM);
  addMany(EXECUTABLES, S.DCS_IGNORE, A.IGNORE, S.DCS_IGNORE);
  addMany(r(0x20, 0x80), S.DCS_IGNORE, A.IGNORE, S.DCS_IGNORE);
  addMany(r(0x1c, 0x20), S.DCS_IGNORE, A.IGNORE, S.DCS_IGNORE);
  addMany(EXECUTABLES, S.DCS_PARAM, A.IGNORE, S.DCS_PARAM);
  add(0x7f, S.DCS_PARAM, A.IGNORE, S.DCS_PARAM);
  addMany(r(0x1c, 0x20), S.DCS_PARAM, A.IGNORE, S.DCS_PARAM);
  addMany(r(0x30, 0x3c), S.DCS_PARAM, A.PARAM, S.DCS_PARAM);
  addMany([0x3c, 0x3d, 0x3e, 0x3f], S.DCS_PARAM, A.IGNORE, S.DCS_IGNORE);
  addMany(r(0x20, 0x30), S.DCS_PARAM, A.COLLECT, S.DCS_INTERMEDIATE);
  addMany(EXECUTABLES, S.DCS_INTERMEDIATE, A.IGNORE, S.DCS_INTERMEDIATE);
  add(0x7f, S.DCS_INTERMEDIATE, A.IGNORE, S.DCS_INTERMEDIATE);
  addMany(r(0x1c, 0x20), S.DCS_INTERMEDIATE, A.IGNORE, S.DCS_INTERMEDIATE);
  addMany(r(0x20, 0x30), S.DCS_INTERMEDIATE, A.COLLECT, S.DCS_INTERMEDIATE);
  addMany(r(0x30, 0x40), S.DCS_INTERMEDIATE, A.IGNORE, S.DCS_IGNORE);
  addMany(r(0x40, 0x7f), S.DCS_INTERMEDIATE, A.DCS_HOOK, S.DCS_PASSTHROUGH);
  addMany(r(0x40, 0x7f), S.DCS_PARAM, A.DCS_HOOK, S.DCS_PASSTHROUGH);
  addMany(r(0x40, 0x7f), S.DCS_ENTRY, A.DCS_HOOK, S.DCS_PASSTHROUGH);
  addMany(EXECUTABLES, S.DCS_PASSTHROUGH, A.DCS_PUT, S.DCS_PASSTHROUGH);
  addMany(PRINTABLES, S.DCS_PASSTHROUGH, A.DCS_PUT, S.DCS_PASSTHROUGH);
  add(0x7f, S.DCS_PASSTHROUGH, A.IGNORE, S.DCS_PASSTHROUGH);
  addMany([0x1b, 0x9c, 0x18, 0x1a], S.DCS_PASSTHROUGH, A.DCS_UNHOOK, S.GROUND);
  add(NON_ASCII, S.GROUND, A.PRINT, S.GROUND);
  add(NON_ASCII, S.OSC_STRING, A.OSC_PUT, S.OSC_STRING);
  add(NON_ASCII, S.CSI_IGNORE, A.IGNORE, S.CSI_IGNORE);
  add(NON_ASCII, S.DCS_IGNORE, A.IGNORE, S.DCS_IGNORE);
  add(NON_ASCII, S.DCS_PASSTHROUGH, A.DCS_PUT, S.DCS_PASSTHROUGH);
  return t;
})();

/** Zustände, in denen xterm.js Steuerzeichen (C0) mitten in der Sequenz sofort ausführt. */
const EXECUTING_STATES = new Set([S.ESCAPE, S.ESCAPE_INTERMEDIATE, S.CSI_ENTRY, S.CSI_PARAM, S.CSI_INTERMEDIATE, S.CSI_IGNORE]);

/**
 * Läuft wie der Parser von xterm.js über `data` (ab Zustand GROUND) und meldet fertige Sequenzen an `onSeq`.
 * Liefert den Endzustand und, falls eine Sequenz angefangen ist, wo sie beginnt.
 */
export function scan(data, onSeq) {
  let state = S.GROUND;
  let seqStart = -1;
  let collect = '';
  let params = '';
  let strData = '';
  let executedInSeq = []; // Positionen von C0, die mitten in der Sequenz schon ausgeführt wurden
  let dcs = null;
  for (let i = 0; i < data.length;) {
    let code = data.codePointAt(i);
    const len = code > 0xffff ? 2 : 1;
    const t = TABLE[(state << 8) | (code < 0xa0 ? code : NON_ASCII)];
    const action = t >> 4;
    const next = t & 15;
    switch (action) {
      case A.CLEAR:
        // ESC, CSI (0x9b) und DCS (0x90) beginnen eine Sequenz; „[“ bzw. „P“ nach ESC setzen sie nur fort.
        if (code === 0x1b || code === 0x9b || code === 0x90) seqStart = i;
        collect = '';
        params = '';
        executedInSeq = [];
        break;
      case A.OSC_START:
        if (code === 0x9d) seqStart = i;
        strData = '';
        executedInSeq = [];
        break;
      case A.EXECUTE:
        if (EXECUTING_STATES.has(state) && next !== S.GROUND) executedInSeq.push(i);
        else if (onSeq && state === S.GROUND) onSeq({ kind: 'c0', code, start: i, end: i + len });
        break;
      case A.PARAM:
        params += data[i];
        break;
      case A.COLLECT:
        collect += data[i];
        break;
      case A.CSI_DISPATCH:
        onSeq?.({ kind: 'csi', prefix: collect.replace(/[ -/]/g, ''), inter: collect.replace(/[<-?]/g, ''), params, final: data[i], start: seqStart, end: i + len });
        break;
      case A.ESC_DISPATCH:
        onSeq?.({ kind: 'esc', inter: collect, final: data[i], start: seqStart, end: i + len });
        break;
      case A.OSC_PUT:
        strData += String.fromCodePoint(code);
        break;
      case A.OSC_END:
        onSeq?.({ kind: 'osc', data: strData, start: seqStart, end: i + len, term: code });
        if (code === 0x1b) {
          seqStart = i;
          collect = '';
          params = '';
          executedInSeq = [];
        }
        break;
      case A.DCS_HOOK:
        dcs = { prefix: collect.replace(/[ -/]/g, ''), inter: collect.replace(/[<-?]/g, ''), params, final: data[i] };
        strData = '';
        break;
      case A.DCS_PUT:
        strData += String.fromCodePoint(code);
        break;
      case A.DCS_UNHOOK:
        onSeq?.({ kind: 'dcs', ...dcs, data: strData, start: seqStart, end: i + len });
        if (code === 0x1b) {
          seqStart = i;
          collect = '';
          params = '';
          executedInSeq = [];
        }
        break;
      case A.IGNORE:
        // SOS/PM/APC als C1 (0x98, 0x9e, 0x9f) beginnen eine Sequenz; ESC X/^/_ setzen sie fort.
        if (code === 0x98 || code === 0x9e || code === 0x9f) seqStart = i;
        break;
      default:
        break;
    }
    let ns = next;
    if ((action === A.OSC_END || action === A.DCS_UNHOOK) && code === 0x1b) ns = S.ESCAPE;
    if (ns === S.GROUND && state !== S.GROUND) seqStart = -1;
    state = ns;
    i += len;
  }
  return { state, seqStart, executedInSeq };
}

/**
 * Der angefangene Rest am Ende einer Ausgabe (String wie von node-pty), den ein Bild roh anhängen muss.
 * - Endet die Ausgabe mitten in einer Sequenz (ESC, CSI, OSC, DCS, SOS/PM/APC), beginnt der Rest an ihrem Anfang.
 *   Steuerzeichen, die xterm.js mitten in ESC/CSI schon ausgeführt hat, fehlen im Rest (ihre Wirkung steckt im Bild).
 * - Ein einzelnes hohes Surrogat am Ende (UTF-16-Zeichen aus zwei Teilen) gehört zum Rest; xterm.js hält es zurück.
 * Liefert { tail, cut }: `cut` ist die Stelle, ab der alles nicht mehr im Bild steckt.
 */
export function incompleteTail(data) {
  let end = data.length;
  let surrogate = '';
  const last = data.charCodeAt(end - 1);
  if (end > 0 && last >= 0xd800 && last <= 0xdbff) {
    surrogate = data[end - 1];
    end -= 1;
  }
  const { state, seqStart, executedInSeq } = scan(end === data.length ? data : data.slice(0, end));
  if (state === S.GROUND || seqStart < 0) return { tail: surrogate, cut: end, state: PARSER_STATES[state] };
  let tail = '';
  let from = seqStart;
  for (const pos of executedInSeq) {
    tail += data.slice(from, pos);
    from = pos + 1;
  }
  tail += data.slice(from, end) + surrogate;
  return { tail, cut: seqStart, state: PARSER_STATES[state] };
}

/** Anzahl Bytes eines angefangenen UTF-8-Zeichens am Ende von `bytes` (0 bis 3). */
export function incompleteUtf8(bytes) {
  const n = bytes.length;
  for (let back = 1; back <= Math.min(4, n); back++) {
    const b = bytes[n - back];
    if ((b & 0xc0) === 0x80) continue; // Folgebyte
    const need = b >= 0xf0 && b <= 0xf4 ? 4 : b >= 0xe0 ? 3 : b >= 0xc2 && b < 0xe0 ? 2 : 1;
    return need > back ? back : 0;
  }
  return 0;
}

// ---------------------------------------------------------------------------------------------------------------
// Anfragen und Einstellungen in der Ausgabe erkennen

const WINOPS_REPORTS = new Set(['11', '13', '14', '15', '16', '18', '19', '20', '21']);

/** Name einer Anfrage an das Terminal, sonst null. */
export function queryName(s) {
  if (s.kind === 'c0' && s.code === 0x05) return 'ENQ';
  if (s.kind === 'esc' && !s.inter && s.final === 'Z') return 'DECID (ESC Z)';
  if (s.kind === 'csi') {
    const p = s.params;
    const key = `${s.prefix}|${s.inter}|${s.final}`;
    if (key === '||c' && (p === '' || p === '0')) return 'DA1';
    if (key === '>||c') return 'DA2';
    if (key === '=||c') return 'DA3';
    if (key === '||n' && p === '5') return 'DSR 5 (Status)';
    if (key === '||n' && p === '6') return 'DSR 6 (CPR, Cursor)';
    if (key === '?||n') return `DSR ?${p}`;
    if (key === '|$|p') return `DECRQM ${p}`;
    if (key === '?|$|p') return `DECRQM ?${p}`;
    if (key === '>||q') return 'XTVERSION';
    if (key === '?||u') return 'Kitty-Tastatur ?u';
    if (key === '||t' && WINOPS_REPORTS.has(p.split(';')[0])) return `XTWINOPS ${p.split(';')[0]}`;
    if (key === '?||m') return `XTQMODKEYS ?${p}m`;
    if (key === '|$|w') return `DECRQPSR ${p}`;
    if (key === '|*|y') return 'DECRQCRA';
    if (key === '|$|u') return 'DECRQTSR';
  }
  if (s.kind === 'dcs') {
    if (s.inter === '$' && s.final === 'q') return `DECRQSS ${JSON.stringify(s.data)}`;
    if (s.inter === '+' && s.final === 'q') return `XTGETTCAP ${s.data}`;
  }
  if (s.kind === 'osc') {
    const [id, ...rest] = s.data.split(';');
    if (!rest.includes('?')) return null;
    if (id === '4') {
      const idx = [];
      for (let i = 0; i + 1 < rest.length; i += 2) if (rest[i + 1] === '?') idx.push(rest[i]);
      return `OSC 4 (Palette ${idx.join(',')})`;
    }
    if (['10', '11', '12', '17', '19'].includes(id)) return `OSC ${id}`;
    if (id === '52') return 'OSC 52 (Zwischenablage lesen)';
    return `OSC ${id} ?`;
  }
  return null;
}

/** Einstellungen, die für das Bild zählen (Modi, Cursor, Bereiche, Links, Titel …), sonst null. */
export function settingNames(s) {
  if (s.kind === 'csi') {
    const key = `${s.prefix}|${s.inter}|${s.final}`;
    if (key === '?||h' || key === '?||l') return s.params.split(';').map((p) => `?${p}${s.final}`);
    if (key === '||h' || key === '||l') return s.params.split(';').map((p) => `${p}${s.final} (ANSI)`);
    if (key === '| |q') return [`DECSCUSR ${s.params || '1'}`];
    if (key === '||r') return [`DECSTBM ${s.params}`];
    if (key === '||s' && s.params === '') return ['CSI s (Cursor sichern)'];
    if (key === '||u' && s.params === '') return ['CSI u (Cursor zurück)'];
    if (key === '>||u') return [`Kitty push >${s.params}u`];
    if (key === '<||u') return [`Kitty pop <${s.params}u`];
    if (key === '=||u') return [`Kitty set =${s.params}u`];
    if (key === '|!|p') return ['DECSTR (Soft-Reset)'];
    if (key === '||g') return [`TBC ${s.params || '0'}`];
    if (key === '>||m') return [`XTMODKEYS >${s.params}m`];
    if (key === '||t' && !WINOPS_REPORTS.has(s.params.split(';')[0])) return [`CSI ${s.params} t`];
    if (key === '|"|q') return [`DECSCA ${s.params}`];
  }
  if (s.kind === 'esc') {
    if (s.inter === '' && s.final === '7') return ['ESC 7 (DECSC)'];
    if (s.inter === '' && s.final === '8') return ['ESC 8 (DECRC)'];
    if (s.inter === '' && s.final === 'c') return ['ESC c (RIS)'];
    if (s.inter === '' && (s.final === '=' || s.final === '>')) return [`ESC ${s.final} (Keypad)`];
    if (s.inter === '' && s.final === 'H') return ['ESC H (HTS)'];
    if (s.inter === '' && s.final === 'M') return ['ESC M (RI)'];
    if (['(', ')', '*', '+'].includes(s.inter)) return [`ESC ${s.inter}${s.final} (Zeichensatz)`];
  }
  if (s.kind === 'c0' && (s.code === 0x0e || s.code === 0x0f)) return [s.code === 0x0e ? 'SO' : 'SI'];
  if (s.kind === 'osc') {
    const id = s.data.split(';')[0];
    if (id === '8') return [s.data.split(';').slice(2).join(';') ? 'OSC 8 (Link auf)' : 'OSC 8 (Link zu)'];
    if (['0', '1', '2'].includes(id)) return [`OSC ${id} (Titel)`];
    if (!s.data.includes('?')) return [`OSC ${id}`];
  }
  if (s.kind === 'dcs' && !(s.final === 'q' && (s.inter === '$' || s.inter === '+'))) return [`DCS ${s.prefix}${s.params}${s.inter}${s.final}`];
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Zustand eines Terminals lesen und vergleichen

const FLAG_NAMES = ['isBold', 'isItalic', 'isDim', 'isUnderline', 'isBlink', 'isInverse', 'isInvisible', 'isStrikethrough', 'isOverline'];

function cellKey(cell, core) {
  let flags = 0;
  FLAG_NAMES.forEach((f, i) => { if (cell[f]()) flags |= 1 << i; });
  let ext = '';
  if (cell.hasExtendedAttrs?.()) {
    const e = cell.extended;
    const uri = e.urlId ? core._oscLinkService?.getLinkData(e.urlId)?.uri ?? `#${e.urlId}` : '';
    ext = `${cell.isUnderline() ? e.underlineStyle : 0}:${e.underlineColor}:${uri}`;
  }
  return `${cell.getChars()}|${cell.getWidth()}|${cell.getFgColorMode()}:${cell.getFgColor()}|${cell.getBgColorMode()}:${cell.getBgColor()}|${flags}|${ext}`;
}

function dumpBuffer(term, b, maxLines) {
  const core = term._core;
  const cell = b.getNullCell();
  const empty = cellKey(b.getNullCell(), core);
  const blank = (k) => k === empty || /^ \|1\|0:0\|0:0\|0\|$/.test(k);
  const lines = [];
  const start = Math.max(0, b.length - maxLines);
  for (let y = start; y < b.length; y++) {
    const line = b.getLine(y);
    const cells = [];
    for (let x = 0; x < term.cols; x++) cells.push(cellKey(line.getCell(x, cell), core));
    while (cells.length && blank(cells[cells.length - 1])) cells.pop();
    lines.push({ wrapped: line.isWrapped, cells });
  }
  return { type: b.type, length: b.length, baseY: b.baseY, cursorX: b.cursorX, cursorY: b.cursorY, lines };
}

/** Alles, was zwischen Spiegel und Gast gleich sein soll. Felder mit `intern` liest nur die interne Schnittstelle. */
export function termState(term, { maxLines = 1000 + term.rows, title } = {}) {
  const core = term._core;
  const ih = core._inputHandler;
  const active = core.buffer; // interner aktiver Puffer
  const ds = core.coreService.decPrivateModes;
  const cs = core._charsetService;
  const tabs = Object.keys(active.tabs).map(Number).filter((x) => active.tabs[x] && x < term.cols).join(',');
  const defaultTabs = Array.from({ length: Math.ceil(term.cols / 8) }, (_, i) => i * 8).filter((x) => x < term.cols).join(',');
  return {
    size: `${term.cols}x${term.rows}`,
    activeBuffer: term.buffer.active.type,
    normal: dumpBuffer(term, term.buffer.normal, maxLines),
    alternate: term.buffer.active.type === 'alternate' ? dumpBuffer(term, term.buffer.alternate, maxLines) : null,
    modes: { ...term.modes },
    cursorBlinkOption: term.options.cursorBlink,
    intern: {
      cursorHidden: core.coreService.isCursorHidden,
      cursorStyle: ds.cursorStyle ?? null,
      cursorBlink: ds.cursorBlink ?? null,
      mouseEncoding: core.coreMouseService.activeEncoding,
      mouseProtocol: core.coreMouseService.activeProtocol,
      scrollRegion: `${active.scrollTop}-${active.scrollBottom}`,
      savedCursor: `${active.savedX},${active.savedY - active.ybase}`,
      savedAttr: `${active.savedCurAttrData.fg},${active.savedCurAttrData.bg}`,
      curAttr: `${ih._curAttrData.fg},${ih._curAttrData.bg}`,
      // Zeichensätze ohne Zuordnung (ESC ( B) gelten wie keiner.
      charset: `g${cs.glevel}:${[0, 1, 2, 3].map((i) => (cs._charsets[i] ? Object.keys(cs._charsets[i]).length : 0)).join(',')}`,
      tabs: tabs === defaultTabs ? 'standard' : tabs,
      title: title ?? ih._windowTitle ?? '',
      openLink: ih._curAttrData.extended?.urlId ? core._oscLinkService.getLinkData(ih._curAttrData.extended.urlId)?.uri ?? '?' : '',
      pendingWrap: term.buffer.active.cursorX >= term.cols,
      parserState: PARSER_STATES[ih._parser.currentState],
    },
  };
}

/** Unterschiede zweier Zustände, zusammengefasst nach Art (mit den ersten Beispielen). */
export function diffStates(a, b, { examples = 3 } = {}) {
  const out = {};
  const note = (kind, detail) => {
    out[kind] ??= { count: 0, examples: [] };
    out[kind].count++;
    if (out[kind].examples.length < examples) out[kind].examples.push(detail);
  };
  if (a.size !== b.size) note('Grösse', `${a.size} / ${b.size}`);
  if (a.activeBuffer !== b.activeBuffer) note('aktiver Puffer', `${a.activeBuffer} / ${b.activeBuffer}`);
  for (const name of ['normal', 'alternate']) {
    const x = a[name];
    const y = b[name];
    if (!x && !y) continue;
    if (!x || !y) {
      note(`${name}: fehlt`, `${!!x} / ${!!y}`);
      continue;
    }
    if (x.length !== y.length) note(`${name}: Zeilenzahl`, `${x.length} / ${y.length}`);
    for (const f of ['cursorX', 'cursorY', 'baseY']) if (x[f] !== y[f]) note(`${name}: ${f}`, `${x[f]} / ${y[f]}`);
    // Von unten her vergleichen: Beide enden am sichtbaren Bereich.
    const n = Math.min(x.lines.length, y.lines.length);
    for (let i = 1; i <= n; i++) {
      const lx = x.lines[x.lines.length - i];
      const ly = y.lines[y.lines.length - i];
      const row = `Zeile -${i}`;
      if (lx.wrapped !== ly.wrapped) note(`${name}: umbrochen-Markierung`, `${row}: ${lx.wrapped} / ${ly.wrapped}`);
      const m = Math.max(lx.cells.length, ly.cells.length);
      for (let c = 0; c < m; c++) {
        const cx = lx.cells[c] ?? '';
        const cy = ly.cells[c] ?? '';
        if (cx === cy) continue;
        const [chx, wx, fgx, bgx, flx, extx] = cx.split('|');
        const [chy, wy, fgy, bgy, fly, exty] = cy.split('|');
        const blankx = !cx || (chx.trim() === '' && bgx === '0:0' && !extx);
        const blanky = !cy || (chy.trim() === '' && bgy === '0:0' && !exty);
        if (blankx && blanky) continue;
        if (chx !== chy || wx !== wy) note(`${name}: Zeichen`, `${row} Spalte ${c}: ${JSON.stringify(chx)} / ${JSON.stringify(chy)}`);
        else if (fgx !== fgy || bgx !== bgy) note(`${name}: Farbe`, `${row} Spalte ${c}: ${fgx},${bgx} / ${fgy},${bgy}`);
        else if (flx !== fly) note(`${name}: Attribute`, `${row} Spalte ${c}: ${flx} / ${fly}`);
        else if (extx !== exty) {
          const [ulx, ucx, urlx] = (extx || '0:0:').split(':');
          const [uly, ucy, urly] = (exty || '0:0:').split(':');
          if ((urlx || '') !== (urly || '')) note(`${name}: Link (OSC 8)`, `${row} Spalte ${c}: ${urlx || '–'} / ${urly || '–'}`);
          else note(`${name}: Unterstreichung (Art/Farbe)`, `${row} Spalte ${c}: ${ulx}:${ucx} / ${uly}:${ucy}`);
        }
      }
    }
  }
  for (const [k, v] of Object.entries(a.modes)) if (b.modes[k] !== v) note(`Modus ${k}`, `${v} / ${b.modes[k]}`);
  if (a.cursorBlinkOption !== b.cursorBlinkOption) note('Option cursorBlink (?12)', `${a.cursorBlinkOption} / ${b.cursorBlinkOption}`);
  for (const [k, v] of Object.entries(a.intern)) {
    if (k === 'parserState') continue;
    if (b.intern[k] !== v) note(`intern ${k}`, `${JSON.stringify(v)} / ${JSON.stringify(b.intern[k])}`);
  }
  return out;
}

export function summarizeDiff(d) {
  return Object.entries(d).map(([k, v]) => `${k}: ${v.count}${v.examples.length ? ` (${v.examples.join('; ')})` : ''}`);
}

// ---------------------------------------------------------------------------------------------------------------
// Bild

/**
 * Verfolgt über die öffentliche Parser-Schnittstelle, was der Serialisierer auslässt (nur beobachten: Handler geben
 * false zurück, xterm.js verarbeitet die Sequenz danach selbst).
 */
export function trackExtras(term) {
  const x = { cursorHidden: false, mouseEncoding: null, cursorStyle: null, blink: null, link: null, title: null, sync: false, charsets: {}, gl: 0 };
  const p = term.parser;
  const decset = (set) => (params) => {
    for (let i = 0; i < params.length; i++) {
      const m = params[i];
      if (m === 25) x.cursorHidden = !set;
      else if (m === 12) x.blink = set;
      else if (m === 1006 || m === 1016) x.mouseEncoding = set ? m : null;
      else if (m === 2026) x.sync = set;
    }
    return false;
  };
  p.registerCsiHandler({ prefix: '?', final: 'h' }, decset(true));
  p.registerCsiHandler({ prefix: '?', final: 'l' }, decset(false));
  p.registerCsiHandler({ intermediates: ' ', final: 'q' }, (params) => {
    x.cursorStyle = params.length ? params[0] : 1;
    return false;
  });
  p.registerOscHandler(8, (data) => {
    const i = data.indexOf(';');
    const uri = i < 0 ? '' : data.slice(i + 1);
    x.link = uri ? data : null;
    return false;
  });
  const title = (data) => {
    x.title = data;
    return false;
  };
  p.registerOscHandler(0, title);
  p.registerOscHandler(2, title);
  for (const g of ['(', ')', '*', '+']) {
    for (const f of ['0', 'A', 'B', '4', 'C', '5', 'R', 'Q', 'K', 'Y', 'E', '6', 'Z', 'H', '7', '=', '`']) {
      p.registerEscHandler({ intermediates: g, final: f }, () => {
        x.charsets[g] = f;
        return false;
      });
    }
  }
  const reset = () => {
    x.cursorHidden = false;
    x.cursorStyle = null;
    x.charsets = {};
    return false;
  };
  p.registerCsiHandler({ intermediates: '!', final: 'p' }, reset);
  p.registerEscHandler({ final: 'c' }, () => {
    reset();
    x.mouseEncoding = null;
    x.link = null;
    x.title = null;
    x.blink = null;
    return false;
  });
  return x;
}

/**
 * Bild eines Terminals. Stufen:
 * - 'serializer': nur `serialize({ scrollback: 1000 })` (Puffer, Vollbild-Puffer, Modi)
 * - 'oeffentlich': dazu, was `trackExtras` über die öffentliche Parser-Schnittstelle verfolgt hat
 * - 'intern': dazu Scrollbereich, gespeicherter Cursor, Zeichensatz, Tabstopps und angefangener Umbruch aus internen Feldern
 * `tail` ist der angefangene Rest der Ausgabe (incompleteTail), roh angehängt.
 */
export function makeImage(term, ser, { level = 'intern', extras, tail = '' } = {}) {
  const core = term._core;
  const withModes = ser.serialize({ scrollback: 1000 });
  if (level === 'serializer') return withModes + tail;
  const full = ser.serialize({ scrollback: 1000, excludeModes: true });
  const modes = withModes.slice(full.length);
  let pre = '';
  let post = '';
  const b = term.buffer.active;
  const buf = core.buffer;
  const ih = core._inputHandler;
  const cup = (y, x) => `\x1b[${y + 1};${x + 1}H`;
  const sgr = (attr) => {
    // Die SGR-Folge eines Attributs: über eine Hilfszelle und dieselbe Logik wie der Serialisierer.
    const cell = b.getNullCell();
    cell.fg = attr.fg;
    cell.bg = attr.bg;
    // Unterstreichungsart und -farbe stehen in den erweiterten Angaben (intern), nicht in fg/bg.
    if (attr.extended) cell.extended = attr.extended;
    return sgrOf(cell);
  };
  // Vollbild-Puffer aktiv: Der Serialisierer setzt vor „?1049h“ die aktuelle Farbe (die des Vollbild-Puffers); „?1049h“
  // merkt sie sich als gespeicherten Cursor des normalen Puffers, und nach „?1049l“ schreibt das Programm in falscher
  // Farbe weiter. Davor die gespeicherte Farbe (intern) bzw. die Grundfarbe (öffentlich) setzen.
  let content = full;
  if (b.type === 'alternate') {
    const normalPart = ser.serialize({ scrollback: 1000, excludeModes: true, excludeAltBuffer: true });
    const nb = core._bufferService.buffers.normal;
    const savedY = nb.savedY - nb.ybase;
    const fix = level === 'intern' && savedY >= 0 ? `${cup(savedY, nb.savedX)}\x1b[0m${sgr(nb.savedCurAttrData)}` : '\x1b[0m';
    // Der Teil des Vollbild-Puffers rechnet ab Grundfarbe; nach „?1049h“ gilt aber noch die gesetzte Farbe.
    const enter = '\x1b[?1049h\x1b[H';
    const altPart = full.slice(normalPart.length);
    content = normalPart + fix + (altPart.startsWith(enter) ? `${enter}\x1b[0m${altPart.slice(enter.length)}` : altPart);
  }
  if (level === 'intern') {
    const top = buf.scrollTop;
    const bottom = buf.scrollBottom;
    const regionSet = top !== 0 || bottom !== term.rows - 1;
    if (regionSet) pre += `\x1b[${top + 1};${bottom + 1}r`;
    const savedY = buf.savedY - buf.ybase;
    const savedSet = buf.savedX !== 0 || savedY !== 0 || buf.savedCurAttrData.fg !== 0 || buf.savedCurAttrData.bg !== 0;
    if (savedSet && savedY >= 0) pre += `${cup(savedY, buf.savedX)}\x1b[0m${sgr(buf.savedCurAttrData)}\x1b7`;
    // Tabstopps, falls nicht die üblichen alle 8 Spalten.
    const tabs = Object.keys(buf.tabs).map(Number).filter((t) => buf.tabs[t] && t < term.cols);
    const standard = tabs.length === Math.ceil(term.cols / 8) && tabs.every((t) => t % 8 === 0);
    if (!standard) pre += `\x1b[3g${tabs.map((t) => `${cup(0, t)}\x1bH`).join('')}`;
    if (regionSet || savedSet || !standard) {
      // Zurück an den Cursor, mit der aktuellen Farbe.
      pre += `${cup(b.cursorY, Math.min(b.cursorX, term.cols - 1))}\x1b[0m${sgr(ih._curAttrData)}`;
    }
    // Angefangener Umbruch: Der Cursor steht hinter der letzten Spalte. Das letzte Zeichen noch einmal schreiben.
    if (b.cursorX >= term.cols) {
      const line = b.getLine(b.baseY + b.cursorY);
      let x = term.cols - 1;
      let cell = line.getCell(x);
      if (cell.getWidth() === 0 && x > 0) cell = line.getCell(--x);
      pre += `${cup(b.cursorY, x)}\x1b[0m${sgrOf(cell)}${cell.getChars() || ' '}\x1b[0m${sgr(ih._curAttrData)}`;
    }
    const cs = core._charsetService;
    const names = { '(': 0, ')': 1, '*': 2, '+': 3 };
    for (const [g, i] of Object.entries(names)) {
      const set = cs._charsets[i];
      if (set) {
        const final = charsetFinal(term, set);
        if (final) post += `\x1b${g}${final}`;
      }
    }
    if (cs.glevel === 1) post += '\x0e';
    else if (cs.glevel === 2) post += '\x1bn';
    else if (cs.glevel === 3) post += '\x1bo';
    if (core.coreService.decPrivateModes.origin) post += `\x1b[?6h${cup(b.cursorY - top, Math.min(b.cursorX, term.cols - 1))}`;
  }
  const x = extras ?? {};
  if (x.cursorHidden) post += '\x1b[?25l';
  if (x.mouseEncoding) post += `\x1b[?${x.mouseEncoding}h`;
  if (x.cursorStyle !== null && x.cursorStyle !== undefined) post += `\x1b[${x.cursorStyle} q`;
  if (x.blink === false) post += '\x1b[?12l';
  if (x.blink === true) post += '\x1b[?12h';
  if (x.title !== null && x.title !== undefined) post += `\x1b]2;${x.title}\x07`;
  if (x.link) {
    // Der Serialisierer hält Zellen mit Link für unterstrichen (xterm.js meldet isUnderline() für Links) und setzt am
    // Ende SGR 4; ohne Korrektur bliebe alles danach unterstrichen. Intern lässt sich echtes Unterstreichen erkennen.
    const realUnderline = level === 'intern' && (ih._curAttrData.fg & 0x10000000) !== 0;
    if (!realUnderline) post += '\x1b[24m';
    post += `\x1b]8;${x.link}\x1b\\`;
  }
  if (x.sync) post += '\x1b[?2026h';
  if (level === 'oeffentlich') {
    for (const [g, f] of Object.entries(x.charsets ?? {})) post += `\x1b${g}${f}`;
  }
  return content + pre + modes + post + tail;
}

const CHARSETS = new Map();
function charsetFinal(term, set) {
  // Die Tabellen hängen am Modul (headless und Browser-Paket je eigene); über ein Hilfsterminal derselben Art die
  // Zuordnung Tabelle -> Endzeichen lernen.
  const Ctor = term.constructor;
  if (!CHARSETS.has(Ctor)) {
    const map = new Map();
    const t = new Ctor({ cols: 10, rows: 2, allowProposedApi: true });
    for (const f of ['0', 'A', 'B', '4', 'C', '5', 'R', 'Q', 'K', 'Y', 'E', '6', 'Z', 'H', '7', '=', '`']) {
      t._core._inputHandler.selectCharset('(' + f);
      const s = t._core._charsetService._charsets[0];
      if (s && !map.has(s)) map.set(s, f);
    }
    t.dispose();
    CHARSETS.set(Ctor, map);
  }
  return CHARSETS.get(Ctor).get(set) ?? null;
}

/** SGR-Folge für die Attribute einer Zelle (wie der Serialisierer, ab Grundzustand). */
export function sgrOf(cell) {
  const seq = [];
  if (cell.isFgRGB()) { const c = cell.getFgColor(); seq.push(38, 2, (c >>> 16) & 255, (c >>> 8) & 255, c & 255); }
  else if (cell.isFgPalette()) { const c = cell.getFgColor(); seq.push(...(c >= 16 ? [38, 5, c] : [c & 8 ? 90 + (c & 7) : 30 + (c & 7)])); }
  if (cell.isBgRGB()) { const c = cell.getBgColor(); seq.push(48, 2, (c >>> 16) & 255, (c >>> 8) & 255, c & 255); }
  else if (cell.isBgPalette()) { const c = cell.getBgColor(); seq.push(...(c >= 16 ? [48, 5, c] : [c & 8 ? 100 + (c & 7) : 40 + (c & 7)])); }
  if (cell.isInverse()) seq.push(7);
  if (cell.isBold()) seq.push(1);
  if (cell.isUnderline()) {
    // Art (4:1 einfach bis 4:5 gestrichelt) und Farbe (58) aus den erweiterten Angaben, soweit vorhanden (intern).
    const ext = cell.extended;
    const style = ext?.underlineStyle ?? 1;
    seq.push(style > 1 ? `4:${style}` : 4);
    const uc = ext?.underlineColor ?? 0;
    // underlineColor: Modus in den Bits 24 bis 25 (1 = 16 Farben, 2 = 256, 3 = RGB), Farbe darunter, wie in xterm.js.
    const mode = (uc >>> 24) & 3;
    if (mode === 3) seq.push(`58:2::${(uc >>> 16) & 255}:${(uc >>> 8) & 255}:${uc & 255}`);
    else if (mode === 1 || mode === 2) seq.push(`58:5:${uc & 255}`);
  }
  if (cell.isOverline()) seq.push(53);
  if (cell.isBlink()) seq.push(5);
  if (cell.isInvisible()) seq.push(8);
  if (cell.isItalic()) seq.push(3);
  if (cell.isDim()) seq.push(2);
  if (cell.isStrikethrough()) seq.push(9);
  return seq.length ? `\x1b[${seq.join(';')}m` : '';
}

// ---------------------------------------------------------------------------------------------------------------
// Farben des Designs (src/renderer/styles/tokens.css), wie sie die Oberfläche über das Theme nennt

export const THEMES = {
  dark: { background: '#141417', foreground: '#d4d4dc', cursor: '#f4f4f5', ansi: ['#3a3a43', '#f87171', '#4ade80', '#facc15', '#60a5fa', '#c084fc', '#22d3ee', '#d4d4dc', '#6e6e7a', '#f87171', '#4ade80', '#facc15', '#60a5fa', '#c084fc', '#22d3ee', '#f4f4f5'] },
  light: { background: '#ffffff', foreground: '#24242b', cursor: '#18181b', ansi: ['#24242b', '#c62828', '#1a7f37', '#9a6700', '#0550ae', '#8250df', '#0e7490', '#24242b', '#8a8a95', '#c62828', '#1a7f37', '#9a6700', '#0550ae', '#8250df', '#0e7490', '#111114'] },
};

/** Farbe als `rgb:rrrr/gggg/bbbb` wie xterm.js (toRgbString, 16 Bit je Kanal). */
export function rgbString(hex) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v) => v.toString(16).padStart(2, '0').repeat(2);
  return `rgb:${ch((n >> 16) & 255)}/${ch((n >> 8) & 255)}/${ch(n & 255)}`;
}

/** Palette 16 bis 255 wie xterm.js (6x6x6-Würfel und Grautöne). */
export function paletteColor(theme, i) {
  if (i < 16) return theme.ansi[i];
  if (i < 232) {
    const v = [0x00, 0x5f, 0x87, 0xaf, 0xd7, 0xff];
    const k = i - 16;
    const h = (x) => x.toString(16).padStart(2, '0');
    return `#${h(v[Math.floor(k / 36) % 6])}${h(v[Math.floor(k / 6) % 6])}${h(v[k % 6])}`;
  }
  const g = 8 + (i - 232) * 10;
  const h = g.toString(16).padStart(2, '0');
  return `#${h}${h}${h}`;
}

/**
 * Teilt den Inhalt einer Farbsequenz in Anfragen und gesetzte Farben. OSC 4 hat Paare „Nummer;Farbe“; OSC 10, 11 und 12
 * haben Werte für die Farbe der Nummer und die folgenden (OSC 10;a;b setzt 10 und 11).
 */
export function splitColorSequence(id, data) {
  const parts = data.split(';');
  const queries = [];
  const sets = [];
  if (id === 4) {
    for (let i = 0; i + 1 < parts.length; i += 2) (parts[i + 1] === '?' ? queries : sets).push({ id: 4, index: Number(parts[i]), value: parts[i + 1] });
  } else {
    parts.forEach((value, i) => (value === '?' ? queries : sets).push({ id: id + i, value }));
  }
  return { queries, sets };
}

/** Die gesetzten Farben einer gemischten Sequenz als eigene Sequenzen, ohne die Anfragen. */
function setsOnly(sets) {
  return sets.map((s) => (s.id === 4 ? `\x1b]4;${s.index};${s.value}\x1b\\` : `\x1b]${s.id};${s.value}\x1b\\`)).join('');
}

/**
 * Behandelt Anfragen in OSC 4/10/11/12: `onQuery` für jede Anfrage. Ohne Anfrage übernimmt xterm.js die Sequenz wie
 * gewohnt. Mit Anfrage schluckt der Handler sie und schreibt die gesetzten Farben derselben Sequenz noch einmal ohne die
 * Anfragen; sie gelten damit kurz nach dem, was im selben Stück folgt, statt gar nicht.
 */
function handleColorQueries(term, onQuery) {
  const d = [];
  for (const id of [4, 10, 11, 12]) {
    d.push(
      term.parser.registerOscHandler(id, (data) => {
        const { queries, sets } = splitColorSequence(id, data);
        if (queries.length === 0) return false;
        queries.forEach(onQuery);
        if (sets.length > 0) term.write(setsOnly(sets));
        return true;
      }),
    );
  }
  return d;
}

/** Der Spiegel beantwortet Farbanfragen (OSC 4/10/11/12 mit `?`) selbst; das Format wie das Browser-Paket. */
export function answerColors(term, theme, send) {
  const report = (id, hex) => send(`\x1b]${id};${rgbString(hex)}\x1b\\`);
  const special = { 10: theme.foreground, 11: theme.background, 12: theme.cursor };
  const d = handleColorQueries(term, (q) => {
    if (q.id === 4) {
      if (q.index >= 0 && q.index < 256) report(`4;${q.index}`, paletteColor(theme, q.index));
    } else if (special[q.id]) report(q.id, special[q.id]);
  });
  return { dispose: () => d.forEach((x) => x.dispose()) };
}

/**
 * Gast bzw. Ansicht ohne eigene Antworten: alle Anfragen über die öffentliche Parser-Schnittstelle schlucken.
 * Echte Eingaben (Tastatur, Einfügen, Maus, Fokus) laufen nicht über den Parser und bleiben.
 */
export function suppressAnswers(term) {
  const p = term.parser;
  const swallow = () => true;
  const d = [];
  d.push(p.registerCsiHandler({ final: 'c' }, swallow)); // DA1
  d.push(p.registerCsiHandler({ prefix: '>', final: 'c' }, swallow)); // DA2
  d.push(p.registerCsiHandler({ prefix: '=', final: 'c' }, swallow)); // DA3
  d.push(p.registerCsiHandler({ final: 'n' }, swallow)); // DSR, CPR
  d.push(p.registerCsiHandler({ prefix: '?', final: 'n' }, swallow)); // DECXCPR u.a.
  d.push(p.registerCsiHandler({ intermediates: '$', final: 'p' }, swallow)); // DECRQM ANSI
  d.push(p.registerCsiHandler({ prefix: '?', intermediates: '$', final: 'p' }, swallow)); // DECRQM DEC
  d.push(p.registerCsiHandler({ final: 't' }, (params) => WINOPS_REPORTS.has(String(params[0])))); // nur Berichte
  d.push(p.registerDcsHandler({ intermediates: '$', final: 'q' }, swallow)); // DECRQSS
  d.push(...handleColorQueries(term, () => {}));
  return { dispose: () => d.forEach((x) => x.dispose()) };
}

// ---------------------------------------------------------------------------------------------------------------
// Aufnahme: ein Programm in node-pty (mitgelieferte ConPTY wie THub), ein Spiegel ohne Anzeige bekommt die Ausgabe

export class Session {
  constructor(name, { cols = 200, rows = 50, answer = 'spiegel', theme = 'dark' } = {}) {
    this.name = name;
    this.dir = path.join(RAW, 'aufnahmen', name);
    fs.rmSync(this.dir, { recursive: true, force: true });
    fs.mkdirSync(this.dir, { recursive: true });
    this.file = path.join(this.dir, 'events.jsonl');
    this.events = [];
    this.cols = cols;
    this.rows = rows;
    this.answer = answer;
    this.t0 = Date.now();
    const { term, ser } = makeTerm('headless', { cols, rows });
    this.mirror = term;
    this.ser = ser;
    this.lastOutputAt = 0;
    this.exited = null;
    this.output = '';
    if (answer === 'spiegel+farben') answerColors(term, THEMES[theme], (d) => this.sendAnswer(d, 'farbe'));
    term.onData((d) => this.sendAnswer(d, 'spiegel'));
    term.onBinary((d) => this.sendAnswer(d, 'spiegel-binär'));
  }

  now() {
    return Date.now() - this.t0;
  }

  record(e) {
    const entry = { t: this.now(), ...e };
    this.events.push(entry);
    fs.appendFileSync(this.file, JSON.stringify(entry) + '\n');
    return entry;
  }

  sendAnswer(d, who) {
    if (this.answer === 'keine') {
      this.record({ k: 'unbeantwortet', d, who });
      return;
    }
    this.record({ k: 'a', d, who });
    try {
      this.proc?.write(d);
    } catch {}
  }

  spawn(file, args, { cwd, env, useConptyDll = true }) {
    this.record({ k: 'start', file: path.basename(file), args, cols: this.cols, rows: this.rows, useConptyDll, answer: this.answer });
    this.proc = pty.spawn(file, args, { name: 'xterm-256color', cols: this.cols, rows: this.rows, cwd, env, useConpty: true, useConptyDll });
    this.proc.onData((d) => {
      this.lastOutputAt = Date.now();
      this.output += d;
      this.record({ k: 'o', d });
      this.mirror.write(d);
    });
    this.proc.onExit(({ exitCode }) => {
      this.exited = { exitCode, t: this.now() };
      this.record({ k: 'exit', exitCode });
    });
    return this.proc.pid;
  }

  input(d, label) {
    this.record({ k: 'i', d, label });
    this.proc.write(d);
  }

  async type(text, { perChar = 15, enter = true } = {}) {
    for (const ch of text) {
      this.input(ch);
      await sleep(perChar);
    }
    if (enter) {
      await sleep(150);
      this.input('\r', 'Enter');
    }
  }

  /** Grösse für pty und Spiegel an derselben Stelle der Ausgabe (nach allem bisher Empfangenen). */
  resize(cols, rows) {
    this.record({ k: 'r', cols, rows });
    this.proc.resize(cols, rows);
    this.mirror.write('', () => this.mirror.resize(cols, rows));
    this.cols = cols;
    this.rows = rows;
  }

  screen() {
    const b = this.mirror.buffer.active;
    const lines = [];
    for (let i = b.viewportY; i < b.viewportY + this.mirror.rows; i++) lines.push(b.getLine(i)?.translateToString(true) ?? '');
    return lines.join('\n');
  }

  async waitScreen(re, timeoutMs) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      await writeAsync(this.mirror, '');
      if (re.test(this.screen())) return this.now();
      if (this.exited) return null;
      await sleep(100);
    }
    return null;
  }

  async settle(quietMs = 800, maxMs = 15000) {
    const end = Date.now() + maxMs;
    await sleep(100);
    while (Date.now() < end && !(this.lastOutputAt && Date.now() - this.lastOutputAt >= quietMs)) await sleep(50);
    await writeAsync(this.mirror, '');
  }

  killTree() {
    if (this.exited || !this.proc) return;
    try {
      execFileSync('taskkill.exe', ['/PID', String(this.proc.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch {}
    try {
      this.proc.kill();
    } catch {}
  }

  async close(exitText) {
    if (!this.exited && exitText) {
      this.input(exitText, 'exit');
      const end = Date.now() + 8000;
      while (!this.exited && Date.now() < end) await sleep(100);
    }
    this.killTree();
    const end = Date.now() + 5000;
    while (!this.exited && Date.now() < end) await sleep(100);
    fs.writeFileSync(path.join(this.dir, 'screen.txt'), this.screen());
  }
}

export function readEvents(name) {
  const file = path.join(RAW, 'aufnahmen', name, 'events.jsonl');
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

// ---------------------------------------------------------------------------------------------------------------
// Nachgemachter API-Server (nach spikes/claude-hooks/api-fehler.mjs) mit einer langen, langsam gestreamten Antwort

export const API_KEY = 'sk-ant-api03-' + 'P'.repeat(86) + '-SPIKEAA';

/** Lange Antwort in mehreren Textblöcken: Claude zeigt einen Block erst, wenn er fertig ist. */
export const LONG_ANSWER_BLOCKS = [
  '# Überschrift der Antwort\n\nDas ist eine **lange Antwort** des nachgemachten Servers, mit *kursivem* Text, `Code im Satz` und Umlauten: äöü ÄÖÜ ß. ' +
    'Dazu Zeichen aus mehreren Teilen: 🎉 ✅ 🚀 👍🏽 und breite Zeichen: 日本語のテキスト. Kombiniert: e\u0301 a\u0308.\n',
  '## Liste\n\n' + Array.from({ length: 12 }, (_, i) => `${i + 1}. Punkt Nummer ${i + 1} mit etwas mehr Text, damit die Zeile bei schmalen Fenstern umbricht und man den Umbruch sieht.\n`).join(''),
  '## Code\n\n```ts\n' + Array.from({ length: 14 }, (_, i) => `function beispiel${i}(wert: number): string {\n  return \`Wert \${wert * ${i}} ist ${i % 2 ? 'ungerade' : 'gerade'}\`; // Kommentar ${i}\n}\n`).join('') + '```\n',
  '## Tabelle\n\n| Spalte A | Spalte B | Spalte C |\n|---|---|---|\n' + Array.from({ length: 8 }, (_, i) => `| Zeile ${i} | Wert ${i * 7} | Text mit Umlaut ä${i} |\n`).join(''),
  'Ein Link: https://example.com/pfad/zur/seite?abfrage=1 und eine Datei `src/main/ptyManager.ts`.\n',
  ...Array.from({ length: 10 }, (_, i) => `Absatz ${i + 1}: ${'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(3)}\n`),
  'ENDE-DER-ANTWORT\n',
];
export const LONG_ANSWER = LONG_ANSWER_BLOCKS.join('\n');

function sse(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function messagesText(body) {
  const parts = [];
  for (const m of body?.messages ?? []) {
    if (typeof m.content === 'string') parts.push(m.content);
    else for (const c of m.content ?? []) if (typeof c.text === 'string') parts.push(c.text);
  }
  return parts.join('\n');
}

export function startApiServer({ delayMs = 25, log = () => {} } = {}) {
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
      if (req.method !== 'POST' || !url.startsWith('/v1/messages')) {
        res.writeHead(404, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ type: 'error', error: { type: 'not_found_error', message: 'Not found' } }));
        log({ api: url, outcome: 404 });
        return;
      }
      if (url.includes('count_tokens')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ input_tokens: 120 }));
        return;
      }
      const text = messagesText(body);
      const main = text.includes('MARKER-MAIN') && Array.isArray(body?.tools) && body.tools.length > 0;
      const blocks = main ? LONG_ANSWER_BLOCKS : ['OK'];
      const msg = {
        id: 'msg_spike' + crypto.randomBytes(8).toString('hex'),
        type: 'message',
        role: 'assistant',
        model: body?.model || 'claude-haiku-spike',
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 120, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
      };
      log({ api: url, main, stream: !!body?.stream });
      if (!body?.stream) {
        msg.content = blocks.map((text) => ({ type: 'text', text }));
        msg.stop_reason = 'end_turn';
        res.writeHead(200, { 'content-type': 'application/json', 'request-id': 'req_spike' });
        res.end(JSON.stringify(msg));
        return;
      }
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'request-id': 'req_spike' });
      sse(res, 'message_start', { type: 'message_start', message: msg });
      for (let index = 0; index < blocks.length; index++) {
        sse(res, 'content_block_start', { type: 'content_block_start', index, content_block: { type: 'text', text: '' } });
        const pieces = blocks[index].match(/[^ \n]*[ \n]*/g).filter(Boolean);
        for (const w of pieces) {
          if (res.destroyed) return;
          if (main) await sleep(delayMs);
          sse(res, 'content_block_delta', { type: 'content_block_delta', index, delta: { type: 'text_delta', text: w } });
        }
        sse(res, 'content_block_stop', { type: 'content_block_stop', index });
      }
      sse(res, 'message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 400 } });
      sse(res, 'message_stop', { type: 'message_stop' });
      res.end();
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ base: `http://127.0.0.1:${port}`, close: () => new Promise((r) => server.close(() => r())) });
    });
  });
}

/** Eigene Konfiguration für Claude: Onboarding fertig, Platzhalter-Schlüssel freigegeben, Arbeitsordner vertraut. */
export function prepareClaudeConfig(dirs, version) {
  const project = { hasTrustDialogAccepted: true, hasCompletedProjectOnboarding: true, allowedTools: [] };
  const projects = {};
  for (const dir of new Set([dirs.ws, fs.realpathSync.native(dirs.ws)])) {
    projects[dir] = project;
    projects[dir.replace(/\\/g, '/')] = project;
  }
  fs.writeFileSync(path.join(dirs.config, '.claude.json'), JSON.stringify({
    hasCompletedOnboarding: true,
    lastOnboardingVersion: version,
    theme: 'dark',
    customApiKeyResponses: { approved: [API_KEY.slice(-20)], rejected: [] },
    projects,
  }, null, 2));
  fs.writeFileSync(path.join(dirs.config, 'settings.json'), '{}\n');
}

export function claudeEnv(dirs, apiBase, extra = {}) {
  return cleanEnv({
    NO_PROXY: '127.0.0.1,localhost',
    CLAUDE_CONFIG_DIR: dirs.config,
    HOME: dirs.home,
    USERPROFILE: dirs.home,
    APPDATA: dirs.appdata,
    LOCALAPPDATA: dirs.localappdata,
    ANTHROPIC_API_KEY: API_KEY,
    ANTHROPIC_BASE_URL: apiBase,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    DISABLE_AUTOUPDATER: '1',
    CLAUDE_CODE_HIDE_CWD: '1',
    ...extra,
  });
}

export function claudeVersion() {
  const exe = PROGRAMS.claude();
  const dirs = workDirs('claude-version');
  return execFileSync(exe, ['--version'], { encoding: 'utf8', env: claudeEnv(dirs, 'http://127.0.0.1:9'), timeout: 30000 }).trim();
}
