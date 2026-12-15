// Spike zu Ticket 59: Shell in node-pty mit der mitgelieferten ConPTY wie in THub (src/main/ptyManager.ts:
// useConpty, useConptyDll, xterm-256color), dazu ein xterm.js ohne Anzeige, das die Anfragen von ConPTY und Shell
// beantwortet (so wie es der Spiegel tun soll). Eigene APPDATA/USERPROFILE/HOME; PowerShell nur mit -NoProfile und
// ohne Verlauf. Wegwerf-Code.

import { lstatSync, mkdirSync, mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const rootRequire = createRequire(path.join(ROOT, 'package.json'));
const spikeRequire = createRequire(path.join(HERE, '..', 'package.json'));
const pty = rootRequire('node-pty');
const { Terminal } = spikeRequire('@xterm/headless');

const SYSTEM_ROOT = process.env.SystemRoot ?? 'C:\\Windows';
// Wie src/main/shells.ts: Programme, dann die Store-Version als App-Ausführungsalias (lstat, weil stat ihm nicht folgt).
const PWSH = [
  path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'PowerShell', '7', 'pwsh.exe'),
  process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'pwsh.exe'),
].find((p) => {
  try {
    return p && lstatSync(p);
  } catch {
    return false;
  }
});

export const pwshPath = PWSH;
export const versions = {
  nodePty: rootRequire('node-pty/package.json').version,
  xtermHeadless: spikeRequire('@xterm/headless/package.json').version,
};

function shellDef(kind) {
  if (kind === 'cmd') return { file: path.join(SYSTEM_ROOT, 'System32', 'cmd.exe'), args: [] };
  if (kind === 'pwsh') {
    if (!PWSH) throw new Error('PowerShell 7 fehlt');
    return {
      file: PWSH,
      args: [
        '-NoLogo',
        '-NoProfile',
        '-NoExit',
        '-Command',
        'Set-PSReadLineOption -HistorySaveStyle SaveNothing; Set-PSReadLineOption -PredictionSource None',
      ],
    };
  }
  throw new Error(`unbekannte Shell ${kind}`);
}

function shellEnv(home) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v === undefined || /^(npm_|ELECTRON_|THUB_|TERMHUB_|CLAUDE|NODE_|RELAY_)/i.test(k)) continue;
    env[k] = v;
  }
  for (const k of ['APPDATA', 'LOCALAPPDATA']) {
    env[k] = path.join(home, k);
    mkdirSync(env[k], { recursive: true });
  }
  env.USERPROFILE = home;
  env.HOME = home;
  return env;
}

/**
 * Startet die Shell. `onOutput(data)` bekommt jede Ausgabe von ConPTY. Antworten auf Anfragen gibt das xterm.js ohne
 * Anzeige zurück an die Shell. Liefert { write, kill, ready } – ready, sobald 800 ms nach der ersten Ausgabe Ruhe ist.
 */
export function startShell(kind, onOutput, { cols = 120, rows = 30 } = {}) {
  const def = shellDef(kind);
  const home = mkdtempSync(path.join(os.tmpdir(), 'thub-echo-home-'));
  const term = new Terminal({ cols, rows, allowProposedApi: true, scrollback: 1000 });
  const answers = [];
  const proc = pty.spawn(def.file, def.args, {
    name: 'xterm-256color',
    cols,
    rows,
    cwd: home,
    env: shellEnv(home),
    useConpty: true,
    useConptyDll: true,
  });
  term.onData((d) => {
    answers.push(JSON.stringify(d));
    proc.write(d);
  });
  let lastOutput = 0;
  let sawOutput = false;
  proc.onData((d) => {
    lastOutput = performance.now();
    sawOutput = true;
    term.write(d);
    onOutput(d);
  });
  const ready = new Promise((resolve) => {
    const t = setInterval(() => {
      if (sawOutput && performance.now() - lastOutput > 800) {
        clearInterval(t);
        resolve();
      }
    }, 50);
  });
  return {
    pid: proc.pid,
    answers,
    ready,
    write: (d) => proc.write(d),
    kill: () => {
      try {
        proc.kill();
      } catch {}
    },
    screen: () => {
      const b = term.buffer.active;
      const lines = [];
      for (let i = 0; i < b.length; i++) lines.push(b.getLine(i)?.translateToString(true) ?? '');
      return lines.filter((l) => l.trim()).slice(-5).join('\n');
    },
  };
}

/** ANSI-Sequenzen entfernen, damit nur sichtbarer Text bleibt. */
export function stripAnsi(s) {
  return s
    .replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b[PX^_][^\x1b]*\x1b\\/g, '')
    .replace(/\x1b[()][0-9A-Za-z]/g, '')
    .replace(/\x1b[@-_]/g, '');
}
